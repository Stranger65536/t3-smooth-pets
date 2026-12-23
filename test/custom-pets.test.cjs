"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { readPetZip, writePetZip, petManifest } = require("../pet-pack.js");
const { validatePetRig, rigLayerPose, rigDocumentAnchor, NATIVE_PET_MOTION } = require("../pet-rig.js");

const encode = (text) => new TextEncoder().encode(text);

test("pet archive round trips and rejects unsafe entry names, duplicates and corruption", async () => {
  const manifest = encode('{"schemaVersion":1}');
  const raster = Uint8Array.of(1, 2, 3);
  const bundle = [["pet.json", manifest], ["sheet.webp", raster]];
  assert.deepEqual([...await readPetZip(writePetZip(bundle), globalThis)], bundle);
  const native = [["pet.json", manifest], ["rig.json", encode('{"version":2}')], ["layers.png", raster]];
  assert.deepEqual([...await readPetZip(writePetZip(native), globalThis)], native);
  await assert.rejects(readPetZip(writePetZip([bundle[0], ["../sheet.webp", raster]]), globalThis), /only contain/);
  await assert.rejects(readPetZip(writePetZip([bundle[0], bundle[0]]), globalThis), /only contain/);
  const broken = writePetZip(bundle);
  broken[38] ^= 1;
  await assert.rejects(readPetZip(broken, globalThis), /damaged/);
});

test("pet manifests admit only the native preset and declared local assets", () => {
  const manifest = { schemaVersion: 1, name: " Apricot ", format: "legacy-8x11", sheet: "sheet.png",
    facing: "right", sampling: "smooth", behavior: "grounded" };
  assert.equal(petManifest(manifest).name, "Apricot");
  assert.throws(() => petManifest({ ...manifest, sheet: "https://example.com/sheet.png" }), /invalid settings/);
  assert.throws(() => petManifest({ ...manifest, rig: "rig.js" }), /invalid settings/);
});

const key = (at, x = 60, y = 54) => ({ at, pose: [x, y, 0, 1, 1, 1] });
function sampleRig() {
  return { version: 1, atlas: "layers.png", layers: [
    { id: "body", regions: [[0, 0, 20, 20]], size: [20, 20], pivot: [0.5, 0.5], rest: [60, 54] },
  ], clips: {
    walk: { duration: 400, tracks: { body: [key(0), key(200, 60, 50), key(400)] } },
    "handoff-send": { duration: 400, grip: { layer: "body", offset: [5, 0], at: 200 },
      tracks: { body: [key(0), key(200, 65), key(400)] } },
  } };
}

test("rig validation samples document grip, preserves facing and constrains animation", () => {
  const rig = validatePetRig(sampleRig(), 32, 32);
  assert.deepEqual(rigDocumentAnchor({ rig }, "handoff-send", 1), { x: 70, y: 54 });
  assert.deepEqual(rigDocumentAnchor({ rig }, "handoff-send", -1), { x: 50, y: 54 });
  assert.equal(rigLayerPose(rig.layers[0], rig.clips.walk, 100).pose[1], 52);
  assert.deepEqual(validatePetRig(rig, 32, 32), rig);
  const broken = sampleRig();
  broken.clips.walk.tracks.body[2] = key(400, 61);
  assert.throws(() => validatePetRig(broken, 32, 32), /close its loop/);
  broken.clips.walk.tracks.body[1] = key(200, 111);
  assert.throws(() => validatePetRig(broken, 32, 32), /leave the pet canvas/);
});

test("the manual edition never reads permission-gated agent APIs", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "pet-creator.js"), "utf8");
  const host = { get agent() { assert.fail("manual edition touched the agent API"); } };
  const available = new Function("host", source + "\nreturn petGenerationAvailable();")(host);
  assert.equal(available, false);
});

test("generation requires native clips and writes only to the selected round", () => {
  const fsRead = (name) => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
  const build = new Function("NATIVE_PET_MOTION", fsRead("pet-creator.js") + "\nreturn petCreatorBrief;")(NATIVE_PET_MOTION);
  const brief = build({ name: "Apricot", description: "A round orange mascot", style: "smooth" }, "C:/output/id/3");
  assert.match(brief, /C:\/output\/id\/3/);
  assert.match(brief, /"format":"native-rig"/);
  for (const clip of Object.keys(NATIVE_PET_MOTION)) assert.match(brief, new RegExp(`^- ${clip}:`, "m"));
  assert.match(brief, /No sheet, extra files, scripts/);
  assert.match(brief, /Analyze the reference images alongside the description/);
  assert.match(brief, /Repair foot slip/);
});

test("reading generated output rejects an invalid job path before reaching the host", async () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "pet-creator.js"), "utf8");
  const get = new Function("host", "packError", source + "\nreturn readGeneratedPet;")(
    { outputs: { read: () => assert.fail("unexpected file access") } }, (message) => { throw new Error(message); });
  await assert.rejects(get({ jobId: "../other-extension", round: 1 }, {}), /invalid output location/);
});

test("library attach is repeatable and replacement keeps identity and name", async () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "pet-creator.js"), "utf8");
  let library = [{ id: "sheet-original", name: "Apricot", data: "old" }];
  const host = { storage: { get: () => library, set: async (_, value) => { library = value; } } };
  const attach = new Function("host", "libraryOf", "CUSTOM_LIMIT", "EMPTY", source + "\nreturn attachCustomPet;")(
    host, (value) => value, 4, []);
  const newPet = { name: "New pet", data: "new" };
  await Promise.all([attach(newPet, "", "sheet-second"), attach(newPet, "", "sheet-second")]);
  assert.equal(library.length, 2);
  await attach(newPet, "sheet-original", "sheet-revision");
  assert.deepEqual(library[0], { id: "sheet-original", name: "Apricot", data: "new", revision: "sheet-revision" });
});

test("generation sends only on explicit activation and records the scoped job", async () => {
  const read = (name) => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
  let job;
  const sent = [];
  const host = {
    storage: { get: () => job, set: async (_, next) => { job = next; } },
    outputs: { dir: async () => "C:/test-output" },
    agent: {
      useSend: () => async (request) => { sent.push(request); return { threadId: "test-thread", environmentId: "local" }; },
      environment: () => ({ environmentId: "local", local: true }),
      useProjects: () => [{ environmentId: "local", projectId: "scratch", title: "No project", scratch: true }],
      useThreads: () => [],
      providers: () => [{ instanceId: "test-provider", name: "Test", runtimeModes: ["approval-required"],
        models: [{ id: "test-model", name: "Test model" }] }],
    },
  };
  const create = new Function("host", "useState", "h", "EMPTY", "packError", "NATIVE_PET_MOTION",
    read("library.js") + read("pet-creator.js") + "\nreturn PetAgentControls;")(
    host, (value) => [value, () => {}], (tag, props, ...children) => ({ tag, props, children }), [],
    (message) => { throw new Error(message); }, NATIVE_PET_MOTION,
  );
  const view = create({ ui: { Button: "action" }, job: null,
    brief: { name: "Apricot", description: "Round orange cat", style: "smooth" }, refs: [],
    onMessage: (message) => assert.fail(message), pending: { current: false } });
  assert.deepEqual(sent, []);
  const action = view.children.find((child) => child?.tag === "action");
  assert.equal(action.props.disabled, false);
  await action.props.onClick();
  await action.props.onClick();
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, new RegExp(`C:/test-output/${job.jobId}/0`));
  assert.equal(sent[0].runtimeMode, "approval-required");
  assert.equal(job.state, "running");
  assert.equal(job.threadId, "test-thread");
});

function creatorFunctions(host, names) {
  const source = fs.readFileSync(path.join(__dirname, "..", "pet-creator.js"), "utf8");
  return new Function("host", source + `\nreturn { ${names.join(", ")} };`)(host);
}

test("the pet inbox discovers local drops using UI-only host storage and outputs", async () => {
  const read = (name) => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
  const file = "abcd1234-1234-1234-1234-abcdef123456.t3pet";
  const state = new Map();
  let index;
  const host = {
    get agent() { assert.fail("inbox attempted to use the agent API"); },
    outputs: { read: async (path) => {
      assert.equal(path, "inbox/index.json");
      return index && { bytes: encode(JSON.stringify(index)) };
    } },
    storage: { get: (key, fallback) => state.get(key) ?? fallback, set: async (key, value) => state.set(key, value) },
  };
  const { scanPetInbox, petCreatorBrief } = new Function("host", "NATIVE_PET_MOTION", read("library.js") + read("pet-pack.js") +
    read("pet-creator.js") + "\nreturn { scanPetInbox, petCreatorBrief };")(host, NATIVE_PET_MOTION);
  const prompt = petCreatorBrief({ name: "Apricot", description: "A cat", style: "smooth" }, "C:/local/inbox", file);
  assert.match(prompt, /C:\/local\/inbox/);
  assert.ok(prompt.includes(file));
  assert.match(prompt, /downloadable attachment/);
  await scanPetInbox();
  assert.deepEqual(state.get("pet-inbox"), { pets: [], error: "" });
  index = { version: 1, pets: [{ file, name: "Apricot" }] };
  await scanPetInbox();
  assert.deepEqual(state.get("pet-inbox"), { pets: index.pets, error: "" });
  index = { version: 1, pets: [{ file: "../outside.t3pet", name: "Outside" }] };
  await scanPetInbox();
  assert.deepEqual(state.get("pet-inbox").pets, [{ file, name: "Apricot" }]);
  assert.match(state.get("pet-inbox").error, /invalid/);
});

function nativeRig() {
  const rig = sampleRig();
  rig.version = 2;
  rig.layers.push(...["face", "feet"].map((id) => ({ ...rig.layers[0], id })));
  rig.clips = Object.fromEntries(Object.keys(NATIVE_PET_MOTION).map((name, index) => [name, {
    duration: 600, still: 300,
    tracks: { body: [key(0), key(300, 60, 32 + index * 0.7), key(600)] },
    ...(name.startsWith("handoff-") ? { grip: { layer: "body", offset: [5, 0], at: 300 } } : {}),
  }]));
  return rig;
}

test("native rigs reject missing, static, duplicated and discontinuous motion", () => {
  const rig = nativeRig();
  assert.equal(Object.keys(validatePetRig(rig, 32, 32).clips).length, 21);
  const incomplete = structuredClone(rig);
  delete incomplete.clips.greet;
  assert.throws(() => validatePetRig(incomplete, 32, 32), /missing required clips: greet/);
  const repeated = structuredClone(rig);
  repeated.clips.greet = repeated.clips.idle;
  assert.throws(() => validatePetRig(repeated, 32, 32), /repeats the motion/);
  const staticRig = structuredClone(rig);
  staticRig.clips.greet.tracks.body[1] = key(300);
  assert.throws(() => validatePetRig(staticRig, 32, 32), /moving layer with at least three keys/);
  rig.clips.wake.tracks.body[0] = key(0, 61);
  assert.throws(() => validatePetRig(rig, 32, 32), /sleep and wake must share/);
});

test("native clips accept a long sequence of separately drawn frames", () => {
  const source = nativeRig();
  const frameCount = 180;
  source.layers[0].regions = Array.from({ length: frameCount }, (_, index) =>
    [index % 15 * 240, Math.floor(index / 15) * 240, 240, 240]);
  const keys = Array.from({ length: frameCount }, (_, index) =>
    ({ ...key(Math.round(index * 1000 / 60)), region: index }));
  source.clips.greet = { duration: 3000, still: 1500, tracks: { body: [...keys, key(3000)] } };
  const rig = validatePetRig(source, 4096, 4096);
  const clip = rig.clips.greet;
  assert.equal(rigLayerPose(rig.layers[0], clip, keys[179].at - 0.1).region, 178);
  assert.equal(rigLayerPose(rig.layers[0], clip, keys[179].at).region, 179);

  const last = source.clips.greet.tracks.body.at(-1);
  last.at = source.clips.greet.duration = Number.MAX_SAFE_INTEGER;
  let poseChecks = 0;
  validatePetRig(source, 4096, 4096, () => true, () => ++poseChecks < 3000);
});

test("native pack import accepts a 4096-pixel atlas and rejects wider atlases before decoding", async () => {
  const read = (name) => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
  const validatePetPack = new Function(read("library.js") + read("pet-rig.js") + read("pet-pack.js") +
    "\nreturn validatePetPack;")();
  const manifest = { schemaVersion: 2, format: "native-rig", name: "Apricot", rig: "rig.json",
    facing: "right", sampling: "smooth", behavior: "grounded", paper: { stock: "#fff3d9", accent: "#bc533e", motion: "toss" } };
  const header = new Uint8Array(24);
  header.set([137, 80, 78, 71, 13, 10, 26, 10], 0);
  header.set(encode("IHDR"), 12);
  const dimensions = new DataView(header.buffer);
  dimensions.setUint32(16, 4096);
  dimensions.setUint32(20, 64);
  let decodes = 0;
  const document = {
    defaultView: {
      Blob,
      createImageBitmap: async () => {
        decodes++;
        return { width: 4096, height: 64, close() {} };
      },
      FileReader: class { readAsDataURL() { this.result = "data:image/png;base64,AA=="; this.onload(); } },
    },
    createElement: () => ({ getContext: () => ({
      drawImage() {}, clearRect() {}, save() {}, restore() {}, translate() {}, rotate() {}, scale() {},
      getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) }),
    }) }),
  };
  const files = new Map([["pet.json", encode(JSON.stringify(manifest))],
    ["rig.json", encode(JSON.stringify(nativeRig()))], ["layers.png", header]]);
  assert.equal((await validatePetPack(files, document)).pet.rig.version, 2);
  dimensions.setUint32(16, 4097);
  await assert.rejects(validatePetPack(files, document), /up to 4096 × 4096/);
  assert.equal(decodes, 1);
});

test("a native manifest requires a themed paper and rejects a legacy sheet", () => {
  const manifest = { schemaVersion: 2, format: "native-rig", name: "Apricot", rig: "rig.json",
    facing: "right", sampling: "smooth", behavior: "grounded", paper: { stock: "#fff3d9", accent: "#bc533e", motion: "toss" } };
  assert.deepEqual(petManifest(manifest), manifest);
  assert.throws(() => petManifest({ ...manifest, sheet: "sheet.png" }), /invalid settings/);
  assert.throws(() => petManifest({ ...manifest, paper: { ...manifest.paper, motion: "unknown" } }), /invalid settings/);
});

test("the streamed pack reader indexes clips by byte range without reading their payloads", async () => {
  const read = (name) => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
  const readPetStream = new Function(read("pet-pack.js") + read("pet-rig.js") + read("pet-stream.js") +
    "\nreturn readPetStream;")();
  const header = encode(JSON.stringify({ schemaVersion: 3, format: "streamed-webm", name: "Frames",
    facing: "right", behavior: "grounded", clips: { idle: 256, work: 128 } }));
  const length = Buffer.alloc(4);
  length.writeUInt32LE(header.length);
  const clip = (size) => { const bytes = Buffer.alloc(size); bytes.writeUInt32BE(0x1a45dfa3); return bytes; };
  const blob = new Blob(["T3PET3\r\n", length, header, clip(256), clip(128)]);
  const reads = [];
  const file = { size: blob.size, slice(start, end) { reads.push([start, end]); return blob.slice(start, end); } };
  const offset = 12 + header.length;
  assert.deepEqual((await readPetStream(file)).clips, { idle: { offset, bytes: 256 }, work: { offset: offset + 256, bytes: 128 } });
  assert.deepEqual(reads, [[0, 12], [12, offset], [offset, offset + 4], [offset + 256, offset + 260]]);
  await assert.rejects(readPetStream(blob.slice(0, -1)), /Invalid size for clip work/);
  await assert.rejects(readPetStream(new Blob([blob, "x"])), /extra bytes/);
  assert.equal(await readPetStream(new Blob(["PK\u0003\u0004"])), null);
});

test("paused generation retains its thread when the send finishes late", async () => {
  const store = new Map();
  const { transitionPetJob, recordPetSend } = creatorFunctions({ storage: {
    get: (key, fallback) => store.get(key) ?? fallback,
    set: async (key, value) => store.set(key, value),
  } }, ["transitionPetJob", "recordPetSend"]);
  const sending = { jobId: "job", round: 0, state: "sending" };
  store.set("custom-pet-job", sending);
  assert.equal(await transitionPetJob(sending, (job) => ({ ...job, state: "paused" })), true);
  await recordPetSend(sending, { threadId: "thread", environmentId: "desktop" });
  assert.deepEqual(store.get("custom-pet-job"), { ...sending, threadId: "thread",
    environmentId: "desktop", state: "paused" });
  assert.equal(await transitionPetJob(sending, () => null), false);
});

test("new and revision destinations need a verified local environment and sandbox mode", () => {
  const { petRunDestination } = creatorFunctions({}, ["petRunDestination"]);
  const config = { environmentId: "desktop", local: true };
  const selection = { environmentId: "desktop", projectId: "scratch" };
  const run = { instanceId: "provider", model: "model", runtimeMode: "approval-required" };
  assert.deepEqual(petRunDestination(config, selection, null, run), { environmentId: "desktop", ...run });
  assert.equal(petRunDestination({ ...config, local: false }, selection, null, run), null);
  const revision = { environmentId: "desktop", threadId: "thread" };
  assert.equal(petRunDestination(config, { ...revision, ...run, runtimeMode: "full-access" }, revision, run), null);
  assert.equal(petRunDestination(config, { ...revision, ...run, environmentId: "remote" }, revision, run), null);
  assert.deepEqual(petRunDestination(config, { ...revision, ...run, model: "updated" }, revision, run),
    { environmentId: "desktop", ...run, model: "updated" });
});

test("document grip follows the displayed rig pose during the held phase", () => {
  const rig = validatePetRig(sampleRig(), 32, 32);
  const pet = { rig };
  assert.deepEqual(rigDocumentAnchor(pet, "handoff-send", 1, 0), { x: 65, y: 54 });
  assert.deepEqual(rigDocumentAnchor(pet, "handoff-send", -1, 0), { x: 55, y: 54 });
});

test("invisible layer art and fully transparent poses cannot replace a valid sheet", () => {
  assert.throws(() => validatePetRig(sampleRig(), 32, 32, () => false), /empty atlas region/);
  const rig = sampleRig();
  rig.clips.walk.tracks.body.forEach((key) => { key.pose[5] = 0; });
  assert.throws(() => validatePetRig(rig, 32, 32), /invisible pose/);
});

test("a finished generation preserves the active import until explicitly reviewed", async () => {
  const state = new Map();
  const { reviewPetResult, transitionPetJob, writePetDraft } = creatorFunctions({ storage: {
    get: (key, fallback) => state.get(key) ?? fallback,
    set: async (key, value) => state.set(key, value),
  } }, ["reviewPetResult", "transitionPetJob", "writePetDraft"]);
  const job = { jobId: "job", round: 1, state: "running" };
  state.set("custom-pet-job", job);
  await Promise.all([
    writePetDraft({ pet: { name: "Manual" } }, "manual"),
    transitionPetJob(job, (now) => ({ ...now, state: "ready", result: { pet: { name: "Generated" } } })),
  ]);
  assert.equal(state.get("custom-pet-drafts").current.id, "manual");
  const ready = state.get("custom-pet-job");
  assert.equal(await reviewPetResult(ready), true);
  assert.equal(await reviewPetResult(ready), false);
  assert.equal(state.get("custom-pet-drafts").current.pet.name, "Generated");
  assert.equal(state.get("custom-pet-drafts").previous.id, "manual");
});

test("reference pixel limits reject before decoding", async () => {
  const source = (name) => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
  const read = new Function(source("library.js") + source("pet-pack.js") + source("pet-creator.js") +
    "\nreturn readPetReferences;")();
  const header = new Uint8Array(32);
  header.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
  const dims = new DataView(header.buffer);
  dims.setUint32(16, 5000);
  dims.setUint32(20, 5000);
  const file = new File([header], "large.png", { type: "image/png" });
  const view = { createImageBitmap: () => assert.fail("oversize reference reached the decoder") };
  await assert.rejects(read([file], { defaultView: view }), /dimensions/);
});

test("scaled rig placement keeps the full mirrored canvas outside protected controls", () => {
  const placement = fs.readFileSync(path.join(__dirname, "..", "placement.js"), "utf8");
  const { layoutAtScale, safePoint } = new Function("PET_WIDTH", "PET_HEIGHT", placement +
    "\nreturn { layoutAtScale, safePoint };")(120, 100);
  const layout = layoutAtScale({ area: { left: 0, top: 0, right: 400, bottom: 300 } }, 1.5, { rig: {} });
  assert.deepEqual(layout.body, { left: 0, top: 0, right: 180, bottom: 150 });
  const controls = [{ left: 100, top: 0, right: 180, bottom: 300 }];
  const point = safePoint({ x: 55, y: 20 }, layout.bounds, controls, layout.body);
  assert.ok(point.x >= 180);
});

test("held document endpoints follow the live hands while flight uses the contact points", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "handoff.js"), "utf8");
  const { documentFrame, documentMotion } = new Function("clampUnit", "motionEase", source +
    "\nreturn { documentFrame, documentMotion };")((n) => Math.max(0, Math.min(1, n)), (n) => Math.max(0, Math.min(1, n)));
  const pet = {};
  const contact = { x: 20, y: 40 }, catchPoint = { x: 110, y: 45 };
  const live = { sender: { x: 12, y: 33 }, receiver: { x: 105, y: 38 } };
  const { release, flight } = documentMotion(pet);
  const held = documentFrame(pet, 120, contact, catchPoint, 1, false, 1, live);
  assert.deepEqual([held.x, held.y], [12, 33]);
  const caught = documentFrame(pet, release + flight + 80, contact, catchPoint, 1, false, 1, live);
  assert.deepEqual([caught.x, caught.y], [105, 38]);
  const mid = documentFrame(pet, release + flight / 2, contact, catchPoint, 1, false, 1, live);
  assert.equal(mid.x, 65);
  const splitCatch = documentFrame(pet, release + flight * 0.85, contact, catchPoint, 1, true, 1, live);
  assert.deepEqual([splitCatch.x, splitCatch.y], [105, 38]);
});

test("fully faded grips during the held part of a handoff are rejected", () => {
  const rig = sampleRig();
  const grip = rig.clips["handoff-send"].tracks.body;
  grip[0].pose[5] = 0;
  rig.layers.push({ ...rig.layers[0], id: "head" });
  assert.throws(() => validatePetRig(rig, 32, 32), /invisible document grip/);
});

test("non-rendering poses fail even when their source region has visible pixels", () => {
  const rig = sampleRig();
  assert.throws(() => validatePetRig(rig, 32, 32, () => true, () => false), /invisible pose/);
});

test("document grip bounds are relative to a non-centered pivot", () => {
  const rig = sampleRig();
  rig.layers[0].pivot = [0, 0];
  rig.clips["handoff-send"].grip.offset = [-4, 0];
  assert.throws(() => validatePetRig(rig, 32, 32), /document grip/);
  rig.clips["handoff-send"].grip.offset = [18, 0];
  assert.doesNotThrow(() => validatePetRig(rig, 32, 32));
});

test("a generation that finishes without output can be corrected after the file pickup grace period", () => {
  const { petRunFinished } = creatorFunctions({}, ["petRunFinished"]);
  const job = { environmentId: "local", threadId: "chosen", submittedAt: 1000, sentAt: 9000 };
  const thread = { environmentId: "local", threadId: "chosen", lastRunStatus: "completed",
    latestRunStartedAt: new Date(1200).toISOString(), lastRunCompletedAt: new Date(1500).toISOString(), runStatus: "idle" };
  assert.equal(petRunFinished(job, thread, 2000), false);
  assert.equal(petRunFinished(job, { ...thread, runStatus: "queued" }, 10000), false);
  assert.equal(petRunFinished(job, { ...thread, environmentId: "different" }, 10000), false);
  assert.equal(petRunFinished(job, { ...thread, latestRunStartedAt: new Date(900).toISOString() }, 10000), false);
  assert.equal(petRunFinished(job, { ...thread, latestRunStartedAt: null }, 10000), false);
  assert.equal(petRunFinished(job, thread, 10000), true);
});
