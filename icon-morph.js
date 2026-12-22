"use strict";

// Cubic contours retain their topology as the control points move. The hole in
// OpenCode is deliberate and painted in the same even-odd fill as its frame.
const ICON_MORPHS = {
  "extra-brand-icons-antigravity-color": {
    colors: ["#45b8fb", "#7869eb", "#ef6578", "#f9ce65", "#50ce9e"],
    contours: ["M -31 24 C -21 21 -15 8 -11 -8 C -7 -26 -1 -31 4 -29 C 14 -26 19 3 24 13 C 27 18 30 22 34 25 C 20 24 14 14 9 6 C 4 -2 -1 -1 -6 6 C -14 17 -22 26 -31 24 Z"],
  },
  "extra-brand-icons-cursor": {
    colors: ["#55576a", "#a6a9bb", "#f5f6ff"],
    contours: ["M 0 -30 L 25 -15 L 25 15 L 0 30 L -25 15 L -25 -15 Z"],
    facets: [["M 0 -30 L 25 -15 L 0 1 L -25 -15 Z", "#f0f2fa"], ["M 25 -15 L 25 15 L 0 30 L 0 1 Z", "#7c8094"]],
  },
  "extra-brand-icons-gemini-color": {
    colors: ["#4ca5fa", "#a88ef1", "#e881a7", "#f6b751"],
    contours: ["M 0 -30 C 5 -11 11 -5 30 0 C 11 5 5 11 0 30 C -5 11 -11 5 -30 0 C -11 -5 -5 -11 0 -30 Z"],
  },
  "extra-brand-icons-opencode": {
    colors: ["#9598a7", "#d3d6dc", "#faf6ec"],
    contours: ["M -24 -26 L 24 -26 L 24 26 L -24 26 Z", "M -13 -15 L -13 15 L 13 15 L 13 -15 Z"],
  },
  "extra-brand-icons-pi": {
    colors: ["#956152", "#e5b89d", "#fff0cc"],
    contours: ["M -26 -19 L 26 -19 L 26 -7 L 17 -7 L 17 7 Q 17 13 24 11 L 24 20 Q 5 26 5 7 L 5 -7 L -6 -7 L -6 20 L -18 20 L -18 -7 L -26 -7 Z"],
  },
  "archive-kimi": {
    colors: ["#a4b4e8", "#fff9f0", "#f7f5ff"],
    contours: ["M -22 -27 L -11 -27 L -11 -5 L 10 -27 L 24 -27 L -1 0 L 25 27 L 11 27 L -11 5 L -11 27 L -22 27 Z"],
    dot: [24, -27],
  },
  "archive-qwen": {
    colors: ["#234ff3", "#6576fb", "#63beff"],
    contours: ["M -23 -4 L -12 -25 Q -10 -30 -3 -29 L 19 -29 Q 27 -27 24 -20 L 18 -11 L -3 -11 L -13 8 Z",
      "M -20 -6 L -8 15 L 7 15 L 1 28 L -18 28 L -31 6 Z",
      "M 25 -8 L 32 4 L 14 30 L 1 30 L 10 13 L 20 13 L 25 5 L 14 5 Z"],
  },
  "archive-windsurf": {
    colors: ["#5c6f99", "#1f2539", "#333d55"],
    edge: "#7485a8",
    contours: ["M -31 -21 C -20 -18 -17 -3 -10 2 C -6 4 -6 -16 2 -16 C 10 -16 14 2 19 2 C 24 2 18 -16 29 -19 L 32 -19 L 32 4 C 32 24 20 27 12 19 C 7 14 3 8 1 7 C -3 7 0 24 -9 24 C -16 24 -24 12 -31 4 Z"],
  },
};

function compileIconContour(contour) {
  return contour.split(" ").map((value) => Number.isNaN(Number(value)) ? value : Number(value));
}

function iconPoint(x, y, shape) {
  const bend = shape.bend;
  const middle = Math.max(0, 1 - Math.abs(y) / 34);
  return [
    x * (1 + 0.19 * shape.rest - 0.12 * shape.spring) + bend * (0.17 * y + 7 * middle) +
      shape.step * Math.sign(x) * Math.max(0, y - 6) * 0.28,
    y * (1 - 0.40 * shape.rest + 0.15 * shape.spring) + shape.wave * x * (0.47 + y / 156) -
      Math.max(0, shape.step * Math.sign(x)) * Math.max(0, y - 6) * 0.21,
  ];
}

function traceIcon(ctx, tokens, shape) {
  const command = { M: ["moveTo", 1], L: ["lineTo", 1], Q: ["quadraticCurveTo", 2], C: ["bezierCurveTo", 3] };
  for (let i = 0; i < tokens.length;) {
    const op = tokens[i++];
    if (op === "Z") {
      ctx.closePath();
      continue;
    }
    const [method, arity] = command[op];
    const coords = [];
    for (let j = 0; j < arity; j++) coords.push(...iconPoint(tokens[i++], tokens[i++], shape));
    ctx[method](...coords);
  }
}

function iconMorphPlayer(canvas, pet) {
  const ctx = canvas.getContext("2d");
  const icon = ICON_MORPHS[pet.id];
  const contours = icon.contours.map(compileIconContour);
  const facets = (icon.facets ?? []).map(([path, color]) => [compileIconContour(path), color]);
  let action = "idle", started = 0;
  let shown = [0, 0, 0, 0, 0, 0];
  let from = shown;
  canvas.dataset.petArt = pet.id;
  return {
    set(next, time) {
      if (next === action) return;
      from = shown;
      action = next;
      started = time;
    },
    frame(time, still, facing = 1, distance, away, effect) {
      const age = Math.max(0, time - started);
      const rest = Number(action === "sleep");
      const travel = ["walk", "turn", "retreat", "arrive"].includes(action);
      const pose = rigPose(action, still ? 0 : age);
      const beat = still || rest ? 0 : travel ? (distance ?? age / 12) / 10 : time / 365;
      const signal = still ? 0 : Math.min(1, Math.max(0, pose.paw));
      const target = [rest, still ? 0 : Math.sin(beat) * (travel ? 0.83 : 0.23) * (1 - rest) + signal * 0.25 * facing,
        still || rest ? 0 : pose.lift * 0.055 + Math.cos(beat) * (travel ? 0.21 : 0.06),
        still || rest ? 0 : Math.sin(beat - 0.6) * (travel ? 0.20 : 0.052),
        still || rest ? 0 : travel ? -2.2 + Math.cos(beat) * 2.2 : 0.48 * pose.lift,
        !still && travel && ["archive-kimi", "extra-brand-icons-pi"].includes(pet.id) ? Math.sin(beat) : 0];
      const mix = still ? 1 : motionEase(age / (rest || from[0] > 0.05 ? 620 : 250));
      shown = target.map((value, i) => from[i] + (value - from[i]) * mix);
      const [fold, bend, spring, wave, y, step] = shown;
      const shape = { rest: fold, bend, spring, wave, step };
      ctx.clearRect(0, 0, PET_WIDTH, PET_HEIGHT);
      ellipse(ctx, 60, 90, 21 + fold * 5, 3, "#161b2a42");
      ctx.save();
      ctx.translate(60, 58 + y + fold * 12);
      const gradient = ctx.createLinearGradient(-28 + bend * 12, 24, 25, -27 + wave * 12);
      icon.colors.forEach((color, i) => gradient.addColorStop(i / (icon.colors.length - 1), color));
      ctx.beginPath();
      for (const contour of contours) traceIcon(ctx, contour, shape);
      ctx.fillStyle = gradient;
      ctx.fill("evenodd");
      ctx.strokeStyle = icon.edge ?? "#292b4970";
      ctx.lineWidth = 1.15;
      ctx.lineJoin = "round";
      ctx.stroke();
      for (const [facet, color] of facets) {
        ctx.beginPath();
        traceIcon(ctx, facet, shape);
        ctx.globalAlpha = 0.7 + bend * 0.14;
        ctx.fillStyle = color;
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (icon.dot) {
        const [x, dotY] = iconPoint(...icon.dot, shape);
        ellipse(ctx, x + 4, dotY, 4.8, fold ? 2.5 + 2.3 * (1 - fold) : 4.8, "#498fff");
      }
      ctx.restore();
      paintSleepLetters(ctx, time, still, fold, 1);
      if (!still && effect) paintTheatricalAccent(ctx, effect, facing);
    },
  };
}
