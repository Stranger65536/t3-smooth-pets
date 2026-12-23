"use strict";

const CUSTOM_JOB = "custom-pet-job";
const CUSTOM_DRAFT = "custom-pet-draft";
const CUSTOM_PREVIOUS = "custom-pet-previous";
const CUSTOM_DRAFTS = "custom-pet-drafts";
const PET_INBOX = "pet-inbox";
const PET_INBOX_INDEX = "inbox/index.json";
const PET_INBOX_FILE = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.t3pet$/;
let petInboxScan;
const PET_AGENT_EDITION = false;
let petLibraryWrite = Promise.resolve();
let petCreatorWrite = Promise.resolve();
const PET_RUN_MODES = ["approval-required", "auto"];

function withPetCreatorWrite(write) {
  const result = petCreatorWrite.then(write);
  petCreatorWrite = result.catch(() => {});
  return result;
}

function parsePetInbox(bytes) {
  const index = jsonObject(bytes, "Pet inbox index", 16 * 1024);
  if (index.version !== 1 || !Array.isArray(index.pets) || index.pets.length > 40) {
    packError("The pet inbox needs a version 1 index with at most 40 pets.");
  }
  const seen = new Set();
  return index.pets.map((entry) => {
    if (typeof entry?.file !== "string" || !PET_INBOX_FILE.test(entry.file) ||
        typeof entry.name !== "string" || !entry.name.trim() || entry.name.length > 48 || seen.has(entry.file)) {
      packError("The pet inbox has an invalid or duplicate pack entry.");
    }
    seen.add(entry.file);
    return { file: entry.file, name: entry.name.trim() };
  });
}

function scanPetInbox() {
  if (petInboxScan) return petInboxScan;
  petInboxScan = (async () => {
    let snapshot;
    try {
      const index = await host.outputs?.read(PET_INBOX_INDEX);
      snapshot = { pets: index ? parsePetInbox(new Uint8Array(index.bytes)) : [], error: "" };
    } catch (error) {
      snapshot = { pets: host.storage.get(PET_INBOX, null)?.pets ?? [],
        error: error instanceof PetPackError
          ? "The inbox list is invalid. Ask your model to repair inbox/index.json, or import the pet pack directly."
          : "The local pet inbox is unavailable. You can still import a downloaded pack." };
    }
    if (JSON.stringify(snapshot) !== JSON.stringify(host.storage.get(PET_INBOX, null))) {
      await host.storage.set(PET_INBOX, snapshot);
    }
  })().finally(() => { petInboxScan = null; });
  return petInboxScan;
}

async function openPetInboxPack(filename, document) {
  if (typeof filename !== "string" || !PET_INBOX_FILE.test(filename)) packError("Invalid inbox pack name.");
  const result = await host.outputs.read(`inbox/${filename}`);
  if (!result) packError("The pack is missing. Ask the agent to finish writing it, then check the inbox again.");
  if (result.bytes.byteLength > PET_PACK_LIMIT) packError("Inbox pet packs must be under 5 MiB.");
  const pack = await validatePetPack(await readPetZip(new Uint8Array(result.bytes), document.defaultView), document);
  await writePetDraft(pack, `sheet-inbox-${filename.slice(0, -6)}`);
  return pack.pet.name;
}

function startPetInbox() {
  if (typeof host.outputs?.read !== "function") return;
  const scan = () => scanPetInbox().catch(() => {});
  scan();
  const timer = setInterval(() => { if (!document.hidden) scan(); }, 15000);
  host.onDispose?.(() => clearInterval(timer));
}

function samePetJob(a, b) {
  return a?.jobId === b?.jobId && a?.round === b?.round &&
    a?.state === b?.state && a?.sentAt === b?.sentAt;
}

function transitionPetJob(expected, update, matches = samePetJob) {
  return withPetCreatorWrite(async () => {
    const saved = host.storage.get(CUSTOM_JOB, null);
    if (!matches(saved, expected)) return false;
    await host.storage.set(CUSTOM_JOB, update(saved));
    return true;
  });
}

function recordPetSend(expected, result) {
  return transitionPetJob(expected, (saved) => ({
    ...saved, ...result, state: saved.state !== "sending" ? saved.state : result.threadId ? "running" : "check",
  }), (saved, started) => saved?.jobId === started.jobId && saved.round === started.round &&
    ["sending", "paused", "running", "check"].includes(saved.state));
}

function writePetDraft(result, id) {
  return withPetCreatorWrite(async () => {
    try { await storePetDraft(result, id); }
    catch (error) {
      if (result?.pet?.stream) await removeUnusedPetStreams(result.pet);
      throw error;
    }
  });
}

async function storePetDraft(result, id) {
  const saved = host.storage.get(CUSTOM_DRAFTS, null);
  const current = saved ? saved.current : host.storage.get(CUSTOM_DRAFT, null);
  const previous = saved ? saved.previous : host.storage.get(CUSTOM_PREVIOUS, null);
  await host.storage.set(CUSTOM_DRAFTS, {
    current: result ? { ...result, id } : null,
    previous: current && current.id !== id ? current : previous,
  });
  if (current?.pet?.stream || previous?.pet?.stream) await removeUnusedPetStreams(current?.pet, previous?.pet);
}

function reviewPetResult(job) {
  return withPetCreatorWrite(async () => {
    const saved = host.storage.get(CUSTOM_JOB, null);
    if (!samePetJob(saved, job) || !saved?.result) return false;
    await storePetDraft(saved.result, `sheet-${saved.jobId}-${saved.round}`);
    const { result, ...reviewed } = saved;
    await host.storage.set(CUSTOM_JOB, { ...reviewed, state: "reviewed", reviewedRound: saved.round });
    return true;
  });
}

function petRunDestination(environment, target, revision, run) {
  if (!environment?.local || !target || target.environmentId !== environment.environmentId) return null;
  if (revision && (target.archived || target.threadId !== revision.threadId ||
      target.environmentId !== revision.environmentId)) return null;
  const { instanceId, model, runtimeMode } = revision ? target : run;
  if (!instanceId || !model || !PET_RUN_MODES.includes(runtimeMode)) return null;
  return { environmentId: environment.environmentId, instanceId, model, runtimeMode };
}

function petRunFinished(job, thread, now) {
  if (!thread || thread.threadId !== job.threadId || thread.environmentId !== job.environmentId ||
      thread.running || thread.needs || ["preparing", "queued", "starting", "running", "waiting"].includes(thread.runStatus) ||
      !["completed", "failed", "interrupted", "cancelled"].includes(thread.lastRunStatus)) return false;
  const at = thread.lastRunCompletedAt;
  const completed = typeof at === "string" ? Date.parse(at) : at?.epochMilliseconds ?? Number(at);
  const started = Date.parse(thread.latestRunStartedAt);
  return started >= (job.submittedAt ?? job.sentAt) && completed >= started && now - completed >= 7000;
}

function changePetLibrary(change) {
  const next = petLibraryWrite.then(async () => {
    const current = libraryOf(host.storage.get("library", EMPTY));
    const result = change(current);
    if (result !== current) {
      await host.storage.set("library", result);
      if (current.some((pet) => pet.stream)) await removeUnusedPetStreams(...current);
    }
  });
  petLibraryWrite = next.catch(() => {});
  return next;
}

function attachCustomPet(draft, replace, id) {
  return changePetLibrary((all) => {
    if (replace) {
      if (!all.some((pet) => pet.id === replace)) packError("That custom pet was removed. Choose an existing pet to replace.");
      return all.map((pet) => pet.id === replace ? { ...draft, name: pet.name, id: replace, revision: id } : pet);
    }
    if (all.some((pet) => pet.id === id)) return all;
    if (all.length >= CUSTOM_LIMIT) packError("The library is full. Choose a custom pet to replace or export this draft.");
    return [...all, { ...draft, id }];
  });
}

function petCreatorBrief(brief, directory = "", filename = "") {
  const sampling = brief.style === "pixel" ? "pixel" : "smooth";
  return [
    "Author a complete native T3 Smooth Pets companion. Use the attached images as visual references and match the character's silhouette, materials, palette, and anatomy. Do not produce a legacy sprite sheet.",
    `Pet name: ${JSON.stringify(brief.name)}`,
    `Art direction: ${JSON.stringify(brief.description)}. Sampling: ${sampling}.`,
    "1. Analyze the reference images alongside the description before drawing. Identify the species, object, or symbol; preserve the silhouette, proportions, number of limbs, palette, facial landmarks, and signature details. Compare viewpoints, identify occlusions, and infer only the joints or hidden surfaces needed to animate. If there are no images, derive these decisions from the description.",
    "2. Plan articulation before adding motion. For each identifiable part, decide what stays rigid, what rotates from a joint, what deforms, what follows a different part, and what needs a separately drawn angle or silhouette. Track pivots, plausible range of motion, overlap order, weight-bearing contact, and where the page is actually held. Keep anatomically rigid parts intact. For symbols, map the continuous shape and design eased changes that preserve connectivity. For swimmers or floating mascots, define propulsion and settling that suit the body instead of inventing legs.",
    "3. Choreograph each state as an action this particular character would take. Design two distinct hellos and a signature idle aside. Build weight transfer, planted feet or believable propulsion, anticipation, contact, overshoot, and follow-through. Offset secondary motion across tails, ears, cloth, leaves or panels. Draw angle changes where shape and overlap need them. Plan sleep as a physical settling sequence and wake as its own return to readiness. Keep the document attached to a real part until release and after the catch.",
    "4. Polish in multiple passes. Check the silhouette at desktop size and on dark and light backgrounds, then play every state at full speed, slowed down, and in its still pose. Scrub transitions into and out of idle, gait, greeting, sleep, wake, and document contact. Repair foot slip, tangent overlaps, popping crops, cut-off silhouettes, held props that drift, and motion that moves the whole body as one piece. Reserve small hand-drawn accents for meaningful contacts or big reactions. Keep everyday motion restrained and keep the face recognizable during larger beats.",
    "Deliver one .t3pet ZIP under 5 MiB with exactly pet.json, rig.json and layers.png or layers.webp at its root. No sheet, extra files, scripts, remote assets, or external dependencies in the archive. You may use code to draw the atlas and compile animation into JSON before exporting. The extension interpolates the exported tracks; it does not run your authoring code.",
    `pet.json example: {"schemaVersion":2,"format":"native-rig","name":${JSON.stringify(brief.name)},"facing":"right","sampling":"${sampling}","behavior":"grounded","rig":"rig.json","paper":{"stock":"#fff3d9","accent":"#bc533e","motion":"toss"}}. facing is left/right, behavior is grounded/floating, and paper motion is glide/toss/slide. Choose stock and accent hex colors to match the pet.`,
    'rig.json structure: {"version":2,"atlas":"layers.png","layers":[{"id":"body","regions":[[0,0,80,80]],"pivot":[0.5,0.5],"size":[40,40],"rest":[60,54]}],"clips":{"walk":{"duration":600,"still":300,"tracks":{"body":[{"at":0,"pose":[60,54,0,1,1,1]},{"at":300,"pose":[60,51,0,1,1,1]},{"at":600,"pose":[60,54,0,1,1,1]}]}}}}. This is a syntax example only. The submitted rig must contain every required clip and 3–12 independently articulated layers.',
    "Use one transparent atlas up to 4096×4096 and under 2 MiB. Layer order is back to front. Regions are [sourceX,sourceY,width,height] in pixels. Layer IDs start with a lowercase letter and contain at most 24 lowercase letters, digits and hyphens. Pivots are fractions from 0 to 1. Destination width and height range from 1 to 92. The canvas is 120×100. Put each layer in a snug crop.",
    "Each clip lasts at least 120 ms. Every animated track has at least two strictly increasing integer millisecond keys, from 0 through the exact clip duration. Keep rig.json within 256 KiB. Each clip must contain distinct motion with at least three keys on a moving layer. Each key has pose [pivotX,pivotY,angleDegrees,scaleX,scaleY,opacity] with angle −180…180, scales 0.12…1.6 and opacity 0…1. Optional region is a zero-based crop index (default 0). Switch regions at successive keys for frame-by-frame animation. Optional ease is smooth (default), linear, or out. Omitted tracks hold the layer at rest. Specify a visible still pose in every clip.",
    "At each rest pose and key compute radius = hypot(width × max(px,1−px) × scaleX, height × max(py,1−py) × scaleY). Keep x ± radius within [1,119], y ± radius within [1,99]. All referenced crops and composited poses must contain visible artwork. Keep adjacent angles and silhouettes coherent through intermediates. The first and last region and pose must match per track in idle, idle-alt, walk, work and wait. Idle and idle-alt must also share their starting pose across layers. Keep each clip distinct. Make greet and greet-alt clearly different.",
    "Align the sleep ending with wake's starting pose. A sleeping pet should physically settle, then remain visible in its most restful pose. Make greet and greet-alt readable within the first 700 ms. In each handoff clip add grip {layer,offset:[x,y],at}. Offset is from that layer's pivot, inside its rectangle; use unscaled destination units and keep the transformed grip inside x=18…102/y=18…82 at contact. Contact is strictly between 0 and duration. Keep the gripping layer visible during the hold and the reduced-motion still. The extension draws and carries the themed paper, so omit it from the atlas.",
    "Required clips, using these exact names:",
    ...Object.entries(NATIVE_PET_MOTION).map(([name, direction]) => `- ${name}: ${direction}`),
    "Preflight the archive before delivery: parse both JSON files, render every clip at several intermediate times, check visible reduced-motion poses, matching loop endpoints, distinct silhouettes, valid grip times and offsets, and exactly three root entries. Repair any failed check rather than replacing the pack with a sprite sheet.",
    ...(directory && filename ? [
      `If you have access to this desktop, save the finished archive as ${filename} in ${JSON.stringify(directory)}. Do not modify the project.`,
      `After the archive is complete, update index.json in that directory. Use {"version":1,"pets":[{"file":${JSON.stringify(filename)},"name":${JSON.stringify(brief.name)}}]}. Preserve existing entries, add this file only once, keep the latest 40 entries, and replace the index with the completed JSON as the final step.`,
    ] : directory ? [`Write the three unpacked files into ${JSON.stringify(directory)}, with pet.json written last so T3EX can pick them up. Do not modify the project.`] : []),
    "If you cannot write to the local inbox, return the .t3pet as a downloadable attachment for Import pet pack.",
  ].join("\n");
}

function petGenerationAvailable() {
  if (!PET_AGENT_EDITION) return false;
  try {
    return typeof host.agent?.useSend === "function" && typeof host.agent?.environment === "function" &&
      typeof host.agent?.providers === "function" &&
      typeof host.agent?.useProjects === "function" && typeof host.outputs?.dir === "function" &&
      typeof host.outputs?.read === "function";
  } catch {
    // Older or UI-only hosts can expose permission-gated getters.
    return false;
  }
}

function PetAgentControls({ ui, job, brief, refs, onMessage, pending, processingReferences = false }) {
  const send = host.agent.useSend();
  const projects = host.agent.useProjects() ?? EMPTY;
  const threads = host.agent.useThreads?.() ?? EMPTY;
  const providers = (host.agent.providers() ?? EMPTY).filter((p) => p.enabled !== false && p.models?.length);
  const [providerId, setProvider] = useState("");
  const [modelId, setModel] = useState("");
  const [projectId, setProject] = useState("");
  const [selectedMode, setSelectedMode] = useState("");
  const provider = providers.find((p) => p.instanceId === providerId) ?? providers[0];
  const model = provider?.models.find((m) => m.id === modelId) ?? provider?.models.find((m) => m.isDefault) ?? provider?.models[0];
  const project = projects.find((p) => p.projectId === projectId) ?? projects.find((p) => p.scratch) ?? projects[0];
  const thread = job?.threadId && threads.find((item) => item.threadId === job.threadId && item.environmentId === job.environmentId);
  const revision = Boolean(job?.threadId);
  const modes = PET_RUN_MODES.filter((mode) => provider?.runtimeModes?.includes(mode));
  const runtimeMode = modes.includes(selectedMode) ? selectedMode : modes[0];
  const environment = host.agent.environment();
  const run = { instanceId: provider?.instanceId, model: model?.id, runtimeMode };
  const destination = petRunDestination(environment, revision ? thread : project, revision ? job : null, run);
  const selectedProvider = revision ? providers.find((item) => item.instanceId === destination?.instanceId) : provider;
  const allowed = destination && selectedProvider?.models.some((item) => item.id === destination.model);
  const inFlight = pending.current || processingReferences ||
    ["sending", "running", "check", "paused"].includes(job?.state) || Boolean(job?.result);
  async function start() {
    if (pending.current) return;
    pending.current = true;
    let started;
    try {
      const current = host.storage.get(CUSTOM_JOB, null);
      if (!samePetJob(current, job) || inFlight) return;
      assertPetBrief(brief);
      if (!allowed) {
        packError("Choose a local project and a configured model with a sandboxed run mode.");
      }
      const base = await host.outputs.dir();
      const jobId = revision ? job.jobId : globalThis.crypto.randomUUID();
      const round = revision ? job.round + 1 : 0;
      if (round > 1000) packError("Start a new draft before requesting another revision.");
      const submittedAt = Date.now();
      const next = { ...job, ...brief, jobId, round, environmentId: destination.environmentId,
        state: "sending", sentAt: submittedAt, submittedAt };
      if (!await transitionPetJob(current, () => next)) return;
      started = next;
      const target = revision ? { threadId: job.threadId } : { newThread: { projectId: project.projectId, title: `Create pet: ${brief.name}` } };
      const result = await send({ target, text: petCreatorBrief(brief, `${base}/${jobId}/${round}`), images: refs,
        instanceId: destination.instanceId, model: destination.model, runtimeMode: destination.runtimeMode,
        localDestination: destination });
      await recordPetSend(next, result);
    } catch (error) {
      if (started) await recordPetSend(started, {}).catch(() => {});
      onMessage(started ? `The send could not be confirmed. Check the thread or its output before starting another run. ${error.message}` : error.message);
    } finally { pending.current = false; }
  }
  return h("div", { className: "smooth-pets-create-run" },
    !revision && h("div", { className: "smooth-pets-create-actions", role: "group", "aria-label": "Run with" },
      petSelect("Provider", provider?.instanceId ?? "", providers.map((p) => [p.instanceId, p.name ?? p.driver]),
        (id) => { setProvider(id); setModel(""); setSelectedMode(""); }),
      petSelect("Model", model?.id ?? "", (provider?.models ?? EMPTY).map((m) => [m.id, m.name ?? m.id]), setModel),
      petSelect("Project", project?.projectId ?? "", projects.map((p) => [p.projectId, p.title]), setProject),
      petSelect("Run mode", runtimeMode ?? "", modes.map((mode) =>
        [mode, mode === "approval-required" ? "Supervised" : "Auto (workspace writes)"]), setSelectedMode)),
    allowed ? h("p", null, `Sends ${refs.length} reference image${refs.length === 1 ? "" : "s"} to ${selectedProvider.name ?? selectedProvider.instanceId} / ${destination.model} (${destination.runtimeMode})${revision ? ` in ${thread.title}` : ""}. Uses your agent quota.`) :
      h("p", null, "Open a local thread with an available model and sandboxed run mode, or copy the brief and import the result."),
    h(ui.Button, { size: "sm", onClick: start, disabled: inFlight || !allowed }, revision ? "Send revision" : "Generate pet"));
}

function petSelect(label, value, choices, change) {
  return h("label", { className: "smooth-pets-create-field" }, h("span", null, label),
    h("select", { value, onChange: (event) => change(event.target.value) },
      choices.length === 0 ? h("option", { value: "" }, "Unavailable") :
        choices.map(([id, name]) => h("option", { key: id, value: id }, name))));
}

function assertPetBrief(brief) {
  if (!brief.name.trim() || !brief.description.trim() && !brief.referenceCount) {
    packError("Enter a name and either a description or a reference image.");
  }
}

function jpegReferenceSize(bytes) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return [];
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 2;
  while (offset < bytes.length && bytes[offset] === 0xff) {
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === 0xda || marker === 0xd9 || offset + 2 > bytes.length) break;
    const length = data.getUint16(offset);
    if (length < 2 || offset + length > bytes.length) break;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker) && length >= 8) {
      return [data.getUint16(offset + 5), data.getUint16(offset + 3)];
    }
    offset += length;
  }
  return [];
}

async function readPetReferences(files, document) {
  const view = document.defaultView;
  const refs = [];
  for (const file of files) {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 4 * 1024 * 1024) {
      packError("Choose PNG, JPEG or WebP references up to 4 MiB each.");
    }
    const header = await (file.type === "image/jpeg" ? file : file.slice(0, 32)).arrayBuffer();
    const bytes = new Uint8Array(header);
    const [width, height] = file.type === "image/jpeg" ? jpegReferenceSize(bytes) : sheetSize(bytes);
    if (!width || !height || width > 4096 || height > 4096 || width * height > 12_000_000) {
      packError("Choose reference images with dimensions up to 4096 pixels per side and 12 megapixels.");
    }
    const bitmap = await view.createImageBitmap(file);
    let dataUrl;
    try {
      const scale = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      dataUrl = canvas.toDataURL("image/webp", 0.88);
    } finally { bitmap.close(); }
    refs.push({ name: file.name.replace(/\.[^.]+$/, "").slice(0, 80) + ".webp", dataUrl });
  }
  return refs;
}

async function readGeneratedPet(job, document) {
  if (!/^[a-f0-9-]{36}$/.test(job.jobId) || !Number.isInteger(job.round) || job.round < 0 || job.round > 1000) {
    packError("The saved generation job has an invalid output location.");
  }
  const folder = `${job.jobId}/${job.round}`;
  async function read(name) {
    const file = await host.outputs.read(`${folder}/${name}`);
    return file ? new Uint8Array(file.bytes) : null;
  }
  const manifest = await read("pet.json");
  if (!manifest) return null;
  const value = petManifest(jsonObject(manifest, "pet.json", 4096));
  const files = new Map([["pet.json", manifest]]);
  if (value.sheet) {
    const sheet = await read(value.sheet);
    if (!sheet) return null;
    files.set(value.sheet, sheet);
  }
  if (value.rig) {
    const rig = await read("rig.json");
    if (rig) {
      files.set("rig.json", rig);
      try {
        const { atlas } = jsonObject(rig, "rig.json", value.schemaVersion === 2 ? NATIVE_RIG_JSON_LIMIT : undefined);
        if (/^layers\.(png|webp)$/.test(atlas)) {
          const layers = await read(atlas);
          if (layers) files.set(atlas, layers);
          else if (value.schemaVersion === 2) return null;
        }
      } catch { /* Shared validation reports the malformed rig. */ }
    } else if (value.schemaVersion === 2) return null;
  }
  return validatePetPack(files, document);
}

function PetOutputWatcher({ job, container, onMessage }) {
  const threads = host.agent.useThreads?.() ?? EMPTY;
  const status = useRef(null);
  status.current = threads.find((thread) => thread.threadId === job.threadId && thread.environmentId === job.environmentId);
  host.React.useEffect(() => {
    const document = container.current.ownerDocument;
    let cancelled = false;
    let timer;
    let errors = 0;
    const matches = () => !cancelled && samePetJob(host.storage.get(CUSTOM_JOB, null), job);
    async function check() {
      if (!matches()) return;
      try {
        const result = await readGeneratedPet(job, document);
        if (!matches()) return;
        if (result) {
          await transitionPetJob(job, (saved) => ({ ...saved, state: "ready", result }));
          return;
        }
        errors = 0;
        const now = Date.now();
        if (petRunFinished(job, status.current, now)) {
          const rejection = "The thread finished without complete pet files. Check the thread, correct the generation, or import a result.";
          await transitionPetJob(job, (saved) => ({ ...saved, state: "rejected", rejection }));
          return;
        }
        if (now - job.sentAt > 30 * 60 * 1000) {
          await transitionPetJob(job, (saved) => ({ ...saved, state: "check" }));
          return;
        }
      } catch (error) {
        if (++errors >= 3 && matches()) {
          onMessage(error.message);
          const rejected = error instanceof PetPackError;
          await transitionPetJob(job, (saved) => ({ ...saved, state: rejected ? "rejected" : "check",
            ...(rejected ? { rejection: error.message } : {}),
          })).catch(() => {});
          return;
        }
      }
      if (matches()) timer = setTimeout(check, 2500);
    }
    check();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [job.jobId, job.round, job.sentAt, job.threadId, job.environmentId]);
  return null;
}

function CustomPetCreator({ ui, job, draft, previous, library, receiver, onAttached, close, formMemory, inbox }) {
  const container = useRef(null), fileInput = useRef(null), referenceInput = useRef(null), pending = useRef(false);
  const sending = useRef(false);
  const heading = useRef(null), reviewHeading = useRef(null);
  const [name, setName] = useState(formMemory.current?.name ?? job?.name ?? "");
  const [description, setDescription] = useState(formMemory.current?.description ?? job?.description ?? "");
  const [style, setStyle] = useState(formMemory.current?.style ?? job?.style ?? "smooth");
  const [refs, setRefs] = useState(EMPTY);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPrevious, setShowPrevious] = useState(false);
  const [replacement, setReplacement] = useState("");
  const [briefText, setBriefText] = useState("");
  const [copying, setCopying] = useState(false);
  const [copyFallback, setCopyFallback] = useState(false);
  const copyingRef = useRef(false);
  const [revising, setRevising] = useState(false);
  const [correcting, setCorrecting] = useState(false);
  const [processingReferences, setProcessingReferences] = useState(false);
  const [previewRole, setPreviewRole] = useState("send");
  const available = petGenerationAvailable();
  const brief = { name: name.trim(), description: description.trim(), style, referenceCount: refs.length };
  const current = showPrevious ? previous : draft;
  const agentRevision = !job?.threadId || (correcting && job.state === "rejected") ||
    Boolean(current?.id === `sheet-${job.jobId}-${job.reviewedRound ?? job.round}`);
  const previewPet = useRef(null);
  if (previewPet.current?.draft !== current) {
    previewPet.current = { draft: current, pet: current ? { ...current.pet, id: current.id } : null };
  }
  const active = ["sending", "running", "check"].includes(job?.state);
  const full = library.length >= CUSTOM_LIMIT && !library.some((pet) => pet.id === current?.id);
  const editing = !current || revising;
  useLayoutEffect(() => { formMemory.current = { name, description, style }; }, [formMemory, name, description, style]);
  useLayoutEffect(() => {
    const target = reviewHeading.current ?? heading.current;
    const nav = container.current?.closest(".smooth-pets-settings")?.querySelector("nav");
    if (!target) return;
    target.style.scrollMarginBlockStart = `${(nav?.offsetHeight ?? 0) + 12}px`;
    target.scrollIntoView({ block: "start", behavior: "instant" });
    target.focus({ preventScroll: true });
    const view = target.ownerDocument.defaultView;
    let pane = target.parentElement;
    while (pane && !(pane.scrollHeight > pane.clientHeight &&
      /auto|scroll/.test(view.getComputedStyle(pane).overflowY))) pane = pane.parentElement;
    const frame = view.requestAnimationFrame(() => {
      if (!pane || !target.isConnected) return;
      const top = Math.max(pane.getBoundingClientRect().top, nav?.getBoundingClientRect().bottom ?? 0) + 12;
      const delta = target.getBoundingClientRect().top - top;
      if (delta < 0) pane.scrollTop += delta;
    });
    return () => view.cancelAnimationFrame(frame);
  }, [current?.id]);

  async function loadResult(event) {
    const input = event.currentTarget;
    const file = input.files[0];
    input.value = "";
    if (!file || pending.current) return;
    pending.current = true;
    setBusy(true);
    setMessage("");
    try {
      await writePetDraft(await importPetFile(file, input.ownerDocument), `sheet-${globalThis.crypto.randomUUID()}`);
      setShowPrevious(false);
      setRevising(false);
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); pending.current = false; }
  }

  async function copyBrief() {
    if (!brief.name || copyingRef.current || processingReferences || busy) return;
    copyingRef.current = true;
    setCopying(true);
    setCopyFallback(false);
    setMessage("");
    try {
      let directory;
      try { directory = await host.outputs?.dir(); } catch { /* Downloadable pack fallback. */ }
      const file = directory ? `${globalThis.crypto.randomUUID()}.t3pet` : "";
      const text = petCreatorBrief(brief, directory ? `${directory}/inbox` : "", file);
      setBriefText(text);
      if (!active && !job?.jobId) await transitionPetJob(job, () => ({ ...brief, state: "manual" }));
      try {
        if (typeof host.system?.copy === "function") await host.system.copy(text);
        else await container.current.ownerDocument.defaultView.navigator.clipboard.writeText(text);
        setMessage("Prompt copied. Paste it into your model and attach your reference images there.");
      } catch {
        setCopyFallback(true);
        setMessage("Clipboard unavailable. Select and copy the prompt, then attach your images in the model's chat.");
      }
    } catch (error) { setMessage(error.message); }
    finally { copyingRef.current = false; setCopying(false); }
  }

  async function commit(spriteOnly) {
    if (pending.current || !current) return;
    pending.current = true;
    setBusy(true);
    try {
      if (current.warning && !spriteOnly) return;
      if (!replacement && library.length >= CUSTOM_LIMIT && !library.some((pet) => pet.id === current.id)) {
        packError("Choose a custom pet to replace or export this draft.");
      }
      const chosen = replacement || current.id;
      await attachCustomPet(current.pet, replacement, current.id);
      onAttached(chosen, library.find((pet) => pet.id === replacement)?.name ?? current.pet.name);
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); pending.current = false; }
  }

  async function exportDraft(original = false) {
    try {
      const document = container.current.ownerDocument, view = document.defaultView;
      const { pet } = current;
      const mime = pet.data?.startsWith("data:image/png") ? "image/png" : "image/webp";
      if (!original) {
        const warning = current.exportWarning ?? await legacyPetExportWarning(pet, document);
        if (warning) {
          setMessage(`This sheet cannot be exported as a pet pack. ${warning} Download the original sheet instead.`);
          return;
        }
      }
      const bytes = original ? petDataBytes(pet.data, view) : await validatePetExport(pet, document);
      const type = original ? mime : pet.stream ? "application/octet-stream" : "application/zip";
      const url = view.URL.createObjectURL(new view.Blob([bytes], { type }));
      const link = document.createElement("a");
      link.href = url;
      const ext = original ? mime.split("/")[1] : "t3pet";
      link.download = `${pet.name.replace(/[^a-z0-9-]/gi, "-") || "pet"}.${ext}`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => view.URL.revokeObjectURL(url), 1000);
    } catch (error) { setMessage(error.message); }
  }

  async function newDraft() {
    if (pending.current || sending.current || copyingRef.current || processingReferences || active) return;
    pending.current = true;
    setBusy(true);
    try {
      const reset = await withPetCreatorWrite(async () => {
        if (!samePetJob(host.storage.get(CUSTOM_JOB, null), job)) return false;
        await storePetDraft(null, null);
        await host.storage.set(CUSTOM_JOB, null);
        return true;
      });
      if (!reset) return;
      setShowPrevious(false);
      setRevising(false);
      setCorrecting(false);
      setName("");
      setDescription("");
      setRefs(EMPTY);
      setBriefText("");
      setReplacement("");
      setMessage("New draft ready. Your previous draft is still available.");
    } catch (error) { setMessage(error.message); }
    finally { pending.current = false; setBusy(false); }
  }

  function changeWatch(state) {
    transitionPetJob(job, (saved) => ({ ...saved, state,
      sentAt: state === "running" ? Math.max(Date.now(), saved.sentAt + 1) : saved.sentAt,
      submittedAt: saved.submittedAt ?? saved.sentAt,
    })).catch((error) => setMessage(error.message));
  }

  async function showResult() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      if (await reviewPetResult(job)) {
        setShowPrevious(false);
        setRevising(false);
        setReplacement("");
        setMessage("Generated result ready for review.");
      }
    } catch (error) { setMessage(error.message); }
    finally { pending.current = false; setBusy(false); }
  }

  return h("div", { ref: container, className: "smooth-pets-creator", role: "group", "aria-label": "Generate or import a pet" },
    available && job?.state === "running" && h(PetOutputWatcher, { job, container, onMessage: setMessage }),
    h("div", { className: "smooth-pets-creator-heading" }, h("h3", { ref: heading, tabIndex: -1 },
      editing ? "Create a pet" : "Review pet"),
      h("div", { className: "smooth-pets-create-actions" },
        (draft || job) && !active && h(ui.Button, { size: "xs", variant: "outline", disabled: busy || copying || processingReferences, onClick: newDraft },
          job?.result ? "Discard result and start over" : job?.state === "paused" ? "Abandon generation and start over" : "New draft"),
        !draft && previous && !showPrevious && h(ui.Button, { size: "xs", variant: "outline", onClick: () => setShowPrevious(true) }, "Preview previous draft"),
        h(ui.Button, { size: "xs", variant: "outline", disabled: copying, onClick: close }, "Back to library"))),
    editing && h(host.React.Fragment, null,
      h("form", { className: "smooth-pets-prompt-form", onSubmit: (event) => { event.preventDefault(); copyBrief(); } },
        h("fieldset", { className: "smooth-pets-prompt-fields", disabled: copying, "aria-label": "Pet details" },
          h("label", { className: "smooth-pets-create-field" }, "Pet name (required)",
            h("input", { value: name, required: true, maxLength: 48, placeholder: "e.g. Pepper",
              onChange: (e) => { setName(e.target.value); setBriefText(""); } })),
          petSelect("Art style", style, [["smooth", "Smooth illustration"], ["pixel", "Pixel art"]],
            (value) => { setStyle(value); setBriefText(""); }),
          h("label", { className: "smooth-pets-create-field smooth-pets-prompt-description" },
            revising ? "What should change? (optional)" : "Describe your pet (optional)",
            h("textarea", { value: description, maxLength: 2000, rows: 3,
              placeholder: "e.g. A corgi with short legs who greets people with a little bow",
              onChange: (e) => { setDescription(e.target.value); setBriefText(""); } }))),
        h("p", { className: "smooth-pets-creator-help" }, "Paste into your model’s chat. Add reference images there."),
        h("div", { className: "smooth-pets-create-actions" },
          h(ui.Button, { size: "sm", type: "submit", disabled: !brief.name || copying || processingReferences || busy },
            copying ? "Copying…" : "Copy refined prompt for pet generation")),
        briefText && h("details", { className: "smooth-pets-prompt-output", open: copyFallback || undefined },
          h("summary", null, "View or copy the prompt"),
          h("label", { className: "smooth-pets-create-field" }, "Refined generation prompt",
            h("textarea", { value: briefText, rows: 4, readOnly: true, onFocus: (event) => event.currentTarget.select() })))),
      available && h("div", null, h("strong", null, "Reference images for direct generation"),
        h("p", null, "Optional. Up to four PNG, JPEG or WebP files, 4 MiB each."),
        h("div", { className: "smooth-pets-create-actions" }, refs.map((ref, i) =>
          h("button", { key: i, type: "button", className: "smooth-pets-reference", "aria-label": `Remove ${ref.name}`,
            onClick: () => setRefs((all) => all.filter((item) => item !== ref)) }, h("img", { src: ref.dataUrl, alt: "" }), "Remove")),
          h(ui.Button, { size: "xs", variant: "outline", disabled: refs.length >= 4 || processingReferences,
            onClick: () => referenceInput.current.click() }, "Add images")),
        h("input", { ref: referenceInput, type: "file", accept: "image/png,image/jpeg,image/webp", multiple: true, hidden: true,
          async onChange(event) {
            const input = event.currentTarget, files = [...input.files];
            input.value = "";
            if (files.length + refs.length > 4) { setMessage("Choose up to four reference images."); return; }
            setProcessingReferences(true);
            try {
              const added = await readPetReferences(files, input.ownerDocument);
              setRefs((currentRefs) => [...currentRefs, ...added].slice(0, 4));
              setMessage("");
            }
            catch (error) { setMessage(error.message); }
            finally { setProcessingReferences(false); }
          } })),
      available && agentRevision && h(PetAgentControls, { ui, job, brief, refs, onMessage: setMessage,
        pending: sending, processingReferences }),
      available && !agentRevision && h("p", null, "This draft belongs to a different import or generation. Copy a revision brief or return to the latest generated draft.")),
    (active || job?.state === "paused" || job?.state === "rejected" || job?.result) && h("div", { className: "smooth-pets-create-run" },
      h("strong", null, job.result ? "Generated result available" : job.state === "rejected" ? "Generated result needs correction" :
        job.state === "paused" ? "Output checks paused" :
        job.state === "running" ? "Waiting for the pet files" : "Check the generation thread before sending again"),
      job.state === "rejected" && h("p", null, job.rejection),
      h("div", { className: "smooth-pets-create-actions" },
        available && job.threadId && h(ui.Button, { size: "xs", variant: "outline",
          onClick: () => host.agent.open?.({ threadId: job.threadId, environmentId: job.environmentId }) }, "Open generation thread"),
        job.result && h(ui.Button, { size: "xs", variant: "outline", disabled: busy, onClick: showResult }, "Review generated result"),
        available && job.state === "rejected" && job.threadId && h(ui.Button, { size: "xs", variant: "outline",
          onClick: () => {
            setName(job.name);
            setDescription(job.description);
            setStyle(job.style);
            setCorrecting(true);
            setRevising(true);
          } }, "Correct generation"),
        available && ["paused", "check", "sending", "rejected"].includes(job.state) &&
          h(ui.Button, { size: "xs", variant: "outline", disabled: sending.current, onClick: () => changeWatch("running") },
            job.state === "paused" ? "Resume watching" : "Check output"),
        ["running", "check", "sending"].includes(job.state) &&
          h(ui.Button, { size: "xs", variant: "outline", onClick: () => changeWatch("paused") }, "Stop watching"))),
    h("p", { role: "status", "aria-atomic": true, className: "smooth-pets-creator-message" }, message),
    current && h("div", { className: "smooth-pets-create-review" },
      h("h4", { ref: reviewHeading, tabIndex: -1 }, `${current.pet.name} · ${showPrevious ? "Previous draft" : "Current draft"}`),
      h("p", null, current.pet.rig?.version === 2 ? `Native animation · ${Object.keys(current.pet.rig.clips).length} authored clips` :
        current.pet.rig ? `Layered clips: ${Object.keys(current.pet.rig.clips).join(", ")}. Other actions use the sprite sheet.` :
        "Sprite-sheet motion"),
      current.pet.rig?.clips["handoff-receive"] && petSelect("Preview motion", previewRole,
        [["send", "Pet actions and sending"], ["receive", "Receiving the document"]], setPreviewRole),
      previewRole === "receive" && current.pet.rig?.clips["handoff-receive"]
        ? h(LibraryAudition, { key: `${current.id}:receive`, pet: receiver, receiver: previewPet.current.pet, onlyHandoff: true, ui })
        : h(LibraryAudition, { key: current.id, pet: previewPet.current.pet, receiver, ui }),
      current.warning && h("p", { role: "status" }, current.warning),
      current.exportWarning && h("p", null, `Portable pack unavailable. ${current.exportWarning}`),
      full && h("p", null, "Your custom pet library is full. Choose a pet to replace, or export this draft."),
      petSelect("Attach to library", replacement, [["", full ? "Choose a pet to replace" : "Add as a new pet"],
        ...library.map((pet) => [pet.id, `Replace artwork for ${pet.name}`])], setReplacement),
      replacement && h("p", null, "The selected pet’s assignments and saved home are kept."),
      h("div", { className: "smooth-pets-create-actions" },
        h(ui.Button, { size: "sm", disabled: busy || (full && !replacement), onClick: () => commit(Boolean(current.warning)) },
          current.warning ? "Use sprite sheet instead" : replacement ? "Replace artwork" : "Add to library"),
        !current.exportWarning && h(ui.Button, { size: "xs", variant: "outline", onClick: () => exportDraft() }, "Export pet pack"),
        !current.pet.manifest && h(ui.Button, { size: "xs", variant: "outline", onClick: () => exportDraft(true) }, "Download original sheet"),
        previous && h(ui.Button, { size: "xs", variant: "outline", onClick: () => setShowPrevious(!showPrevious) },
          showPrevious ? "Preview current draft" : "Preview previous draft"),
        !revising && h(ui.Button, { size: "xs", variant: "outline", onClick: () => {
          setName(current.pet.name);
          setBriefText("");
          setRevising(true);
        } }, "Revise"))),
    inbox(h(ui.Button, { size: "xs", variant: "outline", disabled: busy || copying,
      onClick: () => fileInput.current.click() }, "Import pet pack"), busy || copying),
    h("input", { ref: fileInput, type: "file", accept: ".png,.webp,.t3pet,.zip", hidden: true, onChange: loadResult }));
}
