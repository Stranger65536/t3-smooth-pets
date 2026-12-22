"use strict";

// Source-space pivots and contours on 96 × 96 drawings. Every contour names
// the object it owns. An intact chassis or face is never inferred to be a leg.
const MASCOT_ANATOMY = {
  "archive-codex": { feet: 18, readable: true, parts: [
    ["leftBoot", 40, 78, "M34 79L49 81L46 96H31Z"], ["rightBoot", 57, 79, "M51 81L65 78L68 96H50Z"],
    ["leftMitten", 33, 66, "M28 64L36 65L31 83H18V72Z"], ["rightMitten", 65, 66, "M63 66L71 64L80 72V84H68Z"],
  ] },
  "archive-copilot": { hover: true, parts: [
    ["leftHeadset", 22, 55, "M0 47H24L25 77L0 81Z"], ["rightHeadset", 75, 55, "M73 48H96V81L72 77Z"],
  ] },
  "archive-cline": { hover: true, parts: [["antenna", 48, 21, "M31 0H65V22H31Z"]] },
  "archive-trae": { feet: 18, treads: true, parts: [] },
  "archive-hermes": { hover: true, recline: 0.72, parts: [
    ["cloak", 38, 42, "M33 42L42 44L39 58L32 68L40 77L38 83L32 81L28 75L25 69L28 62L27 57L22 57L16 51Z"],
    ["leftMitten", 39, 25, "M36 22L43 23L40 31L34 36L29 43L26 52L20 52L25 41L30 32Z"],
    ["rightMitten", 51, 24, "M50 21L59 26L62 31L65 25L60 14L68 11L77 16L77 26L72 35L66 39L61 37L55 32Z"],
    ["leftBoot", 48, 56, "M43 55L52 57L48 67L45 72L47 83L40 81L36 73L40 67Z"],
    ["rightBoot", 54, 57, "M53 53L63 56L59 67L54 75L51 84L49 96H39L42 85L48 69Z"],
  ] },
  "archive-antigravity": { feet: 18, parts: [
    ["leftBoot", 31, 82, "M25 82L37 81L39 94H21Z"], ["rightBoot", 49, 82, "M43 82L56 81L54 94H42Z"],
    ["hindBoot", 64, 80, "M59 82L69 81L73 94H56Z"],
    ["tail", 68, 74, "M68 70L72 56L76 51H89L90 76L78 85L68 81Z"],
  ] },
  "archive-kimi": { draw: drawKimi, feet: 19, readable: true },
  "archive-qwen": { draw: drawQwen, hover: true, readable: true },
  "archive-windsurf": { draw: drawWindsurf, hover: true, readable: true },
  "extra-brand-icons-antigravity-color": { hover: true, parts: [
    ["leftRibbon", 30, 46, "M0 62L24 42L35 49L29 96H0Z"],
    ["rightRibbon", 65, 46, "M65 42L96 61V96H70L61 52Z"],
  ] },
  "extra-codex-dewey": { feet: 15, parts: [
    ["leftBoot", 32, 79, "M20 77H43V96H20Z"], ["rightBoot", 63, 79, "M52 77H77V96H52Z"],
    ["leftMitten", 20, 63, "M0 56H22V77H0Z"], ["rightMitten", 76, 63, "M74 57H96V78H74Z"],
  ] },
  "extra-codex-fireball": { feet: 17, parts: [
    ["flame", 49, 33, "M14 0H83V34H14Z"],
    ["leftBoot", 39, 79, "M30 79L48 80V96H27Z"], ["rightBoot", 56, 79, "M49 80L68 79L71 96H49Z"],
    ["leftMitten", 33, 66, "M23 65H36V84H21Z"], ["rightMitten", 65, 65, "M63 66H79V85H63Z"],
  ] },
  "extra-codex-rocky": { feet: 23, parts: [
    ["leftBoot", 32, 82, "M20 81H45V96H19Z"], ["rightBoot", 65, 82, "M53 81H81V96H53Z"],
    ["leftMitten", 19, 68, "M0 62H23L24 83H0Z"], ["rightMitten", 77, 68, "M74 62H96V83H74Z"],
  ] },
  "extra-codex-seedy": { feet: 20, parts: [
    ["sprout", 48, 37, "M18 0H79V37H18Z"],
    ["leftBoot", 40, 81, "M28 80H48V96H25Z"], ["rightBoot", 56, 81, "M49 80H69L72 96H49Z"],
    ["leftMitten", 34, 65, "M23 66H39V80H23Z"], ["rightMitten", 63, 65, "M58 66H74V80H58Z"],
  ] },
  "extra-codex-stacky": { hover: true, parts: [
    ["antenna", 49, 27, "M29 0H70V27H29Z"], ["upperChassis", 49, 37, "M22 27H78V46H22Z"],
  ] },
  "extra-codex-bsod": { feet: 17, parts: [
    ["antenna", 50, 28, "M24 0H79V29H24Z"],
    ["leftBoot", 37, 76, "M27 77H48V96H26Z"], ["rightBoot", 60, 76, "M49 77H68L75 96H49Z"],
    ["leftMitten", 29, 66, "M12 62H33V82H11Z"], ["rightMitten", 68, 66, "M66 62H86V83H66Z"],
  ] },
  "extra-codex-null-signal": { hover: true, readable: true, parts: [
    ["antenna", 49, 30, "M25 0H71V30H25Z"],
    ["leftBoot", 39, 76, "M26 76H48V96H25Z"], ["rightBoot", 58, 76, "M49 76H70L74 96H49Z"],
  ] },
};

function anatomyStep(distance, stride, offset) {
  const phase = ((distance / stride + offset) % 1 + 1) % 1;
  const stance = 0.66;
  if (phase < stance) return { x: stride * (stance / 2 - phase), y: 0 };
  const t = (phase - stance) / (1 - stance);
  return { x: stride * stance * (t * t * (3 - 2 * t) - 0.5), y: -5 * Math.sin(Math.PI * t) };
}

function inkLink(ctx, a, b, width, fill, rim) {
  ctx.beginPath();
  ctx.moveTo(...a);
  ctx.lineTo(...b);
  ctx.lineCap = "round";
  ctx.lineWidth = width + 2;
  ctx.strokeStyle = rim;
  ctx.stroke();
  ctx.lineWidth = width;
  ctx.strokeStyle = fill;
  ctx.stroke();
}

function drawKimi(ctx, m) {
  const white = "#f9f2e8";
  const ink = "#332d46";
  const left = [-10 + m.left.x * 0.65, -m.rest + m.left.y];
  const right = [14 + m.right.x * 0.65, -m.rest + m.right.y];
  const junction = [-9, -27 + m.rest * 15];
  inkLink(ctx, [-10 - m.rest * 16, -49 + m.rest * 27], junction, 6.5, white, ink);
  inkLink(ctx, junction, [-10, left[1] - 11], 6.5, white, ink);
  inkLink(ctx, [-10, left[1] - 11], left, 6.5, white, ink);
  inkLink(ctx, junction, [2, -33 + m.rest * 14], 6.1, white, ink);
  inkLink(ctx, [2, -33 + m.rest * 14], [15 + m.signal * 4, -46 + m.rest * 25], 6.1, white, ink);
  inkLink(ctx, junction, [4 + m.right.x * 0.25, -13 + m.rest * 4 + m.right.y * 0.6], 6.5, white, ink);
  inkLink(ctx, [4 + m.right.x * 0.25, -13 + m.rest * 4 + m.right.y * 0.6], right, 6.2, white, ink);
  ellipse(ctx, 22 + m.signal * 3 + m.gaze, -49 + 31 * m.rest, 5.5, 4.1 - 2.8 * m.rest, "#468fff");
}

function drawQwen(ctx, m) {
  const colors = ["#6da0ff", "#4289ee", "#536fea"];
  for (let i = 0; i < 3; i++) {
    ctx.save();
    ctx.translate(0, -31 + m.rest * 15);
    ctx.rotate(i * Math.PI * 2 / 3 + m.wave * 0.12 * (i + 1));
    ctx.scale(1, 1 - m.rest * 0.23);
    inkLink(ctx, [-2, -5], [8, -21 - 3 * m.signal * (i === 0)], 10, colors[i], "#232866");
    inkLink(ctx, [8, -21 - 3 * m.signal * (i === 0)], [26, -20], 10, colors[i], "#232866");
    ctx.restore();
  }
}

function drawWindsurf(ctx, m) {
  const points = Array.from({ length: 7 }, (_, i) => [
    (i - 3) * 8,
    -21 + (i % 2 ? 10 : -7) * (1 - m.rest * 0.68) + Math.sin(m.phase - i * 0.74) * m.wave * 4,
  ]);
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    ctx.quadraticCurveTo(...a, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  }
  ctx.lineTo(...points.at(-1));
  ctx.lineCap = "round";
  ctx.strokeStyle = "#849bc0";
  ctx.lineWidth = 10;
  ctx.stroke();
  ctx.strokeStyle = "#151828";
  ctx.lineWidth = 8;
  ctx.stroke();
}

function anatomyPlayer(canvas, pet, fallback, onReady, fixtureImage) {
  const design = MASCOT_ANATOMY[pet.id];
  const view = canvas.ownerDocument.defaultView;
  const ctx = canvas.getContext("2d");
  const act = makeActing(pet.id, motionProfile(pet));
  const parts = (design.parts ?? []).map(([name, x, y, contour]) => ({ name, x, y, outline: new view.Path2D(contour) }));
  const body = new view.Path2D();
  body.rect(0, 0, 96, 96);
  for (const part of parts) body.addPath(part.outline);
  const image = design.draw ? null : fixtureImage ?? new view.Image();
  if (image && !fixtureImage) {
    image.onload = onReady ?? null;
    const source = host.files.url(pet.path);
    if (/^data:image\/(png|webp|svg\+xml);base64,/.test(source ?? "")) image.src = source;
  }
  let action = "idle";
  let start = 0;
  let state = Array(9).fill(0);
  let previous = state;
  return {
    set(next, time) {
      if (next === action) return;
      previous = state;
      action = next;
      start = time;
    },
    frame(time, still, facing = 1, distance, away, effect) {
      if (image && !image.naturalWidth) {
        if (image.complete) { fallback.set(action, start); fallback.frame(time, still, facing, distance, away, effect); }
        return;
      }
      const elapsed = Math.max(0, time - start);
      const age = still ? 0 : elapsed;
      const walking = !still && ["walk", "retreat", "arrive"].includes(action);
      const d = distance ?? age / 18;
      const stride = design.feet ?? 21;
      const phase = walking ? d / stride * 2 * Math.PI : age / 170;
      const [left, right] = [0, 0.5].map((offset) => walking && design.feet
        ? anatomyStep(d, stride, offset) : { x: 0, y: 0 });
      const accent = act(action, time, still);
      const pose = rigPose(action, age);
      const rest = action === "sleep" ? 1 : 0;
      const bob = still ? 0 : Math.sin(phase) * (design.hover ? -2.2 : 0.7);
      const hop = !still && ["hop", "celebrate"].includes(action) ? pose.lift * (design.hover ? 0.30 : 0.39) : 0;
      const signal = rest ? 0 : pose.paw ?? 0;
      const target = [left.x, left.y, right.x, right.y, rest, bob + hop, signal, accent.gaze, still ? 0 : Math.sin(phase - 0.7)];
      const mix = still ? 1 : easeOut(elapsed / (rest || previous[4] > 0.05 ? 540 : 165));
      state = target.map((value, i) => previous[i] + (value - previous[i]) * mix);
      const [lx, ly, rx, ry, curl, lift, gesture, gaze, wave] = state;
      canvas.dataset.petArt = pet.id;
      ctx.clearRect(0, 0, PET_WIDTH, PET_HEIGHT);
      ellipse(ctx, 60, 90, 17 + curl * 4 + lift * 0.18, 2.5, "#14152b35");
      ctx.save();
      ctx.translate(60, 87 + lift + (design.hover ? -5 + 5 * curl : 0));
      ctx.scale(design.readable ? 1 : facing < 0 ? -1 : 1, 1);
      if (design.draw) {
        design.draw(ctx, { left: { x: lx, y: ly }, right: { x: rx, y: ry }, phase, rest: curl,
          signal: gesture, gaze, wave });
      } else {
        if (design.recline) {
          ctx.translate(0, -20 * curl);
          ctx.rotate(-design.recline * curl);
          ctx.translate(0, 34 * curl);
        }
        ctx.scale(0.82 + curl * 0.055, 0.82 - curl * 0.21);
        ctx.translate(-48, -96 + (design.recline ? 0 : curl * 5));
        const drawImage = () => ctx.drawImage(image, 0, 0, 96, 96, 0, 0, 96, 96);
        if (design.treads) {
          for (const [mount, x, y] of [[31, lx, ly], [65, rx, ry]]) {
            const toe = [mount + x, 91 + y - curl * 13];
            inkLink(ctx, [mount, 74], toe, 5, "#32bc78", "#283f42");
            inkLink(ctx, [toe[0] - 3, toe[1]], [toe[0] + 3, toe[1]], 5, "#2ae493", "#283f42");
          }
        }
        for (const part of parts) {
          const leftSide = part.name.startsWith("left");
          const step = leftSide ? lx : rx, rise = leftSide ? ly : ry;
          const boot = part.name.endsWith("Boot"), mitten = part.name.endsWith("Mitten");
          const expressive = ["flame", "sprout", "tail", "cloak"].includes(part.name);
          ctx.save();
          ctx.translate(part.x, part.y);
          if (boot) {
            const length = Math.max(9, 93 - part.y);
            const reach = Math.max(4, length + rise - (design.hover ? 0 : lift) - curl * length * 0.3);
            ctx.rotate(-Math.atan2(step, reach) + curl * (leftSide ? -0.34 : 0.34) + (design.hover ? wave * 0.13 : 0));
            ctx.scale(1, Math.hypot(step, reach) / length);
          } else if (mitten) {
            ctx.rotate(step * 0.035 - (leftSide ? 0.19 : 0.84) * gesture);
          } else if (part.name === "flame") {
            ctx.transform(1, 0, wave * 0.27 - (walking ? 0.31 : 0), 0.96 + wave * 0.13 - curl * 0.32, 0, 0);
          } else {
            ctx.rotate(wave * (expressive ? 0.17 : 0.065) + curl * 0.15);
          }
          ctx.translate(-part.x, -part.y);
          ctx.clip(part.outline);
          drawImage();
          ctx.restore();
        }
        ctx.clip(body, "evenodd");
        drawImage();
      }
      ctx.restore();
      paintSleepLetters(ctx, time, still, curl, -facing);
      if (!still && effect) paintTheatricalAccent(ctx, effect, facing);
    },
  };
}

if (typeof module === "object" && module.exports) module.exports = { MASCOT_ANATOMY, anatomyStep };
