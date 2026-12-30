"use strict";

const AMBIENT = Object.freeze({ roamEvery: 9, sleepAfter: 15, radius: 120, socialEvery: 24 });
const COMPANIONS = Object.freeze([
  { id: "ember", name: "Ember", color: "orange" },
  { id: "brook", name: "Brook", color: "blue" },
]);

function activeSubagents(subagents, limit = 3) {
  const unique = new Map();
  for (const child of subagents ?? []) {
    if (child?.id && ["pending", "running", "waiting"].includes(child.status)) unique.set(child.id, child);
  }
  const all = [...unique.values()];
  return { visible: all.slice(0, limit), overflow: Math.max(0, all.length - limit), waiting: all.slice(limit).some((child) => child.status === "waiting") };
}

// A gait ({ speed px/s, step ms }) comes from a streamed walk clip: move at its pace
// and stop after a whole number of steps, when both feet are down.
function walkBetween(from, to, time, gait) {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  if (!gait) return { from, to, start: time, duration: Math.max(220, distance * 13) };
  const steps = Math.max(1, Math.round(distance / (gait.speed * gait.step / 1000)));
  return { from, to, start: time, duration: steps * gait.step, linear: true };
}

function wholeSteps(from, to, gait) {
  if (!gait) return to;
  const stride = gait.speed * gait.step / 1000;
  const steps = Math.floor(Math.abs(to.x - from.x) / stride);
  return steps ? { x: from.x + Math.sign(to.x - from.x) * steps * stride, y: to.y } : to;
}

function sampleWalk(walk, time) {
  const t = clampUnit((time - walk.start) / walk.duration);
  const progress = walk.linear ? t : t * t * (3 - 2 * t);
  return {
    point: { x: walk.from.x + (walk.to.x - walk.from.x) * progress, y: walk.from.y + (walk.to.y - walk.from.y) * progress },
    done: t === 1,
  };
}

function advancePetPosition(from, to, elapsed) {
  if (!from) return to;
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const step = Math.max(0, elapsed) * 0.32;
  if (distance <= step) return to;
  return { x: from.x + (to.x - from.x) * step / distance, y: from.y + (to.y - from.y) * step / distance };
}

function roamTarget(home, here, layout, radius, direction) {
  for (const sign of [direction, -direction]) {
    for (const fraction of [1, 0.64, 0.36]) {
      const x = Math.min(layout.bounds.right, Math.max(layout.bounds.left, home.x + radius * fraction * sign));
      const target = { x, y: home.y };
      if (Math.abs(x - here.x) >= 24 && clearSegment(here, target, layout)) return target;
    }
  }
  return null;
}

function returnStep(here, home, layout, radius) {
  if (clearSegment(here, home, layout)) return home;
  const offset = Math.min(112, Math.max(48, radius));
  const middle = { x: (here.x + home.x) / 2, y: (here.y + home.y) / 2 };
  const waypoints = [offset, offset * 1.5].flatMap((step) => [
    { x: middle.x, y: middle.y + step }, { x: middle.x, y: middle.y - step },
    { x: middle.x - step, y: middle.y }, { x: middle.x + step, y: middle.y },
  ]);
  return waypoints.find((point) => clearSegment(here, point, layout) && clearSegment(point, home, layout)) ?? null;
}

const PAIR_ACTIONS = [
  { pose: "high-five", duration: 640, gap: 32 },
  { pose: "bow", duration: 820, gap: 41 },
  { pose: "hop", duration: 780, gap: 45 },
];

function contactForm(form, mascot) {
  return !["hover", "emblem", "bird"].includes(form) &&
    !["archive-hermes", "archive-roo", "archive-copilot", "archive-cline", "archive-trae"].includes(mascot);
}

function pairTargets(first, second, layout, halfGap) {
  const side = Math.sign(second.x - first.x) || 1;
  const middle = (first.x + second.x) / 2;
  const a = { x: middle - halfGap * side, y: first.y };
  const b = { x: middle + halfGap * side, y: first.y };
  return clearSegment(first, a, layout) && clearSegment(second, b, layout) ? { a, b, side } : null;
}

function createBehavior(placement) {
  let generation = -1;
  let idleSince = 0;
  let nextRoam = 0;
  let nextSocial = 0;
  let greetUntil = 0;
  let hesitateUntil = 0;
  let nextHomeAttempt = 0;
  let encounter = null;
  let walk = null;
  let direction = 1;
  let face = 1;
  let home;
  let homeValue;
  let homeGeneration;
  let actorIdentity;
  let actorMascot;
  let crumb = null;
  let nextCrumb = 0;
  let crumbIdleSince = null;
  let interactionRound = 0;

  return function update(time, still, { status, options, partner, identity, mascot, forms = [], mascots = [], seats = [], menuOpen = false, gait, clips, greetMs }) {
    const { layout, position, held } = placement;
    if (homeGeneration !== placement.generation || homeValue !== options.home) {
      homeGeneration = placement.generation;
      homeValue = options.home;
      home = options.home?.manual ? placement.manualHome ?? options.home :
        layout && !layout.unavailable && safePoint(restingHome(options.home, layout), layout.bounds, layout.obstacles, layout.body);
    }
    const suspended = held || still || options.quiet || !home || !position || menuOpen;
    const changedActor = identity !== actorIdentity || mascot !== actorMascot;
    const sleepDelay = options.sleepAfter * 1000;
    const crumbIdleDelay = Math.min(45_000, Math.max(9_000, sleepDelay - CRUMB_DURATION - 2000));
    if (changedActor) nextCrumb = time + crumbIdleDelay;
    if (suspended || status !== "idle" || changedActor) crumbIdleSince = null;
    if (!suspended && status === "idle") crumbIdleSince ??= time;
    if (generation !== placement.generation || changedActor || suspended || status !== "idle") {
      actorIdentity = identity;
      actorMascot = mascot;
      generation = placement.generation;
      idleSince = time;
      nextRoam = time + options.roamEvery * 1000;
      nextSocial = time + Math.min(options.socialEvery * 1000, Math.max(4_000, sleepDelay - 4_000));
      greetUntil = 0;
      hesitateUntil = 0;
      nextHomeAttempt = 0;
      walk = null;
      encounter = null;
      crumb = null;
    }
    const pose = (main, buddy = "idle", point = partner, buddyFace = -1) => ({ main, buddy, point, face, buddyFace });
    if (suspended || status !== "idle") {
      return pose(status);
    }

    if (crumb) {
      const age = time - crumb.at;
      const beat = crumbBeat(age);
      if (beat) {
        placement.move({ x: crumb.origin.x + crumb.distance * beat.travel, y: crumb.origin.y });
        return { ...pose(beat.pose), effect: { kind: "crumb", age, travel: beat.travel } };
      }
      placement.move(crumb.origin);
      crumb = null;
    }
    if (encounter && !partner) encounter = null;
    if (encounter) {
      const { targets, a, b, contact, end } = encounter;
      face = targets.side;
      if (time < a.start) return pose("greet", "greet");
      if (time < contact) {
        placement.move(sampleWalk(a, time).point);
        return pose(time < a.start + a.duration ? "walk" : "idle", "walk", sampleWalk(b, time).point, -face);
      }
      if (time < end) {
        placement.move(targets.a);
        return pose(encounter.pose, encounter.pose, targets.b, -face);
      }
      if (!encounter.outA) {
        encounter.outA = walkBetween(targets.a, a.from, time, gait);
        encounter.outB = walkBetween(targets.b, b.from, time);
      }
      const leaving = sampleWalk(encounter.outA, time);
      const buddy = sampleWalk(encounter.outB, time);
      placement.move(leaving.point);
      if (leaving.done && buddy.done) encounter = null;
      face = -targets.side;
      return pose(leaving.done ? "idle" : "walk", buddy.done ? "idle" : "walk", buddy.point, -face);
    }

    if (walk) {
      const sample = sampleWalk(walk, time);
      placement.move(sample.point);
      if (!sample.done) return pose("walk");
      walk = null;
      return pose("idle");
    }
    const sleepy = time - idleSince >= options.sleepAfter * 1000;
    if (options.pinned || sleepy) {
      if (time >= nextHomeAttempt && Math.hypot(home.x - position.x, home.y - position.y) > 1) {
        const next = returnStep(position, home, layout, options.radius);
        if (next) {
          walk = walkBetween(position, next, time, gait);
          face = Math.sign(next.x - position.x) || face;
          return pose("walk");
        }
        nextHomeAttempt = time + 1500;
      }
      return sleepy ? pose("sleep", options.pinned ? "idle" : "sleep") : pose("idle");
    }
    if (partner && time >= nextSocial) {
      const choices = forms.every((form, index) => contactForm(form, mascots[index])) ? PAIR_ACTIONS : PAIR_ACTIONS.slice(1);
      const pair = choices[interactionRound % choices.length];
      const targets = pairTargets(position, partner, layout, pair.gap * options.scale);
      nextSocial = time + options.socialEvery * 1000;
      greetUntil = time + (greetMs ?? clips?.greet?.duration ?? 650);
      if (targets) {
        // A streamed greeting plays to its end before either pet sets off.
        const start = clips?.greet ? greetUntil : time;
        const a = walkBetween(position, targets.a, start, gait);
        const b = walkBetween(partner, targets.b, start);
        const contact = start + Math.max(a.duration, b.duration);
        const duration = clips?.[pair.pose]?.duration ?? pair.duration;
        encounter = { targets, a, b, contact, end: contact + duration, pose: pair.pose };
        interactionRound++;
      }
    }
    if (partner && time < greetUntil) return pose("greet", "greet");
    if (mascot === "desk-clawd" && !partner && !seats.length && time >= nextCrumb && time - crumbIdleSince >= crumbIdleDelay &&
        time + CRUMB_DURATION < idleSince + sleepDelay) {
      const distance = face * 18 * options.scale;
      const target = { x: position.x + distance, y: position.y };
      nextCrumb = time + 61_000 + (direction > 0 ? 0 : 17_000);
      if (clearSegment(position, target, layout)) {
        crumb = { at: time, origin: position, distance };
        return { ...pose("crumb-look"), effect: { kind: "crumb", age: 0, travel: 0 } };
      }
    }
    if (time >= nextRoam) {
      nextRoam = time + options.roamEvery * 1000;
      const occupied = seats.map(({ x, y, body = BODY }) => ({
        left: x + body.left, right: x + body.right, top: y + body.top, bottom: y + body.bottom,
      }));
      const perch = composerPerch(options.home, layout);
      const bounds = perch ? { ...layout.bounds, left: perch.left, right: perch.right } : layout.bounds;
      const room = roamTarget(home, position, { ...layout, bounds, obstacles: [...layout.obstacles, ...occupied] }, options.radius, direction);
      const target = room && wholeSteps(position, room, gait);
      if (target) {
        walk = walkBetween(position, target, time, gait);
        face = Math.sign(target.x - position.x) || face;
        direction *= -1;
        return pose("walk");
      }
      face = direction;
      direction *= -1;
      hesitateUntil = time + 240;
    }
    return pose(time < hesitateUntil ? "turn" : "idle");
  };
}

if (typeof module === "object" && module.exports) module.exports = { activeSubagents, walkBetween, sampleWalk, wholeSteps };
