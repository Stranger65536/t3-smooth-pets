"use strict";

const FORM_MOTION = Object.freeze({
  robot: { pace: 1.13, depth: 1.15, drag: 0.7, body: 0.14, foot: 0.5, bounce: 0.58, bank: 0.13, settle: 155 },
  crab: { pace: 1.34, depth: 0.56, drag: 0.48, body: 0.25, foot: 0.62, bounce: 0.35, bank: 0.09, settle: 135 },
  hover: { pace: 0.78, depth: 1.1, drag: 1.16, body: 0.48, foot: 0.12, bounce: 2.1, bank: 0.28, settle: 245 },
  human: { pace: 0.89, depth: 1.06, drag: 1.52, body: 0.27, foot: 0.5, bounce: 0.72, bank: 0.16, settle: 210 },
  bird: { pace: 1.15, depth: 1.03, drag: 0.72, body: 0.42, foot: 0.4, bounce: 1.4, bank: 0.22, settle: 175 },
  animal: { pace: 1.02, depth: 1.08, drag: 0.88, body: 0.4, foot: 0.46, bounce: 1, bank: 0.2, settle: 185 },
  emblem: { pace: 0.86, depth: 0.64, drag: 0.75, body: 0.2, foot: 0.15, bounce: 1.3, bank: 0.12, settle: 205 },
});
// Eight and nine supply rest and turn cels. The two spare cells on row
// eight hold the new back views, in rear-quarter then rear order here.
const HERO_REAR_CELS = [[8, 7], [8, 6]];
const HERO_DIRECTIONS = Object.freeze({
  "desk-codex": { turn: [[0, 0], [9, 5], [9, 3], [1, 2]], rest: [8, 4], bias: 0.25 },
  "desk-clawd": { turn: [[0, 0], [9, 0], [9, 3], [1, 2]], rest: [8, 1], bias: 0.35 },
  "desk-moffy": { turn: [[0, 0], [9, 6], [9, 4], [1, 2]], rest: [8, 2], bias: 0.4 },
  "desk-dafeiyu": { turn: [[0, 0], [9, 7], [9, 4], [1, 2]], rest: [8, 2], bias: 0.6 },
});
const HERO_ACTING = Object.freeze({
  "desk-codex": { idle: [[9, 0], [10, 1], [0, 1], [0, 3], [8, 0]],
    work: [[7, 1], [7, 4], [7, 5], [7, 2], [6, 3]], wait: [[6, 4], [6, 2], null, [6, 5], [6, 1]] },
  "desk-clawd": { idle: [[10, 2], [9, 4], [3, 1], [6, 1], [0, 3]],
    work: [[7, 4], [7, 2], [7, 3], [7, 1], [6, 1]], wait: [[6, 2], [6, 3], null, [6, 5], [8, 5]] },
  "desk-moffy": { idle: [[10, 2], [9, 4], [0, 3], [10, 4], [0, 5]],
    work: [[7, 0], [7, 4], [7, 2], [7, 3], [9, 6]], wait: [[6, 2], [6, 4], null, [10, 0], [0, 2]] },
  "desk-dafeiyu": { idle: [[10, 3], [9, 5], [0, 3], [8, 0], [9, 1]],
    work: [[7, 1], [7, 4], [7, 2], [7, 3], [8, 4]], wait: [[6, 1], [6, 5], null, [10, 1], [6, 3]] },
});

function motionProfile(pet) {
  const form = pet.form ?? (pet.legacy || pet.data ? "animal" : "emblem");
  const profile = FORM_MOTION[form] ?? FORM_MOTION.emblem;
  if (!pet.id || pet.legacy || !pet.path) return profile;
  const seed = actingSeed(pet.id);
  return { ...profile,
    pace: profile.pace * (0.92 + (seed & 15) / 100),
    settle: profile.settle + ((seed >>> 4) & 15) - 8,
    drag: profile.drag * (0.9 + ((seed >>> 8) & 15) / 75),
  };
}

function awayFromViewer(dx, dy) {
  const length = Math.hypot(dx, dy);
  return length > 0.05 ? Math.max(0, -dy / length) : 0;
}

function actingSeed(id) {
  let seed = 2166136261;
  for (const c of id) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
  return seed >>> 0;
}

function feetAt(distance, pace) {
  const step = 8 / pace;
  const phase = (distance / step) % 2;
  return [phase, (phase + 1) % 2].map((foot) => foot < 1
    ? { x: step * (0.5 - foot), lift: 0 }
    : { x: step * (0.5 - (2 - foot) ** 2), lift: 3.5 * Math.sin(Math.PI * (foot - 1)) });
}

function makeActing(id, profile) {
  let seed = actingSeed(id);
  let cue = "";
  let lastBeat = -1;
  let beat = -1;
  let start = 0;
  let end = 0;
  let length = 720;
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const eligible = {
    idle: [0, 1, 2, 3, 4],
    work: [0, 1, 2, 3, 4],
    wait: [1, 0, 3, 4],
    sleep: [0, 2, 4],
  };
  return (action, time, still) => {
    if (action !== cue) {
      if (beat >= 0) lastBeat = beat;
      cue = action;
      beat = -1;
      end = time + 1250 + random() * 1000;
    }
    const pool = eligible[action];
    if (!still && pool && time >= end) {
      if (beat >= 0) lastBeat = beat;
      const previous = pool.indexOf(lastBeat);
      const next = Math.floor(random() * (pool.length - Number(previous >= 0)));
      beat = pool[next + Number(previous >= 0 && next >= previous)];
      start = time;
      length = action === "sleep" ? 1080 + random() * 580 : 500 + random() * 530;
      end = time + 1850 + random() * 2350;
    }
    const phase = Math.min(1, Math.max(0, (time - start) / length));
    const pulse = still || beat < 0 ? 0 : Math.sin(Math.PI * phase) ** 2;
    const gain = action === "sleep" ? 0.35 : 1;
    return {
      beat,
      amount: pulse,
      gaze: (beat === 0 ? -1 : beat === 1 ? 1 : 0) * pulse * gain,
      lift: (beat === 2 ? -3.2 : beat === 4 ? 1.1 : 0) * pulse * gain,
      lean: (beat === 0 ? -2.5 : beat === 3 ? 4 : 0) * pulse * gain,
      stretch: (beat === 4 ? 0.13 : beat === 3 ? -0.06 : 0) * pulse * gain,
      drag: Math.sin(time / (95 / profile.pace)) * pulse * profile.drag * gain,
    };
  };
}

if (typeof module === "object" && module.exports) module.exports = { motionProfile, makeActing, feetAt, awayFromViewer, HERO_DIRECTIONS, HERO_REAR_CELS, HERO_ACTING };
