"use strict";

// Local shapes are anchored at the joints where their secondary motion begins.
const ROO_SHAPES = {
  tail: "M1,-4 C-12,-2 -30,4 -46,11 L-46,13 C-24,11 -11,10 4,4Z",
  body: "M-19,0 C-23,-8 -17,-19 -8,-23 C3,-29 17,-26 21,-19 C25,-14 16,-5 8,1 C1,7 -12,8 -19,0Z",
  thigh: "M-5,-12 C1,-16 10,-13 10,-5 C9,0 6,4 1,6 L-2,10 L4,16 L12,16 Q15,17 13,20 L2,20 Q-2,19 -7,12 L-10,6 Q-11,1 -6,-3Z",
  forearm: "M1,-4 C5,-3 6,1 7,5 L13,6 Q16,7 14,10 L6,10 Q2,9 -2,3Z",
  head: "M-11,4 C-11,-2 -9,-7 -5,-8 C-8,-14 -9,-21 -5,-22 C-1,-22 1,-15 3,-9 C8,-15 12,-17 13,-14 C14,-10 11,-5 10,-4 L17,0 L22,7 Q23,11 19,11 L10,10 C4,13 -4,12 -11,7Z",
  belly: "M-15,2 C-16,-3 -11,-7 -4,-9 Q12,-13 20,-19 C18,-9 8,1 0,4 Q-9,6 -15,2Z",
};

const WHALE_SHAPES = {
  fluke: "M2,-5 C-7,-5 -10,-11 -24,-17 C-26,-12 -21,-5 -15,-1 C-23,0 -28,3 -31,9 C-21,11 -15,8 -11,5 C-8,6 -6,9 -4,12 C1,6 5,2 2,-5Z",
  body: "M-32,2 C-25,3 -26,-8 -18,-16 C-10,-26 16,-26 27,-18 C37,-10 36,6 29,13 C19,24 -11,21 -22,13 C-27,9 -29,5 -32,2Z",
  belly: "M-24,6 C-12,10 -8,11 2,11 C16,11 24,8 33,3 C31,13 25,19 13,20 C-4,22 -17,16 -24,6Z",
  fin: "M-2,-3 C1,-5 5,-3 6,1 C5,8 0,13 -8,15 C-11,16 -12,13 -10,11 Q-5,6 -2,-3Z",
};

const MARK_SHAPES = {
  ghost: "M-30,4 C-30,0 -24,-5 -23,-16 C-22,-31 -12,-39 0,-39 C14,-39 25,-30 27,-16 C31,-2 25,13 20,19 Q14,25 7,18 Q1,26 -7,19 Q-16,24 -21,15 C-29,15 -33,11 -30,4Z",
  buddy: "M-28,-1 L-37,-23 Q-39,-29 -33,-29 L-17,-28 Q-3,-33 11,-32 L23,-47 Q28,-53 31,-44 L35,-24 C41,-12 36,4 28,13 C16,25 -5,27 -20,16 Q-26,11 -28,-1Z",
  screen: "M-23,-7 C-19,-18 -3,-26 12,-24 C24,-24 30,-16 30,-6 C31,5 21,15 9,17 C-4,20 -23,13 -25,2Z",
};

const BIRD_SHAPES = {
  duckBody: "M-23,1 C-27,-5 -26,-11 -22,-15 Q-18,-10 -12,-9 C-8,-18 12,-22 21,-11 C29,-4 25,9 15,15 C3,22 -16,16 -23,1Z",
  duckHead: "M-17,0 C-19,-12 -12,-19 -5,-20 Q-7,-27 -2,-26 L4,-21 Q9,-26 12,-24 L11,-18 C21,-15 24,-1 19,7 C16,14 -8,18 -15,9Z",
  duckWing: "M-13,-3 C-8,-11 6,-10 12,-4 Q19,-9 17,-1 C13,12 -9,13 -13,-3Z",
  bill: "M10,0 Q20,-4 29,1 C34,4 28,9 24,10 Q15,10 10,6Z",
  web: "M-4,-8 Q1,-9 4,-7 L4,-1 Q12,-2 12,3 Q11,6 6,5 Q3,8 -2,5 Q-8,7 -9,3 L-5,0Z",
  gooseBody: "M-30,4 L-38,11 Q-26,12 -22,8 C-10,16 5,14 12,7 C18,3 17,-4 16,-11 Q17,-21 27,-26 C33,-25 40,-28 43,-33 Q42,-35 33,-32 C28,-39 20,-36 17,-31 C8,-25 7,-14 4,-8 C-9,-10 -21,-5 -30,4Z",
  gooseWing: "M-15,4 C-25,-2 -33,-16 -34,-31 L-25,-26 L-26,-37 L-15,-30 L-15,-40 L-7,-35 L-7,-42 C3,-36 11,-22 14,-11 Q9,0 -15,4Z",
};

function paintRoo(ctx, art, motion) {
  const { lift, reach, compression, sleep, blink, signal, follow, profile } = motion;
  const ivory = "#faf2df";
  ctx.translate(2, lift * 0.63);
  function part(name, x, y, angle, fill, width = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(width, 1);
    calicoPath(ctx, art[name], fill);
    ctx.restore();
  }
  part("tail", -14 + sleep * 4, -8 + sleep * 4, follow * -0.34 + sleep * -0.13, "#d7c0a2");
  part("thigh", -8 + reach * 0.39 + sleep * 5, -15 - compression * 5 - 3 * sleep,
    reach * -0.023 + sleep * 0.95, "#c9aa86");
  ctx.save();
  ctx.translate(1, -14 + sleep * 9);
  ctx.rotate(reach * -0.023 + sleep * 0.13);
  ctx.scale(1 + sleep * 0.17, 1 - sleep * 0.38 - compression * 0.26);
  calicoPath(ctx, art.body, ivory);
  calicoPath(ctx, art.belly, "#e0c9ac", false);
  ctx.restore();
  part("thigh", -14 + reach * 0.53 + sleep * 5, -13 - sleep * 4, reach * -0.032 + sleep * 0.95, ivory);
  part("forearm", 14 + reach * 0.31, -29 + sleep * 24, -signal * 0.67 + reach * 0.025, "#ebd8b9");
  ctx.save();
  ctx.translate(18 + reach * 0.49 - profile * 10, -36 + sleep * 28 + compression * 6);
  ctx.rotate(reach * -0.018 + sleep * 0.39 + follow * 0.11);
  ctx.scale(1 - profile * 0.17, 1);
  calicoPath(ctx, art.head, ivory);
  ellipse(ctx, 7, 0.5, 1.6, 0.55 + 1.45 * (1 - blink), CALICO_INK);
  ellipse(ctx, 20, 7, 1.7, 1.2, CALICO_INK);
  ctx.restore();
}

function paintWhale(ctx, art, motion) {
  const { lift, reach, compression, sleep, blink, signal, follow, profile, rear } = motion;
  const coat = "#607e9c";
  ctx.translate(0, -24 + lift + sleep * 11);
  ctx.rotate(reach * -0.016 + follow * 0.06 + sleep * 0.17);
  ctx.scale(1 - profile * 0.16, 1 - sleep * 0.17 - compression * 0.19);
  ctx.save();
  ctx.translate(-27, 1 + sleep * 2);
  ctx.rotate(follow * 0.68 - sleep * 0.4);
  ctx.scale(0.89, 0.91);
  calicoPath(ctx, art.fluke, "#496681");
  ctx.restore();
  calicoPath(ctx, art.body, coat);
  calicoPath(ctx, art.belly, "#d2e1e7", false);
  ctx.save();
  ctx.translate(7 + rear * -9, 8);
  ctx.rotate(-signal * 0.83 + follow * 0.26 + sleep * 0.5);
  calicoPath(ctx, art.fin, "#496681");
  ctx.restore();
  ctx.globalAlpha = 1 - rear;
  ellipse(ctx, 23, -6, 1.9, 0.55 + (1 - blink) * 1.9, CALICO_INK);
  ctx.strokeStyle = "#41536a";
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(26, 3); ctx.quadraticCurveTo(31, 5, 33, 1);
  ctx.stroke();
}

function paintGhost(ctx, art, motion) {
  const { lift, compression, sleep, blink, signal, follow, rear } = motion;
  ctx.translate(-3 + signal * 5, -29 + lift * 0.28 + sleep * 18);
  ctx.rotate(-follow * 0.14 + sleep * 0.36);
  ctx.scale(0.99 + sleep * 0.2, 1 - sleep * 0.48 - compression * 0.28);
  // The backlit seam keeps the hood readable on the dark overlay.
  calicoPath(ctx, art.ghost, "#171825", false);
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = "#666680";
  ctx.stroke(art.ghost);
  ctx.save();
  ctx.globalAlpha = (1 - rear) * 0.88;
  ellipse(ctx, 4 + signal * 3, -15, 3.2, 1 + (1 - blink) * 4.1, "#c4c6dd");
  ellipse(ctx, 15 + signal * 3, -14, 3.2, 1 + (1 - blink) * 4.1, "#c4c6dd");
  ctx.restore();
}

function paintCloud(ctx, art, motion) {
  const { lift, reach, compression, sleep, blink, signal, follow, rear } = motion;
  ctx.translate(0, -25 + lift + sleep * 12);
  ctx.scale(1 + sleep * 0.24 - compression * 0.06, 1 - sleep * 0.45 - compression * 0.19);
  ellipse(ctx, -17 - reach * 0.11, 1 + follow * 3, 14, 15, "#bccaf0");
  ellipse(ctx, 21 + reach * 0.16, 4 - follow * 3.5, 14, 14, "#d9e3fa");
  ellipse(ctx, -6 + signal * 2, -12 - follow * 3, 21, 15, "#e5ebf9");
  ellipse(ctx, 9, -8 + follow, 20, 20, "#edf3ff");
  ellipse(ctx, 1, 4, 27, 18, "#eef3ff");
  ctx.globalAlpha = 1 - rear;
  for (const eye of [-8, 10]) ellipse(ctx, eye + signal * 4, 2 + sleep * 4, 3.8, 1 + 5 * (1 - blink), "#8799ec");
}

function paintBuddy(ctx, art, motion) {
  const { lift, reach, compression, sleep, blink, signal, follow, rear } = motion;
  ctx.translate(-2, -21 + lift * 0.34 + sleep * 12);
  ctx.rotate(-0.15 + follow * 0.18 + sleep * 0.58);
  ctx.scale(0.86 + reach * 0.013, 0.88 - sleep * 0.36 - compression * 0.18);
  for (const side of [-1, 1]) {
    ellipse(ctx, side * 13, 20 + side * follow * 4, 6, 5, "#584891");
  }
  calicoPath(ctx, art.buddy, "#faf5ff");
  const face = ctx.createLinearGradient(-9, -23, 15, 16);
  face.addColorStop(0, "#6354ef");
  face.addColorStop(1, "#258b9b");
  calicoPath(ctx, art.screen, face, false);
  ctx.globalAlpha = 1 - rear;
  for (const eye of [-8, 9]) ellipse(ctx, eye + signal * 2, -3, 2.7, 1.05 + 4 * (1 - blink), "#fbf6ff", -0.5);
}

function paintPanda(ctx, art, motion) {
  const { lift, reach, compression, sleep, blink, signal, profile, rear, step, follow } = motion;
  const ivory = "#f8ebd8";
  const sable = "#3d3535";
  ctx.translate(0, -8 + lift * 0.38);
  for (const side of [-1, 1]) {
    const stride = side * step * (1 - sleep);
    ellipse(ctx, 11 * side + stride * 5 + reach * side * 0.23, 7 - Math.max(0, stride) * 3 - sleep * 5, 8, 5.5, sable);
  }
  ctx.save();
  ctx.translate(-4, -12 + sleep * 7);
  ctx.scale(1 + sleep * 0.18, 1 - sleep * 0.32 - compression * 0.31);
  ellipse(ctx, 0, 0, 22, 20, sable);
  ellipse(ctx, 3, 3.5, 17, 13, ivory);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * 16, -8);
    ctx.rotate(side * 0.33 + follow * side - signal * 0.55);
    ellipse(ctx, side * 3, 4, 6, 12, sable);
    ctx.restore();
  }
  ctx.restore();
  ctx.save();
  ctx.translate(3 + reach * 0.44 + sleep * 21 - profile * 6, -39 + sleep * 30 + compression * 6);
  ctx.rotate(-reach * 0.016 + sleep * 0.52);
  ctx.scale(0.93 - profile * 0.07, 0.93 - sleep * 0.16);
  for (const side of [-1, 1]) {
    ellipse(ctx, side * 17, -13, 8, 8, sable);
    ellipse(ctx, side * 17, -13, 4.1, 4.8, "#644e47");
  }
  ellipse(ctx, 0, 0, 23, 19, "#b19686");
  ellipse(ctx, 0, -0.7, 22.3, 18.2, ivory);
  ctx.globalAlpha = 1 - rear;
  for (const side of [-1, 1]) {
    const rotation = side * 0.48;
    ellipse(ctx, side * 9.6, 1.2, 6.1, 8.1, sable, rotation);
    ellipse(ctx, side * 9 + 1.2, 0, 2.5, 0.55 + (1 - blink) * 2.35, "#ffeddf");
    if (blink < 0.6) ellipse(ctx, side * 9 + 1.55, 0, 1.4, 1.8, sable);
  }
  ellipse(ctx, 1.25, 6, 2.1, 1.6, sable);
  ellipse(ctx, 1.1, 10, 2.8, 0.8, "#955b4a");
  ctx.restore();
}

function paintDuck(ctx, art, motion) {
  const { lift, reach, compression, sleep, blink, signal, follow, profile, rear, step } = motion;
  ctx.translate(0, lift * 0.5);
  for (const direction of [-1, 1]) {
    ctx.save();
    ctx.translate(direction * 9 + step * direction * 5, 0 - Math.max(0, step * direction) * 3.4 - 5 * sleep);
    calicoPath(ctx, art.web, "#ea8b29");
    ctx.restore();
  }
  ctx.save();
  ctx.translate(-4, -9 + sleep * 2);
  ctx.rotate(follow * 0.11);
  ctx.scale(1 + sleep * 0.15, 1 - compression * 0.25 - sleep * 0.30);
  calicoPath(ctx, art.duckBody, "#f3bd32");
  ctx.restore();
  ctx.save();
  ctx.translate(8 + reach * 0.38 - profile * 4 + sleep * 3, -33 + 22 * sleep + compression * 5);
  ctx.rotate(signal * -0.22 + sleep * 0.68);
  ctx.scale(0.95, 0.95);
  calicoPath(ctx, art.duckHead, "#ffcb3d");
  ctx.globalAlpha = 1 - rear;
  calicoPath(ctx, art.bill, "#ef902e");
  ellipse(ctx, 10, -5, 1.9, 0.45 + 2.6 * (1 - blink), CALICO_INK);
  ctx.restore();
  ctx.save();
  ctx.translate(-3 + sleep * 15, -10 - sleep * 2);
  ctx.rotate(follow * 0.24 - signal * 0.65 - sleep * 0.42);
  calicoPath(ctx, art.duckWing, "#ffd453");
  ctx.restore();
}

function paintGoose(ctx, art, motion) {
  const { lift, reach, compression, sleep, blink, signal, follow, profile, rear } = motion;
  ctx.translate(-3, -12 + lift * 0.67 + sleep * 5);
  ctx.rotate(-0.13 - reach * 0.016 + sleep * 0.08);
  ctx.scale(0.91 - profile * 0.14, 0.91 - sleep * 0.24 - compression * 0.19);
  ctx.save();
  ctx.translate(0, -4);
  ctx.rotate(0.39 + follow * 0.64 + sleep * 0.67);
  ctx.scale(0.83, 0.83);
  calicoPath(ctx, art.gooseWing, "#454a58");
  ctx.restore();
  calicoPath(ctx, art.gooseBody, "#242935");
  ctx.save();
  ctx.translate(-5 + sleep * 19, -1 + sleep * 5);
  ctx.rotate(-0.22 - follow * 0.68 - signal * 0.23 + sleep * 1.29);
  ctx.scale(1, 1 - sleep * 0.39);
  calicoPath(ctx, art.gooseWing, "#303542");
  ctx.restore();
  ctx.globalAlpha = (1 - rear) * (1 - sleep);
  ellipse(ctx, 26, -31, 1, 0.4 + 0.7 * (1 - blink), "#eddbc4");
}

const SYMBOL_CUTOUTS = {
  cursor: {
    body: "M0,-26 L24,-12 L24,14 L0,28 L-24,14 L-24,-12Z",
    near: "M0,-26 L24,-12 L0,2 L-24,-12Z",
    far: "M24,-12 L24,14 L0,28 L0,2Z",
    color: "#d5d5dd", light: "#f4f2f6", shade: "#a19fb2", eye: "#575569",
  },
  pi: {
    body: "M-23,-19 L23,-19 L23,-9 L17,-9 L17,5 Q17,9 22,9 L22,16 L13,16 Q6,16 6,7 L6,-9 L-5,-9 L-5,17 L-16,17 L-16,-9 L-23,-9Z",
    near: "M-22,-18 L22,-18 L22,-15 L-22,-15Z",
    color: "#efc7a0", light: "#ffe3c1", shade: "#ab735d", eye: "#57434c",
  },
  kimi: {
    body: "M-20,-23 L-10,-23 L-10,-2 L10,-23 L23,-23 L2,0 L23,24 L10,24 L-10,3 L-10,24 L-20,24Z",
    near: "M-19,-22 L-14,-22 L-14,23 L-19,23Z",
    color: "#f1ece5", light: "#fff9fa", shade: "#a5b8e9", eye: "#343744",
  },
  gemini: {
    body: "M0,-28 Q5,-6 28,0 Q6,5 0,28 Q-6,6 -28,0 Q-5,-5 0,-28Z",
    near: "M0,-28 Q5,-6 28,0 Q12,-2 0,6 Q3,-10 0,-28Z",
    far: "M0,28 Q-6,6 -28,0 Q-13,3 0,-5 Q-4,12 0,28Z",
    color: "#978df2", light: "#e39aee", shade: "#7198e5", eye: "#3f2d72",
  },
  opencode: {
    body: "M-23,-23 L23,-23 L23,23 L-23,23Z M-13,-12 L-13,12 L13,12 L13,-12Z",
    near: "M-23,-23 L23,-23 L23,-16 L-23,-16Z",
    far: "M-23,15 L23,15 L23,23 L-23,23Z",
    color: "#e8e1d6", light: "#f9f7ed", shade: "#9d8c84", eye: "#50444a",
  },
};

function symbolCutout(symbol) {
  const { body, near, far, color, light, shade, eye } = SYMBOL_CUTOUTS[symbol];
  return {
    shapes: far ? { body, near, far } : { body, near },
    paint(ctx, art, motion) {
      const { lift, reach, compression, sleep, blink, signal, follow, profile, rear, step } = motion;
      const stalks = symbol === "pi" || symbol === "opencode";
      ctx.translate(0, -25 + lift * 0.66 + sleep * 12.5);
      ctx.rotate(follow * (symbol === "cursor" ? 0.61 : 0.31) + sleep * (symbol === "pi" ? 0.3 : 0.61));
      ctx.scale(1 - profile * 0.16 + sleep * 0.12, 1 - sleep * 0.36 - compression * 0.24);
      if (stalks) {
        for (const direction of [-1, 1]) {
          ellipse(ctx, direction * (11 + step * 3), 26 - Math.max(0, step * direction) * 4, 5.3, 3.6, shade);
        }
      }
      calicoPath(ctx, art.body, color);
      calicoPath(ctx, art.near, light, false);
      if (art.far) calicoPath(ctx, art.far, shade, false);
      ctx.globalAlpha = 1 - rear;
      const eyeY = symbol === "cursor" ? 3 : symbol === "pi" ? -13 : 0;
      if (symbol === "opencode" || symbol === "kimi") {
        const x = symbol === "kimi" ? 16 + Math.max(0, signal) * 6 : signal * 7;
        const y = symbol === "kimi" ? -22 + signal * 5 + sleep * 15 : -signal * 12;
        ellipse(ctx, x, y, 5.2, 1.1 + 4.1 * (1 - blink), symbol === "kimi" ? "#549bff" : shade);
        if (blink < 0.75) ellipse(ctx, x + 1.2, y - 0.45, 1.48, 1.75, eye);
      } else {
        for (const offset of [-1, 1]) {
          ellipse(ctx, 6 * offset + reach * 0.22 + signal * 2, eyeY + (symbol === "cursor" ? 2.5 * offset : 0),
            1.85, 0.5 + (1 - blink) * 1.9, eye);
        }
      }
    },
  };
}

const CUTOUT_CREATURES = {
  "archive-roo": { shapes: ROO_SHAPES, paint: paintRoo },
  "archive-deepseek": { shapes: WHALE_SHAPES, paint: paintWhale },
  "archive-kiro": { shapes: MARK_SHAPES, paint: paintGhost },
  "archive-gemini": { shapes: {}, paint: paintCloud },
  "archive-codebuddy": { shapes: MARK_SHAPES, paint: paintBuddy },
  "archive-pi": { shapes: {}, paint: paintPanda },
  "archive-opencode": { shapes: BIRD_SHAPES, paint: paintDuck },
  "archive-goose": { shapes: BIRD_SHAPES, paint: paintGoose },
  "archive-kimi": symbolCutout("kimi"),
  "extra-brand-icons-cursor": symbolCutout("cursor"),
  "extra-brand-icons-gemini-color": symbolCutout("gemini"),
  "extra-brand-icons-opencode": symbolCutout("opencode"),
  "extra-brand-icons-pi": symbolCutout("pi"),
};

function creaturePlayer(canvas, pet) {
  const ctx = canvas.getContext("2d");
  const { shapes, paint } = CUTOUT_CREATURES[pet.id];
  const physics = MASCOT_PHYSICS[pet.id];
  const Path = canvas.ownerDocument.defaultView.Path2D;
  const art = Object.fromEntries(Object.entries(shapes)
    .map(([name, shape]) => [name, new Path(shape)]));
  let action = "";
  let start = 0;
  let last = 0;
  let yaw = 1;
  let rear = 0;
  let visible = Array(8).fill(0);
  let from = visible;
  canvas.dataset.petArt = pet.id;
  return {
    set(next, time) {
      if (next === action) return;
      from = visible;
      action = next;
      start = time;
    },
    frame(time, still, face = 1, distance, away = 0, effect) {
      const age = still ? 0 : Math.max(0, time - start);
      const dt = clampUnit((time - last) / 45);
      last = time;
      yaw = still ? face : yaw + (face - yaw) * dt * 0.45;
      rear = still ? 0 : rear + (away - rear) * dt * 0.38;
      const travel = ["walk", "retreat"].includes(action);
      const jump = ["hop", "arrive", "celebrate"].includes(action);
      const travelDistance = distance ?? age / 22;
      const phase = (travelDistance % physics[1]) / physics[1];
      const breathing = still ? 0 : Math.sin(time / 392);
      const base = rigPose(action, age);
      let lift = base.lift;
      let reach = 0;
      let compression = base.stretch;
      let follow = breathing * 0.13;
      let step = 0;
      if (!still && jump) {
        [lift, reach, compression] = calicoJump(age);
        if (physics[0] === "glide" || physics[0] === "drift") lift *= 0.86;
        follow = Math.sin(age / 92) * 0.4 * Math.sin(Math.PI * clampUnit(age / 760));
      } else if (!still && travel) {
        if (pet.id === "archive-roo") {
          const leap = Math.sin(Math.PI * clampUnit((phase - 0.16) / 0.68));
          lift = -11 * leap;
          reach = 8 * leap - 3 * Math.cos(phase * Math.PI * 2);
          compression = 0.31 * Math.cos(phase * Math.PI * 2);
          follow = Math.sin(phase * Math.PI * 2 - 0.75) * 0.62;
        } else {
          const gait = mascotStride(physics, travelDistance);
          lift = gait.lift;
          reach = gait.lean;
          follow = gait.tail * 2.35 + gait.stride * 0.18;
          step = gait.stride;
        }
      }
      const sleep = action === "sleep" ? 1 : 0;
      const blink = Math.max(sleep, base.eyes, still ? 0 : 1 - Math.abs(time % 3800 - 3520) / 110);
      const target = [lift, reach, compression, sleep, blink, base.paw, follow, step];
      const blend = still ? 1 : easeOut(age / (sleep || from[3] > 0.05 ? 650 : 180));
      visible = target.map((value, i) => from[i] + (value - from[i]) * blend);
      const [y, x, squash, rest, eye, signal, lag, stride] = visible;
      const side = yaw < 0 ? -1 : 1;
      ctx.clearRect(0, 0, PET_WIDTH, PET_HEIGHT);
      ellipse(ctx, 60, 90, 27 + y * 0.28 + rest * 5, 3, "#171a323d");
      ctx.save();
      ctx.translate(60, 83);
      ctx.scale(side, 1);
      paint(ctx, art, { lift: y, reach: x, compression: squash + rest * breathing * 0.06, sleep: rest,
        blink: eye, signal, follow: lag, profile: 1 - Math.abs(yaw), rear, step: stride });
      ctx.restore();
      paintSleepLetters(ctx, time, still, rest, -side);
      if (!still && effect) paintTheatricalAccent(ctx, effect, side);
    },
  };
}
