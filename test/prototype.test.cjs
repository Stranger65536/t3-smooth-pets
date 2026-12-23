"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { connectPetClock, frameIndex, frameTransition, rigPose } = require("../motion.js");
const { homePoint, normalizedHome, safePoint } = require("../placement.js");
const { sheetSize } = require("../library.js");
const { reconcileCast, visibleCast, observeRun, parentCue } = require("../choreography.js");
const { feetAt, makeActing, motionProfile, awayFromViewer, mascotStride, MASCOT_PHYSICS } = require("../acting.js");

test("production lifecycle holds terminal actors, deduplicates events, and never assumes success", () => {
  let state = reconcileCast(null, [], "env:thread", 0);
  state = reconcileCast(state, [{ id: "a", status: "pending", parentThreadId: "thread" }], "env:thread", 4, "thread");
  assert.equal(state.events[0].kind, "delegate");
  state = reconcileCast(state, [{ id: "a", status: "completed" }], "env:thread", 100);
  assert.equal(state.events[0].kind, "success");
  assert.equal(visibleCast(state.cast, 101, 2, false).visible.length, 1);
  state = reconcileCast(state, [{ id: "a", status: "completed" }], "env:thread", 200);
  assert.equal(state.events.length, 0);
  assert.equal(visibleCast(state.cast, 2000, 2, false).visible.length, 0);
  state = reconcileCast(state, [{ id: "b", status: "running" }], "env:thread", 2100);
  assert.equal(state.events[0].kind, "join");
  state = reconcileCast(state, [], "env:thread", 2200);
  assert.equal(state.events[0].kind, "leave");
  assert.equal(visibleCast(state.cast, 2201, 1, true).visible.length, 0);
  state = reconcileCast(state, [{ id: "b", status: "failed" }], "env:new-thread", 2300);
  assert.equal(state.events.length, 0);
});

test("production animation has deterministic non-repeating ambient beats and distinct forms", () => {
  const profile = motionProfile({ form: "robot" });
  const a = makeActing("desk-codex", profile);
  const b = makeActing("desk-codex", profile);
  const beats = new Set();
  for (let t = 0; t <= 600000; t += 100) {
    const x = a("work", t, false);
    assert.deepEqual(x, b("work", t, false));
    if (x.beat >= 0) beats.add(x.beat);
  }
  assert.equal(beats.size, 5);
  assert.notDeepEqual(motionProfile({ form: "human" }), motionProfile({ form: "crab" }));
  assert.equal(a("work", 600100, true).lift, 0);
});

test("three seeded ten-minute acting sequences vary in each eligible sustained state", () => {
  const actionAt = (time) => ["idle", "work", "wait", "sleep"][Math.min(3, Math.floor(time / 150000))];
  const trace = (id, form) => {
    const actor = makeActing(id, motionProfile({ form }));
    const beats = [];
    let previous = -1;
    for (let time = 0; time < 600000; time += 100) {
      const action = actionAt(time);
      const { beat } = actor(action, time, false);
      if (beat !== previous && beat >= 0) beats.push({ action, beat, time });
      previous = beat;
    }
    for (const [action, expected] of [["idle", 5], ["work", 5], ["wait", 4], ["sleep", 3]]) {
      const matching = beats.filter((entry) => entry.action === action);
      assert.equal(new Set(matching.map((entry) => entry.beat)).size, expected);
      assert.ok(matching.every((entry, index) => entry.beat !== matching[index - 1]?.beat));
    }
    return beats;
  };
  const codex = trace("desk-codex", "robot");
  assert.deepEqual(codex, trace("desk-codex", "robot"));
  assert.notDeepEqual(codex, trace("desk-moffy", "hover"));
  assert.notDeepEqual(codex, trace("desk-dafeiyu", "human"));
});

test("latest-run snapshots require an observed active run and theatre does not replay in quiet mode", () => {
  const completed = { runStatus: "completed" };
  let state = observeRun(null, completed, "one", 0, false);
  assert.equal(state.event, null);
  state = observeRun(state, { working: true, runStatus: "running" }, "one", 20, false);
  state = observeRun(state, completed, "one", 30, false);
  assert.equal(state.event.kind, "run-success");
  const event = state.event;
  assert.equal(observeRun(state, completed, "one", 40, false).event, event);
  state = observeRun(state, completed, "one", 50, true);
  assert.equal(observeRun(state, completed, "one", 60, false).event, null);
  assert.equal(observeRun(state, completed, "two", 61, false).event, null);
  state = observeRun(state, { working: true, runStatus: "running" }, "one", 70, false);
  state = observeRun(state, { working: true, runStatus: "failed" }, "one", 71, false);
  assert.equal(state.event, null);
  assert.equal(observeRun(state, { runStatus: "failed" }, "one", 72, false).event.kind, "run-failure");
});

test("a terminal burst coalesces and a repeated or hidden snapshot cannot revive a ceremony", () => {
  let state = reconcileCast(null, [], "thread", 0);
  state = reconcileCast(state, [{ id: "first", status: "running" }, { id: "second", status: "running" }], "thread", 10);
  assert.equal(parentCue(state.events, 10).group, 2);
  assert.equal(parentCue(state.events, 5000), null);
  assert.equal(parentCue([{ kind: "success", at: 0 }, { kind: "join", at: 50 }], 975), null);
  state = reconcileCast(state, [{ id: "first", status: "running" }], "thread", 20);
  assert.equal(state.events[0].kind, "leave");
  state = reconcileCast(state, [{ id: "second", status: "failed" }], "thread", 25);
  assert.equal(state.events[0].kind, "failure");
  state = reconcileCast(state, [{ id: "second", status: "failed" }], "thread", 30, null, true);
  assert.equal(state.cast.get("second").event, null);
  state = reconcileCast(state, [], "thread", 40);
  state = reconcileCast(state, [{ id: "second", status: "running" }], "thread", 50);
  assert.equal(state.cast.size, 0);
});

test("provider-native delegation requires a matching thread, run, and parent node", () => {
  const baseline = reconcileCast(null, [], "env:parent", 0);
  const child = { id: "native", status: "running", threadId: "parent", runId: "run", parentNodeId: "node" };
  assert.equal(reconcileCast(baseline, [child], "env:parent", 1, "parent").events[0].kind, "delegate");
  assert.equal(reconcileCast(baseline, [{ ...child, runId: null }], "env:parent", 1, "parent").events[0].kind, "join");
  assert.equal(reconcileCast(baseline, [{ ...child, threadId: "other" }], "env:parent", 1, "parent").events[0].kind, "join");
});

test("modeled foot contacts compensate root movement during the planted portion of each step", () => {
  for (const form of ["human", "robot", "animal", "crab"]) {
    const { pace } = motionProfile({ form });
    const stride = 8 / pace;
    for (const distance of [0.1, stride / 2, stride - 0.1]) {
      const [planted, swing] = feetAt(distance, pace);
      assert.ok(Math.abs(distance + planted.x - stride / 2) < 0.01);
      assert.equal(planted.lift, 0);
      assert.ok(swing.lift > 0);
    }
  }
});

test("rear poses follow the upward component of travel", () => {
  assert.equal(awayFromViewer(0, -2), 1);
  assert.equal(awayFromViewer(3, -4), 0.8);
  assert.equal(awayFromViewer(2, 0), 0);
  assert.equal(awayFromViewer(0, 2), 0);
  assert.equal(awayFromViewer(0, -0.01), 0);
});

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
  withBuddy.changePet("companion", "archive-codex");
  const switchedBuddy = WindowPets({ chat: null }).children[1].props;
  assert.equal(switchedBuddy.actors[0].pet.id, "archive-codex");
  assert.equal(switchedBuddy.pet.id, "desk-clawd");
});

test("the shipped catalog declares all 43 assets and migrates the retired pet to Codey", () => {
  const root = path.join(__dirname, "..");
  const manifest = require("../plugin.json");
  const source = manifest.entries.web.map((entry) => fs.readFileSync(path.join(root, entry), "utf8")).join("\n");
  const host = { React: {}, register() {}, settings() {} };
  const { catalog, companions, prefs, resolve, menu, anatomical } = new Function("host", source +
    "\nreturn { catalog: MASCOT_CATALOG, companions: COMPANIONS, prefs: preferencesOf, resolve: resolvePet, menu: petMenu, " +
    "anatomical: new Set(['archive-cursor', ...Object.keys(CRAB_RIGS), ...Object.keys(CUTOUT_CREATURES), ...Object.keys(MASCOT_ANATOMY), ...Object.keys(ICON_MORPHS)]) };")(host);
  assert.equal(catalog.length, 43);
  assert.deepEqual(catalog.map((pet) => pet.path), manifest.assets);
  assert.equal(new Set(catalog.map((pet) => pet.id)).size, 43);
  assert.deepEqual(catalog.filter(({ id }) => !anatomical.has(id)).map(({ id }) => id),
    ["archive-qwen", "desk-moffy", "desk-dafeiyu"]);
  for (const file of manifest.assets) assert.ok(fs.statSync(path.join(root, file)).size > 0);
  assert.equal(prefs({ companion: true }).playmateEnabled, false);
  assert.equal(prefs({ playmateEnabled: true }).playmateEnabled, true);
  const defaults = prefs({});
  assert.equal(defaults.visibleSubagents, 5);
  assert.equal(defaults.sleepAfter, 15);
  assert.equal(defaults.scale, 1);
  assert.equal(prefs({ maxSubs: 3 }).visibleSubagents, 5);
  assert.equal(prefs({ visibleSubagents: 0 }).visibleSubagents, 0);
  assert.equal(prefs({ sleepAfter: 48 }).sleepAfter, 48);
  assert.equal(prefs({ visibleSubagents: 3 }).visibleSubagents, 3);
  assert.equal(resolve(catalog, {}, "codex").name, "Codey");
  assert.equal(resolve(catalog, { default: "desk-codex" }, "default").name, "Codey");
  assert.equal(resolve(catalog, {}, "default").name, "Cursor Calico");
  assert.equal(resolve(catalog, { default: "desk-dafeiyu" }, "default").name, "Dafeiyu");
  assert.equal(prefs({}).subagentScale, 0.8);
  assert.equal(prefs({ scale: 1.75 }).scale, 1.75);
  assert.equal(prefs({ scale: 12 }).scale, 10);
  assert.equal(prefs({ subagentScale: 0.1 }).subagentScale, 0.4);
  assert.equal(resolve(catalog, { codex: "none" }, "codex"), null);
  const items = menu(catalog, "desk-clawd", true);
  const mixed = menu([{ id: "z", name: "Zebra" }, { id: "b", name: "bear" }, { id: "a", name: "Alpaca" }], "b", false);
  assert.deepEqual(mixed[0].children.map(({ label }) => label), ["Alpaca", "bear", "Zebra"]);
  assert.ok(!catalog.some(({ id }) => id === "extra-opencode-buddy-presets" || id === "desk-codex"));
  assert.deepEqual(Object.keys(MASCOT_PHYSICS).sort(), [...catalog, ...companions].map(({ id }) => id).sort());
  const sample = (id) => Array.from({ length: 12 }, (_, i) => mascotStride(MASCOT_PHYSICS[id], i * 2));
  assert.notDeepEqual(sample("archive-copilot"), sample("archive-kiro"));
  assert.notDeepEqual(sample("archive-opencode"), sample("archive-pi"));
  assert.deepEqual(items.map((item) => item.id), ["switch", "greet", "quiet", "settings", "hide"]);
  assert.deepEqual(items[0].children.find((item) => item.checked), { id: "pet:desk-clawd", label: "Clawd", checked: true });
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

test("Antigravity retains one outline when its motion is interrupted", () => {
  const root = path.join(__dirname, "..");
  const source = ["motion.js", "icon-morph.js"].map((name) => fs.readFileSync(path.join(root, name), "utf8")).join("\n");
  const create = new Function(source + "\nreturn iconMorphPlayer;")();
  let contour = [];
  const ctx = {
    createLinearGradient: () => ({ addColorStop() {} }),
    moveTo: (...xy) => contour.push(["M", ...xy]),
    bezierCurveTo: (...xy) => contour.push(["C", ...xy]),
    closePath: () => contour.push(["Z"]),
    beginPath() { contour = []; },
    clearRect() {}, ellipse() {}, fill() {}, stroke() {}, save() {}, restore() {}, translate() {},
  };
  const player = create({ dataset: {}, getContext: () => ctx }, { id: "extra-brand-icons-antigravity-color" });
  player.set("walk", 0);
  player.frame(120, false, 1, 11);
  const moving = contour;
  player.set("hop", 120);
  player.frame(120, false, 1);
  assert.deepEqual(contour, moving);
  player.frame(310, false, 1);
  assert.notDeepEqual(contour, moving);
  assert.equal(contour.filter(([op]) => op === "M").length, 1);
  assert.equal(contour.filter(([op]) => op === "Z").length, 1);
});

test("Calico alternates planted paws, loads the pounce, then compresses on landing", () => {
  const { calicoStep, calicoJump } = require("../calico.js");
  const planted = calicoStep(3, 0);
  const advanced = calicoStep(6, 0);
  assert.equal(planted.y, 0);
  assert.equal(advanced.y, 0);
  assert.ok(Math.abs(planted.x - advanced.x - 3) < 0.0001);
  assert.ok(calicoStep(6, 1).y < 0);
  assert.ok(calicoJump(170)[2] > 0.5);
  assert.ok(calicoJump(368)[0] < -20);
  assert.ok(calicoJump(552)[2] > 0.5);
  assert.deepEqual(calicoJump(760), [0, 0, 0]);
});

test("articulated chassis feet compensate stage travel during stance", () => {
  const { anatomyStep } = require("../anatomy.js");
  const planted = anatomyStep(2, 18, 0);
  const carried = anatomyStep(6, 18, 0);
  assert.equal(planted.y, 0);
  assert.equal(carried.y, 0);
  assert.ok(Math.abs(planted.x - carried.x - 4) < 0.0001);
  assert.ok(anatomyStep(5, 18, 0.5).y < 0);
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
    const actor = Actor({ id, extra: id !== "main", name: "Codey", label: "Working",
      openMenu: (...args) => observed.push(args), greet: (id) => observed.push(["greet", id]) });
    const hit = actor.children.find((node) => node?.props?.["data-pet-hit"] === id);
    assert.ok(hit);
    if (id !== "main") {
      assert.equal(hit.props.role, "button");
      assert.equal(hit.props["aria-label"], "Greet Codey");
      assert.equal(hit.props["aria-keyshortcuts"], "Shift+F10");
      assert.match(hit.props["aria-description"], /pet menu/);
    }
    hit.props.onContextMenu(event);
    hit.props.onKeyDown({ ...event, key: "F10", shiftKey: true });
    assert.equal(observed.length, 2);
    assert.deepEqual(observed[0], [event, id]);
    assert.equal(observed[1][1], id);
    hit.props.onClick({ button: 2 });
    hit.props.onClick({ button: 0 });
    hit.props.onKeyDown({ key: "Enter", preventDefault() {} });
    hit.props.onKeyDown({ key: " ", preventDefault() {} });
    assert.deepEqual(observed.slice(2), [["greet", id], ["greet", id], ["greet", id]]);
  }
});

test("the native pet menu anchors beside the pet on either side of the window", () => {
  const manifest = require("../plugin.json");
  const source = manifest.entries.web.map((entry) => fs.readFileSync(path.join(__dirname, "..", entry), "utf8")).join("\n");
  const host = { React: {}, register() {}, settings() {} };
  const { menuPoint, pickerColumn } = new Function("host", source + "\nreturn { menuPoint, pickerColumn };")(host);
  const view = { innerWidth: 1000, innerHeight: 600 };
  assert.deepEqual(menuPoint({ left: 300, right: 375, top: 200 }, view), { x: 383, y: 200 });
  assert.deepEqual(menuPoint({ left: 880, right: 955, top: 550 }, view, 180, 150), { x: 692, y: 446 });
  assert.deepEqual(menuPoint({ left: 140, right: 215, top: 120, bottom: 196 }, { ...view, innerWidth: 340 }, 180, 150), { x: 140, y: 204 });
  assert.equal(pickerColumn({ left: 692, right: 872 }, { left: 880, right: 955 }, 260, 1000), 432);
  assert.equal(pickerColumn({ left: 383, right: 563 }, { left: 300, right: 375 }, 260, 1000), 563);
  assert.equal(pickerColumn({ left: 130, right: 310 }, { left: 310, right: 410 }, 260, 460), undefined);
});

test("scrolling a keyboard-focused pet into view preserves its preview", () => {
  const manifest = require("../plugin.json");
  const source = manifest.entries.web.map((entry) => fs.readFileSync(path.join(__dirname, "..", entry), "utf8")).join("\n");
  let inspect;
  const observe = new Function("host", "MutationObserver", source + "\nreturn observePetMenu;")(
    { React: {}, register() {}, settings() {} },
    class { constructor(callback) { inspect = callback; } observe() {} disconnect() {} },
  );
  const events = new Map();
  const root = {
    isConnected: true, dataset: {}, style: {},
    querySelector: () => ({ textContent: "Switch pet" }),
    getBoundingClientRect: () => ({ width: 190, height: 200 }),
  };
  const panel = { querySelectorAll: () => [row] };
  const row = {
    textContent: "Qwen",
    closest: (selector) => selector.includes("dropdown-glass") ? panel : row,
  };
  let menus = [];
  const document = {
    body: {}, defaultView: { innerWidth: 800, innerHeight: 600 },
    querySelectorAll: () => menus,
    addEventListener: (event, callback) => events.set(event, callback),
    elementFromPoint: () => null,
  };
  const previews = [];
  const dispose = observe(document, { left: 80, right: 180, top: 100, bottom: 190 },
    [{ id: "pet:archive-qwen", label: "Qwen" }], (pet) => previews.push(pet));
  menus = [root, panel];
  inspect();
  events.get("pointermove")({ clientX: 190, clientY: 100, target: null });
  events.get("focusin")({ target: row });
  events.get("pointermove")({ clientX: 190, clientY: 100, target: null });
  events.get("scroll")();
  assert.deepEqual(previews, [null, "archive-qwen"]);
  dispose();
});
const playback = new Function(
  ["motion.js", "placement.js", "choreography.js", "theatrics.js", "behavior.js"].map((file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8")).join("\n") +
  "\nreturn { createBehavior, advancePetPosition, activeSubagents, clearSegment, layoutAtScale, safePoint, taskCardBeat };",
)();

test("all 45 handoff profiles compose, land at the assigned seat and fall back in tight space", () => {
  const files = ["motion.js", "placement.js", "choreography.js", "theatrics.js", "handoff.js", "catalog.js", "behavior.js"];
  const source = files.map((file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8")).join("\n");
  const { pets, profiles, handoffRoute, handoffReceiver, handoffSender, layoutAtScale, documentMotion, documentFrame,
    documentPathClear, documentFrameFits, overlayRectFits } = new Function(source +
    "\nreturn { pets: [...MASCOT_CATALOG, ...COMPANIONS], profiles: HANDOFF_PROFILES, handoffRoute, handoffReceiver, handoffSender, layoutAtScale, documentMotion, documentFrame, documentPathClear, documentFrameFits, overlayRectFits };")();
  const handoffEntry = (sender, receiver, age, parent, parentSize, seat, size, layout) => {
    const { from, reveal, stationary } = handoffRoute(sender, receiver, parent, parentSize, seat, size, layout);
    return { reveal, stage: handoffReceiver(sender, receiver, age, from, seat, reveal, stationary) };
  };
  assert.equal(pets.length, 45);
  assert.deepEqual(Object.keys(profiles).sort(), pets.map((pet) => pet.id).sort());
  assert.equal(new Set(Object.values(profiles).map(JSON.stringify)).size, pets.length);
  assert.equal(new Set(pets.map((pet) => JSON.stringify(documentMotion(pet)))).size, pets.length);
  const layout = layoutAtScale({ area: { left: 0, right: 900, top: 0, bottom: 500 }, obstacles: [] }, 0.8);
  const parent = { x: 360, y: 150 };
  for (const sender of pets) {
    const [, , , release, , canReveal] = profiles[sender.id];
    assert.ok(handoffSender(sender, release, canReveal).effect);
    const from = { x: 100, y: 100 }, to = { x: 220, y: 120 };
    const { flight } = documentMotion(sender);
    const launch = documentFrame(sender, release, from, to, 1);
    const catchFrame = documentFrame(sender, release + flight, from, to, 1);
    assert.deepEqual([launch.x, launch.y, catchFrame.x, catchFrame.y], [100, 100, 220, 120]);
    assert.equal(documentFrame(sender, release + flight * 0.55, from, to, 1, true), null);
    assert.equal(documentFrame(sender, release + flight + 260, from, to, 1), null);
    for (const receiver of pets) {
      for (const x of [240, 480]) {
        const seat = { x, y: 168 };
        const open = handoffEntry(sender, receiver, release + 160, parent, 1, seat, 0.8, layout);
        assert.equal(open.reveal, canReveal);
        assert.ok(open.stage.opacity > 0 && open.stage.opacity <= 1);
        assert.notEqual(open.stage.x, seat.x);
        if (canReveal) assert.ok(open.stage.clip > 0 || open.stage.scale < 1);
        const end = handoffEntry(sender, receiver, 1270, parent, 1, seat, 0.8, layout);
        assert.deepEqual([end.stage.x, end.stage.y, end.stage.opacity, end.stage.pose], [seat.x, seat.y, 1, null]);
      }
    }
  }
  const tight = { x: 800, y: 10 };
  const fallback = handoffEntry(pets[0], pets[1], 720, parent, 1, tight, 0.8, layout);
  assert.deepEqual([fallback.reveal, fallback.stage.x, fallback.stage.y], [false, tight.x, tight.y]);
  const receipt = handoffEntry(pets[0], pets[1], profiles[pets[0].id][3] + 360, parent, 1, tight, 0.8, layout);
  assert.equal(receipt.stage.receive, true);
  assert.equal(documentPathClear(pets[0], { x: 100, y: 100 }, { x: 220, y: 120 }, 1, layout), true);
  assert.equal(documentPathClear(pets[0], { x: 100, y: 100 }, { x: 220, y: 120 }, 1, {
    ...layout, obstacles: [{ left: 155, top: 80, right: 175, bottom: 145 }],
  }), false);
  const composer = { ...layout, obstacles: [{ left: 155, top: 80, right: 175, bottom: 145 }] };
  assert.equal(documentFrameFits({ x: 143, y: 120 }, 1, composer), false);
  assert.equal(documentFrameFits({ x: 130, y: 120 }, 1, composer), true);
  assert.equal(overlayRectFits({ left: 145, top: 63, right: 200, bottom: 81 }, composer), false);
  assert.equal(overlayRectFits({ left: 145, top: 60, right: 200, bottom: 78 }, composer), true);
});

test("larger pets use scaled bounds and protected-control footprints", () => {
  const area = { left: 0, top: 0, right: 500, bottom: 350 };
  const obstacles = [{ left: 200, right: 250, top: 100, bottom: 210 }];
  const large = playback.layoutAtScale({ area, obstacles }, 2);
  const child = playback.layoutAtScale({ area, obstacles }, 0.8);
  assert.equal(large.bounds.right, 260);
  assert.equal(large.bounds.bottom, 150);
  assert.equal(child.bounds.right, 404);
  const point = { x: 25, y: 50 };
  assert.notDeepEqual(playback.safePoint(point, large.bounds, obstacles, large.body), point);
  assert.deepEqual(playback.safePoint(point, child.bounds, obstacles, child.body), point);
});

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

test("Clawd’s crumb hunt returns to its origin, cools down, and yields to work", () => {
  for (const interrupt of [false, true]) {
    const { placement, input, tick } = behaviorFixture();
    input.mascot = "desk-clawd";
    input.options.roamEvery = 90;
    input.options.sleepAfter = 180;
    tick(0);
    for (let now = 1000; now < 44000; now += 1000) {
      placement.generation++;
      tick(now);
    }
    assert.equal(tick(44900).effect, undefined);
    assert.equal(tick(45000).main, "crumb-look");
    assert.equal(tick(45950).main, "crumb-sniff");
    assert.equal(placement.position.x, 258);
    if (interrupt) {
      input.status = "work";
      assert.equal(tick(46000).effect, undefined);
      assert.equal(placement.position.x, 258);
      input.status = "idle";
      assert.equal(tick(46400).effect, undefined);
    } else {
      assert.equal(tick(47200).effect, undefined);
      assert.equal(placement.position.x, 240);
      assert.equal(tick(47300).effect, undefined);
    }
  }
});

test("Codex’s task card moves through ready, catch, offer and expiry", () => {
  const ready = playback.taskCardBeat(250);
  const catching = playback.taskCardBeat(650);
  const offer = playback.taskCardBeat(1100);
  assert.equal(ready.pose, "card-ready");
  assert.equal(catching.pose, "card-catch");
  assert.equal(catching.caught, true);
  assert.equal(offer.pose, "card-offer");
  assert.ok(catching.y > ready.y && catching.y > offer.y);
  assert.equal(playback.taskCardBeat(1380), null);
});

test("event particles follow contact and expire within the same pet action", () => {
  const src = ["motion.js", "theatrics.js"].map((file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8")).join("\n");
  const accent = new Function(src + "\nreturn eventAccent;")();
  const cat = { id: "archive-cursor", form: "animal" };
  assert.equal(accent(cat, "walk", 625), null);
  assert.equal(accent(cat, "hop", 551), null);
  assert.equal(accent(cat, "hop", 620).kind, "landing");
  assert.equal(accent(cat, "hop", 797), null);
  assert.equal(accent(cat, "high-five", 319), null);
  assert.equal(accent(cat, "high-five", 360).shared, true);
  assert.equal(accent(cat, "celebrate", 400).kind, "success");
  assert.equal(accent(cat, "celebrate", 655), null);
});

test("sleep rolls onto the side and animates four Zs, with a single still alternative", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "motion.js"), "utf8");
  const { rigPose, sleepLetters, sleepTransform } = new Function(source + "\nreturn { rigPose, sleepLetters, sleepTransform };")();
  assert.equal(rigPose("sleep", 0).recline, 1);
  assert.equal(rigPose("work", 0).recline, 0);
  assert.notEqual(rigPose("sleep", 0).stretch, rigPose("sleep", 400).stretch);
  assert.equal(sleepLetters(0, false, 0).length, 0);
  assert.equal(sleepLetters(427, false, 1).length, 4);
  assert.notDeepEqual(sleepLetters(427, false, 1), sleepLetters(920, false, 1));
  assert.deepEqual(sleepLetters(0, true, 1), sleepLetters(500, true, 1));
  const turns = [];
  sleepTransform({ translate() {}, scale() {}, rotate: (angle) => turns.push(angle) }, rigPose("sleep", 0));
  assert.ok(Math.abs(turns[0]) > Math.PI / 3);
});

test("hop separates anticipation, flight, and grounded landing", () => {
  const load = rigPose("hop", 135);
  const flight = rigPose("hop", 372);
  const landing = rigPose("hop", 625);
  assert.equal(load.lift, 0);
  assert.ok(load.stretch > 0.18);
  assert.ok(flight.lift < -12 && flight.stretch < 0);
  assert.equal(landing.lift, 0);
  assert.ok(landing.stretch > 0.24);
  assert.equal(rigPose("hop", 780).stretch, 0);
});

test("Clawd skips the crumb hunt in quiet mode or beside an obstructed approach", () => {
  for (const quiet of [false, true]) {
    const { placement, input, tick } = behaviorFixture();
    input.mascot = "desk-clawd";
    input.options.quiet = quiet;
    input.options.sleepAfter = 180;
    input.options.roamEvery = 90;
    if (!quiet) placement.layout.obstacles.push({ left: 347, right: 390, top: 220, bottom: 270 });
    tick(0);
    assert.equal(tick(45000).effect, undefined);
    assert.deepEqual(placement.position, { x: 240, y: 200 });
  }
});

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

test("a manually placed pet roams and walks back to its dropped position", () => {
  const { placement, input, tick } = behaviorFixture();
  const dropped = { x: 180, y: 130, manual: true };
  input.options.home = dropped;
  placement.manualHome = placement.position = { x: dropped.x, y: dropped.y };
  tick(0);
  assert.equal(tick(2000).main, "walk");
  assert.equal(placement.position.x, 180);
  tick(2500);
  assert.ok(placement.position.x > 180 && placement.position.x < 300);
  tick(3600);
  assert.equal(placement.position.x, 300);
  assert.equal(tick(8000).main, "walk");
  tick(8500);
  assert.ok(placement.position.x > 180 && placement.position.x < 300);
  tick(9600);
  assert.deepEqual(placement.position, { x: 180, y: 130 });
});

test("a subagent travels from its displayed position when its destination changes", () => {
  const { advancePetPosition } = playback;
  const first = advancePetPosition({ x: 0, y: 0 }, { x: 200, y: 0 }, 25);
  assert.deepEqual(first, { x: 8, y: 0 });
  const retargeted = advancePetPosition(first, { x: 8, y: 300 }, 25);
  assert.deepEqual(retargeted, { x: 8, y: 8 });
  assert.deepEqual(advancePetPosition(retargeted, { x: 80, y: 80 }, 0), retargeted);
});

test("a pet takes a reachable detour home when a protected control blocks its direct path", () => {
  const { placement, input, tick } = behaviorFixture();
  input.options.roamEvery = 90;
  placement.position = { x: 420, y: 200 };
  placement.layout.obstacles = [{ left: 380, right: 391, top: 234, bottom: 266 }];
  assert.equal(playback.clearSegment(placement.position, { x: 240, y: 200 }, placement.layout), false);
  tick(0);
  assert.equal(tick(8000).main, "walk");
  const sampled = [];
  for (let time = 8100; time <= 14200; time += 100) {
    tick(time);
    sampled.push({ ...placement.position });
  }
  assert.ok(sampled.some(({ y }) => y > 200));
  assert.ok(sampled.slice(1).every((point, index) => playback.clearSegment(sampled[index], point, placement.layout)));
  assert.deepEqual(placement.position, { x: 240, y: 200 });
  assert.equal(tick(14400).main, "sleep");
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

test("a floating buddy shares movement without a paw contact", () => {
  const { input, tick } = behaviorFixture();
  input.options.roamEvery = 20;
  input.partner = { x: 360, y: 200 };
  input.forms = ["robot", "hover"];
  tick(0);
  tick(4000);
  const contact = tick(4430);
  assert.equal(contact.main, "bow");
  assert.equal(contact.buddy, "bow");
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
  input.options.quiet = true;
  assert.equal(tick(5200, true).main, "idle");
  assert.deepEqual(placement.position, { x: 265, y: 200 });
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
  let settleOnFrame = false;
  const clock = connectPetClock(document, (...frame) => {
    drawn.push(frame);
    if (settleOnFrame && !frame[1]) clock.setStill(true);
  });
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
  clock.setPaused(true);
  const before = drawn.length;
  clock.redraw();
  clock.setStill(true);
  assert.equal(drawn.length, before);
  assert.equal(callbacks.size, 0);
  clock.setStill(false);
  clock.setPaused(false);
  fire(20_000);
  assert.equal(clock.time, 56);
  settleOnFrame = true;
  fire(20_016);
  assert.equal(callbacks.size, 0);
  assert.deepEqual(drawn.at(-1), [72, true]);
  settleOnFrame = false;
  clock.setStill(false);
  motion.matches = true;
  motion.dispatchEvent(new Event("change"));
  assert.deepEqual(drawn.at(-1), [72, true]);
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
