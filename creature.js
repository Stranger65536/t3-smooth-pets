"use strict";

// Local shapes are anchored at the joints where their secondary motion begins.
const ROO_SHAPES = {
  body: "M-24,0 C-25,-13 -14,-23 -7,-25 C-1,-29 0,-34 4,-36 C10,-40 16,-35 18,-29 C19,-25 22,-20 22,-16 C22,-9 17,-5 10,0 C4,7 -5,13 -15,11 C-21,10 -24,6 -24,0Z",
  brisket: "M-12,8 C-3,6 0,0 4,-9 C7,-14 11,-18 13,-24 C17,-25 20,-20 20,-15 C19,-8 13,-3 8,2 C3,7 -5,12 -12,8Z",
  toes: "M-5,1 C-6,-2 -4,-5 0,-5 C3,-4 6,-2 12,-2 L20,-1 Q23,0 21,3 L11,4 L-2,5 Q-6,5 -5,1Z",
  head: "M-12,1 C-9,-3 -8,-8 -4,-9 C0,-12 8,-10 12,-4 L24,5 Q27,8 23,10 L16,11 L7,8 C2,10 -8,9 -12,4Z",
  ear: "M-3,3 C-8,-2 -8,-12 -5,-19 Q-2,-23 1,-18 C5,-14 6,-2 2,3Z",
};

const WHALE_SHAPES = {
  stock: "M3,-5 C-3,-7 -9,-4 -16,-2 L-16,3 C-7,6 -2,7 3,6Z",
  fluke: "M2,-2 C-2,-4 -3,-8 -3,-12 C-4,-16 -9,-18 -14,-18 Q-12,-14 -14,-9 Q-14,-5 -9,-1 C-14,1 -18,5 -19,12 Q-10,11 -6,7 Q-3,3 2,3Z",
  body: "M-31,2 C-24,0 -22,-8 -15,-14 C-8,-21 5,-25 15,-23 C19,-22 30,-19 33,-10 C38,0 34,10 27,15 C16,23 -8,21 -19,12 C-25,7 -27,5 -31,5Z",
  belly: "M-24,6 C-12,10 -8,11 2,11 C16,11 24,8 33,3 C31,13 25,19 13,20 C-4,22 -17,16 -24,6Z",
  fin: "M-3,-3 C2,-5 6,-3 6,0 C3,6 -1,11 -9,14 C-13,15 -16,14 -13,11 Q-8,6 -3,-3Z",
  dorsal: "M-13,1 Q-8,-8 -6,-12 Q-1,-13 1,-5 Q3,-1 9,0Z",
};

const WHALE_COATS = {
  running: { back: "#607e9c", fin: "#496681", belly: "#d2e1e7", accent: "#41536a", torsoDepth: 0.85, dorsalHeight: 0.78 },
  desktop: { back: "#383f50", fin: "#47546e", belly: "#f4f3ef", accent: "#f4f3ef", torsoDepth: 0.87, dorsalHeight: 1.18, eyePatch: true },
  blue: { back: "#4b65ee", fin: "#3a4cc4", belly: "#a9b7ff", accent: "#232c7c", torsoDepth: 0.99, dorsalHeight: 0.72 },
};

const MARK_SHAPES = {
  ghost: "M-30,4 C-30,0 -24,-5 -23,-16 C-22,-31 -12,-39 0,-39 C14,-39 25,-30 27,-16 C31,-2 25,13 20,19 Q14,25 7,18 Q1,26 -7,19 Q-16,24 -21,15 C-29,15 -33,11 -30,4Z",
  buddy: "M-28,-1 L-37,-23 Q-39,-29 -33,-29 L-17,-28 Q-3,-33 11,-32 L23,-47 Q28,-53 31,-44 L35,-24 C41,-12 36,4 28,13 C16,25 -5,27 -20,16 Q-26,11 -28,-1Z",
  screen: "M-23,-7 C-19,-18 -3,-26 12,-24 C24,-24 30,-16 30,-6 C31,5 21,15 9,17 C-4,20 -23,13 -25,2Z",
};

const BIRD_SHAPES = {
  duckBody: "M-23,1 C-27,-5 -26,-11 -22,-15 Q-18,-10 -12,-9 C-8,-18 12,-22 21,-11 C29,-4 25,9 15,15 C3,22 -16,16 -23,1Z",
  duckHead: "M-17,0 C-19,-12 -12,-19 -5,-20 Q-7,-27 -2,-26 L4,-21 Q9,-26 12,-24 L11,-18 C21,-15 24,-1 19,7 C16,14 -8,18 -15,9Z",
  duckWing: "M2,-2 C0,-8 -8,-7 -14,-4 C-20,1 -23,4 -27,8 Q-25,13 -19,10 Q-17,13 -13,10 Q-10,12 -6,7 Q1,6 2,-2Z",
  duckPrimaries: "M0,-3 C-6,-3 -11,0 -20,6 Q-23,10 -21,12 L-12,9 Q-11,12 -7,10 Q0,7 3,2Z",
  bill: "M10,0 Q20,-4 29,1 C34,4 28,9 24,10 Q15,10 10,6Z",
  web: "M-4,-8 Q1,-9 4,-7 L4,-1 Q12,-2 12,3 Q11,6 6,5 Q3,8 -2,5 Q-8,7 -9,3 L-5,0Z",
  gooseBody: "M-30,4 L-38,11 Q-26,12 -22,8 C-10,16 5,14 12,7 C18,3 16,-5 11,-7 C2,-13 -18,-7 -30,4Z",
  gooseNeck: "M-6,5 C-5,-5 -2,-14 6,-24 C9,-29 17,-32 22,-25 Q30,-28 32,-26 C29,-21 22,-18 16,-19 C6,-14 5,-4 7,5Z",
  gooseWing: "M-15,4 C-25,-2 -33,-16 -34,-31 L-25,-26 L-26,-37 L-15,-30 L-15,-40 L-7,-35 L-7,-42 C3,-36 11,-22 14,-11 Q9,0 -15,4Z",
};

function paintRoo(ctx, art, motion) {
  const { lift, reach, compression, sleep, blink, signal, follow, profile, travel, phase, jump } = motion;
  const ivory = "#fbf8ef";
  const rise = lift * 0.56;
  ctx.translate(2, rise);
  function part(name, x, y, angle, fill, width = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(width, 1);
    calicoPath(ctx, art[name], fill);
    ctx.restore();
  }
  const flight = clampUnit(-lift / 12);
  const push = flight * (travel ? 1 - easeOut((phase - 0.17) / 0.31) : easeOut(reach / 12));
  const tuck = Math.max(sleep, flight - push * 0.7);
  const contactPhase = (phase + 0.16) % 1;
  const groundSpan = 0.32;
  const swingProgress = clampUnit((contactPhase - groundSpan) / (1 - groundSpan));
  const swing = swingProgress * swingProgress * (3 - 2 * swingProgress);
  const stance = travel && !jump ? (contactPhase < groundSpan ? groundSpan / 2 - contactPhase :
    (swing - 0.5) * groundSpan) * MASCOT_PHYSICS["archive-roo"][1] : 0;
  const torso = { x: reach * 0.32 + sleep * 2, y: -15 + compression * 4 + sleep * 8 };
  const angle = reach * -0.028 + sleep * 0.88 + follow * 0.11;
  const local = (x, y) => [torso.x + Math.cos(angle) * x - Math.sin(angle) * y,
    torso.y + Math.sin(angle) * x + Math.cos(angle) * y];
  const tailRoot = local(-19, 1);
  const tailInset = local(-11, -5);
  const tailEnd = [-56 + sleep * 9, 6 - rise * (1 - flight) - flight * 14 + follow * 6];
  ctx.beginPath();
  ctx.moveTo(...tailInset);
  ctx.bezierCurveTo(tailRoot[0] - 11, tailRoot[1] + 3, tailEnd[0] + 17, tailEnd[1] - 3, ...tailEnd);
  ctx.quadraticCurveTo(tailEnd[0] - 2, tailEnd[1] + 2, tailEnd[0] + 6, tailEnd[1] + 2);
  ctx.bezierCurveTo(tailEnd[0] + 17, tailEnd[1] + 3, tailRoot[0] - 5, tailRoot[1] + 10, ...local(-11, 5));
  ctx.closePath();
  ctx.fillStyle = "#e5dbc8";
  ctx.strokeStyle = CALICO_INK;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fill();
  function hind(far) {
    const offset = far ? -4 : 0;
    const color = far ? "#dacdba" : ivory;
    const hip = local(-12 + offset, -2 + offset * 0.34);
    const ankle = [-9 + offset + stance + tuck * 11 - push * 13 + sleep * 12,
      2 + offset * 0.68 - rise * (1 - flight) - tuck * 8 + push * 3];
    // The large proximal thigh points forward. The thin shin then returns
    // backwards to the hock, where the independent long digits leave it.
    const knee = [hip[0] * 0.58 + ankle[0] * 0.42 + 12 - push * 7,
      hip[1] * 0.44 + ankle[1] * 0.56 - 4 - tuck * 3];
    calicoLimb(ctx, hip, knee, ankle, color, far ? 6.2 : 8);
    part("toes", ...ankle, push * 0.59 - tuck * 0.56, color, far ? 0.76 : 0.93);
  }
  hind(true);
  ctx.save();
  ctx.translate(torso.x, torso.y);
  ctx.rotate(angle);
  ctx.scale(1 - profile * 0.13, 1 - compression * 0.09);
  calicoPath(ctx, art.body, ivory);
  calicoPath(ctx, art.brisket, "#e7dcc8", false);
  ctx.restore();
  hind(false);
  const shoulder = local(13, -22);
  const elbow = local(10 + tuck * 2, -13 + signal * -3);
  const wrist = local(20 + signal * 5 - tuck * 3, -11 - signal * 8);
  calicoLimb(ctx, shoulder, elbow, wrist, "#ebdfc9", 2.85);
  const skull = local(14 - profile * 4 - sleep * 3, -29 + sleep * 6 + flight * 8);
  ctx.save();
  ctx.translate(...skull);
  ctx.rotate(angle * 0.75 + sleep * 0.16 - follow * 0.09);
  ctx.scale(0.83 - profile * 0.13, 0.86);
  part("ear", -3, -6, -0.28 - follow * 0.25 - sleep * 0.85 - flight * 0.6, "#d9cbb7", 0.75);
  calicoPath(ctx, art.head, ivory);
  part("ear", 1, -7, 0.18 - follow * 0.36 - sleep * 0.75 - flight * 0.6, ivory, 0.78);
  ellipse(ctx, 8.5, -1.0, 1.38, 0.48 + 1.42 * (1 - blink), CALICO_INK);
  ellipse(ctx, 23, 6.3, 1.85, 1.5, CALICO_INK);
  ctx.restore();
}

function paintWhaleSplash(ctx, age, entry) {
  const duration = entry ? 230 : 185;
  if (age < 0 || age >= duration) return;
  const t = age / duration;
  ctx.save();
  ctx.globalAlpha = poseWindow(t, 0, 0.14, 0.27, 1) * 0.83;
  const origin = entry ? 8 : -17;
  ctx.beginPath();
  ctx.ellipse(origin, 6, 4 + easeOut(t) * 24, 1.6 + t * 0.9, 0, 0, Math.PI * 2);
  ctx.strokeStyle = "#75b9dd";
  ctx.lineWidth = 1.1;
  ctx.stroke();
  const drops = [[-22, 12], [-16, 17], [-10, 20], [-4, 13], [7, 21], [12, 18], [18, 10], [23, 13]];
  for (const [i, [dx, height]] of drops.entries()) {
    const delay = i % 3 * 0.055;
    const life = clampUnit((t - delay) / (1 - delay));
    if (life <= 0 || life >= 1) continue;
    ctx.globalAlpha = 0.85 * poseWindow(life, 0, 0.10, 0.47, 1);
    const y = 3 - height * 4 * life * (1 - life);
    ellipse(ctx, origin + dx * (0.16 + life), y, 1.25 - 0.55 * life, 2.25 - life,
      i % 2 ? "#a0dbed" : "#c1eff9", dx * 0.025);
  }
  ctx.restore();
}

function paintWhale(ctx, art, motion, coat) {
  const { lift, sleep, blink, signal, follow, profile, rear, travel, phase, jump, elapsed, still } = motion;
  if (jump && !still && !motion.documentOnly) {
    paintWhaleSplash(ctx, elapsed - 177, false);
    paintWhaleSplash(ctx, elapsed - 523, true);
  }
  // The flukes lie horizontally. A flexing tail stock drives an up/down beat;
  // pitch of the visible fluke trails its stroke rather than sweeping side to side.
  const cycle = phase * Math.PI * 2;
  const beat = travel && !still ? Math.sin(cycle) * (1 - sleep) : follow * 0.55;
  const lag = travel && !still ? Math.sin(cycle - 0.9) * (1 - sleep) : beat;
  const breach = jump && !still ? clampUnit(-lift / 21) : 0;
  const dive = Math.cos(Math.PI * clampUnit((elapsed - 230) / 268));
  ctx.translate(1, -20 + lift * (jump ? 0.75 : 0.57) + sleep * 10);
  ctx.rotate(-beat * 0.13 - breach * dive * 0.30 + sleep * 0.17);
  ctx.scale(1 - profile * 0.18, coat.torsoDepth - sleep * 0.07);
  ctx.save();
  ctx.translate(-25, 3);
  ctx.rotate(beat * 0.36 + breach * dive * 0.30 - sleep * 0.16);
  calicoPath(ctx, art.stock, coat.fin);
  ctx.translate(-13.2, 0);
  ctx.rotate(lag * -0.37);
  ctx.scale(0.87, 0.48 + Math.abs(lag) * 0.22);
  calicoPath(ctx, art.fluke, coat.fin);
  ctx.restore();
  ctx.save();
  ctx.translate(10, 4);
  ctx.rotate(0.5 + beat * 0.14);
  calicoPath(ctx, art.fin, coat.fin);
  ctx.restore();
  ctx.save();
  ctx.translate(-11, -11);
  ctx.scale(1, coat.dorsalHeight);
  calicoPath(ctx, art.dorsal, coat.fin);
  ctx.restore();
  calicoPath(ctx, art.body, coat.back);
  calicoPath(ctx, art.belly, coat.belly, false);
  ctx.save();
  ctx.translate(12 - rear * 8, 6);
  ctx.rotate(-signal * 0.42 + lag * 0.16 + sleep * 0.25);
  calicoPath(ctx, art.fin, coat.fin);
  ctx.restore();
  ctx.globalAlpha = 1 - clampUnit((rear - 0.74) / 0.26);
  if (coat.eyePatch) ellipse(ctx, 15, -4, 5.6, 2.7, coat.belly, -0.17);
  ellipse(ctx, 21.5, -5, 1.9, 0.55 + (1 - blink) * 1.9, coat.eyePatch ? "#211b29" : coat.accent);
  ctx.strokeStyle = coat.accent;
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
  const { lift, reach, compression, sleep, blink, signal, profile, rear, step, follow, travel, phase } = motion;
  const ivory = "#f8ebd8";
  const sable = "#3d3535";
  const rise = lift * 0.38;
  ctx.translate(0, -8 + rise);
  ctx.rotate(sleep * 0.24);
  for (const side of [-1, 1]) {
    const cadence = (phase + (side > 0 ? 0.5 : 0)) % 1;
    const swing = clampUnit((cadence - 0.65) / 0.35);
    const stride = travel ? cadence < 0.65 ? 5 - 10 * cadence / 0.65 : -5 + easeOut(swing) * 10 : 0;
    const x = 11 * side + stride + reach * side * 0.23 - sleep * 5;
    const y = 7 - (travel ? rise + Math.sin(swing * Math.PI) * 4 : 0) - sleep * 4;
    animalLeg(ctx, [side * 10 - 4, -5], [x - 1.5, y - 6], [x, y], sable, 8.8);
    ellipse(ctx, x + 1.2, y, 7, 4.5, sable);
  }
  ctx.save();
  ctx.translate(-4, -12 + sleep * 7);
  ctx.scale(1 + sleep * 0.18, 1 - sleep * 0.32 - compression * 0.31);
  ellipse(ctx, 0, 0, 22, 20, sable);
  ellipse(ctx, 3, 3.5, 17, 13, ivory);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * 16, -8);
    const counterSwing = travel ? step * side * 0.22 : 0;
    const angle = side * (0.35 + sleep * 0.53) - counterSwing -
      signal * (side > 0 ? 0.92 : 0.14) + follow * 0.17;
    ctx.rotate(angle);
    animalLeg(ctx, [0, -1], [side * 2.8, 5.5], [side * (3.2 + sleep * 1.7), 11 - sleep * 2.6], sable, 8.7);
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
  ctx.globalAlpha = 1 - clampUnit((rear - 0.74) / 0.26);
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
  const { lift, reach, compression, sleep, blink, signal, follow, profile, rear, travel, phase, jump } = motion;
  const rise = lift * 0.5;
  ctx.translate(0, rise);
  const peck = signal * (sleep ? 0 : 1);
  for (const direction of [-1, 1]) {
    const sidePhase = (phase + (direction > 0 ? 0.5 : 0)) % 1;
    const stance = 0.68;
    const swing = clampUnit((sidePhase - stance) / (1 - stance));
    const stride = sidePhase < stance ? 6 - 12 * sidePhase / stance : -6 + 12 * easeOut(swing);
    const hop = jump ? clampUnit(-lift / 16) : 0;
    const x = direction * 8 + (travel ? stride : 0) + 1.4 * sleep;
    const y = (direction < 0 ? 3 : 6.5) - (travel ? rise + Math.sin(swing * Math.PI) * 4.2 : 0) -
      2 * hop - 10 * sleep;
    const hip = [direction * 7 - 1, -13 + sleep * 5];
    const hock = [(x + hip[0]) / 2 - 3.3, y - 6.5];
    const leg = direction < 0 ? "#ab5d2e" : "#df8b30";
    ctx.save();
    animalLeg(ctx, hip, hock, [x, y - 3], leg, 3.1);
    ctx.translate(x, y);
    ctx.rotate(-0.34 * Math.sin(swing * Math.PI) - hop * 0.42 + sleep * 0.45);
    ctx.scale(direction < 0 ? 0.83 : 0.93, 0.74);
    calicoPath(ctx, art.web, leg);
    ctx.restore();
  }
  ctx.save();
  ctx.translate(-4, -9 + sleep * 2);
  ctx.rotate(follow * 0.11);
  ctx.scale(1 + sleep * 0.15, 1 - compression * 0.25 - sleep * 0.30);
  calicoPath(ctx, art.duckBody, "#f3bd32");
  ctx.restore();
  ctx.save();
  ctx.translate(8 + reach * 0.29 - profile * 4 - sleep * 15 + peck * 4, -33 + 22 * sleep + compression * 5 + peck * 2);
  ctx.rotate(peck * 0.16 + sleep * 0.7);
  ctx.scale(0.95, 0.95);
  calicoPath(ctx, art.duckHead, "#ffcb3d");
  calicoPath(ctx, art.bill, "#ef902e");
  ctx.globalAlpha = 1 - clampUnit((rear - 0.74) / 0.26);
  ellipse(ctx, 10, -5, 1.9, 0.45 + 2.6 * (1 - blink), CALICO_INK);
  ctx.restore();
  ctx.save();
  // The proximal wing is pinned to the shoulder. The feathers hinge at its
  // wrist, folding back along the flank instead of swivelling from the belly.
  ctx.translate(7 - sleep * 1.5, -13 + sleep * 1.5);
  const extend = jump ? clampUnit(-lift / 18) : clampUnit(signal) * 0.36;
  ctx.rotate(follow * 0.12 + extend * 0.85 + sleep * 0.2);
  ctx.save();
  ctx.translate(-15, 4);
  ctx.rotate(extend * 0.56 - 0.45);
  ctx.scale(0.42 + extend * 0.68, 0.77);
  if (extend > 0.05) calicoPath(ctx, art.duckPrimaries, "#f1b437");
  ctx.restore();
  calicoPath(ctx, art.duckWing, "#ffd453");
  ctx.restore();
}

function paintGoose(ctx, art, motion) {
  const { lift, reach, compression, sleep, blink, signal, follow, profile, rear, phase, travel, jump, elapsed, still } = motion;
  ctx.translate(-3, -12 + lift * 0.67 + sleep * 11);
  ctx.rotate(-0.13 - reach * 0.016 + sleep * 0.08);
  ctx.scale(0.91 - profile * 0.14, 0.91 - sleep * 0.24 - compression * 0.19);
  const wingPhase = travel ? phase : elapsed / 630;
  const extension = (1 - sleep) * (travel || jump ? 0.86 : signal * 0.33);
  const flap = still ? 0 : Math.cos(wingPhase * Math.PI * 2) * extension;
  const tuck = 1 - extension;
  function wing(far) {
    ctx.save();
    // Shoulder at the chest with lag through the wrist and flight feathers.
    ctx.translate(far ? 3 : 5, far ? -4 : -1);
    ctx.rotate(-1.07 * tuck - flap * 0.86 + (far ? -0.1 : 0.08));
    ctx.scale((far ? 0.73 : 0.88) * (0.72 + extension * 0.28), 0.43 + extension * 0.34);
    calicoPath(ctx, art.gooseWing, far ? "#454a58" : "#303542");
    ctx.restore();
  }
  wing(true);
  for (const side of [-1, 1]) {
    const x = -7 + side * 5 - extension * 9;
    const y = 15.8 + side * 1.4 - sleep * 7 - extension * 6;
    animalLeg(ctx, [x + 5, 6], [x - 3, y - 3], [x, y], "#bf8652", 2.1);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(extension * -0.48);
    ctx.scale(0.44, 0.42);
    calicoPath(ctx, art.web, "#bf8652");
    ctx.restore();
  }
  calicoPath(ctx, art.gooseBody, "#242935");
  wing(false);
  ctx.save();
  ctx.translate(10 - sleep * 3, -7 + sleep * 3.5);
  ctx.rotate(-follow * 0.18 - signal * 0.16 - sleep * 1.55);
  ctx.scale(1 - sleep * 0.39, 1 - sleep * 0.33);
  calicoPath(ctx, art.gooseNeck, "#242935");
  ctx.globalAlpha = (1 - rear) * (1 - sleep * 0.78);
  ellipse(ctx, 15, -25, 1, 0.4 + 0.7 * (1 - blink), "#eddbc4");
  ctx.restore();
}

const CUTOUT_CREATURES = {
  "archive-roo": { shapes: ROO_SHAPES, paint: paintRoo },
  "archive-deepseek": { shapes: WHALE_SHAPES, paint: (ctx, art, motion) => paintWhale(ctx, art, motion, WHALE_COATS.running) },
  "extra-deepseek-desktop-whale": { shapes: WHALE_SHAPES, paint: (ctx, art, motion) => paintWhale(ctx, art, motion, WHALE_COATS.desktop) },
  "extra-deepseek-blue-whale": { shapes: WHALE_SHAPES, paint: (ctx, art, motion) => paintWhale(ctx, art, motion, WHALE_COATS.blue) },
  "archive-kiro": { shapes: MARK_SHAPES, paint: paintGhost },
  "archive-gemini": { shapes: {}, paint: paintCloud },
  "archive-codebuddy": { shapes: MARK_SHAPES, paint: paintBuddy },
  "archive-pi": { shapes: {}, paint: paintPanda },
  "archive-opencode": { shapes: BIRD_SHAPES, paint: paintDuck },
  "archive-goose": { shapes: BIRD_SHAPES, paint: paintGoose },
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
      const turningAway = ["walk", "turn", "retreat"].includes(action);
      rear = still ? 0 : rear + ((turningAway ? away : 0) - rear) * dt * (turningAway ? 0.38 : 0.72);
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
      const blend = still ? 1 : motionEase(age / (sleep || from[3] > 0.05 ? 650 : 180));
      visible = target.map((value, i) => from[i] + (value - from[i]) * blend);
      const [y, x, squash, rest, eye, signal, lag, stride] = visible;
      const side = yaw < 0 ? -1 : 1;
      ctx.clearRect(0, 0, PET_WIDTH, PET_HEIGHT);
      ellipse(ctx, 60, 90, 27 + y * 0.28 + rest * 5, 3, "#171a323d");
      ctx.save();
      ctx.translate(60, 83);
      ctx.scale(side, 1);
      paint(ctx, art, { lift: y, reach: x, compression: squash + rest * breathing * 0.06, sleep: rest,
        blink: eye, signal, follow: lag, profile: 1 - Math.abs(yaw), rear, step: stride,
        action, elapsed: age, still, distance: travelDistance, phase: still ? 0 : phase, travel: travel && !still, jump: jump && !still,
        documentOnly: effect?.kind === "document-only" });
      ctx.restore();
      paintSleepLetters(ctx, time, still, rest, -side);
      if (!still && effect) paintTheatricalAccent(ctx, effect, side);
    },
  };
}
