"use strict";

const CRUMB_DURATION = 2120;

function crumbBeat(age) {
  if (age < 0 || age >= CRUMB_DURATION) return null;
  if (age < 370) return { pose: "crumb-look", travel: 0 };
  if (age < 900) return { pose: "walk", travel: motionEase((age - 370) / 530) };
  if (age < 1290) return { pose: "crumb-sniff", travel: 1 };
  return { pose: age < 1580 ? "crumb-hop" : "retreat", travel: 1 - motionEase((age - 1290) / 830) };
}

function taskCardBeat(age) {
  const phase = age / CEREMONIES.delegate.duration;
  if (phase < 0 || phase >= 1) return null;
  if (phase < 0.22) {
    const lift = motionEase(phase / 0.22);
    return { pose: "card-ready", x: 15 + 3 * lift, y: 73 - 9 * lift, turn: -0.14, opacity: lift };
  }
  if (phase < 0.46) {
    const slip = ((phase - 0.22) / 0.24) ** 2;
    return { pose: "card-ready", x: 18 + 10 * slip, y: 64 + 15 * slip, turn: -0.14 + 0.95 * slip, opacity: 1 };
  }
  const lift = motionEase((phase - 0.46) / 0.29);
  return { pose: phase < 0.64 ? "card-catch" : "card-offer", x: 28 + 2 * lift, y: 79 - 24 * lift,
    turn: 0.81 - 0.9 * lift, opacity: motionEase((1 - phase) / 0.2), caught: phase < 0.54,
    catchPhase: clampUnit((phase - 0.46) / 0.20) };
}

function landingAccent(pet, pose, elapsed) {
  if (pose !== "hop" || pet.form === "hover" || pet.form === "emblem" || pet.id === "archive-goose") return null;
  const impact = pet.id === "archive-cursor" ? 552 : 561;
  const age = elapsed - impact;
  return age >= 0 && age < 245 ? { kind: "landing", phase: age / 245 } : null;
}

function eventAccent(pet, pose, elapsed) {
  if (!pet) return null;
  if (pose === "high-five" || pose === "celebrate") {
    const shared = pose === "high-five";
    const age = elapsed - (shared ? 320 : 390);
    return age >= 0 && age < 265 ? { kind: "success", shared, phase: age / 265 } : null;
  }
  return landingAccent(pet, pose, elapsed);
}

function handoffAccent(elapsed) {
  const age = elapsed - 280;
  return age >= 0 && age < 240 ? { kind: "success", shared: true, phase: age / 240 } : null;
}

function paintParticleFan(ctx, x, y, phase, dust = false, spread = 0) {
  if (!(phase > 0 && phase < 1)) return;
  for (let i = 0; i < 8; i++) {
    const side = i % 2 ? 1 : -1;
    const layer = Math.floor(i / 2);
    const t = clampUnit((phase - layer * 0.075) / (1 - layer * 0.075));
    if (t <= 0 || t >= 1) continue;
    const drift = spread + 2 + easeOut(t) * (8 + layer * 3.2);
    const lift = (dust ? 3.5 : 9) + layer * (dust ? 1.15 : 2.4);
    const px = x + side * drift;
    const py = y - (dust ? 1 : 2) - lift * Math.sin(Math.PI * t);
    ctx.globalAlpha = (dust ? 0.65 : 0.9) * poseWindow(t, 0, 0.13, 0.34, 1);
    if (dust || layer % 2) {
      const size = (dust ? 1.65 : 1.45) * (1 - 0.65 * t);
      ellipse(ctx, px, py, size, size * (dust ? 0.72 : 1), dust ? "#ecd2ad" : "#ffe6a5");
    } else {
      const size = (2.4 - layer * 0.24) * (1 - 0.55 * t);
      ctx.fillStyle = layer ? "#ffecae" : "#fff3ca";
      ctx.beginPath();
      ctx.moveTo(px - size, py);
      ctx.lineTo(px, py - size);
      ctx.lineTo(px + size, py);
      ctx.lineTo(px, py + size);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function paintTheatricalAccent(ctx, effect, face) {
  if (!effect) return;
  if (effect.kind === "handoff") {
    paintHandoff(ctx, effect, face);
    return;
  }
  ctx.save();
  if (effect.kind === "task-card") {
    paintParticleFan(ctx, 60 + face * 28, 79, effect.catchPhase);
    ctx.globalAlpha = effect.opacity;
    ctx.translate(60 + face * effect.x, effect.y);
    ctx.rotate(face * effect.turn);
    ctx.beginPath();
    ctx.moveTo(-7, -9);
    ctx.lineTo(4, -9);
    ctx.lineTo(8, -5);
    ctx.lineTo(7, 9);
    ctx.lineTo(-8, 8);
    ctx.closePath();
    ctx.fillStyle = "#f8ecce";
    ctx.strokeStyle = "#56466e";
    ctx.lineWidth = 1.1;
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(3, -9);
    ctx.lineTo(3, -4);
    ctx.lineTo(8, -5);
    ctx.moveTo(-5, -2);
    ctx.lineTo(3, -2.5);
    ctx.moveTo(-5, 2);
    ctx.lineTo(4, 1.5);
    ctx.stroke();
    if (effect.caught) {
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.lineTo(-14, 2);
      ctx.moveTo(-10, 5);
      ctx.lineTo(-13, 8);
      ctx.stroke();
    }
  } else if (effect.kind === "crumb") {
    const x = 60 + face * (31 - 18 * effect.travel);
    ellipse(ctx, x, 88, 4, 1.4, "#30233054");
    ctx.beginPath();
    ctx.moveTo(x - 3, 87);
    ctx.lineTo(x - 1, 83);
    ctx.lineTo(x + 3, 84);
    ctx.lineTo(x + 4, 87);
    ctx.closePath();
    ctx.fillStyle = "#d8a46a";
    ctx.fill();
    if (effect.age > 1290) {
      const puff = clampUnit((effect.age - 1290) / 320);
      paintParticleFan(ctx, x, 86, puff, true);
    }
  } else if (effect.kind === "landing") {
    const phase = effect.phase;
    const out = easeOut(phase);
    ctx.globalAlpha = 0.56 * poseWindow(phase, 0, 0.12, 0.23, 1);
    ctx.strokeStyle = "#d9bd9e";
    ctx.lineWidth = 1.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    for (const side of [-1, 1]) {
      const x = 60 + side * (13 + 9 * out);
      ctx.moveTo(x, 89);
      ctx.quadraticCurveTo(x + side * 2, 88 - 5 * out, x + side * 5, 86 - 6 * out);
    }
    ctx.stroke();
    paintParticleFan(ctx, 60, 90, phase, true);
  } else if (effect.kind === "success") {
    paintParticleFan(ctx, effect.shared ? 60 + face * 26 : 60, effect.shared ? 45 : 39, effect.phase, false,
      effect.shared ? 0 : 31);
  }
  ctx.restore();
}
