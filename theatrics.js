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
    turn: 0.81 - 0.9 * lift, opacity: motionEase((1 - phase) / 0.2), caught: phase < 0.54 };
}

function landingAccent(pet, pose, elapsed) {
  if (pose !== "hop" || pet.form === "hover" || pet.form === "emblem" || pet.id === "archive-goose") return null;
  const impact = pet.id === "archive-cursor" ? 552 : 561;
  const age = elapsed - impact;
  return age >= 0 && age < 170 ? { kind: "landing", phase: age / 170 } : null;
}

function paintTheatricalAccent(ctx, effect, face) {
  if (!effect) return;
  ctx.save();
  if (effect.kind === "task-card") {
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
      ctx.globalAlpha = poseWindow(puff, 0, 0.16, 0.24, 1);
      ellipse(ctx, x - 3 - 5 * puff, 85 - 6 * puff, 2, 1.3, "#ecd7a2");
      ellipse(ctx, x + 3 + 5 * puff, 85 - 8 * puff, 1.3, 1, "#ecd7a2");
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
  }
  ctx.restore();
}
