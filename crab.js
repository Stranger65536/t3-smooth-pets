"use strict";

const CRAB_RIGS = Object.freeze({
  "desk-clawd": { shell: "#db7c59", lit: "#e59870", shadow: "#a65240" },
  "archive-claude": { shell: "#df8a6c", lit: "#efac86", shadow: "#ae5847" },
  "extra-claude-code-clawd-thinking": { shell: "#df8a6c", lit: "#efac86", shadow: "#ae5847", prop: "thought" },
  "extra-claude-code-clawd-typing": { shell: "#df8a6c", lit: "#efac86", shadow: "#ae5847", prop: "terminal" },
  "extra-claude-code-clawd-building": { shell: "#df8a6c", lit: "#efac86", shadow: "#ae5847", prop: "builder" },
  "extra-claude-code-clawd-headphones-groove": { shell: "#df8a6c", lit: "#efac86", shadow: "#ae5847", prop: "headset" },
  "extra-claude-code-clawd-juggling": { shell: "#df8a6c", lit: "#efac86", shadow: "#ae5847", prop: "juggle" },
  "archive-openclaw": { shell: "#bc3236", lit: "#f46656", shadow: "#791f2a", lobster: true },
  "extra-brand-icons-openclaw-color": { shell: "#d93537", lit: "#f05a50", shadow: "#982426", icon: true },
});

const CRAB_INK = "#482a30";
const CRAB_STEP = 22;

function crabFoot(distance, side, index) {
  const stance = 0.62;
  const offset = [0, 0.5, 0.19, 0.69][index] + (side < 0 ? 0.5 : 0);
  const phase = ((distance / CRAB_STEP + offset) % 1 + 1) % 1;
  if (phase < stance) return { x: (stance / 2 - phase) * CRAB_STEP, lift: 0 };
  const swing = (phase - stance) / (1 - stance);
  const advance = swing * swing * (3 - 2 * swing);
  return { x: (advance - 0.5) * stance * CRAB_STEP, lift: Math.sin(swing * Math.PI) * (4.7 - index * 0.38) };
}

function crabShape(ctx, points, color) {
  ctx.beginPath();
  for (const [i, [x, y]] of points.entries()) {
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function crabStroke(ctx, points, width, color) {
  ctx.beginPath();
  for (const [i, [x, y]] of points.entries()) {
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.lineJoin = "bevel";
  ctx.lineCap = "round";
  ctx.stroke();
}

function crabBlock(ctx, rig, x, y, tipX, tipY, width) {
  const dx = tipX - x;
  const dy = tipY - y;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(dy, dx));
  const length = Math.hypot(dx, dy);
  ctx.fillStyle = rig.shadow;
  ctx.fillRect(-2.5, -width / 2, length + 2.5, width);
  ctx.fillStyle = rig.shell;
  ctx.fillRect(-2.5, -width / 2, length + 1.8, width - 0.6);
  ctx.restore();
}

function crabArm(ctx, rig, side, socketX, socketY, handX, handY) {
  if (rig.icon) {
    const angle = Math.atan2(handY - socketY, side * (handX - socketX));
    ellipse(ctx, handX - side * 1.6, handY, 5.3, 7 * (1 - 0.12 * Math.abs(Math.sin(angle))), rig.shadow, side * angle);
    ellipse(ctx, handX - side * 2, handY - 0.55, 4.8, 6.3, rig.shell, side * angle);
    return;
  }
  crabBlock(ctx, rig, socketX, socketY, handX, handY, rig.lobster ? 5 : 6.3);
}

function crabShell(ctx, rig, x, y, breath, rest, eye, groove, side) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1 + rest * 0.05, 1 - rest * 0.19 + breath * 0.02);
  if (rig.icon) {
    const gradient = ctx.createLinearGradient(-14, -30, 14, 16);
    gradient.addColorStop(0, rig.lit);
    gradient.addColorStop(0.44 + rest * 0.16, rig.shell);
    gradient.addColorStop(1, rig.shadow);
    ellipse(ctx, 0, -9, 22, 23, gradient);
  } else {
    const outline = rig.lobster
      ? [[-21,-4],[-22,-15],[-17,-24],[17,-24],[22,-15],[21,-4],[15,9],[-15,9]]
      : [[-23,9],[-23,-20],[23,-20],[23,9]];
    crabShape(ctx, outline, rig.shadow);
    crabShape(ctx, outline.map(([sx, sy]) => [sx * 0.96, sy * 0.93 - 0.6]), rig.shell);
    ctx.fillStyle = rig.lit;
    ctx.fillRect(-17, rig.lobster ? -22 : -19, 34, 1.4);
  }
  for (const sign of [-1, 1]) {
    const px = sign * 9.7 + side * 1.1;
    const height = 7.8 * (1 - eye);
    if (groove > 0.4) {
      crabStroke(ctx, [[px - 2.4,-9],[px,-6.4],[px + 2.4,-9]], 1.8, CRAB_INK);
    } else if (rig.icon && height > 3) {
      ellipse(ctx, px, -16, 3.9, 3.9, "#210f20");
      ellipse(ctx, px + 0.4, -16.35, 1.65, 1.6, "#42ced1");
    } else {
      ctx.fillStyle = CRAB_INK;
      ctx.fillRect(px - 1.5, (rig.icon ? -18 : -13) + (7.8 - height) * 0.6, 3.1, Math.max(1.05, height));
    }
  }
  ctx.restore();
}

function crabAntennae(ctx, rig, x, y, age, rest) {
  if (!rig.icon) return;
  for (const sign of [-1, 1]) {
    const reach = Math.sin(age / 170 + sign) * 1.25 * (1 - rest);
    crabStroke(ctx, [[x + sign * 8,y - 19 + rest * 3],[x + sign * (13 + 4 * rest),y - 30 + rest * 11],
      [x + sign * (19 + reach),y - 34 + rest * 16]], 2, rig.lit);
  }
}

function crabProps(ctx, rig, x, y, age, activity, hand, busy, groove) {
  switch (rig.prop) {
    case "thought": {
      const top = y - 47;
      ellipse(ctx, x - 13, top + 17, 1.9, 1.7, "#d4deef");
      ellipse(ctx, x - 17, top + 12, 2.9, 2.7, "#e9eefe");
      crabShape(ctx, [[x - 33,top - 9],[x - 12,top - 9],[x - 7,top - 4],[x - 7,top + 5],
        [x - 12,top + 9],[x - 31,top + 9],[x - 36,top + 4],[x - 36,top - 4]], "#f4f1fa");
      for (let i = 0; i <= Math.floor((age % 920) / 307); i++) ellipse(ctx, x - 28 + i * 6, top, 1.35, 1.35, "#43759e");
      break;
    }
    case "terminal": {
      const top = Math.max(2, y - 59);
      ctx.fillStyle = "#232539";
      ctx.fillRect(x - 22, top, 44, 26);
      ctx.fillStyle = "#43465e";
      ctx.fillRect(x - 22, top, 44, 3.5);
      for (const [i, color] of ["#e68276", "#eec06b", "#9cd9a1"].entries()) ellipse(ctx, x - 19 + i * 3.3, top + 1.6, 0.85, 0.85, color);
      ctx.fillStyle = "#9cd9a1";
      const line = Math.floor(age / 330) % 3;
      for (let i = 0; i <= line; i++) ctx.fillRect(x - 16, top + 8 + i * 4, 8 + i * 5, 1.4);
      ctx.fillStyle = "#354659";
      ctx.fillRect(x - 24, y + 3, 48, 9);
      for (let row = 0; row < 2; row++) {
        for (let key = 0; key < 9; key++) {
          ctx.fillStyle = busy && key === Math.floor(age / 85) % 9 ? "#b5d4db" : "#6c8e9c";
          ctx.fillRect(x - 21 + key * 4.6, y + 5 + row * 3.4, 3.4, 2.2);
        }
      }
      break;
    }
    case "builder": {
      crabShape(ctx, [[x - 25,y - 18],[x - 22,y - 33],[x - 15,y - 37],[x + 15,y - 37],[x + 22,y - 33],
        [x + 25,y - 18]], "#f6b347");
      ctx.fillStyle = "#a96630";
      ctx.fillRect(x - 26, y - 20, 52, 3.3);
      ctx.fillRect(x - 2, y - 33, 4, 11);
      ctx.fillRect(x - 5, y - 30, 10, 3);
      ctx.save();
      ctx.translate(hand.x, hand.y);
      ctx.rotate(-0.58 + activity * 1.15);
      ctx.fillStyle = "#804630";
      ctx.fillRect(-1.5, -17, 3, 19);
      ctx.fillStyle = "#bac8cf";
      ctx.fillRect(-7, -19, 14, 5.5);
      ctx.restore();
      ctx.fillStyle = "#3a525c";
      ctx.fillRect(x + 34, 86, 15, 3.2);
      ctx.fillStyle = "#879aa0";
      ctx.fillRect(x + 37, 81, 9, 5);
      ctx.fillStyle = "#ea655c";
      ctx.fillRect(x + 38.5, 78 + activity * 2, 6, 3.1);
      break;
    }
    case "headset": {
      ctx.beginPath();
      ctx.ellipse(x, y - 10, 25, 20, groove * 0.05, Math.PI, 2 * Math.PI);
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#266688";
      ctx.stroke();
      for (const side of [-1, 1]) {
        ctx.fillStyle = "#1d4562";
        ctx.fillRect(x + side * 23 - 2.7, y - 13, 5.5, 12);
        ctx.fillStyle = "#4591ac";
        ctx.fillRect(x + side * 24 - 1.4, y - 12, 2.8, 9);
      }
      break;
    }
  }
}

function crabJuggle(ctx, age, x, y, rest) {
  const duration = 1020;
  for (const [index, color] of ["#f4bf36", "#8cc46c", "#ef7069"].entries()) {
    const elapsed = age + index * duration / 3;
    const toss = Math.floor(elapsed / duration);
    const phase = elapsed % duration / duration;
    const side = toss % 2 === 0 ? 1 : -1;
    // The toss ends at the opposite hand, aligned for the next arc.
    const flight = clampUnit(phase / 0.8);
    const bx = x + side * (1 - 2 * flight) * (26 - 8 * rest);
    const by = y - 1 - (1 - rest) * 45 * flight * (1 - flight) * 4;
    ellipse(ctx, bx, by, 4.1, 4.1, color);
    ellipse(ctx, bx - 1.2, by - 1.5, 1.15, 1.05, "#fff0b7");
  }
}

function crabPlayer(canvas, pet) {
  const rig = CRAB_RIGS[pet.id];
  const ctx = canvas.getContext("2d");
  const idle = makeActing(pet.id, motionProfile(pet));
  canvas.dataset.petArt = pet.id;
  let action = "";
  let start = 0;
  let previous = [0, 0, 0];
  let visible = previous;
  let stepAmount = 0;
  let heading = 1;
  let lastTime;
  return {
    set(next, time) {
      if (next === action) return;
      previous = visible;
      start = time;
      action = next;
    },
    frame(time, still, face = 1, distance, away = 0, effect) {
      const dt = Math.min(42, Math.max(0, time - (lastTime ?? time)));
      lastTime = time;
      const age = still ? 0 : Math.max(0, time - start);
      const breath = still ? 0 : Math.sin(time / 450);
      const travel = action === "walk" || action === "retreat";
      stepAmount = still ? 0 : stepAmount + (Number(travel) - stepAmount) * (1 - Math.exp(-dt / 63));
      heading = still ? face : heading + (face - heading) * (1 - Math.exp(-dt / 64));
      const direction = face < 0 ? -1 : 1;
      const stride = distance ?? age / 19;
      const base = rigPose(action, age);
      const variation = idle(action, time, still);
      const sleep = Number(action === "sleep");
      const airborne = !still && ["hop", "arrive", "celebrate", "crumb-hop"].includes(action);
      const lift = travel ? -0.8 * (1 - Math.cos(4 * Math.PI * stride / CRAB_STEP))
        : airborne ? base.lift * 0.59 : action === "crumb-sniff" ? 2.8 : 0;
      const accent = still ? 0 : variation.lean * 0.25;
      const saluting = ["greet", "high-five", "present"].includes(action);
      const wrist = saluting ? still ? 0.35 : base.paw : action === "crumb-look" ? 0.4 : 0;
      const targets = [lift, sleep, wrist];
      const mix = still ? 1 : motionEase(age / (sleep || previous[1] > 0.02 ? 530 : 155));
      visible = targets.map((value, i) => previous[i] + (value - previous[i]) * mix);
      const [rise, rest, wave] = visible;
      const busy = action === "work" || action === "idle";
      const propTime = still || rest > 0.12 ? 0 : time;
      const groove = rig.prop === "headset" && !still && busy ? poseWindow(time % 580, 0, 96, 144, 505) : 0;
      const workHammer = rig.prop === "builder" && !still && busy ? poseWindow(time % 910, 90, 354, 380, 520) : 0;
      const shellX = 60 + heading * (travel ? 1.5 : 0.6) + accent + groove * 1.1;
      const shellY = (rig.icon ? 68 : rig.lobster ? 58 : 73) + rise + rest * 5 + breath * (rest ? 0.55 : 0.31) + groove * 0.55;
      const y = shellY + rest * 0.9;
      const c = Math.max(base.eyes, rest, still ? 0 : 1 - Math.abs(time % 4470 - 4190) / 100);
      ctx.clearRect(0, 0, PET_WIDTH, PET_HEIGHT);
      ellipse(ctx, 60, 90, 29, 3, "#171a323b");
      if (rig.lobster) {
        ctx.save();
        ctx.translate(shellX, y + 8);
        ctx.rotate(heading * (travel ? 0.19 : 0.07) * (1 - rest));
        const bend = rise * 0.25 - rest * 4;
        crabShape(ctx, [[-11,0],[11,0],[11,14+bend],[15,14+bend],[15,19+bend],[10,19+bend],[10,23+bend],
          [-10,23+bend],[-10,19+bend],[-15,19+bend],[-15,14+bend],[-11,14+bend]], rig.shadow);
        ctx.fillStyle = rig.shell;
        ctx.fillRect(-8.5, 13 + bend, 17, 6);
        ctx.fillStyle = rig.lit;
        ctx.fillRect(-6, 19 + bend, 12, 2.2);
        ctx.restore();
      }
      for (const side of [-1, 1]) {
        const feet = rig.lobster ? 0 : rig.icon ? 1 : 2;
        for (let i = 0; i < feet; i++) {
          const step = crabFoot(stride, side, i);
          const hipX = shellX + side * ((rig.icon ? 6 : 9) + i * 7.5);
          const hipY = y + (rig.icon ? 11 : 8) - rest;
          const toeX = hipX + side * rest * 2.8 + direction * step.x * stepAmount * 0.42;
          const floor = 89 - step.lift * stepAmount * 0.55 + rise * Number(airborne);
          crabBlock(ctx, rig, hipX, hipY, toeX, floor, rig.icon ? 5.6 : 3.65);
        }
      }
      crabAntennae(ctx, rig, shellX, y, still ? 0 : time, rest);
      crabShell(ctx, rig, shellX, y, breath, rest, c, groove, heading * (1 - away));
      if (rig.prop === "terminal" && rest < 0.97) {
        ctx.save();
        ctx.globalAlpha = 1 - rest;
        crabProps(ctx, rig, shellX, y, propTime, workHammer, null, busy, groove);
        ctx.restore();
      }
      let rightHand;
      for (const side of [-1, 1]) {
        const lead = side === direction;
        const type = rig.prop === "terminal" && rest < 0.03;
        const typing = type && busy && !still ? Math.sin(time / 56 + (side < 0 ? Math.PI : 0)) : 0;
        const working = !rig.prop && action === "work" && !still ? Math.sin(time / 118 + side * Math.PI / 2) * 0.8 : 0;
        const juggling = rig.prop === "juggle" && propTime > 0 ? Math.sin(propTime / 162 + (side < 0 ? Math.PI : 0)) : 0;
        const reach = rig.icon ? 5 : 9.5;
        const socketX = shellX + side * (rig.icon ? 18 : 21.5);
        const socketY = shellY + (rig.icon ? -11 : -4) + rest * 2.5;
        const twist = (type ? 1.98 + typing * 0.26 : rest * 0.9 + juggling * 0.34 + working * 0.25) -
          (lead ? wave * 1.22 : 0) - (side > 0 ? workHammer * 0.75 : 0);
        const handX = socketX + side * reach * Math.cos(twist);
        const handY = socketY + reach * Math.sin(twist);
        crabArm(ctx, rig, side, socketX, socketY, handX, handY);
        if (side > 0) rightHand = { x: handX, y: handY };
      }
      if (rig.prop && rig.prop !== "terminal" && (rest < 0.97 || ["headset", "builder"].includes(rig.prop))) {
        ctx.save();
        ctx.globalAlpha = ["thought", "juggle"].includes(rig.prop) ? 1 - rest : 1;
        crabProps(ctx, rig, shellX, y, propTime, workHammer, rightHand, busy, groove);
        if (rig.prop === "juggle") crabJuggle(ctx, propTime, shellX, y, rest);
        ctx.restore();
      }
      paintSleepLetters(ctx, time, still, rest, -direction);
      if (!still && effect) paintTheatricalAccent(ctx, effect, direction);
    },
  };
}

if (typeof module === "object" && module.exports) module.exports = { crabFoot };
