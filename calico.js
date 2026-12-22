"use strict";

const CALICO_INK = "#4a302f";
const CALICO_CREAM = "#fff1dd";
const CALICO_GINGER = "#efa451";
const CALICO_RUST = "#b86643";

function calicoPath(ctx, path, color, outline = true) {
  ctx.fillStyle = color;
  ctx.fill(path);
  if (outline) {
    ctx.lineWidth = 1.45;
    ctx.lineJoin = "round";
    ctx.strokeStyle = CALICO_INK;
    ctx.stroke(path);
  }
}

function calicoInk(Path) {
  return Object.fromEntries(Object.entries({
    body: "M-25,0 C-26,-8 -23,-14 -16,-17 C-7,-21 4,-15 13,-17 C20,-18 24,-14 25,-7 C25,-1 22,5 17,7 C8,9 0,5 -7,7 C-16,11 -23,8 -25,0Z",
    back: "M-25,0 C-26,-8 -23,-14 -16,-17 C-12,-19 -7,-19 -3,-18 C0,-14 -7,-11 -7,-6 C-7,-1 -13,2 -17,1 C-21,0 -21,2 -23,4Z",
    tail: "M0,4 C-6,2 -14,1 -21,-5 C-26,-10 -28,-20 -23,-24 C-19,-27 -15,-24 -15,-19 C-15,-13 -12,-10 -6,-8 C-2,-7 2,-5 4,-2Z",
    tip: "M-23,-23 C-21,-25 -17,-25 -16,-21 C-15,-19 -16,-16 -14,-13 C-17,-10 -21,-11 -24,-13 C-26,-17 -25,-21 -23,-23Z",
    mask: "M-20,-6 C-22,-16 -21,-28 -17,-29 C-13,-29 -8,-24 -4,-22 C3,-24 8,-23 12,-21 C16,-25 22,-27 24,-24 C26,-22 26,-13 25,-7 C29,-2 28,6 23,11 C17,17 3,18 -6,16 C-17,15 -23,9 -23,3 C-23,0 -22,-4 -20,-6Z",
    crown: "M-19,-7 C-20,-17 -20,-28 -17,-28 C-13,-28 -8,-24 -4,-22 C-7,-18 -6,-13 -11,-11 C-13,-10 -16,-11 -19,-7Z M3,-22 C7,-23 9,-22 12,-21 C16,-25 22,-27 24,-24 C25,-22 25,-13 24,-7 C16,-8 14,-12 9,-14 C6,-15 5,-18 3,-22Z",
    ears: "M-18,-23 Q-15,-23 -10,-17 L-18,-12Z M17,-18 Q21,-23 23,-22 L23,-11Z",
    nape: "M-20,-7 C-22,-16 -21,-28 -17,-29 C-13,-29 -8,-24 -4,-22 C3,-24 8,-23 12,-21 C16,-25 22,-27 24,-24 C26,-22 26,-13 25,-7 C29,-2 28,6 23,11 C16,16 4,17 -6,15 C-18,14 -25,7 -22,0Z",
    napePatch: "M-19,-20 C-14,-22 -10,-18 -6,-19 Q3,-22 10,-16 C11,-11 6,-10 5,-6 C5,2 -7,0 -12,6 C-17,6 -22,1 -21,-4Z",
    paw: "M-5,-4 C-4,-7 2,-7 4,-4 L7,0 C9,3 6,5 2,5 L-4,5 C-8,5 -8,2 -6,0Z",
    curl: "M-24,2 C-17,8 -6,9 4,6 C11,4 18,-2 24,1 C29,4 25,9 20,11 C8,16 -9,16 -21,12 C-27,10 -29,5 -24,2Z",
    curlTip: "M-25,4 C-22,2 -20,7 -14,9 Q-17,11 -17,13 C-23,12 -27,9 -25,4Z",
  }).map(([name, drawing]) => [name, new Path(drawing)]));
}

function calicoStep(distance, leg) {
  const stride = 22;
  const phase = ((distance / stride + [0, 0.5, 0.75, 0.25][leg]) % 1 + 1) % 1;
  const ground = 0.64;
  if (phase < ground) return { x: (ground / 2 - phase) * stride, y: 0 };
  const t = (phase - ground) / (1 - ground);
  return { x: (t * t * (3 - 2 * t) - 0.5) * stride * ground, y: -5 * Math.sin(t * Math.PI) };
}

const CALICO_JUMP = [
  // time, rise, reach, compression
  [0, 0, 0, 0], [100, 2, -3, 0.35], [170, 0, -4, 0.72],
  [265, -17, 7, -0.31], [368, -24, 11, -0.38], [474, -12, 8, -0.14],
  [552, 1, 4, 0.63], [635, -2, 0, 0.12], [760, 0, 0, 0],
];

function calicoJump(time) {
  const i = CALICO_JUMP.findIndex(([at]) => at > time);
  if (i < 1) return CALICO_JUMP.at(-1).slice(1);
  const [start, ...from] = CALICO_JUMP[i - 1];
  const [end, ...to] = CALICO_JUMP[i];
  const t = (time - start) / (end - start);
  const mix = t * t * (3 - 2 * t);
  return from.map((value, channel) => value + mix * (to[channel] - value));
}

function animalLeg(ctx, mount, joint, ankle, color, width) {
  ctx.beginPath();
  ctx.moveTo(...mount);
  ctx.lineTo(...joint);
  ctx.lineTo(...ankle);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = CALICO_INK;
  ctx.lineWidth = width + 1.55;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

// A cat's elbow trails its shoulder while the stifle leads its hip. The
// silhouette tapers across each joint toward the weight-bearing toes.
function calicoLimb(ctx, root, joint, wrist, coat, flex) {
  const normal = (a, b) => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[1] - a[1]) / length, (a[0] - b[0]) / length];
  };
  const shoulderNormal = normal(root, joint);
  const toeNormal = normal(joint, wrist);
  const offset = (point, vector, width) => point.map((value, i) => value + vector[i] * width);
  ctx.beginPath();
  ctx.moveTo(...offset(root, shoulderNormal, flex));
  ctx.quadraticCurveTo(...offset(joint, shoulderNormal, flex * 0.75), ...offset(wrist, toeNormal, 1.65));
  ctx.quadraticCurveTo(...offset(wrist, toeNormal, -0.1), ...offset(wrist, toeNormal, -1.6));
  ctx.quadraticCurveTo(...offset(joint, shoulderNormal, -flex * 0.66), ...offset(root, shoulderNormal, -flex));
  // Canvas closes the filled cutout implicitly. Keep its hip edge unstroked
  // so it merges with the coat instead of looking like a plate bolted to it.
  ctx.fillStyle = coat;
  ctx.strokeStyle = CALICO_INK;
  ctx.lineWidth = 1.05;
  ctx.stroke();
  ctx.fill();
}

function calicoPlayer(canvas, pet) {
  const ctx = canvas.getContext("2d");
  const art = calicoInk(canvas.ownerDocument.defaultView.Path2D);
  const act = makeActing(pet.id, motionProfile(pet));
  let action = "";
  let started = 0;
  let last = 0;
  let turn = 1;
  let rear = 0;
  let shown = Array(16).fill(0);
  let from = shown;
  canvas.dataset.petArt = pet.id;

  return {
    set(next, time) {
      if (next === action) return;
      from = shown;
      action = next;
      started = time;
    },
    frame(time, still, facing = 1, distance, away = 0, effect) {
      const age = still ? 0 : Math.max(0, time - started);
      const dt = clampUnit((time - last) / 45);
      last = time;
      turn = still ? facing : turn + (facing - turn) * 0.46 * dt;
      const turningAway = ["walk", "turn", "retreat"].includes(action);
      rear = still ? 0 : rear + ((turningAway ? away : 0) - rear) * (turningAway ? 0.40 : 0.72) * dt;
      const nape = clampUnit((rear - 0.74) / 0.26);
      const breath = still ? 0 : Math.sin(time / 420);
      const accent = act(action, time, still);
      const base = rigPose(action, age);
      const travel = ["walk", "retreat", "arrive"].includes(action);
      const jump = !still && ["hop", "celebrate", "arrive"].includes(action);
      const gait = travel && !still ? distance ?? age / 21 : 0;
      const [rise, reach, press] = jump ? calicoJump(age) : [travel ? -0.65 * (1 - Math.cos(gait * Math.PI / 5.5)) : base.lift, 0, base.stretch];
      const blink = still ? 0 : Math.max(0, 1 - Math.abs((time % 3920) - 3520) / 104);
      const sleep = action === "sleep" ? 1 : 0;
      // Downstage greeting paw, near/far stride, tuck, then tail lag.
      const gesture = ["greet", "present", "high-five"].includes(action) ? base.paw : action === "work" ? base.paw * 0.44 : 0;
      const steps = Array.from({ length: 4 }, (_, i) => {
        if (!jump) return travel && !still ? calicoStep(gait, i) : { x: 0, y: 0 };
        const fore = i >= 2;
        // The forelegs extend for the first landing contact, then the hips
        // follow. Hind hocks fold under the belly shortly after take-off.
        const airborne = clampUnit(-rise / 18);
        const extendFore = easeOut((age - 356) / 140);
        return {
          x: airborne * (fore ? 8 + extendFore * 5 : -5),
          y: airborne * (fore ? -3 + extendFore * 6 : -5) -
            (fore ? 0 : 3 * Math.sin(Math.PI * clampUnit((age - 498) / 145))),
        };
      });
      const target = [rise, reach, press, sleep, Math.max(sleep, blink, base.eyes), gesture,
        (travel ? Math.sin(gait / 7) * 0.26 : base.tail) + breath * 0.07, accent.gaze + (action === "work" ? 0.65 : 0),
        ...steps.flatMap((foot) => [foot.x, foot.y])];
      const mix = still ? 1 : motionEase(age / (sleep || from[3] > 0.08 ? 650 : 155));
      shown = target.map((value, i) => from[i] + (value - from[i]) * mix);
      const [lift, extend, squash, curl, eyes, paw, tail, gaze, ...plants] = shown;
      const side = turn < 0 ? -1 : 1;
      const profile = (1 - Math.abs(turn)) * (1 - curl);
      const shoulder = travel && !jump ? Math.sin(gait * Math.PI / 11) * 1.0 : 0;
      ctx.clearRect(0, 0, PET_WIDTH, PET_HEIGHT);
      ellipse(ctx, 60, 90, 27 + curl * 6 + lift * 0.24, 3, "#171a323d");
      ctx.save();
      ctx.translate(60, 83);
      ctx.scale(side, 1);
      ctx.save();
      ctx.translate(-22 + 17 * profile - curl * 3, -14 + curl * 16 + lift - shoulder * 0.6);
      ctx.rotate(tail + curl * 0.7);
      ctx.scale(1 - profile * 0.42, 1);
      ctx.globalAlpha = (1 - curl) * (1 - profile * 0.62);
      calicoPath(ctx, art.tail, CALICO_GINGER);
      calicoPath(ctx, art.tip, CALICO_CREAM, false);
      ctx.restore();
      function foot(i) {
        const fore = i >= 2;
        const far = i % 2 === 0;
        const rootX = (fore ? 15 : -16) + (far ? -3 : 2) + extend * 0.15;
        const rootY = -13 + lift + curl * 5 + squash * 2 - (far ? 3 : 0) + (fore ? shoulder : -shoulder);
        const gesture = fore && !far ? paw : 0;
        const footX = (fore ? 15 : -16) + (far ? -4 : 3) + plants[i * 2] +
          extend * (fore ? 0.43 : -0.28) + gesture * 4 + curl * (fore ? -9 : 11);
        const footY = (far ? -4 : 0) + plants[i * 2 + 1] + (travel && !jump ? 0 : lift) -
          11 * gesture - 7 * curl;
        const joint = [
          (rootX + footX) * 0.5 + (fore ? -3 - gesture * 3 : 7) * (1 + curl * 0.2),
          rootY + (footY - rootY) * (fore ? 0.58 : 0.41),
        ];
        const color = far ? "#c9916c" : CALICO_CREAM;
        ctx.save();
        calicoLimb(ctx, [rootX, rootY], joint, [footX, footY - 1], color, fore ? 3.8 : 5.5);
        ctx.translate(footX, footY);
        ctx.rotate(gesture * -0.54 + curl * 0.38 + Math.min(0, plants[i * 2 + 1]) * 0.045);
        ctx.scale(0.68, 0.56);
        calicoPath(ctx, art.paw, color);
        ctx.restore();
      }
      foot(0);
      foot(2);
      ctx.save();
      ctx.translate(-6 + extend * 0.08, -8 + lift + curl * 3);
      ctx.rotate(shoulder * 0.055);
      ctx.scale(1 + curl * 0.13 + extend * 0.025, 1 - curl * 0.34 - squash * 0.33 + curl * breath * 0.034);
      calicoPath(ctx, art.body, CALICO_CREAM);
      calicoPath(ctx, art.back, CALICO_GINGER, false);
      ctx.restore();
      foot(1);
      foot(3);
      ctx.save();
      ctx.translate(11 + extend * 0.45 + gaze * 1.35 + curl * 6 - profile * 8 - rear * 12,
        -27 + lift + squash * 9 + curl * 18 + accent.lift * 0.35);
      ctx.rotate(-extend * 0.012 + gaze * 0.045 + curl * 0.57);
      ctx.scale(0.82 - profile * 0.025 - rear * 0.06, 0.82 - curl * 0.22);
      calicoPath(ctx, art.mask, CALICO_CREAM);
      calicoPath(ctx, art.crown, CALICO_GINGER, false);
      calicoPath(ctx, art.ears, CALICO_RUST, false);
      ctx.globalAlpha = 1;
      for (const x of [-9, 13]) {
        ellipse(ctx, x, 0, 3.5, Math.max(0.65, 4.15 * (1 - eyes)), CALICO_INK);
        if (eyes < 0.42) ellipse(ctx, x - 0.85, -1.25, 0.85, 1, "#fff9f1");
        ellipse(ctx, x + (x < 0 ? -3 : 3), 6, 3, 1.5, "#e8a49a");
      }
      ellipse(ctx, 3, 5, 1.4, 0.9, CALICO_INK);
      ctx.strokeStyle = CALICO_INK;
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(-1, 8); ctx.quadraticCurveTo(1, 10, 3, 7.5); ctx.quadraticCurveTo(5, 10, 7, 8);
      ctx.stroke();
      ctx.strokeStyle = "#865c48";
      ctx.beginPath();
      ctx.moveTo(-17, 6); ctx.lineTo(-24, 4);
      ctx.moveTo(-17, 8); ctx.lineTo(-24, 9);
      ctx.moveTo(20, 5); ctx.lineTo(27, 3);
      ctx.moveTo(20, 8); ctx.lineTo(27, 9);
      ctx.stroke();
      if (nape > 0) {
        ctx.globalAlpha = nape;
        calicoPath(ctx, art.nape, CALICO_GINGER);
        calicoPath(ctx, art.napePatch, CALICO_CREAM, false);
      }
      ctx.restore();
      if (curl > 0) {
        ctx.save();
        ctx.translate(-3, -6);
        ctx.scale(1, 0.7 + curl * 0.22);
        ctx.globalAlpha = curl;
        calicoPath(ctx, art.curl, CALICO_GINGER);
        calicoPath(ctx, art.curlTip, CALICO_CREAM, false);
        ctx.restore();
      }
      ctx.restore();
      paintSleepLetters(ctx, time, still, curl, -side);
      if (!still && effect) paintTheatricalAccent(ctx, effect, side);
    },
  };
}

if (typeof module === "object" && module.exports) module.exports = { calicoStep, calicoJump };
