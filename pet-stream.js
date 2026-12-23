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
  return { name: header.name.trim(), facing: header.facing, behavior: header.behavior, clips };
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

function streamedPetPlayer(canvas, pet, fallback, redraw) {
  const document = canvas.ownerDocument;
  const ctx = canvas.getContext("2d");
  const { clips, facing, key } = pet.stream;
  const file = petStreamStorage(document.defaultView, "get", key).catch(() => null);
  let action = "idle", selected, player, disposed, failed;
  function pause() { player?.video.pause(); }
  function frame(time, still, face = 1) {
    if (disposed) return;
    const name = Object.hasOwn(clips, action) ? action : "idle";
    if (selected !== name) {
      player?.dispose();
      player = null;
      failed = false;
      selected = name;
      file.then((blob) => {
        if (disposed || selected !== name || player) return;
        if (!blob) { failed = true; redraw?.(); return; }
        try {
          player = petStreamVideo(document, blob, clips[name]);
          player.video.loop = NATIVE_PET_LOOPS.has(name);
          player.video.onloadeddata = player.video.onseeked = redraw;
          player.video.onerror = () => { failed = true; redraw?.(); };
        } catch { failed = true; redraw?.(); }
      });
    }
    const video = player?.video;
    if (failed || !video || video.readyState < 2) {
      fallback.frame(time, still, face);
      return;
    }
    if (still) {
      pause();
      if (video.currentTime && !video.seeking) video.currentTime = 0;
    } else if (video.paused && !video.ended) {
      video.play().catch((error) => {
        if (player?.video !== video || error.name === "AbortError") return;
        failed = true;
        redraw?.();
      });
    }
    const w = canvas.width, h = canvas.height;
    const scale = Math.min(w / video.videoWidth, h / video.videoHeight);
    const width = video.videoWidth * scale, height = video.videoHeight * scale;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if ((face < 0) !== (facing === "left")) { ctx.translate(w, 0); ctx.scale(-1, 1); }
    ctx.drawImage(video, (w - width) / 2, h - height, width, height);
    ctx.restore();
    canvas.dataset.petArt = pet.id;
  }
  document.addEventListener("visibilitychange", pause);
  return { frame, pause, set(next, time) {
    if (action !== next && Object.hasOwn(clips, next) && selected === next && player) player.video.currentTime = 0;
    action = next;
    fallback.set(next, time);
  }, dispose() {
    disposed = true;
    document.removeEventListener("visibilitychange", pause);
    player?.dispose();
  } };
}
