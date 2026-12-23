"use strict";

const RIG_CLIPS = ["walk", "sleep", "handoff-send", "handoff-receive"];
const RIG_ID = /^[a-z][a-z0-9-]{0,23}$/;
const RIG_EASE = new Set(["linear", "smooth", "out"]);

function validatePetRig(raw, width, height, hasInk = () => true, hasVisiblePose = () => true) {
  const fail = (detail) => { throw new Error(`Layered motion: ${detail}`); };
  const vector = (data, size) => Array.isArray(data) && data.length === size && data.every(Number.isFinite);
  const region = (data) => vector(data, 4) && data.every(Number.isInteger) &&
    data[0] >= 0 && data[1] >= 0 && data[2] > 0 && data[3] > 0 &&
    data[0] + data[2] <= width && data[1] + data[3] <= height;
  if (raw.version !== 1 || !/^layers\.(png|webp)$/.test(raw.atlas) ||
    !Array.isArray(raw.layers) || raw.layers.length < 1 || raw.layers.length > 12) fail("use version 1 with 1 to 12 layers.");
  const ids = new Set();
  const layers = raw.layers.map((part) => {
    if (!part || typeof part.id !== "string" || !RIG_ID.test(part.id) || ids.has(part.id) ||
      !Array.isArray(part.regions) || !part.regions.length || part.regions.length > 8 || !part.regions.every(region) ||
      !vector(part.pivot, 2) || part.pivot.some((v) => v < 0 || v > 1) ||
      !vector(part.size, 2) || part.size.some((v) => v < 1 || v > 92) ||
      !vector(part.rest, 2)) fail("a layer has an invalid ID, atlas region, pivot, size or position.");
    ids.add(part.id);
    return { id: part.id, regions: part.regions, pivot: part.pivot, size: part.size, rest: part.rest };
  });
  const byId = new Map(layers.map((part) => [part.id, part]));
  function checkFootprint(part, x, y, sx, sy, alpha) {
    if (alpha === 0) return;
    const radius = Math.hypot(part.size[0] * Math.max(part.pivot[0], 1 - part.pivot[0]) * sx,
      part.size[1] * Math.max(part.pivot[1], 1 - part.pivot[1]) * sy);
    if (x - radius < 1 || x + radius > 119 || y - radius < 1 || y + radius > 99) {
      fail(`layer ${part.id} could leave the pet canvas during playback.`);
    }
  }
  for (const part of layers) checkFootprint(part, ...part.rest, 1, 1, 1);
  if (!raw.clips || typeof raw.clips !== "object" || Array.isArray(raw.clips)) fail("add at least one supported clip.");
  const clips = Object.create(null);
  for (const [name, clip] of Object.entries(raw.clips)) {
    if (!RIG_CLIPS.includes(name) || !clip || !Number.isInteger(clip.duration) ||
      clip.duration < 120 || clip.duration > 2400 || !clip.tracks || typeof clip.tracks !== "object" ||
      Array.isArray(clip.tracks)) fail(`clip ${name} uses an unsupported name, duration or tracks.`);
    const tracks = Object.create(null);
    for (const [layerId, keys] of Object.entries(clip.tracks)) {
      const part = byId.get(layerId);
      if (!part || !Array.isArray(keys) || keys.length < 2 || keys.length > 24 ||
        keys[0]?.at !== 0 || keys.at(-1)?.at !== clip.duration) fail(`clip ${name} has incomplete keys for ${layerId}.`);
      tracks[layerId] = keys.map((key, i) => {
        if (!key || !Number.isInteger(key.at) || (i && key.at <= keys[i - 1].at) ||
          !vector(key.pose, 6) || !Number.isInteger(key.region ?? 0) ||
          (key.region ?? 0) < 0 || (key.region ?? 0) >= part.regions.length ||
          !RIG_EASE.has(key.ease ?? "smooth")) fail(`clip ${name} has an invalid key for ${layerId}.`);
        const [x, y, angle, sx, sy, alpha] = key.pose;
        if (Math.abs(angle) > 180 || sx < 0.12 || sx > 1.6 || sy < 0.12 || sy > 1.6 || alpha < 0 || alpha > 1) {
          fail(`clip ${name} has an out-of-range transform for ${layerId}.`);
        }
        checkFootprint(part, x, y, sx, sy, 1);
        return { at: key.at, pose: key.pose, region: key.region ?? 0, ease: key.ease ?? "smooth" };
      });
      if (name === "walk") {
        const first = tracks[layerId][0], last = tracks[layerId].at(-1);
        if (first.region !== last.region || first.pose.some((v, i) => v !== last.pose[i])) {
          fail(`walk must close its loop on layer ${layerId}.`);
        }
      }
    }
    if (!Object.keys(tracks).length) fail(`clip ${name} needs a moving layer.`);
    const grip = clip.grip;
    const gripLayer = byId.get(grip?.layer);
    const handoff = name.startsWith("handoff-");
    if (handoff && (!gripLayer || !vector(grip.offset, 2) || grip.offset.some((n, i) => {
      const min = -gripLayer.pivot[i] * gripLayer.size[i];
      return n < min || n > min + gripLayer.size[i];
    }) ||
      !Number.isInteger(grip.at) || grip.at < 0 || grip.at > clip.duration)) {
      fail(`clip ${name} needs a document grip on a real layer.`);
    }
    const still = clip.still ?? clip.duration;
    if (!Number.isInteger(still) || still < 0 || still > clip.duration) fail(`clip ${name} has an invalid still frame.`);
    const normalized = { duration: clip.duration, still, tracks,
      ...(handoff ? { grip: { layer: grip.layer, offset: grip.offset, at: grip.at } } : {}) };
    validateRigVisibility(name, normalized, layers, hasInk, hasVisiblePose, fail);
    clips[name] = normalized;
  }
  if (!Object.keys(clips).length) fail("add at least one supported clip.");
  const rig = { version: 1, atlas: raw.atlas, layers, clips };
  for (const name of ["handoff-send", "handoff-receive"]) {
    if (!clips[name]) continue;
    const anchor = rigDocumentAnchor({ rig }, name, 1);
    if (anchor.x < 18 || anchor.x > 102 || anchor.y < 18 || anchor.y > 82) fail(`the ${name} document grip must fit inside the pet canvas.`);
  }
  return rig;
}

function validateRigVisibility(name, clip, layers, hasInk, hasVisiblePose, fail) {
  const ages = new Set([0, clip.still, clip.duration]);
  for (const layer of layers) {
    const keys = clip.tracks[layer.id];
    const regions = keys?.map((key) => key.region) ?? [0];
    for (const index of new Set(regions)) {
      if (!hasInk(layer.regions[index])) fail(`clip ${name} uses an empty atlas region on ${layer.id}.`);
    }
    for (const key of keys ?? []) {
      ages.add(key.at);
      if (key.at > 0) ages.add(key.at - 0.001);
    }
  }
  for (let age = 16; age < clip.duration; age += 16) ages.add(age);
  if ([...ages].some((age) => layers.every((layer) => rigLayerPose(layer, clip, age).pose[5] < 0.12) ||
      !hasVisiblePose(layers, clip, age))) {
    fail(`clip ${name} has an invisible pose.`);
  }
  if (clip.grip) {
    const layer = layers.find((part) => part.id === clip.grip.layer);
    const held = (age) => name === "handoff-send" ? age <= clip.grip.at : age >= clip.grip.at;
    ages.add(clip.grip.at);
    if ([...ages].some((age) => (age === clip.still || held(age)) && (rigLayerPose(layer, clip, age).pose[5] < 0.12 ||
        !hasVisiblePose([layer], clip, age)))) fail(`clip ${name} has an invisible document grip.`);
  }
}

function rigLayerPose(layer, clip, age) {
  const keys = clip?.tracks[layer.id];
  if (!keys) return { pose: [...layer.rest, 0, 1, 1, 1], region: 0 };
  let index = 0;
  while (index < keys.length - 1 && age >= keys[index + 1].at) index++;
  const key = keys[index], next = keys[index + 1];
  if (!next) return key;
  const ratio = Math.max(0, (age - key.at) / (next.at - key.at));
  const progress = key.ease === "linear" ? ratio :
    key.ease === "out" ? 1 - (1 - ratio) ** 3 : ratio * ratio * (3 - 2 * ratio);
  return { region: key.region, pose: key.pose.map((n, i) => n + (next.pose[i] - n) * progress) };
}

function rigDocumentAnchor(pet, name, face, age, displayedPose) {
  const clip = pet.rig?.clips[name];
  if (!clip?.grip) return null;
  const part = pet.rig.layers.find((layer) => layer.id === clip.grip.layer);
  const [x, y, turn, sx, sy] = displayedPose ?? rigLayerPose(part, clip, age ?? clip.grip.at).pose;
  const a = turn * Math.PI / 180;
  const [dx, dy] = clip.grip.offset;
  const mirror = face * (pet.manifest?.facing === "left" ? -1 : 1);
  return { x: 60 + mirror * (x + Math.cos(a) * dx * sx - Math.sin(a) * dy * sy - 60),
    y: y + Math.sin(a) * dx * sx + Math.cos(a) * dy * sy };
}

function paintRigLayer(ctx, image, part, region, pose) {
  const [x, y, turn, sx, sy, opacity] = pose;
  const [w, h] = part.size;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn * Math.PI / 180);
  ctx.scale(sx, sy);
  ctx.globalAlpha = opacity;
  ctx.drawImage(image, ...part.regions[region], -part.pivot[0] * w, -part.pivot[1] * h, w, h);
  ctx.restore();
}

function layeredPetPlayer(canvas, pet, fallback, onReady) {
  const view = canvas.ownerDocument.defaultView;
  const image = new view.Image();
  image.onload = onReady ?? null;
  image.src = pet.rigData;
  const ctx = canvas.getContext("2d");
  let action = "idle", started = 0;
  let previous = null;
  let last = null;
  let grip = null;
  return {
    get grip() { return grip; },
    set(next, time) {
      fallback.set(next, time);
      if (action === next) return;
      previous = last;
      action = next;
      started = time;
    },
    frame(time, still, face = 1, distance, away, effect, handoffTime) {
      const clip = pet.rig.clips[action];
      if (!clip || !image.naturalWidth) {
        last = null;
        grip = null;
        fallback.frame(time, still, face, distance, away, effect);
        return;
      }
      const elapsed = Math.max(0, time - started);
      const age = still ? clip.still : Number.isFinite(handoffTime) ? handoffTime :
        action === "walk" ? (Number.isFinite(distance) ? distance * 13 : elapsed) % clip.duration : Math.min(clip.duration, elapsed);
      const flip = face < 0 !== (pet.manifest?.facing === "left");
      ctx.save();
      ctx.setTransform(canvas.width / 120, 0, 0, canvas.height / 100, 0, 0);
      ctx.clearRect(0, 0, 120, 100);
      ctx.imageSmoothingEnabled = pet.manifest?.sampling !== "pixel";
      if (flip) { ctx.translate(120, 0); ctx.scale(-1, 1); }
      canvas.dataset.petArt = pet.id;
      const blend = still || clip.grip ? 1 : Math.min(1, elapsed / 140);
      last = pet.rig.layers.map((part, index) => {
        const key = rigLayerPose(part, clip, age);
        const from = previous?.[index];
        const pose = from && blend < 1 ? key.pose.map((n, i) => from[i] + (n - from[i]) * blend) : key.pose;
        paintRigLayer(ctx, image, part, key.region, pose);
        return pose;
      });
      const gripLayer = clip.grip ? pet.rig.layers.findIndex((part) => part.id === clip.grip.layer) : -1;
      grip = gripLayer >= 0 && last[gripLayer][5] >= 0.12
        ? rigDocumentAnchor(pet, action, face, age, last[gripLayer]) : null;
      ctx.restore();
      if (action === "sleep") paintSleepLetters(ctx, time, still, 1, face);
      if (!still && effect) paintTheatricalAccent(ctx, effect, face);
    },
  };
}

function rigHandoffTime(pet, action, age, contact, duration) {
  const clip = pet.rig?.clips[action];
  if (!clip?.grip) return undefined;
  if (age <= contact) return clip.grip.at * clampUnit(age / contact);
  return clip.grip.at + (clip.duration - clip.grip.at) * clampUnit((age - contact) / (duration - contact));
}

if (typeof module === "object" && module.exports) module.exports = { validatePetRig, rigDocumentAnchor, rigLayerPose };
