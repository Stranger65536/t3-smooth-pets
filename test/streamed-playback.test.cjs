"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = (name) => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
const load = new Function("globalThis_", ["motion.js", "pet-pack.js", "pet-rig.js", "handoff.js", "pet-stream.js", "behavior.js"].map(read).join("\n") + `
  petStreamStorage = async () => globalThis_.blob;
  return { streamedPetPlayer, streamClipFor, walkBetween, sampleWalk, wholeSteps, documentFrame };`);
const host = {};
const { streamedPetPlayer, streamClipFor, walkBetween, sampleWalk, wholeSteps, documentFrame } = load(host);

const clips = Object.fromEntries(["idle", "idle-alt", "walk", "work", "wait", "greet", "error", "recover", "sleep", "wake", "hop"]
  .map((name) => [name, { offset: 0, bytes: 1, duration: name === "walk" ? 1400 : 2000 }]));

test("one-shot clips finish before rest, and sleep and error leave through their exit clips", () => {
  const pick = (requested, shown, ended = false) => streamClipFor(clips, requested, shown, ended);
  assert.equal(pick("idle", "hop"), "hop");
  assert.equal(pick("idle", "hop", true), "idle");
  assert.equal(pick("work", "hop"), "work");
  assert.equal(pick("idle", "sleep"), "wake");
  assert.equal(pick("work", "wake"), "wake");
  assert.equal(pick("wait", "wake"), "wait");
  assert.equal(pick("wait", "sleep"), "wait");
  assert.equal(pick("work", "wake", true), "work");
  assert.equal(pick("idle", "error"), "recover");
  assert.equal(pick("walk", "error"), "walk");
  assert.equal(pick("idle", "idle-alt"), "idle-alt");
  assert.equal(pick("handoff-send", "idle"), "idle");
});

test("a handoff does not wait for an exit clip", () => {
  const all = { ...clips, "handoff-send": clips.idle };
  assert.equal(streamClipFor(all, "handoff-send", "recover"), "handoff-send");
  assert.equal(streamClipFor(all, "handoff-send", "sleep"), "handoff-send");
});

test("the idle variation stays queued while it loads and then plays", async () => {
  const videos = [];
  const drawn = [];
  const ctx = { save() {}, restore() {}, setTransform() {}, clearRect() {}, translate() {}, scale() {},
    drawImage(image) { drawn.push(image); } };
  const view = { URL: { createObjectURL: () => "blob:x", revokeObjectURL() {} } };
  const document = { defaultView: view, addEventListener() {}, removeEventListener() {},
    createElement(tag) {
      if (tag === "canvas") return { getContext: () => ({ drawImage() {}, clearRect() {} }) };
      // As in a browser, seeking back clears `ended`.
      const video = { readyState: 0, videoWidth: 120, videoHeight: 100, ended: false, paused: true, time: 0,
        get currentTime() { return this.time; }, set currentTime(value) { this.time = value; this.ended = false; },
        play() { this.paused = false; return Promise.resolve(); }, pause() { this.paused = true; },
        removeAttribute() { this.disposed = true; }, load() {} };
      videos.push(video);
      return video;
    } };
  host.blob = { slice: () => ({}) };
  const player = streamedPetPlayer({ ownerDocument: document, getContext: () => ctx, width: 120, height: 100, dataset: {} },
    { id: "x", stream: { clips, facing: "right", key: "k" } }, { frame() {}, set() {} });
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  player.frame(0, false);
  await settle();
  videos[0].readyState = 4;
  player.frame(16, false);
  videos[0].ended = true;
  player.frame(32, false);
  videos[0].ended = true;
  player.frame(48, false);
  await settle();
  player.frame(64, false);
  assert.equal(videos.length, 2);
  assert.ok(!videos[1].disposed, "idle-alt is not dropped while loading");
  videos[1].readyState = 4;
  player.frame(80, false);
  assert.equal(drawn.at(-1), videos[1]);
  // And back again: rewinding the variation must not drop the queued idle.
  videos[1].ended = true;
  player.frame(96, false);
  await settle();
  player.frame(112, false);
  assert.equal(videos.length, 3);
  assert.ok(!videos[2].disposed, "idle is not dropped while loading");
  videos[2].readyState = 4;
  player.frame(128, false);
  assert.equal(drawn.at(-1), videos[2]);
});

test("work repeats its middle and plays its ending before idle", async () => {
  const videos = [];
  const ctx = { save() {}, restore() {}, setTransform() {}, clearRect() {}, translate() {}, scale() {}, drawImage() {} };
  const view = { URL: { createObjectURL: () => "blob:x", revokeObjectURL() {} } };
  const document = { defaultView: view, addEventListener() {}, removeEventListener() {},
    createElement(tag) {
      if (tag === "canvas") return { getContext: () => ({ drawImage() {}, clearRect() {} }) };
      const video = { readyState: 4, videoWidth: 120, videoHeight: 100, currentTime: 0, ended: false, paused: false,
        play() { return Promise.resolve(); }, pause() {}, removeAttribute() {}, load() {} };
      videos.push(video);
      return video;
    } };
  host.blob = { slice: () => ({}) };
  const player = streamedPetPlayer({ ownerDocument: document, getContext: () => ctx, width: 120, height: 100, dataset: {} },
    { id: "x", stream: { clips, facing: "right", key: "k", loopFrom: { work: 500 }, loopTo: { work: 1500 } } },
    { frame() {}, set() {} });
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  player.set("work", 0);
  player.frame(0, false);
  await settle();
  videos[0].currentTime = 1.6;
  player.frame(16, false);
  assert.equal(videos[0].currentTime, 0.5);
  player.set("idle", 32);
  videos[0].currentTime = 1.6;
  player.frame(32, false);
  await settle();
  assert.equal(videos[0].currentTime, 1.6, "the ending is not wrapped");
  assert.equal(videos.length, 1, "idle waits for the ending");
  videos[0].ended = true;
  player.frame(48, false);
  await settle();
  assert.equal(videos.length, 2);
  // The next greeting's length, so a meeting starts as it ends.
  assert.equal(player.greetMs(), clips.greet.duration);
});

test("the next action waits for the closing movement, and a restart does not jump", async () => {
  const videos = [];
  const ctx = { save() {}, restore() {}, setTransform() {}, clearRect() {}, translate() {}, scale() {}, drawImage() {} };
  const view = { URL: { createObjectURL: () => "blob:x", revokeObjectURL() {} } };
  const document = { defaultView: view, addEventListener() {}, removeEventListener() {},
    createElement(tag) {
      if (tag === "canvas") return { getContext: () => ({ drawImage() {}, clearRect() {} }) };
      // As in a browser, seeking back clears `ended`.
      const video = { readyState: 4, videoWidth: 120, videoHeight: 100, ended: false, paused: false, time: 0,
        get currentTime() { return this.time; }, set currentTime(value) { this.time = value; this.ended = false; },
        play() { return Promise.resolve(); }, pause() {}, removeAttribute() {}, load() {} };
      videos.push(video);
      return video;
    } };
  host.blob = { slice: () => ({}) };
  const make = () => streamedPetPlayer({ ownerDocument: document, getContext: () => ctx, width: 120, height: 100, dataset: {} },
    { id: "x", stream: { clips, facing: "right", key: "k", loopFrom: { work: 500 }, loopTo: { work: 1500 } } },
    { frame() {}, set() {} });
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const step = async (player, action, time) => { player.set(action, time); player.frame(time, false); await settle(); };

  const player = make();
  await step(player, "work", 0);
  await step(player, "work", 16);
  videos[0].currentTime = 0.8;
  await step(player, "hop", 32);
  assert.equal(videos[0].currentTime, 1.5, "the ending starts at once");
  await step(player, "idle", 48);
  assert.equal(videos.length, 1);
  videos[0].ended = true;
  await step(player, "idle", 64);
  await step(player, "idle", 80);
  await step(player, "idle", 96);
  assert.equal(videos.length, 2, "the queued hop follows the ending, and idle does not replace it");

  const again = make();
  await step(again, "work", 0);
  await step(again, "work", 16);
  const work = videos.at(-1);
  work.currentTime = 1;
  await step(again, "idle", 32);
  work.currentTime = 1.8;
  await step(again, "work", 48);
  assert.equal(work.currentTime, 1.8, "no jump back into the loop");
  work.ended = true;
  await step(again, "work", 64);
  assert.equal(work.currentTime, 0, "the setup replays from the matching pose");

  // wait is urgent for interrupting others, but must still restart its own ending.
  const waiting = streamedPetPlayer({ ownerDocument: document, getContext: () => ctx, width: 120, height: 100, dataset: {} },
    { id: "x", stream: { clips, facing: "right", key: "k", loopFrom: { wait: 500 }, loopTo: { wait: 1500 } } },
    { frame() {}, set() {} });
  await step(waiting, "wait", 0);
  await step(waiting, "wait", 16);
  const wait = videos.at(-1);
  wait.currentTime = 1;
  await step(waiting, "idle", 32);
  wait.ended = true;
  await step(waiting, "wait", 48);
  assert.equal(wait.currentTime, 0, "wait does not hold its last frame");
});

test("a Say hi wave plays in full, including during work or wait", async () => {
  const videos = [];
  const ctx = { save() {}, restore() {}, setTransform() {}, clearRect() {}, translate() {}, scale() {}, drawImage() {} };
  const view = { URL: { createObjectURL: () => "blob:x", revokeObjectURL() {} } };
  const document = { defaultView: view, addEventListener() {}, removeEventListener() {},
    createElement(tag) {
      if (tag === "canvas") return { getContext: () => ({ drawImage() {}, clearRect() {} }) };
      const video = { readyState: 4, videoWidth: 120, videoHeight: 100, ended: false, paused: false, time: 0,
        get currentTime() { return this.time; }, set currentTime(value) { this.time = value; this.ended = false; },
        play() { return Promise.resolve(); }, pause() {}, removeAttribute() { this.disposed = true; }, load() {} };
      videos.push(video);
      return video;
    } };
  host.blob = { slice: () => ({}) };
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const step = async (player, action) => { player.set(action, 0); player.frame(0, false); await settle(); };
  for (const busy of ["idle", "work", "wait"]) {
    const player = streamedPetPlayer({ ownerDocument: document, getContext: () => ctx, width: 120, height: 100, dataset: {} },
      { id: "x", stream: { clips, facing: "right", key: "k", loopFrom: { work: 500, wait: 500 }, loopTo: { work: 1500, wait: 1500 } } },
      { frame() {}, set() {} });
    await step(player, busy);
    await step(player, busy);
    const first = videos.at(-1);
    await step(player, "greet");
    await step(player, "greet");
    await step(player, busy); // the 700 ms click timer has passed
    if (busy !== "idle") {
      first.ended = true;
      await step(player, busy);
      await step(player, busy);
    }
    const wave = videos.at(-1);
    assert.notEqual(wave, first, `${busy}: the wave starts`);
    await step(player, busy);
    await step(player, busy);
    assert.equal(videos.at(-1), wave, `${busy}: the wave is not cut`);
    assert.ok(!wave.disposed);
    wave.ended = true;
    await step(player, busy);
    await step(player, busy);
    assert.notEqual(videos.at(-1), wave, `${busy}: she goes back afterwards`);
  }
});

test("Say hi also waves after waking or recovering, and a second click does not cut it", async () => {
  const names = new Map();
  const videos = [];
  const ctx = { save() {}, restore() {}, setTransform() {}, clearRect() {}, translate() {}, scale() {}, drawImage() {} };
  const view = { URL: { createObjectURL: (name) => name, revokeObjectURL() {} } };
  const document = { defaultView: view, addEventListener() {}, removeEventListener() {},
    createElement(tag) {
      if (tag === "canvas") return { getContext: () => ({ drawImage() {}, clearRect() {} }) };
      const video = { readyState: 4, videoWidth: 120, videoHeight: 100, ended: false, paused: false, time: 0,
        get currentTime() { return this.time; }, set currentTime(value) { this.time = value; this.ended = false; },
        play() { return Promise.resolve(); }, pause() {}, removeAttribute() {}, load() {} };
      videos.push(video);
      return video;
    } };
  // Each clip gets its own byte length, so a video can be traced back to its name.
  const all = Object.fromEntries(Object.keys({ ...clips, "greet-alt": 0 }).map((name, index) => {
    names.set(index + 1, name);
    return [name, { offset: 0, bytes: index + 1, duration: 2000 }];
  }));
  host.blob = { slice: (from, to) => names.get(to - from) };
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  for (const [busy, exit] of [["sleep", "wake"], ["error", "recover"], ["idle", null]]) {
    const player = streamedPetPlayer({ ownerDocument: document, getContext: () => ctx, width: 120, height: 100, dataset: {} },
      { id: "x", stream: { clips: all, facing: "right", key: "k" } }, { frame() {}, set() {} });
    const step = async (action) => { player.set(action, 0); player.frame(0, false); await settle(); };
    const current = () => videos.at(-1);
    await step(busy);
    await step(busy);
    await step("greet");
    await step("greet");
    await step(busy === "sleep" ? "idle" : busy);
    if (exit) {
      assert.equal(current().src, exit);
      current().ended = true;
      await step(busy === "sleep" ? "idle" : busy);
      await step(busy === "sleep" ? "idle" : busy);
    }
    assert.match(current().src, /^greet/, `${busy}: she waves`);
    const wave = current();
    await step("greet"); // a second click while waving
    await step("greet");
    assert.equal(current(), wave, `${busy}: the wave is not cut`);
  }
});

test("the player keeps the old picture until the next clip is ready", async () => {
  const videos = [];
  const drawn = [];
  const ctx = { save() {}, restore() {}, setTransform() {}, clearRect() {}, translate() {}, scale() {},
    drawImage(image) { drawn.push(image); } };
  const view = { URL: { createObjectURL: () => "blob:x", revokeObjectURL() {} } };
  const document = { defaultView: view, addEventListener() {}, removeEventListener() {},
    createElement(tag) {
      if (tag === "canvas") return { getContext: () => ({ drawImage() {}, clearRect() {} }) };
      const video = { readyState: 0, videoWidth: 120, videoHeight: 100, currentTime: 0, ended: false, paused: true,
        play() { this.paused = false; return Promise.resolve(); }, pause() { this.paused = true; },
        removeAttribute() {}, load() {} };
      videos.push(video);
      return video;
    } };
  host.blob = { slice: () => ({}) };
  let fallbacks = 0;
  const player = streamedPetPlayer({ ownerDocument: document, getContext: () => ctx, width: 120, height: 100, dataset: {} },
    { id: "x", stream: { clips, facing: "right", key: "k", loopFrom: { work: 500 } } }, { frame() { fallbacks++; }, set() {} });
  const settle = () => new Promise((resolve) => setImmediate(resolve));

  player.frame(0, false);
  await settle();
  videos[0].readyState = 4;
  player.frame(16, false);
  const before = fallbacks;
  player.set("work", 32);
  player.frame(32, false);
  await settle();
  player.frame(48, false);
  assert.equal(drawn.at(-1), videos[0]);
  videos[1].readyState = 4;
  player.frame(64, false);
  assert.equal(drawn.at(-1), videos[1]);
  assert.equal(videos[1].loop, false, "a clip with a repeat point loops only its tail");
  videos[1].ended = true;
  player.frame(72, false);
  assert.equal(videos[1].currentTime, 0.5);
  videos[1].ended = false;
  // A seek (rewinding idle, a still frame) drops readyState for a moment.
  videos[1].readyState = 1;
  player.frame(80, false);
  assert.equal(fallbacks, before);
});

test("a streamed sender's page waits for the hand to reach it", () => {
  const opacity = (pet, age) => documentFrame(pet, age, { x: 0, y: 0 }, { x: 50, y: 0 }, 1).opacity;
  const streamed = { id: "x", stream: {} };
  assert.equal(opacity(streamed, 180), 0);
  assert.equal(opacity(streamed, 260), 1);
  assert.equal(opacity({ id: "x" }, 100), 1);
});

test("streamed walks move at the clip's own speed and stop on a full step", () => {
  const gait = { speed: 16, step: 700 };
  const walk = walkBetween({ x: 0, y: 0 }, { x: 120, y: 0 }, 1000, gait);
  assert.equal(walk.duration % 700, 0);
  assert.ok(Math.abs(120 / walk.duration * 1000 - 16) < 1);
  assert.equal(sampleWalk(walk, 1000 + walk.duration / 4).point.x, 30);
  assert.deepEqual(sampleWalk(walk, 1000 + walk.duration).point, { x: 120, y: 0 });
  assert.equal(walkBetween({ x: 0, y: 0 }, { x: 2, y: 0 }, 0, gait).duration, 700);
  assert.equal(walkBetween({ x: 0, y: 0 }, { x: 120, y: 0 }, 0).duration, 1560);
  // Strolls are shortened to whole steps so the feet don't slip.
  assert.deepEqual(wholeSteps({ x: 100, y: 5 }, { x: 0, y: 5 }, gait), { x: 100 - 8 * 11.2, y: 5 });
  assert.deepEqual(wholeSteps({ x: 0, y: 0 }, { x: 5, y: 0 }, gait), { x: 5, y: 0 });
});
