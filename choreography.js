"use strict";

const CHILD_PHASES = Object.freeze({
  pending: "queued", running: "work", waiting: "wait", completed: "success",
  failed: "failure", cancelled: "cancel", interrupted: "cancel",
});
const TERMINAL_PHASES = new Set(["success", "failure", "cancel", "leave"]);
const CEREMONIES = Object.freeze({
  join: { duration: 920, pose: "present", label: "Subagent arriving" },
  delegate: { duration: 1380, pose: "present", label: "Delegating" },
  success: { duration: 1820, pose: "celebrate", label: "Subagent finished" },
  failure: { duration: 1220, pose: "recover", label: "Subagent failed" },
  cancel: { duration: 780, pose: "retreat", label: "Subagent stopped" },
  leave: { duration: 480, pose: "retreat", label: "" },
  "run-success": { duration: 1040, pose: "celebrate", label: "Agent finished" },
  "run-failure": { duration: 1040, pose: "recover", label: "Agent failed" },
  "run-cancel": { duration: 780, pose: "retreat", label: "Agent stopped" },
});

function linkedToParent(child, parentThreadId) {
  if (!parentThreadId) return false;
  if (child.parentThreadId) return child.parentThreadId === parentThreadId;
  return child.threadId === parentThreadId &&
    typeof child.runId === "string" && child.runId.length > 0 &&
    typeof child.parentNodeId === "string" && child.parentNodeId.length > 0;
}

function observeRun(previous, chat, scope, time, quiet) {
  const status = chat?.runStatus;
  const active = Boolean(chat?.working || chat?.awaiting || ["preparing", "queued", "starting", "running", "waiting"].includes(status));
  const end = CHILD_PHASES[status];
  const same = previous?.scope === scope && Boolean(scope);
  let event = same && !quiet && !active ? previous.event : null;
  let pending = same && !quiet && previous.status === status ? previous.pending : null;
  // The latest run remains in new snapshots and on thread open. Require a
  // locally observed running or waiting phase before treating it as an outcome.
  if (!quiet && same && previous.active && ["success", "failure", "cancel"].includes(end) && status !== previous.status) {
    pending = end;
  }
  if (!active && pending) {
    event = { kind: "run-" + pending, at: time };
    pending = null;
  }
  return { scope, status, active, event, pending };
}

function reconcileCast(previous, children, scope, time, parentThreadId, reduced = false) {
  const same = previous?.scope === scope;
  const baseline = same ? previous.cast : new Map();
  const cast = new Map();
  const finished = same ? new Set(previous.finished) : new Set();
  const events = [];
  function emit(child, kind) {
    const event = { key: scope + ":" + child.id + ":" + kind + ":" + time, kind, at: time, childId: child.id };
    events.push(event);
    return event;
  }
  // Preserve provider order, deduplicate snapshots, and keep memory bounded.
  for (const child of (children ?? []).slice(0, 128)) {
    if (!child?.id || cast.has(child.id)) continue;
    const phase = Object.hasOwn(CHILD_PHASES, child.status) ? CHILD_PHASES[child.status] : null;
    if (!phase) continue;
    const old = baseline.get(child.id);
    // Terminal records are tombstones until they disappear from the feed.
    if (old && TERMINAL_PHASES.has(old.phase) && old.phase !== "leave") {
      cast.set(child.id, reduced ? { ...old, event: null } : old);
      continue;
    }
    if (TERMINAL_PHASES.has(phase)) {
      const terminal = old && !finished.has(child.id);
      cast.set(child.id, { child, phase, event: terminal && !reduced ? emit(child, phase) : null });
      finished.add(child.id);
    } else {
      const intent = linkedToParent(child, parentThreadId) ? "delegate" : "join";
      if (finished.has(child.id)) continue;
      cast.set(child.id, { child, phase, event: reduced ? null : same && !old ? emit(child, intent) : old?.event ?? null });
    }
  }
  for (const [id, old] of baseline) {
    if (cast.has(id)) continue;
    if (old.phase === "leave") {
      if (!reduced && time - old.event.at < CEREMONIES.leave.duration) cast.set(id, old);
    } else if (!TERMINAL_PHASES.has(old.phase) && !reduced) {
      cast.set(id, { ...old, phase: "leave", event: emit(old.child, "leave") });
    }
  }
  while (finished.size > 256) finished.delete(finished.values().next().value);
  return { scope, cast, finished, events: events.slice(0, 12) };
}

function visibleCast(cast, time, limit, quiet) {
  const active = [];
  const leaving = [];
  for (const actor of cast.values()) {
    if (TERMINAL_PHASES.has(actor.phase)) {
      if (!quiet && actor.event && time - actor.event.at < CEREMONIES[actor.event.kind].duration) leaving.push(actor);
    } else {
      active.push(actor);
    }
  }
  return { visible: [...active, ...leaving].slice(0, limit), overflow: Math.max(0, active.length - limit),
    waiting: active.slice(limit).some((actor) => actor.phase === "wait") };
}

function ceremonyAt(event, elapsed, direction, quiet) {
  if (!event || quiet || elapsed >= CEREMONIES[event.kind].duration) return { x: 0, opacity: 1, pose: null, marker: 0 };
  const spec = CEREMONIES[event.kind];
  const phase = clampUnit(elapsed / spec.duration);
  const entry = event.kind === "join" || event.kind === "delegate";
  const envelope = poseWindow(phase, 0, 0.18, 0.57, 1);
  if (entry) {
    const arrival = clampUnit(phase / 0.6);
    return { x: direction * 25 * (1 - motionEase(arrival)), opacity: motionEase(phase * 6),
      pose: phase < 0.4 ? "arrive" : phase < 0.82 ? "present" : null, marker: envelope };
  }
  const exit = motionEase((phase - 0.54) / 0.46);
  if (event.kind === "success") {
    const approach = motionEase(phase / 0.24);
    const release = motionEase((phase - 0.68) / 0.32);
    return {
      x: direction * 24 * release,
      opacity: 1 - release,
      pose: phase < 0.24 ? "arrive" : phase < 0.68 ? "celebrate" : "retreat",
      marker: phase >= 0.24 && phase < 0.68 ? 1 : 0,
      contact: poseWindow(phase, 0.39, 0.42, 0.445, 0.54),
      approach: approach * (1 - release),
    };
  }
  return { x: 24 * direction * exit, opacity: 1 - exit,
    pose: phase < 0.66 ? CEREMONIES[event.kind].pose : "retreat", marker: event.kind === "leave" ? 0 : envelope };
}

function parentCue(cues, now, after = -Infinity) {
  let selected = null;
  let group = 0;
  for (const event of cues) {
    const duration = CEREMONIES[event.kind].duration;
    if (event.kind === "leave" || event.at <= after) continue;
    if (now - event.at < duration) group++;
    if (!selected || event.at > selected.at) selected = event;
  }
  return selected && now - selected.at < CEREMONIES[selected.kind].duration ? { ...selected, group } : null;
}

if (typeof module === "object" && module.exports) module.exports = { reconcileCast, visibleCast, ceremonyAt, parentCue, observeRun, CEREMONIES };
