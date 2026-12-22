"use strict";

// Painted parts share Ember and Brook's warm shadows, clean silhouettes, and
// soft proportions. Each rig owns its silhouette, palette, and moving parts.
const ILLUSTRATED_HEROES = {
  "desk-codex": paintCodex,
  "desk-clawd": paintClawd,
  "desk-moffy": paintMoffy,
  "desk-dafeiyu": paintDafeiyu,
};

function heroPath(ctx, fill, outline, draw) {
  ctx.beginPath();
  draw(ctx);
  ctx.fillStyle = fill;
  ctx.fill();
  if (outline) {
    ctx.lineJoin = "round";
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = outline;
    ctx.stroke();
  }
}

function heroBox(ctx, x, y, w, h, radius, fill, outline) {
  heroPath(ctx, fill, outline, (p) => p.roundRect(x - w / 2, y - h / 2, w, h, radius));
}

function heroLine(ctx, color, width, points) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = width;
  ctx.stroke();
}

function heroSides(view, draw) {
  const near = view.sin >= 0 ? -1 : 1;
  draw(-near, false);
  draw(near, true);
}

function paintCodex(ctx, v, p) {
  const ink = "#293457", edge = "#3c4a91", soft = "#889fee", shell = "#617bdb", lamp = "#a0fff1";
  const bodyY = 70 + p.stretch * 7;
  const headY = 43 + p.stretch * 11;
  const headX = p.lean * .64;
  heroSides(v, (side, near) => {
    const x = v.x(side * 10, 2);
    heroBox(ctx, x - side * p.stride * 3, bodyY + 13 - Math.max(0, side * p.stride) * 5,
      11, 10, 4, near ? edge : ink, ink);
  });
  heroBox(ctx, 0, bodyY, 30, 22, 8, edge, ink);
  heroBox(ctx, v.x(0, 7), bodyY - 2, 21, 12, 5, shell);
  heroSides(v, (side, near) => {
    const armX = v.x(side * 17, 4);
    const handX = armX + side * (3 + (near ? p.paw * 8 : 0));
    const handY = bodyY + 4 - (near ? p.paw * 19 : 0);
    heroLine(ctx, ink, 9, [[armX, bodyY - 4], [handX, handY]]);
    heroLine(ctx, near ? soft : shell, 6, [[armX, bodyY - 4], [handX, handY]]);
    ellipse(ctx, handX, handY, 3.6, 4, near ? soft : shell);
  });
  const sideWidth = 48 - 7 * Math.abs(v.sin);
  heroBox(ctx, headX, headY, sideWidth, 40, 15, edge, ink);
  heroBox(ctx, headX - 1, headY - 3, sideWidth - 4, 34, 13, shell);
  heroBox(ctx, headX + v.x(-12, -3), headY - 16, 12, 7, 3, soft);
  const panelX = headX + v.x(0, v.front ? 16 : -15);
  const panelWidth = 32 * v.surface;
  heroBox(ctx, panelX, headY, panelWidth, 26, Math.min(9, panelWidth / 2), v.front ? "#232e52" : "#475eaa");
  if (v.front) {
    const x = (offset) => panelX + offset * v.surface;
    if (p.eyes > .8) heroLine(ctx, lamp, 1.5, [[x(-10), headY], [x(7), headY]]);
    else if (v.action === "work") {
      for (let row = 0; row < 3; row++) {
        const length = 5 + 6 * Math.abs(Math.sin(v.time / 145 + row));
        heroLine(ctx, row === 1 ? soft : lamp, 1.5, [[x(-10), headY - 5 + row * 5], [x(-10 + length), headY - 5 + row * 5]]);
      }
    } else if (v.action === "wait") {
      for (let i = 0; i < 3; i++) {
        ellipse(ctx, x(-7 + i * 7), headY + 2, (1.1 + .6 * Math.abs(Math.sin(v.time / 210 - i))) * v.surface, 1.5, lamp);
      }
    }
    else {
      heroLine(ctx, lamp, 1.6, [[x(-11), headY - 5], [x(-5), headY], [x(-11), headY + 5]]);
      heroLine(ctx, lamp, 1.6, [[x(1), headY + 5], [x(8), headY + 5]]);
    }
  } else {
    for (const y of [-5, 0, 5]) heroLine(ctx, ink, 1.5, [[panelX - panelWidth * .23, headY + y], [panelX + panelWidth * .23, headY + y]]);
  }
  ellipse(ctx, headX - Math.sign(v.sin || 1) * (sideWidth / 2 - 3), headY + 3, 3, 6, soft);
}

function paintClawd(ctx, v, p) {
  const ink = "#773d35", shell = "#df8668", rim = "#f6ab85", shade = "#ba604f";
  const y = 62 + p.stretch * 8;
  heroSides(v, (side, near) => {
    for (let i = 0; i < 3; i++) {
      const z = i * 9 - 9;
      const x = v.x(19 * side, z);
      const swing = (i % 2 ? -1 : 1) * p.stride * side;
      heroLine(ctx, near ? ink : shade, 5, [[x, y + 8 + v.y(side * 19, z)],
        [x + 7 * side, y + 13 + v.y(side * 19, z)], [x + 8 * side + swing * 4, y + 21 + v.y(side * 19, z) - Math.max(0, swing * 5)]]);
    }
  });
  function claw(side, near) {
    const clawX = v.x(side * 27, 9) + side * (4 + p.paw * (near ? 5 : 0));
    const clawY = y + 7 - p.paw * (near ? 22 : 9);
    ctx.save();
    ctx.translate(clawX, clawY);
    ctx.rotate(side * (.2 - p.paw * .4));
    ctx.scale(side, 1);
    heroPath(ctx, near ? shell : shade, ink, (q) => {
      q.moveTo(-9, 4); q.bezierCurveTo(-13, -5, -6, -12, 5, -10);
      q.quadraticCurveTo(11, -9, 13, -4); q.lineTo(4, -1);
      q.lineTo(12, 2); q.quadraticCurveTo(9, 10, -2, 9); q.closePath();
    });
    ellipse(ctx, -1, -6, 4, 1.6, rim);
    ctx.restore();
  }
  const near = v.sin >= 0 ? -1 : 1;
  claw(-near, false);
  const width = 54 - 12 * Math.abs(v.sin);
  heroBox(ctx, p.lean, y, width, 34 - p.stretch * 5, 12, shell, ink);
  ellipse(ctx, p.lean - 5, y - 10, width * .32, 5, rim, -.10);
  const face = p.lean + v.x(0, 15);
  if (v.front) {
    heroSides(v, (side, near) => {
      if (!near && v.surface < .48) return;
      ellipse(ctx, face + side * 9 * v.surface, y - 2, 2.1, Math.max(.7, 3.7 - p.eyes * 3), ink);
    });
    heroPath(ctx, ink, null, (q) => {
      q.moveTo(face - 3.5 * v.surface, y + 5);
      q.quadraticCurveTo(face, y + 10 + p.paw, face + 3.5 * v.surface, y + 5);
    });
  } else {
    heroLine(ctx, shade, 2, [[p.lean - width * .31, y + 1], [p.lean, y + 5], [p.lean + width * .31, y + 1]]);
  }
  claw(near, true);
}

function paintMoffy(ctx, v, p) {
  const ink = "#524985", lavender = "#b7a7e9", violet = "#8c78c6", tint = "#e0d6fa", horn = "#78a6db";
  const x = p.lean * .7, y = 56 + p.stretch * 11;
  heroSides(v, (side, near) => {
    const wx = x + v.x(side * 21, -7);
    const wave = p.ears * side * 13 + (near ? p.paw * 5 : 0);
    ellipse(ctx, wx, y - 17 - wave, 7, 13, near ? horn : violet, side * .47);
    ellipse(ctx, wx, y + 20, 8, 5 - p.stretch * 2, violet, side * .3);
  });
  heroPath(ctx, lavender, ink, (q) => {
    q.moveTo(x - 26, y + 4); q.quadraticCurveTo(x - 33, y - 12, x - 20, y - 22);
    q.quadraticCurveTo(x - 13, y - 29, x + 4, y - 28);
    q.quadraticCurveTo(x + 24, y - 27, x + 28, y - 10);
    q.quadraticCurveTo(x + 35, y + 3, x + 30, y + 7);
    q.quadraticCurveTo(x + 35, y + 12, x + 25, y + 14);
    q.bezierCurveTo(x + 23, y + 25, x - 12, y + 27, x - 23, y + 17);
    q.quadraticCurveTo(x - 27, y + 13, x - 26, y + 4); q.closePath();
  });
  const tuft = x + v.x(-4, 5);
  heroPath(ctx, tint, null, (q) => {
    q.moveTo(tuft - 15, y - 19);
    q.quadraticCurveTo(tuft - 9, y - 38 - p.ears * 9, tuft + 8, y - 36);
    q.quadraticCurveTo(tuft + 16, y - 37, tuft + 13, y - 32);
    q.quadraticCurveTo(tuft + 7, y - 29, tuft + 6, y - 22);
    q.quadraticCurveTo(tuft + 18, y - 23, tuft + 13, y - 18);
    q.quadraticCurveTo(tuft + 1, y - 11, tuft - 15, y - 19);
  });
  const face = x + v.x(0, 16);
  if (v.front) {
    heroSides(v, (side, near) => {
      if (!near && v.surface < .44) return;
      const eye = face + side * 10 * v.surface;
      if (p.eyes > .8) {
        heroLine(ctx, ink, 1.5, [[eye - 3, y], [eye, y + 1.5], [eye + 3, y]]);
      } else {
        ellipse(ctx, eye, y, 4.9 * v.surface, 6, ink);
        ellipse(ctx, eye + .5, y + 2, 2.8 * v.surface, 2.7, side < 0 ? horn : "#f1b896");
        ellipse(ctx, eye - 1, y - 2, 1.65 * v.surface, 1.7, tint);
      }
      ellipse(ctx, eye + side * 3, y + 7, 4.1 * v.surface, 2.15, "#dc9cbf");
    });
    ellipse(ctx, face, y + 8 + p.paw * 1.8, 2.1 * v.surface, 1.8 + p.paw * 1.8, ink);
  } else {
    heroLine(ctx, violet, 2.4, [[x - 14, y + 10], [x - 5, y + 16], [x + 7, y + 13]]);
    heroLine(ctx, tint, 2, [[x - 9, y - 2], [x + 1, y + 2], [x + 11, y - 1]]);
  }
  ellipse(ctx, x + v.x(20, 12) + p.paw * 3, y + 13 - p.paw * 12, 6, 4.8, tint, p.paw);
}

function paintDafeiyu(ctx, v, p) {
  const ink = "#283e62", navy = "#405985", blue = "#587eac", shine = "#86abd1";
  const cloth = "#f4f0e9", skin = "#f5cab3", rosy = "#d88987";
  const x = p.lean * .7, y = 42 + p.stretch * 10;
  const hem = 79 + p.stretch * 4;
  heroSides(v, (side, near) => {
    const shoe = v.x(side * 7, 4) + side * p.stride * 3;
    ellipse(ctx, shoe, 85 - Math.max(0, side * p.stride * 4), 6, 4.3, near ? navy : ink);
    ctx.save();
    ctx.translate(x + v.x(side * 16, -8), y + 12);
    ctx.rotate(-p.tail * .4 + side * .25);
    ellipse(ctx, 0, 12, 10, 22 - p.stretch * 5, near ? navy : ink);
    ellipse(ctx, side * 3, 10, 4, 18 - p.stretch * 4, blue);
    ctx.restore();
  });
  const shoulder = x * .7;
  heroPath(ctx, navy, ink, (q) => {
    q.moveTo(shoulder - 10, y + 14);
    q.quadraticCurveTo(shoulder - 13, hem - 12, shoulder - 21, hem - 3);
    q.quadraticCurveTo(shoulder, hem + 9, shoulder + 21, hem - 3);
    q.quadraticCurveTo(shoulder + 13, hem - 12, shoulder + 10, y + 14); q.closePath();
  });
  for (let i = -2; i <= 2; i++) ellipse(ctx, shoulder + i * 7.1, hem - 1 + (2 - Math.abs(i)) * 1.8, 4.5, 2.8, cloth);
  if (v.front) {
    const apron = shoulder + v.x(0, 9);
    heroPath(ctx, cloth, null, (q) => {
      q.moveTo(apron - 6 * v.surface, hem - 15); q.lineTo(apron + 6 * v.surface, hem - 15);
      q.quadraticCurveTo(apron + 8 * v.surface, hem - 8, apron + 12 * v.surface, hem - 5);
      q.quadraticCurveTo(apron, hem + 1, apron - 12 * v.surface, hem - 5);
      q.quadraticCurveTo(apron - 8 * v.surface, hem - 8, apron - 6 * v.surface, hem - 15);
    });
    ellipse(ctx, apron, y + 16, 3.2 * v.surface, 2.2, shine);
  }
  else ellipse(ctx, shoulder + v.x(0, -9), hem - 11, 9, 3.2, cloth);
  heroSides(v, (side, near) => {
    const arm = shoulder + v.x(side * 12, 4);
    const reach = near ? p.paw : p.paw * .22;
    const hand = arm + side * (7 + reach * 5);
    const handY = y + 26 - reach * 22;
    heroLine(ctx, navy, 7, [[arm, y + 15], [hand, handY]]);
    ellipse(ctx, hand, handY, 4, 4.5, skin);
  });
  const headWidth = 20 - 2.2 * Math.abs(v.sin);
  ellipse(ctx, x, y - 2, headWidth + 2, 22, ink);
  ellipse(ctx, x, y - 3, headWidth, 20, blue);
  const face = x + v.x(0, 10);
  if (v.front) {
    ellipse(ctx, face, y + 4, 13.4 * v.surface, 12, skin);
    heroSides(v, (side, near) => {
      if (!near && v.surface < .46) return;
      const eye = face + side * 6.2 * v.surface;
      ellipse(ctx, eye, y + 4, 1.8 * v.surface, Math.max(.6, 2.9 - 2.3 * p.eyes), ink);
      ellipse(ctx, eye + side * 2, y + 8, 2.4 * v.surface, 1.4, rosy);
    });
    ellipse(ctx, face, y + 10, 1.6 * v.surface, 1.1 + p.paw * .8, rosy);
    heroPath(ctx, navy, null, (q) => {
      q.moveTo(x - 18, y + 2); q.bezierCurveTo(x - 17, y - 25, x + 17, y - 22, x + 17, y - 4);
      q.quadraticCurveTo(face + 3, y - 4, face - 1, y - 15);
      q.quadraticCurveTo(face - 2, y - 6, x - 18, y + 2);
    });
  } else {
    heroPath(ctx, navy, null, (q) => {
      q.moveTo(x - 14, y - 16);
      q.bezierCurveTo(x - 23, y - 5, x - 10 - p.tail * 10, y + 16, x - 15, y + 23);
      q.quadraticCurveTo(x + 1, y + 32, x + 14, y + 21);
      q.bezierCurveTo(x + 10 + p.tail * 12, y + 6, x + 25, y - 11, x + 10, y - 17);
      q.closePath();
    });
    ellipse(ctx, x - 6, y + 1, 3.8, 17, shine, -.25 - p.tail * .2);
    heroPath(ctx, cloth, null, (q) => {
      q.moveTo(x - 9, y + 15); q.lineTo(x, y + 18); q.lineTo(x + 8, y + 14);
      q.lineTo(x + 8, y + 23); q.lineTo(x, y + 20); q.lineTo(x - 8, y + 24); q.closePath();
    });
  }
  for (let i = -2; i <= 2; i++) ellipse(ctx, x + i * 6, y - 19 + i * i * 1.05, 4.1, 2.8, cloth, i * .22);
  ellipse(ctx, x + v.x(9, 5), y - 22, 3.6, 2, shine, -.18);
}

function createIllustratedHero(canvas, pet) {
  const paint = ILLUSTRATED_HEROES[pet.id];
  if (!paint) return null;
  const ctx = canvas.getContext("2d");
  const profile = motionProfile(pet);
  const act = makeActing(pet.id, profile);
  let action = "idle", started = 0, from = POSE, visible = POSE;
  let angle = 0, last = 0, side = 1;
  canvas.dataset.petArt = pet.id;
  return {
    set(next, time) {
      if (next === action) return;
      from = visible;
      action = next;
      started = time;
    },
    frame(time, still, facing = 1, distance, away = 0) {
      const elapsed = Math.max(0, time - started);
      const dt = Math.max(0, Math.min(50, time - last));
      last = time;
      const traveling = ["walk", "turn", "arrive", "retreat"].includes(action);
      if (facing) side = Math.sign(facing);
      const aim = side * (traveling ? .72 + clampUnit(away) * (Math.PI - .72) : .12);
      const delta = Math.atan2(Math.sin(aim - angle), Math.cos(aim - angle));
      angle = still ? side * .12 : angle + delta * (1 - Math.exp(-dt / (profile.settle * .39)));
      const sin = Math.sin(angle), cos = Math.cos(angle);
      const view = {
        sin, front: cos >= 0, surface: Math.max(.055, Math.abs(cos)), action, time: still ? 0 : elapsed,
        x: (x, z) => x * cos + z * sin,
        y: (x, z) => (z * cos - x * sin) * .14,
      };
      const gait = action === "walk" && Number.isFinite(distance) ? distance * 13 * profile.pace : elapsed;
      const target = rigPose(action, still ? 0 : gait);
      const accent = act(action, time, still);
      target.lean += accent.lean + accent.gaze * 1.4;
      target.lift += accent.lift;
      target.stretch += accent.stretch;
      target.ears += accent.drag * .15;
      if (!still && (action === "idle" || action === "wait")) {
        const blink = (elapsed + profile.settle * 13) % 4600;
        if (blink < 150) target.eyes = Math.max(target.eyes, Math.sin(Math.PI * blink / 150));
      }
      if (traveling) target.lift *= profile.bounce;
      if (pet.id === "desk-moffy") target.lift -= 3 + (still ? 0 : 2 * Math.sin(time / 170));
      const amount = still ? 1 : easeOut(elapsed / profile.settle);
      visible = Object.fromEntries(poseKeys.map((key) => [key, from[key] + (target[key] - from[key]) * amount]));
      ctx.clearRect(0, 0, PET_WIDTH, PET_HEIGHT);
      const height = Math.max(0, -visible.lift);
      ctx.globalAlpha = Math.max(.38, 1 - height * .043);
      ellipse(ctx, 60, 90, 23 - height * .32, 3.1, "#22283c35");
      ctx.globalAlpha = 1;
      ctx.save();
      ctx.translate(60, visible.lift);
      ctx.rotate((visible.tail + view.sin * visible.stride * .21) * profile.bank);
      paint(ctx, view, visible);
      ctx.restore();
    },
  };
}
