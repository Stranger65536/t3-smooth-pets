"use strict";

const PET_WIDTH = 120;
const PET_HEIGHT = 100;
const POSE = { lift: 0, lean: 0, stretch: 0, ears: 0, stride: 0, paw: 0, eyes: 0, tail: 0, recline: 0 };
const poseKeys = Object.keys(POSE);
const clampUnit = (value) => Math.min(1, Math.max(0, value));
const easeOut = (value) => 1 - (1 - clampUnit(value)) ** 3;

function ellipse(context, x, y, rx, ry, fill, rotation = 0) {
  context.beginPath();
  context.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2);
  context.fillStyle = fill;
  context.fill();
}

function sleepTransform(context, pose, side = 1, wide = false, physics) {
  const settle = pose.recline ?? 0;
  if (settle <= 0) return;
  // Compress in screen space after rolling, so the silhouette settles against
  // its shadow instead of rotating around the edge of the canvas.
  context.translate(60, 50 + 17 * settle);
  const squash = physics?.[4] ?? (wide ? 0.49 : 0.42);
  context.scale(1 + 0.035 * settle, 1 - (squash - pose.stretch * 0.12) * settle);
  // A wide shell is already horizontal. Tip it onto a flank without standing
  // the pet on one claw.
  context.rotate(-side * (physics?.[3] ?? (wide ? 0.38 : 1.38)) * settle);
  context.translate(-60, -50);
}

function sleepLetters(time, still, settle) {
  if (settle < 0.64) return [];
  if (still) return [{ rise: 0.25, size: 6, opacity: 0.78 }];
  return [0, 1, 2, 3].map((index) => {
    const phase = ((time + index * 480) % 1920) / 1920;
    return { rise: phase, size: 4 + phase * 4, opacity: Math.sin(Math.PI * phase) * settle };
  });
}

function paintSleepLetters(ctx, time, still, settle, side = 1, flipGlyph = false) {
  for (const { rise, size, opacity } of sleepLetters(time, still, settle)) {
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.translate(60 - side * (13 + rise * 20), 48 - rise * 31);
    if (flipGlyph) ctx.scale(-1, 1);
    ctx.rotate(-0.16 + rise * 0.2);
    ctx.beginPath();
    ctx.moveTo(-size / 2, -size / 2);
    ctx.lineTo(size / 2, -size / 2);
    ctx.lineTo(-size / 2, size / 2);
    ctx.lineTo(size / 2, size / 2);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 3.4;
    ctx.strokeStyle = "#282641";
    ctx.stroke();
    ctx.lineWidth = 1.65;
    ctx.strokeStyle = "#e2ddff";
    ctx.stroke();
    ctx.restore();
  }
}

// Both prototypes share the same original character design and feet baseline.
function paintPet(context, pose, color, physics) {
  context.clearRect(0, 0, PET_WIDTH, PET_HEIGHT);
  const { lift, lean, stretch, ears, stride, paw, eyes, tail } = pose;
  const bodyY = 70 + lift + stretch * 8;
  const headY = 46 + lift + stretch * 14;
  const headX = 62 + lean;
  const dark = color === "blue" ? "#294a66" : "#89432d";
  const coat = color === "blue" ? "#6498b9" : "#e78c55";
  const light = color === "blue" ? "#e3f2f3" : "#ffe4bc";

  ellipse(context, 60, 89, 32 + lift * 0.35, 4, "#22283c35");
  context.save();
  sleepTransform(context, pose, 1, false, physics);
  context.save();
  context.translate(38, bodyY + 4);
  context.rotate(-0.49 + tail);
  ellipse(context, -9, 0, 19, 8, dark);
  ellipse(context, -16, -1, 8, 6, light);
  context.restore();

  ellipse(context, 49 - stride * 8, 83 + Math.min(0, stride * 7), 10, 5, dark);
  ellipse(context, 70 + stride * 8, 83 - Math.max(0, stride * 7), 10, 5, dark);
  ellipse(context, 59 + lean / 2, bodyY, 22 + stretch * 7, 17 - stretch * 6, coat);
  ellipse(context, 67 + lean / 2, bodyY + 4, 13 + stretch * 4, 10 - stretch * 4, light);

  for (const side of [-1, 1]) {
    context.save();
    context.translate(headX + side * 13, headY - 12);
    context.rotate(side * (0.36 + ears + stretch * 0.8));
    ellipse(context, 0, -10, 7, 15, coat);
    ellipse(context, 0, -12, 3.4, 10, dark);
    context.restore();
  }
  ellipse(context, headX, headY, 21, 17, coat);
  ellipse(context, headX + 6, headY + 7, 14, 9, light);
  ellipse(context, headX - 4, headY - 1, 2, 2.7 - eyes * 2.15, dark);
  ellipse(context, headX + 10, headY - 1, 2, 2.7 - eyes * 2.15, dark);
  ellipse(context, headX + 5, headY + 4, 2.6, 1.7, dark);
  ellipse(context, 75 + lean * 0.5 + paw * 14, bodyY + 5 - paw * 28, 7, 5, dark, -paw * 0.8);
  context.restore();
}

// Rig channels are evaluated continuously. Retargeting samples the current
// blended pose, so a second interruption starts from the visible joint angles.
function rigPose(action, elapsed) {
  const step = Math.sin(elapsed / 66);
  const breath = Math.sin(elapsed / 330);
  switch (action) {
    case "walk": return { ...POSE, lift: -Math.abs(step) * 3, lean: 4, stride: step, tail: step * 0.23 };
    case "turn": return { ...POSE, lift: -1, lean: 1, ears: -0.20, tail: 0.18 };
    case "work": return { ...POSE, lean: 5, ears: -0.16, paw: 0.23 + 0.08 * step, tail: 0.06 };
    case "wait": return { ...POSE, lift: -1, ears: -0.24, tail: breath * 0.1 };
    case "sleep": return { ...POSE, stretch: 0.47 + breath * 0.12, ears: 0.28, eyes: 1, tail: -0.32, recline: 1 };
    case "greet": return { ...POSE, lift: -2, paw: 0.78 + step * 0.18, tail: step * 0.28 };
    case "high-five": return { ...POSE, lift: -3, lean: 3, paw: 1.12 * Math.sin(Math.PI * clampUnit(elapsed / 640)) };
    case "bow": {
      const dip = Math.sin(Math.PI * clampUnit(elapsed / 820)) ** 2;
      return { ...POSE, lean: 8 * dip, stretch: 0.42 * dip, ears: 0.34 * dip, eyes: 0.68 * dip, tail: -0.5 * dip };
    }
    case "hop": {
      const phase = clampUnit(elapsed / 780);
      const flight = Math.sin(Math.PI * clampUnit((phase - 0.18) / 0.62));
      const squash = 0.24 * (Math.sin(Math.PI * clampUnit(phase / 0.18)) + Math.sin(Math.PI * clampUnit((phase - 0.8) / 0.2)));
      return { ...POSE, lift: -14 * flight, stretch: squash - 0.09 * flight, ears: -0.22 * flight, paw: 0.37 * flight, tail: 0.34 * flight };
    }
    case "error": return { ...POSE, lean: -3, stretch: 0.29, eyes: 0.6, ears: 0.2 };
    case "arrive": {
      const phase = clampUnit(elapsed / 520);
      return { ...POSE, lift: -11 * Math.sin(Math.PI * phase), stretch: 0.28 * Math.sin(Math.PI * clampUnit((phase - 0.65) / 0.35)), lean: 6 * (1 - easeOut(phase)) };
    }
    case "present": {
      const signal = Math.sin(Math.PI * clampUnit(elapsed / 780));
      return { ...POSE, lean: 7 * signal, paw: 0.94 * signal, lift: -2 * signal, tail: -0.32 * signal };
    }
    case "celebrate": {
      const phase = clampUnit(elapsed / 940);
      const rebound = Math.abs(Math.sin(2 * Math.PI * phase));
      return { ...POSE, lift: -11 * rebound * (1 - phase * 0.35), paw: 0.95 * Math.sin(Math.PI * phase), tail: 0.6 * rebound };
    }
    case "recover": {
      const settle = easeOut(elapsed / 400);
      return { ...POSE, lean: -6 * settle, stretch: 0.32 * settle, eyes: 0.55 * settle, ears: 0.26 * settle };
    }
    case "retreat": return { ...POSE, lean: -3, lift: -Math.abs(step) * 2, stride: step * 0.7 };
    case "card-ready": return { ...POSE, lean: -3, lift: -1, paw: 0.35 };
    case "card-catch": return { ...POSE, lean: 7, stretch: 0.36, paw: 0.6, eyes: 0.24 };
    case "card-offer": return { ...POSE, lean: 5, lift: -2, paw: 0.94 };
    case "crumb-look": return { ...POSE, lean: 3, lift: -2, stretch: -0.09 };
    case "crumb-sniff": return { ...POSE, lean: 6, lift: 1, stretch: 0.18 + 0.025 * breath };
    case "crumb-hop": return { ...POSE, lean: -4, lift: -9 * Math.sin(Math.PI * clampUnit(elapsed / 290)), stretch: -0.1 };
    default: return { ...POSE, lift: breath * 1.2, ears: breath * 0.035, tail: breath * 0.09 };
  }
}

// Whole-frame poses are authored independently from the rig timing. Every row
// lists held milliseconds followed by the pose channels in POSE order.
const FRAME_CLIPS = {
  idle: [[240], [160, -1, 0, 0, 0, 0, 0, 0, 0.1], [90, -1, 0, 0, 0, 0, 0, 1], [290]],
  walk: [[80, -1, 4, 0, 0, -1], [65, -3, 4, 0, 0, -0.5], [55, -2, 4], [80, -1, 4, 0, 0, 1], [65, -3, 4, 0, 0, 0.5], [55, -2, 4]],
  turn: [[54, -1, 3, 0, -0.08, 0.4], [54, -1, 1, 0, -0.24], [54, 0, 1, 0, -0.13]],
  work: [[110, 0, 5, 0, -0.16, 0, 0.2], [110, -1, 5, 0, -0.12, 0, 0.38], [160, 0, 4, 0, -0.16, 0, 0.23]],
  wait: [[360, -1, 0, 0, -0.24], [120, -1, 0, 0, -0.2, 0, 0, 0.85]],
  sleep: [[410, 0, 0, 0.84, 0.23, 0, 0, 1, -0.32], [440, 0, 0, 0.9, 0.23, 0, 0, 1, -0.32]],
  greet: [[80, -1, 0, 0, 0, 0, 0.5], [130, -2, 0, 0, 0, 0, 0.94], [110, -2, 0, 0, 0, 0, 0.72], [150, -2, 0, 0, 0, 0, 0.96]],
  "high-five": [[90, -1, 2, 0, 0, 0, 0.3], [100, -2, 3, 0, 0, 0, 0.74], [240, -3, 3, 0, 0, 0, 1.12], [100, -2, 3, 0, 0, 0, 0.74], [110, -1, 2, 0, 0, 0, 0.3]],
  bow: [[160], [180, 0, 8, 0.42, 0.34], [200, 0, 8, 0.42, 0.34], [280]],
  hop: [[140, 0, 0, 0.23], [180, -12], [170, -14], [160, 0, 0, 0.23], [130]],
  error: [[500, 0, -3, 0.29, 0.2, 0, 0, 0.6]],
  settle: [[75, 1, -1, 0.18, 0.03], [80, 0, 0, 0.42, 0.09, 0, 0, 0.35], [98, 0, 0, 0.67, 0.18, 0, 0, 0.8, -0.22]],
  wake: [[76, 0, 0, 0.66, 0.13, 0, 0, 0.55, -0.23], [80, -2, 0, 0.34, -0.09, 0, 0, 0.24], [97, -2, 1, 0.12, -0.16]],
};

function poseFromFrame(row) {
  return Object.fromEntries(poseKeys.map((key, index) => [key, row[index + 1] ?? POSE[key]]));
}

function frameIndex(rows, elapsed, loop = true) {
  const duration = rows.reduce((total, row) => total + row[0], 0);
  let offset = loop ? elapsed % duration : Math.min(elapsed, duration - 1);
  return rows.findIndex(([hold]) => (offset -= hold) < 0);
}

function frameTransition(previous, next) {
  if (previous === "idle" && next === "sleep") return "settle";
  if (previous === "sleep" && next !== "sleep") return "wake";
  return null;
}

function createPetPlayer(canvas, kind, color = "orange", perform, displayScale = 1) {
  const document = canvas.ownerDocument;
  const scale = Math.min(4, Math.max(2, (document.defaultView.devicePixelRatio || 1) * displayScale));
  canvas.width = Math.round(PET_WIDTH * scale);
  canvas.height = Math.round(PET_HEIGHT * scale);
  const context = canvas.getContext("2d");
  context.scale(canvas.width / PET_WIDTH, canvas.height / PET_HEIGHT);

  const makeFrame = () => Object.assign(document.createElement("canvas"), { width: canvas.width, height: canvas.height });
  const cache = new Map();
  let previousImage;
  let action = "idle";
  let from = POSE;
  let visible = POSE;
  let clip = null;
  let started = 0;
  let painted = false;
  let drawKey = "";
  const isFramed = kind === "frames";
  const physics = typeof MASCOT_PHYSICS === "undefined" ? null : MASCOT_PHYSICS[color === "blue" ? "brook" : "ember"];

  function set(next, time, reset = false) {
    if ((isFramed && !Object.hasOwn(FRAME_CLIPS, next)) || (next === action && !reset)) return;
    if (reset) {
      visible = POSE;
      painted = false;
      previousImage = undefined;
    }
    if (isFramed && painted) {
      previousImage ||= makeFrame();
      const snapshot = previousImage.getContext("2d");
      snapshot.clearRect(0, 0, canvas.width, canvas.height);
      snapshot.drawImage(canvas, 0, 0);
    }
    from = visible;
    clip = frameTransition(action, next);
    action = next;
    started = time;
    drawKey = "";
  }

  function frame(time, still = false, facing, distance) {
    const elapsed = Math.max(0, time - started);
    if (!isFramed) {
      const gait = action === "walk" && Number.isFinite(distance) ? distance * 13 : elapsed;
      const target = rigPose(action, still ? (action === "high-five" ? 320 : 0) : gait);
      if (!still && physics && ["walk", "retreat"].includes(action)) {
        Object.assign(target, mascotStride(physics, distance ?? elapsed / 20));
      }
      if (perform) {
        const accent = perform(action, time, still);
        target.lift += accent.lift;
        target.lean += accent.lean + accent.gaze * 1.2;
        target.stretch += accent.stretch;
        target.ears += accent.drag * 0.07;
      }
      const blend = still ? 1 : easeOut(elapsed / (action === "sleep" || from.recline ? 540 : 170));
      visible = Object.fromEntries(poseKeys.map((key) => [key, from[key] + (target[key] - from[key]) * blend]));
      paintPet(context, visible, color, physics);
      paintSleepLetters(context, time, still, visible.recline, 1, facing < 0);
      return;
    }

    const introLength = clip ? FRAME_CLIPS[clip].reduce((total, row) => total + row[0], 0) : 0;
    const playingIntro = !still && elapsed < introLength;
    const name = playingIntro ? clip : action;
    const rows = FRAME_CLIPS[name];
    const index = action === "high-five" && still ? 2 : frameIndex(rows, still ? 0 : Math.max(0, elapsed - (playingIntro ? 0 : introLength)), !playingIntro && action !== "high-five");
    const key = name + ":" + index;
    const blend = still || !previousImage ? 1 : easeOut(elapsed / 95);
    if (blend === 1 && drawKey === key) return;
    if (!cache.has(key)) {
      const image = makeFrame();
      const painter = image.getContext("2d");
      painter.scale(image.width / PET_WIDTH, image.height / PET_HEIGHT);
      paintPet(painter, poseFromFrame(rows[index]), color);
      cache.set(key, image);
    }
    context.clearRect(0, 0, PET_WIDTH, PET_HEIGHT);
    if (blend < 1) {
      context.globalAlpha = 1 - blend;
      context.drawImage(previousImage, 0, 0, PET_WIDTH, PET_HEIGHT);
      context.globalCompositeOperation = "lighter";
      context.globalAlpha = blend;
    } else {
      previousImage = undefined;
    }
    context.drawImage(cache.get(key), 0, 0, PET_WIDTH, PET_HEIGHT);
    context.globalAlpha = 1;
    context.globalCompositeOperation = "source-over";
    drawKey = blend === 1 ? key : "";
    painted = true;
  }

  return { set, frame };
}

function connectPetClock(document, draw) {
  const view = document.defaultView;
  const motion = view.matchMedia("(prefers-reduced-motion: reduce)");
  let request = 0;
  let previous = null;
  let elapsed = 0;
  let forceStill = false;
  let paused = false;

  function tick(now) {
    elapsed += previous === null ? 0 : Math.min(40, now - previous);
    previous = now;
    draw(elapsed, false);
    request = view.requestAnimationFrame(tick);
  }

  function refresh() {
    view.cancelAnimationFrame(request);
    previous = null;
    if (document.hidden || paused) return;
    draw(elapsed, motion.matches || forceStill);
    if (!motion.matches && !forceStill) request = view.requestAnimationFrame(tick);
  }

  refresh();
  document.addEventListener("visibilitychange", refresh);
  motion.addEventListener("change", refresh);
  return {
    get time() { return elapsed; },
    redraw() { if (!document.hidden && !paused) draw(elapsed, motion.matches || forceStill); },
    setPaused(value) {
      if (value === paused) return;
      paused = value;
      refresh();
    },
    setStill(value) {
      if (value === forceStill) return;
      forceStill = value;
      refresh();
    },
    dispose() {
      view.cancelAnimationFrame(request);
      document.removeEventListener("visibilitychange", refresh);
      motion.removeEventListener("change", refresh);
    },
  };
}

if (typeof module === "object" && module.exports) {
  module.exports = { createPetPlayer, connectPetClock, frameIndex, frameTransition, rigPose };
}
