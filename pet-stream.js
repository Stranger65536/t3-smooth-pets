"use strict";

const PET_STREAM_MAGIC = "T3PET3\r\n";
const PET_STREAM_HEADER_LIMIT = 16 * 1024;
const PET_STREAM_KEY = /^[a-f0-9-]{36}$/;

async function readPetStream(file) {
  const prefix = await file.slice(0, 12).arrayBuffer();
  if (new TextDecoder().decode(prefix.slice(0, 8)) !== PET_STREAM_MAGIC) return null;
  if (prefix.byteLength < 12) packError("The streamed pet header is incomplete.");
  const length = new DataView(prefix).getUint32(8, true);
  if (!length || length > PET_STREAM_HEADER_LIMIT || 12 + length >= file.size) packError("Invalid streamed pet header size.");
  const header = jsonObject(new Uint8Array(await file.slice(12, 12 + length).arrayBuffer()), "Streamed pet header", PET_STREAM_HEADER_LIMIT);
  if (header.schemaVersion !== 3 || header.format !== "streamed-webm" || typeof header.name !== "string" ||
      !header.name.trim() || header.name.trim().length > 48 || !["left", "right"].includes(header.facing) ||
      !["grounded", "floating"].includes(header.behavior) || !Object.hasOwn(header.clips ?? {}, "idle") ||
      !Object.keys(header.clips).every((name) => Object.hasOwn(NATIVE_PET_MOTION, name))) {
    packError("The streamed pet needs a valid name, facing, behavior, and idle clip.");
  }
  let offset = 12 + length;
  const clips = {};
  for (const [name, bytes] of Object.entries(header.clips)) {
    if (!Number.isSafeInteger(bytes) || bytes < 4 || bytes > file.size - offset) packError(`Invalid size for clip ${name}.`);
    const signature = await file.slice(offset, offset + 4).arrayBuffer();
    if (new DataView(signature).getUint32(0) !== 0x1a45dfa3) packError(`Clip ${name} must be a WebM file.`);
    clips[name] = { offset, bytes };
    offset += bytes;
  }
  if (offset !== file.size) packError("The streamed pet contains extra bytes.");
  const timing = {};
  const inRange = (value, low, high) => Number.isFinite(value) && value >= low && value <= high;
  if (header.walkSpeed !== undefined) {
    if (!inRange(header.walkSpeed, 1, 400)) packError("The streamed pet walk speed must be from 1 to 400.");
    timing.walkSpeed = header.walkSpeed;
  }
  for (const field of ["stills", "loopFrom", "loopTo"]) {
    if (header[field] === undefined) continue;
    const entries = Object.entries(header[field] ?? {});
    if (!entries.every(([name, at]) => Object.hasOwn(clips, name) && inRange(at, 0, 600000))) {
      packError(`The streamed pet has invalid ${field} times.`);
    }
    timing[field] = Object.fromEntries(entries);
  }
  for (const [name, end] of Object.entries(timing.loopTo ?? {})) {
    if (!(end > timing.loopFrom?.[name])) packError(`The streamed pet's loopTo for ${name} must come after its loopFrom.`);
  }
  return { name: header.name.trim(), facing: header.facing, behavior: header.behavior, clips, ...timing };
}

async function petStreamStorage(view, method, key, file) {
  if (!view.indexedDB) packError("This host cannot store streamed pets locally.");
  const db = await new Promise((resolve, reject) => {
    const open = view.indexedDB.open("t3-smooth-pets-streams", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("packs");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("packs", method === "get" ? "readonly" : "readwrite");
      const store = tx.objectStore("packs");
      const request = method === "put" ? store.put(file, key) : store[method](key);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

async function removeUnusedPetStreams(...pets) {
  const keys = new Set(pets.map((pet) => pet?.stream?.key).filter(Boolean));
  if (!keys.size) return;
  const drafts = host.storage.get(CUSTOM_DRAFTS, null);
  const library = host.storage.get("library", []);
  for (const pet of [...library, drafts?.current?.pet, drafts?.previous?.pet]) keys.delete(pet?.stream?.key);
  await Promise.allSettled([...keys].map((key) => petStreamStorage(globalThis, "delete", key)));
}

function petStreamVideo(document, file, clip) {
  const view = document.defaultView;
  const video = document.createElement("video");
  const url = view.URL.createObjectURL(file.slice(clip.offset, clip.offset + clip.bytes, "video/webm"));
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;
  return { video, dispose() {
    video.pause();
    video.removeAttribute("src");
    video.load();
    view.URL.revokeObjectURL(url);
  } };
}

async function importStreamedPet(file, stream, document) {
  const view = document.defaultView;
  const { name, behavior, ...media } = stream;
  for (const [action, clip] of Object.entries(media.clips)) {
    const player = petStreamVideo(document, file, clip);
    try {
      clip.duration = await new Promise((resolve, reject) => {
        const { video } = player;
        const finish = () => {
          view.clearTimeout(timer);
          if (video.readyState >= 2 && Number.isFinite(video.duration) && video.duration > 0 &&
              video.videoWidth > 0 && video.videoHeight > 0 && video.videoWidth <= 3840 && video.videoHeight <= 2160) {
            resolve(Math.ceil(video.duration * 1000));
          } else reject(new Error(`Couldn’t decode ${action}. Use a WebM video up to 3840 × 2160.`));
        };
        const timer = view.setTimeout(finish, 15000);
        video.onloadeddata = video.onerror = finish;
        if (video.readyState >= 2 || video.error) finish();
      });
    } finally { player.dispose(); }
  }
  const key = view.crypto.randomUUID();
  try { await petStreamStorage(view, "put", key, file); }
  catch { packError("Couldn’t save the streamed pet. Check available storage and the host’s local storage settings."); }
  return { pet: { name, stream: { ...media, key }, form: behavior === "floating" ? "hover" : "animal" }, warning: "" };
}

const PET_STREAM_BLEND = 120;
const PET_STREAM_URGENT = new Set(["wait", "error"]);

// Which clip should be on screen, given the requested action and the clip now showing.
function streamClipFor(clips, requested, shown, ended = false) {
  const has = (name) => Object.hasOwn(clips, name);
  const wanted = has(requested) ? requested : "idle";
  // Walking moves the pet across the window, so it can't wait for an exit clip.
  // A handoff is timed to the moving page, so it can't wait either.
  const urgent = PET_STREAM_URGENT.has(requested) || requested === "walk" || requested.startsWith("handoff-");
  if (!urgent) {
    if (shown === "sleep" && requested !== "sleep" && has("wake")) return "wake";
    if (shown === "error" && requested !== "error" && has("recover")) return "recover";
    if ((shown === "wake" || shown === "recover") && !ended && requested !== "sleep") return shown;
  }
  if (requested !== "idle" || !shown || ended) return wanted;
  if (shown === "idle-alt") return shown;
  return NATIVE_PET_LOOPS.has(shown) || shown === "sleep" || shown === "error" ? wanted : shown;
}

function streamedPetPlayer(canvas, pet, fallback, redraw) {
  const document = canvas.ownerDocument;
  const ctx = canvas.getContext("2d");
  const { clips, facing, key, stills = {}, loopFrom = {}, loopTo = {} } = pet.stream;
  const file = petStreamStorage(document.defaultView, "get", key).catch(() => null);
  let action = "idle", shown, pending, blend, disposed, painted, greetings = 0, idles = 0, queued;
  function load(name) {
    const next = { name, player: null, failed: false };
    file.then((blob) => {
      if (disposed || (pending !== next && shown !== next)) return;
      if (!blob) { next.failed = true; redraw?.(); return; }
      try {
        next.player = petStreamVideo(document, blob, clips[name]);
        const { video } = next.player;
        // Idle plays once at a time so the variation can be mixed in.
        video.loop = NATIVE_PET_LOOPS.has(name) && name !== "idle" && name !== "idle-alt" && !Number.isFinite(loopFrom[name]);
        if (name.startsWith("handoff-")) video.playbackRate = Math.max(1, clips[name].duration / HANDOFF_TIME);
        video.onloadeddata = video.onseeked = video.onended = redraw;
        video.onerror = () => { next.failed = true; redraw?.(); };
      } catch { next.failed = true; redraw?.(); }
    });
    return next;
  }
  function fade(time) {
    blend = { at: time, image: Object.assign(document.createElement("canvas"), { width: canvas.width, height: canvas.height }) };
    blend.image.getContext("2d").drawImage(canvas, 0, 0);
  }
  function swap(time, still) {
    if (shown?.player && !still) fade(time);
    else blend = null;
    shown?.player?.dispose();
    shown = pending;
    pending = null;
  }
  function pause() { shown?.player?.video.pause(); }
  function play(video) {
    video.play().catch((error) => {
      if (shown?.player?.video !== video || error.name === "AbortError") return;
      shown.failed = true;
      redraw?.();
    });
  }
  function choose(time, still) {
    let wanted = Object.hasOwn(clips, action) ? action : "idle";
    if (wanted === "greet" && greetings % 2 === 0 && clips["greet-alt"]) wanted = "greet-alt";
    if (still) return wanted;
    // Rewinding idle clears `ended`, so remember a variation that is still loading.
    if (action === "idle" && (shown?.name === "idle" || shown?.name === "idle-alt") &&
        (pending?.name === "idle" || pending?.name === "idle-alt")) return pending.name;
    const video = shown?.player?.video;
    // A greeting already chosen counts as the requested action.
    const current = action === "greet" && shown?.name === "greet-alt" ? "greet" : shown?.name;
    // A clip with a repeating middle plays its ending before whatever comes next,
    // unless that can't wait.
    const urgent = PET_STREAM_URGENT.has(action) || action === "walk" || action.startsWith("handoff-");
    // From sleep or an error, wake up first and then wave.
    const exit = { sleep: "wake", wake: "wake", error: "recover", recover: "recover" }[shown?.name];
    if (action === "greet" && clips[exit] && !(shown.name === exit && video?.ended)) {
      queued = { action, name: wanted, from: exit === "recover" ? "error" : "sleep", via: exit };
    }
    // A "Say hi" wave outlasts its short click, then she returns to what she was doing.
    if (urgent && action !== shown?.name && action !== queued?.from) queued = null;
    else if (video && Number.isFinite(loopTo[shown.name])) {
      if (action !== shown.name) {
        if (action !== "idle") queued = { action, name: wanted, from: shown.name };
        if (!video.ended) {
          if (!shown.leaving && video.currentTime < loopTo[shown.name] / 1000) {
            fade(time);
            video.currentTime = loopTo[shown.name] / 1000;
          }
          shown.leaving = true;
          return shown.name;
        }
      } else if (shown.leaving && queued?.action === "greet") {
        if (!video.ended) return shown.name;
      } else if (shown.leaving) {
        queued = null;
        // The ending mirrors the setup, so starting over joins without a jump.
        if (video.ended) { shown.leaving = false; video.currentTime = 0; }
        return shown.name;
      }
    }
    if (queued) {
      const waving = queued.action === "greet";
      if (queued.via) {
        if (shown?.name !== queued.via || !video?.ended) return queued.via;
        queued.via = null;
      }
      if (shown?.name === queued.name) {
        if (waving && !video?.ended) return shown.name;
        queued = null;
      } else if (!waving && action !== "idle" && action !== queued.action) queued = null;
      else return queued.name;
    }
    const picked = streamClipFor(clips, action, current, video?.ended);
    if (picked === "greet" && action === "greet") return wanted;
    if (picked === "idle" && video?.ended && (shown.name === "idle" || shown.name === "idle-alt")) {
      video.currentTime = 0;
      idles = shown.name === "idle" ? idles + 1 : 0;
      return idles >= 2 && clips["idle-alt"] ? "idle-alt" : "idle";
    }
    return picked;
  }
  function frame(time, still, face = 1) {
    if (disposed) return;
    const name = choose(time, still);
    if (shown?.name === name) {
      pending?.player?.dispose();
      pending = null;
    } else if (pending?.name !== name) {
      pending?.player?.dispose();
      pending = load(name);
    }
    if (pending && (!shown?.player || pending.failed || pending.player?.video.readyState >= 2)) swap(time, still);
    const video = shown?.player?.video;
    if (!video || shown.failed || video.readyState < 2) {
      // Once a clip has been drawn, keep that picture while the next one decodes or seeks.
      if (!painted || shown.failed) fallback.frame(time, still, face);
      return;
    }
    if (still) {
      pause();
      const length = clips[shown.name].duration;
      const rest = (stills[shown.name] ?? (NATIVE_PET_LOOPS.has(shown.name) ? 0 :
        shown.name === "sleep" || shown.name === "error" ? length : length / 2)) / 1000;
      if (Math.abs(video.currentTime - rest) > 0.02 && !video.seeking) video.currentTime = rest;
    } else if (!pending) {
      if (action === shown.name && !shown.leaving && Number.isFinite(loopFrom[action]) && video.currentTime >= loopTo[action] / 1000) {
        video.currentTime = loopFrom[action] / 1000;
      }
      if (video.ended && !shown.leaving && Number.isFinite(loopFrom[shown.name])) {
        video.currentTime = loopFrom[shown.name] / 1000;
        play(video);
      } else if (video.paused && !video.ended) play(video);
    }
    const w = canvas.width, h = canvas.height;
    const scale = Math.min(w / video.videoWidth, h / video.videoHeight);
    const width = video.videoWidth * scale, height = video.videoHeight * scale;
    const mix = blend && !still ? Math.min(1, Math.max(0, (time - blend.at) / PET_STREAM_BLEND)) : 1;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (mix < 1) {
      ctx.globalAlpha = 1 - mix;
      ctx.drawImage(blend.image, 0, 0);
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = mix;
    } else blend = null;
    if ((face < 0) !== (facing === "left")) { ctx.translate(w, 0); ctx.scale(-1, 1); }
    ctx.drawImage(video, (w - width) / 2, h - height, width, height);
    ctx.restore();
    painted = true;
    canvas.dataset.petArt = pet.id;
  }
  document.addEventListener("visibilitychange", pause);
  return { frame, pause, greetMs() {
    return clips[greetings % 2 === 1 && clips["greet-alt"] ? "greet-alt" : "greet"]?.duration;
  }, set(next, time) {
    const waving = next === "greet" && shown?.name.startsWith("greet") && !shown.player?.video.ended;
    if (action !== next && !waving) {
      if (next === "greet") greetings++;
      if (shown?.name === next && shown.player && !NATIVE_PET_LOOPS.has(next)) shown.player.video.currentTime = 0;
    }
    action = next;
    fallback.set(next, time);
  }, dispose() {
    disposed = true;
    document.removeEventListener("visibilitychange", pause);
    shown?.player?.dispose();
    pending?.player?.dispose();
  } };
}
