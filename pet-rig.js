"use strict";

const RIG_CLIPS = ["walk", "sleep", "handoff-send", "handoff-receive"];
const NATIVE_PET_MOTION = {
  idle: "Relaxed breathing, blink and weight shift.",
  "idle-alt": "A signature idle action with a distinct silhouette.",
  walk: "Continuous grounded gait or character-specific glide with follow-through.",
  turn: "Look ahead and lead the turn with the head or body.",
  greet: "An unmistakable character-specific hello.",
  "greet-alt": "A second distinct hello with different lead parts or gesture.",
  work: "Focused activity with a repeating physical action.",
  wait: "An alert pause, with quiet movement in eyes or other expressive parts.",
  present: "Ready stance with a small preparation gesture.",
  error: "A readable reaction to an agent error.",
  recover: "Recoil and visibly regain balance.",
  sleep: "Settle physically into a reclined, curled, or powered-down silhouette; hold the final pose.",
  wake: "Unfold or stretch from the sleeping silhouette back to ready.",
  hop: "Anticipation, push-off, suspension and cushioned landing.",
  arrive: "A recognizable entrance with a planted or settled ending.",
  retreat: "A character-specific exit action.",
  celebrate: "A success reaction with a clear peak and recovery.",
  bow: "A friendly acknowledgment with a return to neutral.",
  "high-five": "An outward contact gesture and recovery.",
  "handoff-send": "Wind up, offer the document and follow through.",
  "handoff-receive": "Anticipate, catch the document and bring it in.",
};
const NATIVE_PET_LOOPS = new Set(["idle", "idle-alt", "walk", "work", "wait"]);
const RIG_ID = /^[a-z][a-z0-9-]{0,23}$/;
const RIG_EASE = new Set(["linear", "smooth", "out"]);

function validatePetRig(raw, width, height, hasInk = () => true, hasVisiblePose = () => true) {
  const fail = (detail) => { throw new Error(`Layered motion: ${detail}`); };
  const vector = (data, size) => Array.isArray(data) && data.length === size && data.every(Number.isFinite);
  const region = (data) => vector(data, 4) && data.every(Number.isInteger) &&
    data[0] >= 0 && data[1] >= 0 && data[2] > 0 && data[3] > 0 &&
    data[0] + data[2] <= width && data[1] + data[3] <= height;
  const native = raw.version === 2;
  const knownFields = (object, fields) => Object.keys(object).every((field) => fields.includes(field));
  if ((!native && raw.version !== 1) || !/^layers\.(png|webp)$/.test(raw.atlas) ||
    !Array.isArray(raw.layers) || raw.layers.length < (native ? 3 : 1) || raw.layers.length > 12) {
    fail("use 1 to 12 layers for version 1, or 3 to 12 articulated layers for version 2.");
  }
  if (native && !knownFields(raw, ["version", "atlas", "layers", "clips"])) fail("the rig contains an unknown field.");
  const ids = new Set();
  const layers = raw.layers.map((part) => {
    if (!part || typeof part.id !== "string" || !RIG_ID.test(part.id) || ids.has(part.id) ||
      !Array.isArray(part.regions) || !part.regions.length || (!native && part.regions.length > 8) || !part.regions.every(region) ||
      !vector(part.pivot, 2) || part.pivot.some((v) => v < 0 || v > 1) ||
      !vector(part.size, 2) || part.size.some((v) => v < 1 || v > 92) ||
      !vector(part.rest, 2) || (native && !knownFields(part, ["id", "regions", "pivot", "size", "rest"]))) {
      fail("a layer has an invalid ID, atlas region, pivot, size or position.");
    }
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
  const supported = native ? Object.keys(NATIVE_PET_MOTION) : RIG_CLIPS;
  if (native) {
    const missing = supported.filter((name) => !Object.hasOwn(raw.clips, name));
    if (missing.length) fail(`missing required clips: ${missing.join(", ")}.`);
  }
  const clips = Object.create(null);
  const motionSignatures = new Map();
  for (const [name, clip] of Object.entries(raw.clips)) {
    if (!supported.includes(name) || !clip || !Number.isSafeInteger(clip.duration) ||
      clip.duration < 120 || (!native && clip.duration > 2400) || !clip.tracks || typeof clip.tracks !== "object" ||
      Array.isArray(clip.tracks)) fail(`clip ${name} uses an unsupported name, duration or tracks.`);
    if (native && (!Number.isInteger(clip.still) ||
      !knownFields(clip, ["duration", "still", "tracks", ...(name.startsWith("handoff-") ? ["grip"] : [])]))) {
      fail(`clip ${name} needs an explicit still frame and only supported fields.`);
    }
    const tracks = Object.create(null);
    for (const [layerId, keys] of Object.entries(clip.tracks)) {
      const part = byId.get(layerId);
      if (!part || !Array.isArray(keys) || keys.length < 2 || (!native && keys.length > 24) ||
        keys[0]?.at !== 0 || keys.at(-1)?.at !== clip.duration) fail(`clip ${name} has incomplete keys for ${layerId}.`);
      tracks[layerId] = keys.map((key, i) => {
        if (!key || !Number.isInteger(key.at) || (i && key.at <= keys[i - 1].at) ||
          !vector(key.pose, 6) || !Number.isInteger(key.region ?? 0) ||
          (key.region ?? 0) < 0 || (key.region ?? 0) >= part.regions.length ||
          !RIG_EASE.has(key.ease ?? "smooth") || (native && !knownFields(key, ["at", "pose", "region", "ease"]))) {
          fail(`clip ${name} has an invalid key for ${layerId}.`);
        }
        const [x, y, angle, sx, sy, alpha] = key.pose;
        if (Math.abs(angle) > 180 || sx < 0.12 || sx > 1.6 || sy < 0.12 || sy > 1.6 || alpha < 0 || alpha > 1) {
          fail(`clip ${name} has an out-of-range transform for ${layerId}.`);
        }
        checkFootprint(part, x, y, sx, sy, 1);
        return { at: key.at, pose: key.pose, region: key.region ?? 0, ease: key.ease ?? "smooth" };
      });
      if (name === "walk" || (native && NATIVE_PET_LOOPS.has(name))) {
        const first = tracks[layerId][0], last = tracks[layerId].at(-1);
        if (first.region !== last.region || first.pose.some((v, i) => v !== last.pose[i])) {
          fail(`${name} must close its loop on layer ${layerId}.`);
        }
      }
    }
    if (!Object.keys(tracks).length) fail(`clip ${name} needs a moving layer.`);
    if (native) {
      const moving = Object.entries(tracks).filter(([, keys]) => keys.some((key) =>
        key.region !== keys[0].region || key.pose.some((value, i) => value !== keys[0].pose[i])));
      if (!moving.length || !moving.some(([, keys]) => keys.length >= 3 && keys.some((key) => key.pose[5] >= 0.12))) {
        fail(`clip ${name} needs a moving layer with at least three keys.`);
      }
      const signature = JSON.stringify(moving.sort(([a], [b]) => a.localeCompare(b)).map(([id, keys]) =>
        [id, keys.map(({ pose, region }) => [pose, region])]));
      if (motionSignatures.has(signature)) fail(`clip ${name} repeats the motion of ${motionSignatures.get(signature)}.`);
      motionSignatures.set(signature, name);
    }
    const grip = clip.grip;
    const gripLayer = byId.get(grip?.layer);
    const handoff = name.startsWith("handoff-");
    if (handoff && (!gripLayer || !vector(grip.offset, 2) || grip.offset.some((n, i) => {
      const min = -gripLayer.pivot[i] * gripLayer.size[i];
      return n < min || n > min + gripLayer.size[i];
    }) ||
      !Number.isInteger(grip.at) || grip.at < 0 || grip.at > clip.duration ||
      (native && (grip.at === 0 || grip.at === clip.duration)))) {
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
  if (native) {
    for (const part of layers) {
      for (const [left, right, leftAt] of [["idle", "idle-alt", 0], ["sleep", "wake", clips.sleep.duration]]) {
        const a = rigLayerPose(part, clips[left], leftAt);
        const b = rigLayerPose(part, clips[right], 0);
        if (a.region !== b.region || a.pose.some((n, i) => n !== b.pose[i])) {
          fail(`${left} and ${right} must share a connecting pose on ${part.id}.`);
        }
      }
    }
  }
  const rig = { version: raw.version, atlas: raw.atlas, layers, clips };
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
      if (key.at > 0) {
        const before = key.at - 0.001;
        ages.add(before < key.at ? before : key.at - 1);
      }
    }
  }
  // Keep the extra raster checks bounded even when adjacent keys are far apart.
  const sampleStep = Math.max(16, Math.ceil(clip.duration / 150));
  for (let age = sampleStep; age < clip.duration; age += sampleStep) ages.add(age);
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
  let upper = keys.length;
  while (index + 1 < upper) {
    const middle = Math.floor((index + upper) / 2);
    if (age >= keys[middle].at) index = middle;
    else upper = middle;
  }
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
  let wake = null;
  let greetingCount = 0;
  return {
    get grip() { return grip; },
    set(next, time) {
      fallback.set(next, time);
      if (action === next) return;
      previous = last;
      wake = action === "sleep" && ["idle", "walk", "greet"].includes(next) && pet.rig.clips.wake
        ? { until: time + Math.min(520, pet.rig.clips.wake.duration) } : null;
      if (next === "greet") greetingCount++;
      action = next;
      started = time;
    },
    frame(time, still, face = 1, distance, away, effect, handoffTime) {
      if (wake && (still || time >= wake.until)) {
        if (!still) previous = last;
        wake = null;
        started = time;
      }
      const activeAge = Math.max(0, time - started);
      const idleAlt = action === "idle" && pet.rig.version === 2 &&
        Math.floor(activeAge / pet.rig.clips.idle.duration) % 5 === 4;
      const name = wake ? "wake" : idleAlt ? "idle-alt" :
        action === "greet" && greetingCount % 2 === 0 && pet.rig.clips["greet-alt"] ? "greet-alt" : action;
      const clip = pet.rig.clips[name] ?? (pet.rig.version === 2 ? pet.rig.clips.idle : null);
      if (!clip || !image.naturalWidth) {
        last = null;
        grip = null;
        if (pet.rig.version !== 2) fallback.frame(time, still, face, distance, away, effect);
        return;
      }
      const age = still ? clip.still : Number.isFinite(handoffTime) ? handoffTime :
        wake ? activeAge / (wake.until - started) * clip.duration :
        idleAlt ? (activeAge % pet.rig.clips.idle.duration) / pet.rig.clips.idle.duration * clip.duration :
        name === "walk" ? (Number.isFinite(distance) ? distance * 13 : activeAge) % clip.duration :
        NATIVE_PET_LOOPS.has(name) ? activeAge % clip.duration : Math.min(clip.duration, activeAge);
      const flip = face < 0 !== (pet.manifest?.facing === "left");
      ctx.save();
      ctx.setTransform(canvas.width / 120, 0, 0, canvas.height / 100, 0, 0);
      ctx.clearRect(0, 0, 120, 100);
      ctx.imageSmoothingEnabled = pet.manifest?.sampling !== "pixel";
      if (flip) { ctx.translate(120, 0); ctx.scale(-1, 1); }
      canvas.dataset.petArt = pet.id;
      const blend = still || clip.grip ? 1 : Math.min(1, activeAge / 140);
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

if (typeof module === "object" && module.exports) module.exports = { validatePetRig, rigDocumentAnchor, rigLayerPose, NATIVE_PET_MOTION };
