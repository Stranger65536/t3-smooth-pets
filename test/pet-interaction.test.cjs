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

test("touch movement uses capture on the original hit target and cancels cleanly", () => {
  class Observer {
    observe() {}
    disconnect() {}
  }
  const bind = new Function("MutationObserver", `const PET_WIDTH=120,PET_HEIGHT=100;
    ${read("placement.js")}\nreturn bindPlacement;`)(Observer);
  const handlers = new Map();
  const document = {
    body: {},
    documentElement: { clientWidth: 600, clientHeight: 460 },
    addEventListener: (type, handler) => handlers.set(type, handler),
    querySelectorAll: () => [],
    defaultView: {
      ResizeObserver: Observer,
      addEventListener() {},
      getComputedStyle: () => ({ visibility: "visible" }),
    },
  };
  const element = { ownerDocument: document, style: {}, dataset: {}, contains: () => true, addEventListener() {} };
  let captured = 7; // A real touch initially captures its hit target implicitly.
  const hit = {
    closest: (selector) => selector === "[data-pet-hit]" ? hit : null,
    hasPointerCapture: (id) => captured === id,
    setPointerCapture: (id) => { captured = id; },
    releasePointerCapture: () => { captured = null; },
  };
  const saved = [];
  const placement = bind(element, () => ({ x: .3, y: .3 }), (home) => saved.push(home), null, null, null, () => 1);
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
  const end = { ...event, clientX: event.clientX + 32 };
  handlers.get("pointermove")(end);
  handlers.get("pointerup")(end);
  assert.equal(placement.position.x, origin.x + 32);
  assert.equal(saved.length, 1);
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
