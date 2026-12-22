"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { connectPetClock, frameIndex, frameTransition, rigPose } = require("../motion.js");

test("each authored frame holds for its declared duration", () => {
  const frames = [[80], [60], [100]];
  assert.equal(frameIndex(frames, 79), 0);
  assert.equal(frameIndex(frames, 80), 1);
  assert.equal(frameIndex(frames, 140), 2);
  assert.equal(frameIndex(frames, 240), 0);
  assert.equal(frameIndex(frames, 240, false), 2);
  assert.equal(frameTransition("idle", "sleep"), "settle");
  assert.equal(frameTransition("sleep", "work"), "wake");
});

test("the rig has a shared midpoint for the paired contact", () => {
  assert.equal(rigPose("high-five", 0).paw, 0);
  assert.equal(rigPose("high-five", 320).paw, 1.12);
  assert.ok(rigPose("high-five", 640).paw < 0.00001);
});

test("the clock freezes when hidden, clamps resumption and clears listeners", () => {
  const document = new EventTarget();
  const motion = new EventTarget();
  const callbacks = new Map();
  let id = 0;
  document.hidden = false;
  motion.matches = false;
  document.defaultView = {
    matchMedia: () => motion,
    requestAnimationFrame: (callback) => { callbacks.set(++id, callback); return id; },
    cancelAnimationFrame: (key) => callbacks.delete(key),
  };
  function fire(now) {
    assert.equal(callbacks.size, 1);
    const [[key, callback]] = callbacks;
    callbacks.delete(key);
    callback(now);
  }
  const drawn = [];
  const clock = connectPetClock(document, (...frame) => drawn.push(frame));
  fire(100);
  fire(116);
  assert.equal(clock.time, 16);
  document.hidden = true;
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(callbacks.size, 0);
  document.hidden = false;
  document.dispatchEvent(new Event("visibilitychange"));
  fire(10_000);
  fire(10_500);
  assert.equal(clock.time, 56);
  motion.matches = true;
  motion.dispatchEvent(new Event("change"));
  assert.deepEqual(drawn.at(-1), [56, true]);
  assert.equal(callbacks.size, 0);
  clock.dispose();
  motion.matches = false;
  motion.dispatchEvent(new Event("change"));
  assert.equal(callbacks.size, 0);
});

test("the packaged extension chooses exactly one slot on both host versions", () => {
  const root = path.join(__dirname, "..");
  const manifest = require("../plugin.json");
  const code = manifest.entries.web.map((entry) => fs.readFileSync(path.join(root, entry), "utf8")).join("\n");
  const activate = new Function("host", code);
  for (const supported of [true, false]) {
    const slots = [];
    activate({
      React: {},
      supportsSlot: supported ? (slot) => slot === "window.overlay" : undefined,
      register: (slot) => slots.push(slot),
      settings: (Component) => assert.equal(typeof Component, "function"),
    });
    assert.deepEqual(slots, [supported ? "window.overlay" : "chat.overlay"]);
  }
});
