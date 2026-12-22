"use strict";

const LEGACY_ROWS = { idle: [0, 6], walk: [1, 8], greet: [3, 4], "high-five": [4, 5], error: [5, 8], wait: [6, 6], work: [7, 6] };
const LEGACY_TIMING = {
  idle: [280, 110, 110, 140, 140, 320], walk: [120, 120, 120, 120, 120, 120, 120, 220],
  greet: [140, 140, 140, 280], "high-five": [140, 140, 140, 140, 280],
  error: [140, 140, 140, 140, 140, 140, 140, 240], wait: [150, 150, 150, 150, 150, 260],
  work: [120, 120, 120, 120, 120, 220],
};
const LEGACY_LIMIT = 2 * 1024 * 1024;
const SHEET_WIDTH = 1536;
const SHEET_HEIGHT = 2288;

function sheetSize(bytes) {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (offset) => String.fromCharCode(...bytes.subarray(offset, offset + 4));
  if (bytes.length >= 24 && data.getUint32(0) === 0x89504e47 && tag(12) === "IHDR") {
    return [data.getUint32(16), data.getUint32(20)];
  }
  if (bytes.length < 25 || tag(0) !== "RIFF" || tag(8) !== "WEBP") return [];
  const format = tag(12);
  if (format === "VP8L" && bytes[20] === 0x2f) {
    const bits = data.getUint32(21, true);
    return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
  }
  if (bytes.length < 30) return [];
  if (format === "VP8X") {
    const size = (offset) => 1 + bytes[offset] + (bytes[offset + 1] << 8) + (bytes[offset + 2] << 16);
    return [size(24), size(27)];
  }
  if (format === "VP8 " && bytes[23] === 0x9d && bytes[24] === 1 && bytes[25] === 0x2a) {
    return [data.getUint16(26, true) & 0x3fff, data.getUint16(28, true) & 0x3fff];
  }
  return [];
}

async function importSheet(file, document) {
  if (!file || file.size > LEGACY_LIMIT || !["image/png", "image/webp"].includes(file.type)) {
    throw new Error("Choose a PNG or WebP under 2 MiB.");
  }
  const [width, height] = sheetSize(new Uint8Array(await file.slice(0, 32).arrayBuffer()));
  if (width !== SHEET_WIDTH || height !== SHEET_HEIGHT) {
    throw new Error("Choose a 1536 × 2288 sprite sheet with 8 columns and 11 rows.");
  }
  const data = await new Promise((resolve, reject) => {
    const reader = new document.defaultView.FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Couldn’t read the image."));
    reader.readAsDataURL(file);
  });
  const image = new document.defaultView.Image();
  image.src = data;
  await image.decode();
  if (image.naturalWidth !== SHEET_WIDTH || image.naturalHeight !== SHEET_HEIGHT) {
    throw new Error("Choose a 1536 × 2288 sprite sheet with 8 columns and 11 rows.");
  }
  return { id: `sheet-${document.defaultView.crypto.randomUUID()}`, name: file.name.replace(/\.[^.]+$/, "").slice(0, 48) || "Imported pet", data };
}

if (typeof module === "object" && module.exports) module.exports = { sheetSize };

function spritePlayer(canvas, pet, fallback, onReady) {
  const document = canvas.ownerDocument;
  const image = new document.defaultView.Image();
  const ctx = canvas.getContext("2d");
  const snapshot = document.createElement("canvas");
  snapshot.width = canvas.width;
  snapshot.height = canvas.height;
  const snapshotContext = snapshot.getContext("2d");
  let action = "idle";
  let started = 0;
  let painted = false;
  let transition = false;
  let visible = POSE;
  let from = POSE;
  const legacy = pet.legacy || !pet.path;
  const sheet = pet.path ? host.files.url(pet.path) : pet.data;
  delete canvas.dataset.petArt;
  image.onload = onReady ?? null;
  if (/^data:image\/(png|webp|svg\+xml);base64,/.test(sheet ?? "")) image.src = sheet;

  function timedIndex(holds, elapsed, loop) {
    const duration = holds.reduce((a, b) => a + b, 0);
    let remaining = loop ? elapsed % duration : Math.min(elapsed, duration - 1);
    let index = 0;
    while (index < holds.length - 1 && remaining >= holds[index]) remaining -= holds[index++];
    return index + (index === holds.length - 1 && !loop ? 0 : remaining / holds[index]);
  }

  function frames(time, still) {
    const elapsed = Math.max(0, time - started);
    const frozen = still || action === "sleep";
    if (legacy) {
      const clip = action === "hop" ? "high-five" : action;
      const [row, count] = LEGACY_ROWS[clip] ?? LEGACY_ROWS.idle;
      const index = frozen ? 0 : timedIndex(LEGACY_TIMING[clip] ?? LEGACY_TIMING.idle, elapsed, action !== "greet" && clip !== "high-five");
      return { row, count, index, columns: 8,
        w: image.naturalWidth / 8, h: image.naturalHeight / 11 };
    }
    const holds = pet.durations;
    if (holds) {
      return { row: 0, count: holds.length, index: frozen ? 0 : timedIndex(holds, elapsed, true), columns: pet.columns, w: pet.cell, h: pet.cell };
    }
    return { row: 0, count: 1, index: 0, columns: 1, w: image.naturalWidth, h: image.naturalHeight };
  }

  function paintFrame(frame, index, alpha, pose, composite) {
    const cell = index % frame.count;
    const w = frame.w;
    const height = frame.h;
    const factor = Math.min(82 / w, 84 / height);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.globalCompositeOperation = composite;
    ctx.imageSmoothingEnabled = !legacy;
    ctx.translate(60 + pose.lean * 0.7, 89 + pose.lift + pose.stretch * 1.8);
    ctx.rotate((pose.tail + pose.stride * 0.13 + pose.paw * 0.14) * 0.25);
    ctx.scale(1 + pose.stretch * 0.14, 1 - pose.stretch * 0.31);
    ctx.drawImage(image, cell % frame.columns * w, (frame.row + Math.floor(cell / frame.columns)) * height,
      w, height, -w * factor / 2, -height * factor, w * factor, height * factor);
    ctx.restore();
  }

  return {
    set(next, time) {
      fallback.set(next, time);
      if (next === action) return;
      transition = painted;
      if (transition) {
        snapshotContext.clearRect(0, 0, snapshot.width, snapshot.height);
        snapshotContext.drawImage(canvas, 0, 0);
      }
      from = visible;
      action = next;
      started = time;
    },
    frame(time, still) {
      if (!image.complete) return;
      if (!image.naturalWidth || (legacy && (image.naturalWidth % 8 || image.naturalHeight % 11))) {
        fallback.frame(time, still);
        return;
      }
      if (!painted) canvas.dataset.petArt = pet.id;
      const elapsed = Math.max(0, time - started);
      const target = rigPose(action, still ? 0 : elapsed);
      const mix = still ? 1 : easeOut(elapsed / 170);
      visible = Object.fromEntries(poseKeys.map((key) => [key, from[key] + (target[key] - from[key]) * mix]));
      const frame = frames(time, still);
      const first = Math.floor(frame.index);
      const nextWeight = frame.count > 1 ? clampUnit((frame.index - first - 0.52) / 0.48) : 0;
      const weight = transition ? mix : 1;
      ctx.clearRect(0, 0, PET_WIDTH, PET_HEIGHT);
      if (weight < 1) {
        ctx.globalAlpha = 1 - weight;
        ctx.drawImage(snapshot, 0, 0, PET_WIDTH, PET_HEIGHT);
        ctx.globalAlpha = 1;
      }
      paintFrame(frame, first, weight * (1 - nextWeight), visible, weight < 1 ? "lighter" : "source-over");
      if (nextWeight) paintFrame(frame, first + 1, weight * nextWeight, visible, "lighter");
      if (weight === 1) transition = false;
      painted = true;
    },
  };
}

function resolvePet(pets, assignments, key, driver = key, model = "") {
  const choices = [assignments[key], assignments[driver]];
  for (const choice of choices) {
    if (choice === "none") return null;
    const pet = pets.find((candidate) => candidate.id === choice);
    if (pet) return pet;
  }
  if (key !== "default") {
    const alias = Object.keys(HARNESS_MASCOTS).sort((a, b) => b.length - a.length)
      .find((id) => new RegExp("(?:^|[/_-])" + id + "(?:$|[/_-])", "i").test(model));
    const automatic = pets.find((pet) => pet.id === (HARNESS_MASCOTS[driver] ?? HARNESS_MASCOTS[alias]));
    if (automatic) return automatic;
  }
  if (assignments.default === "none") return null;
  return pets.find((pet) => pet.id === assignments.default) ?? pets.find((pet) => pet.id === "desk-dafeiyu") ?? COMPANIONS[0];
}

