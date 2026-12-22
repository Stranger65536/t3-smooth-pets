"use strict";

// Prop, release pose, tint, release frame, reach, opening, receiver gait, rise, rhythm.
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

function handoffProfile(pet) {
  return HANDOFF_PROFILES[pet?.id] ?? IMPORT_HANDOFF;
}

function handoffSender(pet, age, reveal) {
  const [prop, pose, color, release, reach] = handoffProfile(pet);
  const card = pet.id === "archive-codex" ? taskCardBeat(age) : null;
  if (card && age < release + 90) return { pose: card.pose, effect: { ...card, kind: "task-card" } };
  const phase = clampUnit((age - (release - 140)) / 540);
  return {
    pose: age < release - 125 ? "wait" : age < release + 390 ? pose : "idle",
    effect: phase > 0 && phase < 1 ? { kind: "handoff", prop, color, reach, phase, reveal } : null,
  };
}

function handoffReceiver(sender, receiver, age, from, seat, reveal, stationary = false) {
  const [, , , release] = handoffProfile(sender);
  const [, , color, , , , gait, rise, rhythm] = handoffProfile(receiver);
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
  const impact = (age - release - (gait === "float" || gait === "swim" ? 510 : 430)) / 220;
  const receive = stationary && progress >= 0.24 && progress < 0.86;
  return {
    x, y, opacity: motionEase(progress * (reveal ? 3.5 : stationary ? 6 : 4)),
    scale: reveal ? 0.64 + 0.36 * motionEase(progress * 1.8) : 1,
    clip: reveal ? Math.round(66 * (1 - motionEase(progress * 2.2))) : 0,
    pose: landed ? null : stationary ? "present" : pose,
    receive,
    effect: receive
      ? { kind: "handoff", prop: "seal", color, reach: 0, phase: (progress - 0.24) / 0.62, reveal: false, landing: true }
      : impact > 0 && impact < 1 && !stationary
      ? { kind: "handoff", prop: gait === "swim" ? "wake" : planted ? "chip" : "pulse",
        color, reach: 4, phase: impact, reveal: false, landing: true } : null,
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

function paintHandoff(ctx, effect, face) {
  const { phase, prop, reach, color, reveal, landing } = effect;
  const travel = motionEase(phase);
  const flow = Math.sin(Math.PI * phase);
  ctx.save();
  const originY = { pouch: 76, wake: 87, ribbon: 59, door: 51, triad: 55, stack: 62 }[prop] ?? 65;
  const arc = prop === "pouch" || prop === "wake" ? 4 : 13;
  ctx.translate(60 + face * (landing ? 0 : 12 + reach * travel), landing ? 89 : originY - flow * arc);
  ctx.scale(face, 1);
  ctx.globalAlpha = Math.min(1, flow * 1.8);
  ctx.lineWidth = 1.7;
  ctx.lineCap = "round";
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  if (reveal) {
    ctx.save();
    ctx.globalAlpha *= 0.66;
    ctx.beginPath();
    ctx.ellipse(0, 0, 5 + flow * 10, 8 + flow * 15, 0.18, -Math.PI * 0.8, Math.PI * 0.83);
    ctx.stroke();
    ctx.restore();
  }
  if (prop === "pouch" || prop === "sprout" || prop === "droplet" || prop === "flame" || prop === "bubble") {
    ctx.beginPath();
    if (prop === "pouch") {
      ctx.moveTo(-10, -2);
      ctx.quadraticCurveTo(0, 14, 10, -2);
      ctx.quadraticCurveTo(0, -9, -10, -2);
    } else if (prop === "sprout") {
      ctx.moveTo(0, 8);
      ctx.quadraticCurveTo(-1, -4, 9, -9);
      ctx.quadraticCurveTo(9, 0, 0, 2);
      ctx.quadraticCurveTo(-8, 1, -10, -6);
      ctx.quadraticCurveTo(-1, -6, 0, 2);
    } else if (prop === "flame" || prop === "droplet") {
      ctx.moveTo(0, -10);
      ctx.bezierCurveTo(2, -4, 8, 1, 6, 5);
      ctx.bezierCurveTo(3, 11, -8, 9, -7, 2);
      if (prop === "flame") ctx.quadraticCurveTo(-2, 3, 0, -10);
      else ctx.quadraticCurveTo(-5, -2, 0, -10);
    } else {
      ctx.ellipse(0, -2, 9, 6, -0.18, 0, Math.PI * 2);
    }
    ctx.stroke();
    if (prop === "bubble") ellipse(ctx, -6, 7, 2, 1.8, color);
    if (prop === "droplet") ellipse(ctx, 6 + flow * 6, 5 - flow * 5, 1.8, 2.8, color);
  } else if (["tab", "tile", "card", "seal", "stem", "stack", "scan", "door"].includes(prop)) {
    ctx.rotate((travel - 0.45) * (prop === "stem" ? 1.8 : 0.8));
    const width = prop === "stem" || prop === "scan" ? 15 : 10;
    ctx.strokeRect(-width / 2, -5, width, 10);
    ctx.fillRect(-width / 2 + 2, -1, width - 4, prop === "stack" ? 4 : 2);
    if (prop === "stack" || prop === "scan") ctx.strokeRect(-width / 2 + 2, -9, width - 4, 4);
    if (prop === "seal") ellipse(ctx, 1, 3, 2, 2, color);
  } else if (["wake", "wave", "ribbon", "veil", "feather", "arch", "line"].includes(prop)) {
    for (let i = 0; i < (prop === "line" ? 1 : 3); i++) {
      const dy = i * 4;
      ctx.beginPath();
      ctx.moveTo(-14 + i * 3, dy + 3);
      ctx.bezierCurveTo(-4, dy - 13 * flow, 5, dy + 9 * flow, 13 - i * 2, dy - (prop === "arch" ? 8 : 1));
      ctx.stroke();
    }
  } else {
    const count = prop === "triad" || prop === "juggle" || prop === "signal" ? 3 : prop === "droplet" ? 5 : 4;
    for (let i = 0; i < count; i++) {
      const a = i * Math.PI * 2 / count + travel * (prop === "juggle" ? 2 : 0.9);
      const radius = 4 + 10 * flow;
      const x = Math.cos(a) * radius;
      const y = Math.sin(a) * radius;
      if (["star", "chip", "triad", "spark", "signal"].includes(prop)) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(a);
        ctx.fillRect(-2.2, -2.2, 4.4, 4.4);
        ctx.restore();
      } else ellipse(ctx, x, y, prop === "cloud" ? 4 : 2.4, prop === "flame" ? 5 : 2.5, color, a);
    }
  }
  ctx.restore();
}
