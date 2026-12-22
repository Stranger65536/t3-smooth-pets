"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { connectPetClock, frameIndex, frameTransition, rigPose } = require("../motion.js");
const { homePoint, normalizedHome, safePoint } = require("../placement.js");
const { sheetSize } = require("../library.js");

test("a mascot switch keeps the legacy location and migrates it to a shared home", () => {
  const manifest = require("../plugin.json");
  const source = manifest.entries.web.map((entry) => fs.readFileSync(path.join(__dirname, "..", entry), "utf8")).join("\n");
  const stored = { assignments: { default: "desk-codex" }, "home:desk-codex": { x: 0.25, y: 0.8 }, "home:desk-clawd": { x: 0.8, y: 0.1 } };
  const ref = { current: null };
  const host = {
    React: { useRef: () => ref, useState: (value) => [value, () => {}], useLayoutEffect: (effect) => effect() },
    h: (tag, props, ...children) => ({ tag, props, children }),
    register() {}, settings() {},
    storage: {
      use: (key, fallback) => stored[key] ?? fallback,
      get: (key, fallback) => stored[key] ?? fallback,
      set: async (key, value) => { stored[key] = value; },
    },
  };
  const WindowPets = new Function("host", source + "\nreturn WindowPets;")(host);
  const before = WindowPets({ chat: null }).children[1].props;
  before.changePet("main", "desk-clawd");
  const after = WindowPets({ chat: null }).children[1].props;
  assert.equal(after.pet.id, "desk-clawd");
  assert.deepEqual(after.home, before.home);
  assert.deepEqual(stored["main-home"], { x: 0.25, y: 0.8 });
  stored.preferences = { playmateEnabled: true, buddyPet: "desk-moffy" };
  const withBuddy = WindowPets({ chat: null }).children[1].props;
  assert.equal(withBuddy.actors[0].pet.id, "desk-moffy");
  withBuddy.changePet("companion", "desk-codex");
  const switchedBuddy = WindowPets({ chat: null }).children[1].props;
  assert.equal(switchedBuddy.actors[0].pet.id, "desk-codex");
  assert.equal(switchedBuddy.pet.id, "desk-clawd");
});

test("the shipped catalog declares all 45 assets and chooses one pet by default", () => {
  const root = path.join(__dirname, "..");
  const manifest = require("../plugin.json");
  const source = manifest.entries.web.map((entry) => fs.readFileSync(path.join(root, entry), "utf8")).join("\n");
  const host = { React: {}, register() {}, settings() {} };
  const { catalog, prefs, resolve, menu } = new Function("host", source +
    "\nreturn { catalog: MASCOT_CATALOG, prefs: preferencesOf, resolve: resolvePet, menu: petMenu };")(host);
  assert.equal(catalog.length, 45);
  assert.deepEqual(catalog.map((pet) => pet.path), manifest.assets);
  assert.equal(new Set(catalog.map((pet) => pet.id)).size, 45);
  for (const file of manifest.assets) assert.ok(fs.statSync(path.join(root, file)).size > 0);
  assert.equal(prefs({ companion: true }).playmateEnabled, false);
  assert.equal(prefs({ playmateEnabled: true }).playmateEnabled, true);
  assert.equal(prefs({ maxSubs: 3 }).visibleSubagents, 0);
  assert.equal(prefs({ visibleSubagents: 3 }).visibleSubagents, 3);
  assert.equal(resolve(catalog, {}, "codex").name, "Codex");
  assert.equal(resolve(catalog, {}, "default").name, "Dafeiyu");
  assert.equal(resolve(catalog, { codex: "none" }, "codex"), null);
  const items = menu(catalog, "desk-clawd", true);
  assert.deepEqual(items.map((item) => item.id), ["switch", "greet", "quiet", "settings", "hide"]);
  assert.equal(items[0].detail, "Clawd");
  assert.equal(items[2].checked, true);
});

test("legacy sheet dimensions can be rejected before bitmap decoding", () => {
  const png = Buffer.alloc(24);
  png.writeUInt32BE(0x89504e47);
  png.write("IHDR", 12);
  png.writeUInt32BE(1536, 16);
  png.writeUInt32BE(2288, 20);
  assert.deepEqual(sheetSize(png), [1536, 2288]);
  assert.deepEqual(sheetSize(png.subarray(0, 23)), []);
});

test("a pet right-click routes the actor and remains separate from the drag handle", () => {
  const root = path.join(__dirname, "..");
  const manifest = require("../plugin.json");
  const source = manifest.entries.web.map((entry) => fs.readFileSync(path.join(root, entry), "utf8")).join("\n");
  const host = { React: {}, h: (tag, props, ...children) => ({ tag, props, children }), register() {}, settings() {} };
  const { Actor } = new Function("host", source + "\nreturn {Actor};")(host);
  const event = { clientX: 14, clientY: 15 };
  for (const id of ["main", "child:codex"]) {
    const observed = [];
    const actor = Actor({ id, extra: id !== "main", openMenu: (...args) => observed.push(args) });
    const hit = actor.children.find((node) => node?.props?.["data-pet-hit"] === id);
    assert.ok(hit);
    hit.props.onContextMenu(event);
    hit.props.onKeyDown({ ...event, key: "F10", shiftKey: true });
    assert.equal(observed.length, 2);
    assert.deepEqual(observed[0], [event, id]);
    assert.equal(observed[1][1], id);
  }
});

test("the context picker previews on hover and focus, and only commits a click", () => {
  const manifest = require("../plugin.json");
  const source = manifest.entries.web.map((entry) => fs.readFileSync(path.join(__dirname, "..", entry), "utf8")).join("\n");
  const host = {
    React: { useRef: () => ({ current: null }), useLayoutEffect: () => {} },
    h: (tag, props, ...children) => ({ tag, props, children }), register() {}, settings() {},
  };
  const MascotPicker = new Function("host", source + "\nreturn MascotPicker;")(host);
  const events = [];
  const result = MascotPicker({
    picker: { current: "desk-codex" },
    pets: [{ id: "desk-codex", name: "Codex" }, { id: "desk-moffy", name: "Moffy" }],
    preview: (id) => events.push(["preview", id]),
    choose: (id) => events.push(["choose", id]),
    cancel: () => events.push(["cancel"]),
  });
  const [first, second] = result.children[0];
  second.props.onPointerEnter();
  first.props.onFocus();
  result.props.onKeyDown({ key: "Escape", preventDefault() {} });
  assert.deepEqual(events, [["preview", "desk-moffy"], ["preview", "desk-codex"], ["cancel"]]);
  second.props.onClick();
  assert.deepEqual(events.at(-1), ["choose", "desk-moffy"]);
});
const playback = new Function(
  ["motion.js", "placement.js", "behavior.js"].map((file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8")).join("\n") +
  "\nreturn { createBehavior, activeSubagents, clearSegment };",
)();

function behaviorFixture() {
  const placement = {
    layout: { bounds: { left: 0, top: 0, right: 600, bottom: 500 }, obstacles: [] },
    position: { x: 240, y: 200 }, generation: 0, held: false,
    move(point) { this.position = point; },
  };
  const behavior = playback.createBehavior(placement);
  const input = { status: "idle", identity: "main", options: { home: { x: 0.4, y: 0.4 }, radius: 120, roamEvery: 2, sleepAfter: 8, socialEvery: 4, scale: 1 }, partner: null };
  return { placement, input, tick: (time, still = false) => behavior(time, still, input) };
}

test("a roaming pet returns to its saved home to sleep and wakes immediately for work", () => {
  const { placement, input, tick } = behaviorFixture();
  tick(0);
  assert.equal(tick(2000).main, "walk");
  tick(3600);
  assert.deepEqual(placement.position, { x: 360, y: 200 });
  assert.equal(tick(8000).main, "walk");
  tick(9600);
  assert.equal(tick(9616).main, "sleep");
  assert.deepEqual(placement.position, { x: 240, y: 200 });
  input.status = "work";
  assert.equal(tick(9632).main, "work");
});

test("paired actions synchronize both poses and cancel if one actor disappears", () => {
  const { input, tick } = behaviorFixture();
  input.options.roamEvery = 20;
  input.partner = { x: 360, y: 200 };
  tick(0);
  tick(4000);
  assert.equal(tick(4150).main, "walk");
  const contact = tick(4430);
  assert.equal(contact.main, "high-five");
  assert.equal(contact.buddy, "high-five");
  input.partner = null;
  assert.equal(tick(4446).main, "idle");
  input.status = "wait";
  assert.equal(tick(4462, true).main, "wait");
});

test("opening or dismissing a menu never starts an ambient greeting or moves the pet home", () => {
  const { input, placement, tick } = behaviorFixture();
  input.partner = { x: 360, y: 200 };
  assert.equal(tick(0).main, "idle");
  placement.position = { x: 265, y: 200 };
  input.menuOpen = true;
  assert.equal(tick(5000, true).main, "idle");
  assert.deepEqual(placement.position, { x: 265, y: 200 });
  input.menuOpen = false;
  placement.generation++;
  assert.equal(tick(5100).main, "idle");
});

test("successive encounters cycle through three synchronized routines", () => {
  const { input, tick } = behaviorFixture();
  input.options.roamEvery = 120;
  input.options.sleepAfter = 180;
  input.partner = { x: 360, y: 200 };
  const pairs = new Set();
  for (let time = 0; time < 14000; time += 20) {
    const state = tick(time);
    if (["high-five", "bow", "hop"].includes(state.main)) {
      assert.equal(state.main, state.buddy);
      pairs.add(state.main);
    }
  }
  assert.deepEqual([...pairs], ["high-five", "bow", "hop"]);
});

test("roaming cannot cross a protected region and subagent overflow is bounded", () => {
  const { placement } = behaviorFixture();
  placement.layout.obstacles.push({ left: 350, right: 385, top: 170, bottom: 340 });
  assert.equal(playback.clearSegment({ x: 100, y: 200 }, { x: 460, y: 200 }, placement.layout), false);
  const result = playback.activeSubagents([
    { id: "a", status: "pending" }, { id: "a", status: "running" }, { id: "b", status: "running" },
    { id: "c", status: "running" }, { id: "d", status: "waiting" }, { id: "e", status: "completed" },
  ]);
  assert.equal(result.visible.length, 3);
  assert.equal(result.visible[0].status, "running");
  assert.equal(result.overflow, 1);
  assert.equal(result.waiting, true);
});

test("repeated status, roster and visibility changes keep a long session in bounds", () => {
  const { input, placement, tick } = behaviorFixture();
  for (let time = 0; time <= 30 * 60 * 1000; time += 40) {
    const phase = Math.floor(time / 5000) % 6;
    input.status = phase === 1 ? "work" : phase === 2 ? "wait" : "idle";
    input.partner = phase === 4 ? null : { x: 360, y: 200 };
    if (time % 10000 === 0) placement.generation++;
    const result = tick(time, phase === 5);
    assert.ok(placement.position.x >= 0 && placement.position.x <= 600);
    assert.ok(placement.position.y >= 0 && placement.position.y <= 500);
    if (input.status !== "idle") assert.equal(result.main, input.status);
    if (!input.partner) assert.notEqual(result.main, "high-five");
  }
});

test("normalization preserves a home across viewport resizing and a collapsed axis", () => {
  const home = { x: 0.25, y: 0.75 };
  const bounds = { left: 4, top: 36, right: 404, bottom: 236 };
  assert.deepEqual(homePoint(home, bounds), { x: 104, y: 186 });
  assert.deepEqual(normalizedHome(homePoint(home, bounds), bounds, home), home);
  assert.deepEqual(normalizedHome({ x: 4, y: 186 }, { ...bounds, right: 4 }, home), home);
});

test("drop resolves to the closest legal footprint and rejects a fully protected area", () => {
  const bounds = { left: 0, top: 0, right: 300, bottom: 300 };
  const control = { left: 110, top: 105, right: 150, bottom: 145 };
  assert.deepEqual(safePoint({ x: 30, y: 40 }, bounds, [control]), { x: 11, y: 40 });
  assert.equal(safePoint({ x: 30, y: 40 }, bounds, [{ left: -1, top: -1, right: 500, bottom: 500 }]), null);
});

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
