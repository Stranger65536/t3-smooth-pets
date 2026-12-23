"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

test("default home follows the composer border while explicit homes stay normalized", () => {
  const placement = new Function("const PET_WIDTH=120,PET_HEIGHT=100;\n" + read("placement.js") +
    "\nreturn { DEFAULT_HOME, layoutAtScale, restingHome, homePoint };")();
  const { DEFAULT_HOME, layoutAtScale, restingHome, homePoint } = placement;
  const layout = layoutAtScale({
    area: { left: 4, top: 36, right: 1096, bottom: 776 },
    composer: { left: 307, right: 1043, top: 331, bottom: 443 },
  }, 1.25);
  const perch = restingHome(DEFAULT_HOME, layout);
  assert.equal(perch.y + 90 * 1.25, 331);
  assert.ok(perch.x >= 307 && perch.x + 120 * 1.25 <= 1043);
  const expanded = { ...layout, composer: { ...layout.composer, top: 250 } };
  assert.equal(restingHome(DEFAULT_HOME, expanded).y, perch.y - 81);
  const explicit = { x: 0.41, y: 0.58 };
  assert.deepEqual(restingHome(explicit, expanded), homePoint(explicit, layout.bounds));
});

test("1000% pet sizes persist and render at the largest safe size above normal settings", () => {
  const manifest = require("../plugin.json");
  const source = manifest.entries.web.map(read).join("\n");
  const { preferencesOf, fitPetLayout, safePoint, seatsNear } = new Function("host", source +
    "\nreturn { preferencesOf, fitPetLayout, safePoint, seatsNear };")({
    React: {}, register() {}, settings() {},
  });
  const prefs = preferencesOf({ scale: 10, subagentScale: 11 });
  assert.equal(prefs.scale, 10);
  assert.equal(prefs.subagentScale, 10);
  const large = { area: { left: 0, top: 0, right: 2600, bottom: 1200 }, obstacles: [] };
  const small = { area: { left: 0, top: 0, right: 900, bottom: 700 },
    obstacles: [{ left: 0, top: 400, right: 900, bottom: 700 }] };
  const riggedPet = { rig: true };
  const fitted = fitPetLayout(small, prefs.scale, riggedPet);
  assert.equal(fitted.scale, 4);
  assert.deepEqual(safePoint({ x: 0, y: 300 }, fitted.bounds, small.obstacles, fitted.body), { x: 0, y: 0 });
  assert.equal(fitPetLayout(large, prefs.scale, riggedPet).scale, 10);
  assert.equal(fitPetLayout(small, 2, riggedPet).scale, 2);

  const child = { id: "child:test", pet: riggedPet };
  const main = fitPetLayout(large, prefs.scale, riggedPet);
  const [fullSeat] = seatsNear({ x: 0, y: 0 }, main, [child], prefs);
  assert.equal(fullSeat.scale, 10);
  const [fittedSeat] = seatsNear({ x: 0, y: 0 }, fitPetLayout(small, 1, riggedPet), [child], prefs);
  assert.ok(fittedSeat.scale < 10);
  assert.ok(fittedSeat.y + fittedSeat.body.bottom <= 400);
});

test("main and extra pets drag through controls, keep the drop position, and cancel cleanly", () => {
  class Observer {
    observe() {}
    disconnect() {}
  }
  const bind = new Function("MutationObserver", `const PET_WIDTH=120,PET_HEIGHT=100;
    ${read("placement.js")}\nreturn bindPlacement;`)(Observer);
  const handlers = new Map();
  let redraw;
  const document = {
    body: {},
    documentElement: { clientWidth: 600, clientHeight: 460 },
    addEventListener: (type, handler) => handlers.set(type, handler),
    querySelectorAll: () => [control],
    defaultView: {
      ResizeObserver: Observer,
      addEventListener() {},
      requestAnimationFrame(callback) { redraw = callback; return 1; },
      getComputedStyle: () => ({ visibility: "visible", pointerEvents: "auto" }),
    },
  };
  const control = { getBoundingClientRect: () => ({ left: 450, right: 600, top: 0, bottom: 140 }), matches: () => false };
  const element = { ownerDocument: document, style: {}, dataset: {}, contains: (node) => node === hit, addEventListener() {} };
  let captured = 7; // A real touch initially captures its hit target implicitly.
  const hit = {
    closest: (selector) => selector === "[data-pet-hit]" ? hit : null,
    hasPointerCapture: (id) => captured === id,
    setPointerCapture: (id) => { captured = id; },
    releasePointerCapture: () => { captured = null; },
  };
  const extraHit = { ...hit, closest: (selector) => selector === "[data-pet-hit]" ? extraHit : null };
  const extraNode = { dataset: {} };
  const extraPoint = { x: 70, y: 90 };
  let extraPosition;
  let extraDrop;
  const saved = [];
  const placement = bind(element, () => saved.at(-1) ?? ({ x: .3, y: .3 }), (home) => saved.push(home),
    null, null, null, () => 1, null, (target) => target === extraHit ? {
      node: extraNode, point: extraPoint, paint(point) { extraPosition = point; }, save(point) { extraDrop = point; },
    } : null);
  const origin = placement.position;
  const event = { target: hit, pointerId: 7, pointerType: "touch", button: 0, buttons: 0, isPrimary: true,
    clientX: origin.x + 50, clientY: origin.y + 50, preventDefault() {}, stopPropagation() {} };
  handlers.get("pointerdown")(event);
  handlers.get("pointermove")({ ...event, clientX: event.clientX + 22 });
  assert.equal(placement.position.x, origin.x + 22);
  assert.equal(captured, 7);
  handlers.get("pointercancel")(event);
  assert.deepEqual(placement.position, origin);
  assert.equal(captured, null);
  assert.deepEqual(saved, []);
  handlers.get("pointerdown")(event);
  const end = { ...event, clientX: 599, clientY: 1 };
  handlers.get("pointermove")(end);
  handlers.get("pointerup")(end);
  assert.deepEqual(placement.position, { x: 549, y: -49 });
  assert.deepEqual(saved, [{ x: 549, y: -49, manual: true, grabX: 50, grabY: 50 }]);
  handlers.get("scroll")();
  redraw();
  assert.deepEqual(placement.position, { x: 549, y: -49 });
  const roamingPosition = { x: 501, y: 30 };
  placement.move(roamingPosition);
  handlers.get("scroll")();
  redraw();
  assert.deepEqual(placement.position, roamingPosition);
  const extraStart = { ...event, target: extraHit, clientX: 110, clientY: 130 };
  handlers.get("pointerdown")(extraStart);
  handlers.get("pointermove")({ ...extraStart, clientX: 570, clientY: 34 });
  assert.equal(extraNode.dataset.dragging, "true");
  assert.deepEqual(extraPosition, { x: 530, y: -6 });
  handlers.get("pointerup")({ ...extraStart, clientX: 570, clientY: 34 });
  assert.deepEqual(extraDrop, { x: 530, y: -6, manual: true, grabX: 40, grabY: 40 });
  assert.equal(extraNode.dataset.dragging, undefined);
  assert.deepEqual(placement.position, roamingPosition);
});

test("the pet live region updates for new statuses and deduplicates repeated cues", () => {
  const manifest = require("../plugin.json");
  const source = manifest.entries.web.map(read).join("\n");
  const update = new Function("host", source + "\nreturn updatePetStatus;")({
    React: {}, register() {}, settings() {},
  });
  const messages = [];
  const node = {
    set textContent(value) { messages.push(value); },
    replaceChildren(value) { messages.push(value); },
  };
  const cue = { key: "first", kind: "success" };
  let previous = update(node, null, "thread", "work");
  previous = update(node, previous, "thread", "work", cue);
  previous = update(node, previous, "thread", "work", cue);
  previous = update(node, previous, "thread", "work", null);
  previous = update(node, previous, "thread", "work", { ...cue, key: "second" });
  previous = update(node, previous, "thread", "wait", { ...cue, key: "third" });
  assert.deepEqual(messages, ["Working", "Subagent finished", "Subagent finished", "Waiting"]);
});
