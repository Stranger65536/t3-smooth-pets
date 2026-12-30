"use strict";

// Stationery motif, release pose, tint, release frame, reach, opening, receiver gait, rise, rhythm.
const HANDOFF_PROFILES = Object.freeze({
  "archive-codex": ["card", "card-offer", "#9ec5ff", 600, 30, true, "boot", 4, 2],
  "archive-claude": ["tab", "work", "#ef9f78", 270, 30, false, "scuttle", 1, 2],
  "archive-copilot": ["door", "wait", "#95bcf4", 320, 21, true, "boot", 5, 1],
  "archive-kiro": ["veil", "turn", "#c7b4fb", 330, 19, true, "float", 12, 1],
  "archive-cline": ["pulse", "greet", "#cce7ed", 250, 23, false, "boot", 7, 2],
  "archive-roo": ["pouch", "bow", "#edbb91", 330, 14, true, "spring", 20, 1],
  "archive-goose": ["feather", "hop", "#d8e1ed", 310, 30, false, "wing", 25, 1],
  "archive-cursor": ["tab", "crumb-hop", "#ffc27a", 260, 32, false, "spring", 15, 2],
  "archive-gemini": ["cloud", "present", "#cfddff", 320, 20, true, "float", 9, 2],
  "archive-opencode": ["bubble", "bow", "#ffdd64", 270, 26, false, "waddle", 3, 2],
  "archive-deepseek": ["wake", "hop", "#9de4f6", 550, 31, true, "swim", 10, 2],
  "archive-openclaw": ["tile", "work", "#fb857b", 245, 29, false, "scuttle", 1, 2],
  "archive-trae": ["door", "work", "#5ff6a5", 310, 25, true, "boot", 3, 3],
  "archive-codebuddy": ["comet", "present", "#c0baff", 330, 23, true, "float", 15, 2],
  "archive-hermes": ["seal", "walk", "#a8a8ff", 290, 30, false, "step", 6, 2],
  "archive-pi": ["stem", "work", "#b6db88", 320, 27, false, "roll", 6, 1],
  "archive-antigravity": ["pearl", "turn", "#9ce6bb", 360, 27, true, "coil", 16, 2],
  "archive-kimi": ["pulse", "walk", "#9dbbff", 250, 20, false, "step", 4, 2],
  "archive-qwen": ["triad", "wait", "#335cff", 305, 19, true, "lock", 5, 3],
  "archive-windsurf": ["wave", "turn", "#91a4e6", 280, 30, false, "surf", 7, 2],
  "extra-deepseek-desktop-whale": ["wake", "turn", "#93d6f0", 390, 21, true, "swim", 7, 1],
  "extra-deepseek-blue-whale": ["wake", "hop", "#a1c9ff", 550, 27, true, "swim", 18, 2],
  "extra-brand-icons-pi": ["seal", "bow", "#f4bf91", 245, 20, false, "step", 3, 2],
  "extra-brand-icons-antigravity-color": ["arch", "turn", "#99d8ff", 350, 25, true, "float", 14, 1],
  "extra-brand-icons-openclaw-color": ["tile", "turn", "#ff9580", 245, 25, false, "scuttle", 2, 2],
  "extra-codex-dewey": ["droplet", "bow", "#94e1f7", 280, 24, false, "spring", 9, 1],
  "extra-codex-fireball": ["flame", "hop", "#ffc26e", 280, 18, true, "float", 18, 2],
  "extra-codex-rocky": ["chip", "hop", "#d9b28c", 305, 29, false, "roll", 7, 1],
  "extra-codex-seedy": ["sprout", "present", "#c5ef9b", 330, 16, true, "spring", 8, 1],
  "extra-codex-stacky": ["stack", "work", "#f6cb87", 350, 22, true, "boot", 8, 3],
  "extra-codex-bsod": ["scan", "wait", "#8fa9fe", 315, 19, true, "lock", 5, 2],
  "extra-codex-null-signal": ["signal", "wait", "#a5b6d5", 340, 24, false, "lock", 2, 3],
  "extra-claude-code-clawd-thinking": ["bubble", "wait", "#f0b99a", 345, 20, false, "scuttle", 1, 1],
  "extra-claude-code-clawd-typing": ["tab", "work", "#ffc5a4", 230, 24, false, "scuttle", 2, 3],
  "extra-claude-code-clawd-building": ["stack", "work", "#ffc879", 365, 27, true, "scuttle", 2, 2],
  "extra-claude-code-clawd-headphones-groove": ["pulse", "greet", "#f1aaca", 340, 27, false, "waddle", 2, 2],
  "extra-claude-code-clawd-juggling": ["juggle", "greet", "#fbc68a", 375, 29, true, "scuttle", 4, 2],
  "extra-brand-icons-cursor": ["line", "turn", "#c7dcf0", 250, 27, false, "lock", 6, 1],
  "extra-brand-icons-gemini-color": ["star", "present", "#b7b7ff", 330, 20, true, "float", 11, 2],
  "extra-brand-icons-opencode": ["door", "wait", "#b9d4df", 300, 21, true, "lock", 3, 1],
  "desk-clawd": ["tile", "bow", "#f8aa81", 265, 25, false, "scuttle", 2, 2],
  "desk-moffy": ["star", "hop", "#d0b8ff", 325, 20, true, "spring", 13, 1],
  "desk-dafeiyu": ["ribbon", "greet", "#b0cbff", 365, 24, true, "step", 5, 2],
  ember: ["flame", "crumb-hop", "#ffbd78", 260, 27, false, "spring", 12, 1],
  brook: ["droplet", "bow", "#a3def7", 300, 24, true, "spring", 11, 2],
});

const IMPORT_HANDOFF = ["tab", "present", "#ead7ac", 300, 25, false, "step", 3, 2];
const HANDOFF_TIME = 1280;
const DOCUMENT_MOTION_ONLY = Object.freeze({ kind: "document-only" });

function handoffProfile(pet) {
  return HANDOFF_PROFILES[pet?.id] ?? IMPORT_HANDOFF;
}

function handoffSender(pet, age, reveal) {
  const [motif, pose, , release] = handoffProfile(pet);
  const card = pet.id === "archive-codex" ? taskCardBeat(age) : null;
  const phase = clampUnit((age - (release - 140)) / 540);
  return {
    pose: card && age < release + 90 ? card.pose :
      age < release - 125 ? "wait" : age < release + 390 ? pose : "idle",
    effect: motif === "triad" && reveal && phase > 0 && phase < 1
      ? { kind: "handoff-opening", prop: motif, phase, reveal } : DOCUMENT_MOTION_ONLY,
  };
}

function handoffReceiver(sender, receiver, age, from, seat, reveal, stationary = false) {
  const [, , , release] = handoffProfile(sender);
  const [, , , , , , gait, rise, rhythm] = handoffProfile(receiver);
  const progress = clampUnit((age - release) / (gait === "float" || gait === "swim" ? 510 : 430));
  const t = motionEase(progress);
  const arc = Math.sin(Math.PI * progress);
  const beat = Math.sin(Math.PI * progress * rhythm);
  const planted = ["scuttle", "step", "waddle", "boot"].includes(gait);
  const lift = planted ? Math.abs(beat) * arc : gait === "swim" ? -arc : arc;
  const sway = ["coil", "wing", "roll", "surf", "waddle"].includes(gait) ? beat * arc * 6 : 0;
  const x = stationary ? seat.x : from.x + (seat.x - from.x) * t + sway;
  const y = stationary ? seat.y : from.y + (seat.y - from.y) * t - rise * lift;
  const landed = progress >= 1;
  const pose = planted || gait === "swim" || gait === "surf" ? "walk" :
    gait === "spring" || gait === "wing" ? "hop" : gait === "lock" ? "present" : "arrive";
  const receive = stationary && age >= release + 330 && age < release + 585;
  return {
    x, y, opacity: motionEase(progress * (reveal ? 3.5 : stationary ? 6 : 4)),
    scale: reveal ? 0.64 + 0.36 * motionEase(progress * 1.8) : 1,
    clip: reveal ? Math.round(66 * (1 - motionEase(progress * 2.2))) : 0,
    pose: landed ? null : stationary ? "present" : pose,
    receive,
  };
}

function handoffRoute(sender, receiver, parent, parentSize, seat, size, layout) {
  const direction = Math.sign(seat.x - parent.x) || 1;
  const [prop, , , , reach, permitsReveal] = handoffProfile(sender);
  const opening = { x: parent.x + (parentSize - size) * PET_WIDTH / 2 + direction * (15 + reach / 2) * parentSize,
    y: parent.y + (parentSize - size) * BODY.bottom + (prop === "wake" ? 6 : 0) * parentSize };
  const nearby = { x: seat.x + direction * 24 * size, y: seat.y };
  const [, , , , , , , rise] = handoffProfile(receiver);
  const clear = (from) => clearSegment(seat, from, layout) &&
    clearSegment({ x: seat.x - 6, y: seat.y - rise }, { x: from.x - 6, y: from.y - rise }, layout) &&
    clearSegment({ x: seat.x + 6, y: seat.y + rise }, { x: from.x + 6, y: from.y + rise }, layout) &&
    clearSegment({ x: seat.x + 6, y: seat.y - rise }, { x: from.x + 6, y: from.y - rise }, layout) &&
    clearSegment({ x: seat.x - 6, y: seat.y + rise }, { x: from.x - 6, y: from.y + rise }, layout);
  const reveal = permitsReveal && Math.abs(seat.y - opening.y) < 42 && Math.abs(seat.x - opening.x) < 140 && clear(opening);
  const enterNearby = !reveal && clear(nearby) && Math.abs(nearby.x - parent.x) > 50 * parentSize;
  return { from: reveal ? opening : enterNearby ? nearby : seat, reveal, stationary: !reveal && !enterNearby };
}

function placeDocumentGrip(grip, point, size, stageScale = 1, centerX = 61.5) {
  if (!grip) return null;
  return { x: point.x + (centerX + (grip.x - centerX) * stageScale) * size,
    y: point.y + (88 + (grip.y - 88) * stageScale) * size };
}

function documentAnchor(pet, point, size, face, receiving = false, stageScale = 1, centerX = 61.5) {
  const grip = pet.rig && rigDocumentAnchor(pet, receiving ? "handoff-receive" : "handoff-send", face);
  if (grip) return placeDocumentGrip(grip, point, size, stageScale, centerX);
  const [motif, , , , reach] = handoffProfile(pet);
  const y = { pouch: 70, wake: 78, ribbon: 55, door: 54, triad: 52, stack: 61 }[motif] ?? 64;
  const card = pet.id === "archive-codex" && !receiving ? taskCardBeat(handoffProfile(pet)[3]) : null;
  return {
    x: point.x + (60 + face * (card?.x ?? (receiving ? 27 : 13 + reach * 0.48))) * size,
    y: point.y + (card?.y ?? (receiving ? 62 : y)) * size,
  };
}

function documentMotion(pet) {
  const [motif, , accent, release, reach, , gait] = handoffProfile(pet);
  const paper = pet.manifest?.paper;
  if (paper) {
    const [curve, turn, flight] = { glide: [6, 0.25, 410], toss: [23, 0.65, 350], slide: [4, 0.12, 300] }[paper.motion];
    return { motif, accent: paper.accent, release, reach, curve, turn, stock: paper.stock, flight };
  }
  const water = gait === "swim" || gait === "surf";
  const precise = pet.form === "robot" || gait === "boot" || gait === "lock";
  const curve = water ? 6 : precise ? 5 : gait === "spring" || gait === "wing" ? 23 : 13;
  const turn = water ? 0.34 : precise ? 0.12 : gait === "scuttle" ? 0.48 : 0.7;
  const stock = water ? "#e8f4f4" : precise ? "#edf1f7" : "#fff0d7";
  return { motif, accent, release, reach, curve, turn, stock, flight: water ? 410 : precise ? 300 : 350 };
}

function documentFrame(pet, age, from, to, face, split = false, size = 1, held) {
  const theme = documentMotion(pet);
  const { release, flight, turn, curve } = theme;
  const catchAt = release + flight;
  if (age < 0 || age >= catchAt + 260) return null;
  const t = clampUnit((age - release) / flight);
  const windup = clampUnit(age / release);
  const travel = motionEase(t);
  const arc = Math.sin(Math.PI * t);
  const catchEase = motionEase((age - catchAt) / 170);
  const whip = Math.sin(t * Math.PI * 2) * arc;
  const swish = face * turn * (whip + 0.5 * arc);
  const hold = Math.sin(windup * Math.PI);
  const senderX = from.x - face * hold * (theme.reach / 4) * size;
  const senderY = from.y + hold * 6 * size;
  const receiverY = to.y + (held?.receiver ? 0 : catchEase * 6 * size);
  if (split && t > 0 && t < 0.72) {
    if (t >= 0.3) return null;
    return { ...theme, x: from.x, y: from.y - 3 * t * size, angle: swish, bend: arc,
      opacity: 1 - motionEase(t / 0.3) };
  }
  const hand = age <= release ? held?.sender : age >= catchAt || (split && t >= 0.72) ? held?.receiver : null;
  const x = hand?.x ?? (split && t > 0 ? to.x : senderX + (to.x - from.x) * travel);
  const y = hand?.y ?? (split && t > 0 ? receiverY : senderY + (receiverY - from.y) * travel - curve * arc * size);
  // A streamed sender reaches out from rest, so its page appears once the hand is there.
  const show = pet.stream ? motionEase((age - 185) / 70) : motionEase(age / 100);
  const stow = 1 - motionEase((age - catchAt - 120) / 140);
  return {
    ...theme, x, y, angle: swish - face * turn * 0.32 * hold + face * 0.14 * catchEase,
    bend: 0.8 * arc + 0.25 * hold,
    opacity: show * stow * (split && t > 0 ? motionEase((t - 0.72) / 0.23) : 1),
  };
}

function documentPathClear(pet, from, to, size, layout) {
  const { curve } = documentMotion(pet);
  const body = { left: -20 * size, top: -20 * size, right: 20 * size, bottom: 20 * size };
  const { left, right, top, bottom } = layout.area;
  const documentLayout = { ...layout, bounds: { left: left - body.left, right: right - body.right,
    top: top - body.top, bottom: bottom - body.bottom }, body };
  return clearSegment(from, to, documentLayout) &&
    clearSegment({ ...from, y: from.y - curve * size }, { ...to, y: to.y - curve * size }, documentLayout);
}

function overlayRectFits(rect, layout) {
  if (!layout) return false;
  const { left, top, right, bottom } = layout.area;
  return rect.left >= left && rect.top >= top && rect.right <= right && rect.bottom <= bottom &&
    !layout.obstacles.some((control) => rect.left < control.right && rect.right > control.left &&
      rect.top < control.bottom && rect.bottom > control.top);
}

function documentFrameFits(frame, size, layout) {
  const extent = 20 * size;
  return overlayRectFits({ left: frame.x - extent, right: frame.x + extent,
    top: frame.y - extent, bottom: frame.y + extent }, layout);
}

function paintDocument(ctx, frame) {
  const { bend, stock, accent, motif } = frame;
  const w = 11.5 - bend * 2.1;
  const curl = bend * 3.5;
  ctx.fillStyle = stock;
  ctx.lineWidth = 1;
  ctx.strokeStyle = "#343747";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(-w, -14);
  ctx.quadraticCurveTo(-1, -15 - curl, w - 6, -13 - curl);
  ctx.lineTo(w, -7 - curl);
  ctx.quadraticCurveTo(w - curl, 2, w, 14);
  ctx.quadraticCurveTo(-2, 13 + curl, -w, 14);
  ctx.quadraticCurveTo(-w + curl, 0, -w, -14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.moveTo(w - 6, -13 - curl);
  ctx.lineTo(w - 6, -7 - curl);
  ctx.lineTo(w, -7 - curl);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(-w + 3, -10, ["tab", "tile", "scan", "triad"].includes(motif) ? 8 : 5, 2.7);

  ctx.strokeStyle = "#4c5466";
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  const stride = ["wake", "wave", "ribbon", "veil"].includes(motif) ? 1.5 : 0;
  for (let i = 0; i < 3; i++) {
    const y = -4 + 4 * i;
    ctx.moveTo(-w + 3.5, y);
    ctx.quadraticCurveTo(0, y - curl - stride, w - (i === 2 ? 7 : 3), y - curl);
  }
  ctx.stroke();
  if (["star", "triad", "flame", "droplet", "pouch", "seal", "juggle"].includes(motif)) {
    ctx.fillRect(w - 6.4, 8.8, 4, 2.7);
  } else if (["tile", "door", "scan", "stack", "signal"].includes(motif)) {
    ctx.fillRect(-w + 3, 8.8, 2, 2);
    ctx.fillRect(-w + 6, 8.8, 2, 2);
  } else if (["wake", "wave", "ribbon", "veil", "feather", "arch"].includes(motif)) {
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-w + 3, 10);
    ctx.quadraticCurveTo(0, 7, w - 3, 9);
    ctx.stroke();
  }
}

function drawHandoffDocument(canvas, frame, size = 1) {
  if (!frame || frame.opacity <= 0) {
    canvas.hidden = true;
    return;
  }
  canvas.hidden = false;
  const ctx = canvas.getContext("2d");
  const mid = canvas.width / 2;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.translate(mid, mid);
  ctx.scale(mid / 22, mid / 22);
  ctx.rotate(frame.angle);
  paintDocument(ctx, frame);
  canvas.style.opacity = String(frame.opacity);
  canvas.style.transform = `translate3d(${frame.x}px,${frame.y}px,0) translate(-50%,-50%) scale(${size})`;
}
