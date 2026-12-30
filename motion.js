"use strict";

const PET_WIDTH = 120;
const PET_HEIGHT = 100;
const POSE = { lift: 0, lean: 0, stretch: 0, ears: 0, stride: 0, paw: 0, eyes: 0, tail: 0, recline: 0 };
const poseKeys = Object.keys(POSE);
const clampUnit = (value) => Math.min(1, Math.max(0, value));
const easeOut = (value) => 1 - (1 - clampUnit(value)) ** 3;
function motionEase(value) {
  const t = clampUnit(value);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function poseWindow(time, start, reach, release, end) {
  return motionEase((time - start) / (reach - start)) * (1 - motionEase((time - release) / (end - release)));
}

function flightPose(time, duration, height) {
  const takeoff = duration * 0.24;
  const touchdown = duration * 0.72;
  const air = clampUnit((time - takeoff) / (touchdown - takeoff));
  const heightRatio = 4 * air * (1 - air);
  const load = poseWindow(time, 0, takeoff * 0.64, takeoff * 0.76, takeoff);
  const ground = poseWindow(time, touchdown, touchdown + duration * 0.07, touchdown + duration * 0.10, duration);
  return { air: heightRatio, lift: heightRatio ? -height * heightRatio : 0,
    stretch: 0.23 * load + 0.32 * ground - 0.12 * heightRatio };
}

function ellipse(context, x, y, rx, ry, fill, rotation = 0) {
  context.beginPath();
  context.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2);
  context.fillStyle = fill;
  context.fill();
}

function sleepProjection(pose, side = 1, wide = false, physics) {
  const settle = pose.recline ?? 0;
  const squash = physics?.[4] ?? (wide ? 0.49 : 0.42);
  return { x: 1 + 0.035 * settle, y: 1 - (squash - pose.stretch * 0.12) * settle,
    angle: -side * (physics?.[3] ?? (wide ? 0.38 : 1.38)) * settle, centerY: 50 + 17 * settle };
}

function sleepTransform(context, pose, side = 1, wide = false, physics) {
  if (!pose.recline) return;
  const rest = sleepProjection(pose, side, wide, physics);
  // Compress in screen space after rolling, so the silhouette settles against
  // its shadow instead of rotating around the edge of the canvas.
  context.translate(60, rest.centerY);
  context.scale(rest.x, rest.y);
  // A wide shell is already horizontal. Tip it onto a flank without standing
  // the pet on one claw.
  context.rotate(rest.angle);
  context.translate(-60, -50);
}

function keepInFrame(min, max, limit) {
  if (min < 2) return 2 - min;
  if (max > limit - 2) return limit - 2 - max;
  return 0;
}

function petFraming(parts, pose, physics) {
  const rest = sleepProjection(pose, 1, false, physics);
  const s = Math.sin(rest.angle), c = Math.cos(rest.angle);
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const [x, y, rx, ry, , rotation = 0] of parts) {
    const projectedX = 60 + rest.x * (c * (x - 60) - s * (y - 50));
    const projectedY = rest.centerY + rest.y * (s * (x - 60) + c * (y - 50));
    const sin = Math.sin(rest.angle + rotation), cos = Math.cos(rest.angle + rotation);
    const extentX = rest.x * Math.hypot(rx * cos, ry * sin);
    const extentY = rest.y * Math.hypot(rx * sin, ry * cos);
    left = Math.min(left, projectedX - extentX);
    right = Math.max(right, projectedX + extentX);
    top = Math.min(top, projectedY - extentY);
    bottom = Math.max(bottom, projectedY + extentY);
  }
  return { x: keepInFrame(left, right, PET_WIDTH), y: keepInFrame(top, bottom, PET_HEIGHT) };
}

function sleepLetters(time, still, settle) {
  if (settle < 0.56) return [];
  if (still) return [{ rise: 0.25, size: 6, opacity: 0.78 }];
  return [0, 1, 2, 3].map((index) => {
    const phase = ((time + index * 480) % 1920) / 1920;
    return { rise: easeOut(phase), size: 4 + motionEase(phase) * 4,
      opacity: poseWindow(phase, 0, 0.23, 0.56, 1) * motionEase((settle - 0.56) / 0.44) };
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

  const tailAngle = -0.49 + tail;
  const tc = Math.cos(tailAngle), ts = Math.sin(tailAngle);
  // Keep the stance feet grounded during ordinary bobbing. Once the body
  // leaves the floor, lift both feet with it through the arc.
  const flightFeet = Math.min(0, lift + 4);
  const parts = [
    [38 - 9 * tc, bodyY + 4 - 9 * ts, 19, 8, dark, tailAngle],
    [38 - 16 * tc + ts, bodyY + 4 - 16 * ts - tc, 8, 6, light, tailAngle],
    [49 - stride * 8, 83 + flightFeet + Math.min(0, stride * 7), 10, 5, dark],
    [70 + stride * 8, 83 + flightFeet - Math.max(0, stride * 7), 10, 5, dark],
    [59 + lean / 2, bodyY, 22 + stretch * 7, 17 - stretch * 6, coat],
    [67 + lean / 2, bodyY + 4, 13 + stretch * 4, 10 - stretch * 4, light],
  ];
  for (const side of [-1, 1]) {
    const angle = side * (0.36 + ears + stretch * 0.8);
    const s = Math.sin(angle), c = Math.cos(angle), x = headX + side * 13;
    parts.push([x + 10 * s, headY - 12 - 10 * c, 7, 15, coat, angle],
      [x + 12 * s, headY - 12 - 12 * c, 3.4, 10, dark, angle]);
  }
  parts.push([headX, headY, 21, 17, coat],
    [headX + 6, headY + 7, 14, 9, light],
    [headX - 4, headY - 1, 2, 2.7 - eyes * 2.15, dark],
    [headX + 10, headY - 1, 2, 2.7 - eyes * 2.15, dark],
    [headX + 5, headY + 4, 2.6, 1.7, dark],
    [75 + lean * 0.5 + paw * 14, bodyY + 5 - paw * 28, 7, 5, dark, -paw * 0.8]);

  const frame = petFraming(parts, pose, physics);
  ellipse(context, 60, 89, 32 + lift * 0.35, 4, "#22283c35");
  context.save();
  context.translate(frame.x, frame.y);
  sleepTransform(context, pose, 1, false, physics);
  for (const part of parts) ellipse(context, ...part);
  context.restore();
}

// Rig channels are evaluated continuously. Retargeting samples the current
// blended pose, so a second interruption starts from the visible joint angles.
function rigPose(action, elapsed) {
  const step = Math.sin(elapsed / 66);
  const breath = Math.sin(elapsed / 330);
  switch (action) {
    case "walk": return { ...POSE, lift: -step * step * 3, lean: 4, stride: step, ears: -0.08 * Math.sin((elapsed - 42) / 66),
      tail: Math.sin((elapsed - 51) / 66) * 0.23 };
    case "turn": {
      const bank = poseWindow(elapsed, 0, 90, 140, 260);
      return { ...POSE, lift: -bank, lean: bank * 2, ears: -0.23 * bank, tail: 0.3 * poseWindow(elapsed, 34, 120, 166, 310) };
    }
    case "work": {
      const press = poseWindow(elapsed % 690, 35, 145, 235, 386);
      return { ...POSE, lean: 3 + press * 2, ears: -0.10 - press * 0.04, paw: 0.16 + 0.17 * press, tail: 0.06 };
    }
    case "wait": return { ...POSE, lift: -0.75 + breath * 0.33, ears: -0.20, tail: breath * 0.07 };
    case "sleep": return { ...POSE, stretch: 0.47 + breath * 0.12, ears: 0.28, eyes: 1, tail: -0.32, recline: 1 };
    case "greet": {
      const reach = poseWindow(elapsed, 0, 170, 465, 700);
      return { ...POSE, lift: -2 * reach, paw: reach * (0.79 + step * 0.13), tail: step * 0.25 * reach };
    }
    case "high-five": {
      const reach = poseWindow(elapsed, 65, 303, 335, 640);
      const windup = poseWindow(elapsed, 0, 75, 105, 210);
      return { ...POSE, lift: -3 * reach, lean: 3 * reach - 2 * windup, stretch: 0.11 * windup, paw: 1.12 * reach };
    }
    case "bow": {
      const dip = poseWindow(elapsed, 55, 285, 412, 820);
      return { ...POSE, lean: 8 * dip, stretch: 0.42 * dip, ears: 0.34 * dip, eyes: 0.68 * dip, tail: -0.5 * dip };
    }
    case "hop": {
      const hop = flightPose(elapsed, 780, 14);
      return { ...POSE, lift: hop.lift, stretch: hop.stretch, ears: -0.22 * hop.air, paw: 0.37 * hop.air, tail: 0.34 * hop.air };
    }
    case "error": return { ...POSE, lean: -3, stretch: 0.29, eyes: 0.6, ears: 0.2 };
    case "arrive": {
      const arrival = flightPose(elapsed, 520, 10);
      return { ...POSE, lift: arrival.lift, stretch: arrival.stretch, lean: 6 * arrival.air, tail: -0.18 * arrival.air };
    }
    case "present": {
      const signal = poseWindow(elapsed, 55, 280, 455, 780);
      return { ...POSE, lean: 7 * signal, paw: 0.94 * signal, lift: -2 * signal, tail: -0.32 * signal };
    }
    case "celebrate": {
      const first = flightPose(elapsed, 545, 11);
      const second = flightPose(elapsed - 518, 422, 5.7);
      return { ...POSE, lift: first.lift + second.lift, stretch: first.stretch + second.stretch,
        paw: 0.95 * poseWindow(elapsed, 70, 245, 565, 940), tail: 0.51 * first.air + 0.24 * second.air };
    }
    case "recover": {
      const recoil = poseWindow(elapsed, 0, 116, 214, 660);
      return { ...POSE, lean: -6 * recoil, stretch: 0.32 * recoil, eyes: 0.55 * recoil, ears: 0.26 * recoil };
    }
    case "retreat": return { ...POSE, lean: -3, lift: -step * step * 2, stride: step * 0.7, tail: 0.18 * Math.sin((elapsed - 53) / 66) };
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

function createPetPlayer(canvas, kind, color = "orange", perform, displayScale = 1, maxScale = 4) {
  const document = canvas.ownerDocument;
  const scale = Math.min(maxScale, Math.max(2, (document.defaultView.devicePixelRatio || 1) * displayScale));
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

  function frame(time, still = false, facing, distance, away, effect) {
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
      const blend = still ? 1 : motionEase(elapsed / (action === "sleep" || from.recline ? 540 : 170));
      visible = Object.fromEntries(poseKeys.map((key) => [key, from[key] + (target[key] - from[key]) * blend]));
      paintPet(context, visible, color, physics);
      paintSleepLetters(context, time, still, visible.recline, 1, facing < 0);
      if (!still && effect && typeof paintTheatricalAccent === "function") paintTheatricalAccent(context, effect, 1);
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
    request = 0;
    if (document.hidden || paused || motion.matches || forceStill) return;
    elapsed += previous === null ? 0 : Math.min(40, now - previous);
    previous = now;
    draw(elapsed, false);
    if (!request && !document.hidden && !paused && !motion.matches && !forceStill) {
      request = view.requestAnimationFrame(tick);
    }
  }

  function refresh() {
    view.cancelAnimationFrame(request);
    request = 0;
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
