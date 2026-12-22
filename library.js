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

function spritePlayer(canvas, pet, fallback, onReady, fixtureImage) {
  if (pet.id === "archive-cursor") return calicoPlayer(canvas, pet);
  if (Object.hasOwn(CUTOUT_CREATURES, pet.id)) return creaturePlayer(canvas, pet);
  const document = canvas.ownerDocument;
  const image = fixtureImage ?? new document.defaultView.Image();
  const ctx = canvas.getContext("2d");
  const cel = document.createElement("canvas");
  cel.width = canvas.width;
  cel.height = canvas.height;
  const celContext = cel.getContext("2d");
  const drawScale = cel.width / PET_WIDTH;
  let action = "idle";
  let started = 0;
  let painted = false;
  let visible = POSE;
  let from = POSE;
  let heading = 1;
  let rear = 0;
  let lastTime = 0;
  const profile = motionProfile(pet);
  const physics = MASCOT_PHYSICS[pet.id];
  const act = typeof makeActing === "function" ? makeActing(pet.id, profile) : () => ({ gaze: 0, lift: 0, lean: 0, stretch: 0, drag: 0 });
  const directional = HERO_DIRECTIONS[pet.id];
  const expressions = HERO_ACTING[pet.id];
  const legacy = pet.legacy || !pet.path;
  const form = pet.form ?? "animal";
  const mirror = form !== "emblem" && pet.mirror !== false;
  const dark = /(?:archive-(?:kiro|windsurf|goose|copilot|whale)|icons-(?:pi|cursor|opencode)|null-signal)/.test(pet.id);
  delete canvas.dataset.petArt;
  if (!fixtureImage) {
    const sheet = pet.path ? host.files.url(pet.path) : pet.data;
    image.onload = onReady ?? null;
    if (/^data:image\/(png|webp|svg\+xml);base64,/.test(sheet ?? "")) image.src = sheet;
  }

  function timedIndex(holds, elapsed, loop) {
    const duration = holds.reduce((a, b) => a + b, 0);
    let remaining = loop ? elapsed % duration : Math.min(elapsed, duration - 1);
    let index = 0;
    while (index < holds.length - 1 && remaining >= holds[index]) remaining -= holds[index++];
    return index + (index === holds.length - 1 && !loop ? 0 : remaining / holds[index]);
  }

  function frames(time, still, traveling) {
    const elapsed = Math.max(0, time - started);
    const frozen = still || action === "sleep";
    if (legacy) {
      const size = { columns: 8, w: image.naturalWidth / 8, h: image.naturalHeight / 11 };
      const special = { "card-ready": [7, 0], "card-catch": [4, 1], "card-offer": [3, 2],
        "crumb-look": [9, 0], "crumb-sniff": [8, 1], "crumb-hop": [4, 2] }[action];
      if (special) return { ...size, angles: [special], index: 0, count: 1 };
      if (pet.id === "desk-codex" && action === "work") {
        const display = still ? 0 : [0, 2, 3, 5][Math.floor(elapsed / 260) % 4];
        return { ...size, row: 7, index: 0, count: 1, display };
      }
      if (directional && action === "sleep") {
        return { ...size, angles: [directional.rest], index: 0, count: 1 };
      }
      if (directional && !still && rear > 0.02 && ["walk", "turn", "arrive", "retreat", "idle"].includes(action)) {
        const angles = [...directional.turn, ...HERO_REAR_CELS];
        // Walk through the recorded profiles before the rear paintings.
        // Near-horizontal travel stays in the front half of the turntable.
        const index = (directional.turn.length - 1) * (0.55 + Math.abs(heading) * 0.45);
        return { ...size, angles, index: index + (angles.length - 1 - index) * rear, count: angles.length };
      }
      if (directional && !still && Math.abs(heading) < 0.96 && ["walk", "idle", "turn", "retreat"].includes(action)) {
        return { ...size, angles: directional.turn, index: Math.abs(heading) * (directional.turn.length - 1),
          count: directional.turn.length };
      }
      const clip = { hop: "high-five", arrive: "walk", present: "greet", celebrate: "high-five", recover: "error", retreat: "walk" }[action] ?? action;
      const [row, count] = LEGACY_ROWS[clip] ?? LEGACY_ROWS.idle;
      const index = frozen ? 0 : timedIndex(LEGACY_TIMING[clip] ?? LEGACY_TIMING.idle,
        clip === "walk" && Number.isFinite(traveling) ? traveling * 12 : elapsed * profile.pace, clip !== "greet" && clip !== "high-five");
      return { ...size, row, count, index };
    }
    const holds = pet.durations;
    if (holds) {
      return { row: 0, count: holds.length, index: frozen ? 0 : timedIndex(holds, elapsed, true), columns: pet.columns, w: pet.cell, h: pet.cell };
    }
    return { row: 0, count: 1, index: 0, columns: 1, w: image.naturalWidth, h: image.naturalHeight };
  }

  function paintFrame(frame, index, pose, accent, feet) {
    const cell = index % frame.count;
    const w = frame.w;
    const height = frame.h;
    // Tall archive cels have little headroom. A brief in-depth retreat at the
    // apex preserves the full silhouette within the fixed overlay footprint.
    const headroom = legacy ? 84 : Math.min(84, 85 + Math.min(0, pose.lift) * 1.1);
    const factor = Math.min(82 / w, headroom / height);
    celContext.setTransform(drawScale, 0, 0, drawScale, 0, 0);
    celContext.clearRect(0, 0, PET_WIDTH, PET_HEIGHT);
    celContext.save();
    celContext.imageSmoothingEnabled = !legacy || Boolean(directional);
    celContext.translate(60 + pose.lean * 0.7, 89 + pose.lift + pose.stretch * 1.8);
    celContext.rotate((pose.tail + pose.stride * 0.13 + pose.paw * 0.14) * profile.bank);
    const side = mirror && heading < 0 ? -1 : 1;
    const perspective = 1 - (1 - Math.abs(heading)) * 0.27 * profile.depth;
    const squash = form === "emblem" ? 0.12 : 0.31;
    celContext.scale(side * perspective * (1 + pose.stretch * 0.14), 1 - pose.stretch * squash);
    const shear = (1 - Math.abs(heading)) * (heading < 0 ? -1 : 1) * profile.depth * 0.065;
    celContext.transform(1, 0, shear, 1, 0, 0);
    const [row, column] = frame.angles?.[cell] ?? [frame.row + Math.floor(cell / frame.columns), cell % frame.columns];
    const sx = column * w;
    const sy = row * height;
    // Contiguous mesh strips keep the artist's silhouette. The upper strips
    // follow gaze and the trailing strips follow the secondary body motion.
    if (form === "emblem") {
      celContext.drawImage(image, sx, sy, w, height, -w * factor / 2, -height * factor, w * factor, height * factor);
    } else for (let band = 0; band < 8; band++) {
      const low = Math.round(height * band / 8);
      const high = Math.round(height * (band + 1) / 8);
      const at = (band + 0.5) / 8;
      const tail = directional ? Math.max(0, 1 - Math.abs(at - directional.bias) * 3) : Math.sin(Math.PI * at);
      const bend = (accent.gaze * 2.5 + accent.drag + pose.lean * profile.body) * (1 - at) ** 2 +
        pose.tail * profile.drag * tail * 1.4;
      const y = (low - height) * factor;
      // Neighboring mesh rows share a raster pixel. Blend the finished cel
      // once so fractional transforms don't expose or brighten the joins.
      const span = high - low + (band === 7 ? 0 : Math.ceil(0.85 / factor));
      if (band >= 6 && feet) {
        const half = Math.floor(w / 2);
        const flex = band === 7 ? 1 : 0.42;
        celContext.drawImage(image, sx, sy + low, half, span,
          -w * factor / 2 + bend + feet[0].x * flex, y - feet[0].lift * flex, half * factor, span * factor);
        celContext.drawImage(image, sx + half, sy + low, w - half, span,
          (half - w / 2) * factor + bend + feet[1].x * flex, y - feet[1].lift * flex, (w - half) * factor, span * factor);
      } else {
        celContext.drawImage(image, sx, sy + low, w, span,
          -w * factor / 2 + bend, y, w * factor, span * factor);
      }
      if (frame.display) {
        // The work cels share a visor position, but some move the entire
        // chassis. Replace only the opaque terminal interior, not the hands.
        const top = Math.max(low, Math.round(height * 0.43));
        const bottom = Math.min(low + span, Math.round(height * 0.61));
        const left = Math.round(w * 0.31);
        const width = Math.round(w * 0.23);
        if (bottom > top) {
          celContext.drawImage(image, frame.display * w + left, sy + top, width, bottom - top,
            (left - w / 2) * factor + bend, (top - height) * factor, width * factor, (bottom - top) * factor);
        }
      }
    }
    celContext.restore();
    ctx.save();
    if (dark) {
      ctx.shadowColor = "#eef3ff95";
      ctx.shadowBlur = 5;
    }
    if (pose.recline > 0) {
      sleepTransform(ctx, pose, heading < 0 ? -1 : 1, form === "crab", physics);
      ctx.drawImage(cel, 0, 0, PET_WIDTH, PET_HEIGHT);
    } else {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(cel, 0, 0);
    }
    ctx.restore();
  }

  return {
    set(next, time) {
      fallback.set(next, time);
      if (next === action) return;
      from = visible;
      action = next;
      started = time;
    },
    frame(time, still, facing = 1, distance, away = 0, effect) {
      if (!image.complete) return;
      if (!image.naturalWidth || (legacy && (image.naturalWidth % 8 || image.naturalHeight % 11))) {
        fallback.frame(time, still);
        return;
      }
      if (!painted) canvas.dataset.petArt = pet.id;
      const elapsed = Math.max(0, time - started);
      const dt = Math.max(0, Math.min(40, time - lastTime));
      lastTime = time;
      heading = still ? facing : heading + (facing - heading) * (1 - Math.exp(-dt / 55));
      rear = still ? 0 : rear + (away - rear) * (1 - Math.exp(-dt / 86));
      const accent = act(action, time, still);
      const traveling = ["walk", "arrive", "retreat"].includes(action);
      const gait = traveling && Number.isFinite(distance) ? distance * 13 * profile.pace : elapsed;
      const target = rigPose(action, still ? 0 : action === "walk" ? gait : elapsed);
      if (pet.id === "desk-codex" && action === "work") {
        target.paw = 0.23;
        target.tail = 0.06 + (still ? 0 : 0.06 * Math.sin(elapsed / 330));
      }
      if (physics && !still && (action === "walk" || action === "retreat")) {
        Object.assign(target, mascotStride(physics, distance ?? elapsed / 20));
      } else if (traveling) {
        target.lift *= profile.bounce;
        if (profile.foot < 0.2) {
          target.stride = 0;
          target.lift -= still ? 0 : 2 + 1.5 * Math.sin(gait / 140);
        }
      }
      target.lift += accent.lift;
      target.lean += accent.lean;
      target.stretch += accent.stretch;
      const mix = still ? 1 : easeOut(elapsed / (action === "sleep" || from.recline ? 540 : profile.settle));
      visible = Object.fromEntries(poseKeys.map((key) => [key, from[key] + (target[key] - from[key]) * mix]));
      const frame = frames(time, still, traveling ? distance : undefined);
      const feet = traveling && !legacy && !still && profile.foot >= 0.4 && Math.abs(heading) > 0.9
        ? feetAt(Number.isFinite(distance) ? distance : elapsed / 20, profile.pace) : null;
      const index = frame.angles ? Math.round(frame.index) : Math.floor(frame.index);
      const expression = !frame.angles && expressions?.[action]?.[accent.beat];
      ctx.clearRect(0, 0, PET_WIDTH, PET_HEIGHT);
      const shadow = Math.max(0.38, 1 + visible.lift * 0.045);
      ctx.globalAlpha = shadow;
      ellipse(ctx, 60, 90, 15 + shadow * 6, 2.2 + shadow * 0.6, "#171a3235");
      ctx.globalAlpha = 1;
      if (expression && accent.amount >= 0.56) paintFrame({ ...frame, angles: [expression] }, 0, visible, accent, feet);
      else paintFrame(frame, index, visible, accent, feet);
      paintSleepLetters(ctx, time, still, visible.recline, heading < 0 ? -1 : 1);
      if (!still && effect) paintTheatricalAccent(ctx, effect, heading < 0 ? -1 : 1);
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

