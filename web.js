"use strict";

const { useLayoutEffect, useRef, useState } = host.React;
const h = host.h;
const EMPTY = Object.freeze([]);
const PREFS = Object.freeze({ quiet: false, pinned: false, hidden: false, companion: true, scale: 1, ...AMBIENT });
const ASSIGNMENTS = Object.freeze({});

function preferencesOf(value) {
  const range = (key, min, max) => Number.isFinite(value?.[key])
    ? Math.min(max, Math.max(min, value[key])) : PREFS[key];
  return {
    quiet: value?.quiet === true,
    pinned: value?.pinned === true,
    hidden: value?.hidden === true,
    companion: value?.companion !== false,
    scale: range("scale", 0.65, 1),
    radius: range("radius", 40, 220),
    sleepAfter: range("sleepAfter", 5, 180),
    roamEvery: range("roamEvery", 1, 90),
    socialEvery: range("socialEvery", 3, 120),
  };
}

function libraryOf(value) {
  return Array.isArray(value)
    ? value.slice(0, 4).filter((pet) => typeof pet?.id === "string" && pet.id.startsWith("sheet-") &&
      typeof pet.name === "string" && typeof pet.data === "string" && pet.data.length <= LEGACY_LIMIT * 1.4)
    : EMPTY;
}

function actionForChat(chat) {
  if (chat?.awaiting) return "wait";
  if (chat?.working) return "work";
  if (chat?.error) return "error";
  return "idle";
}

function seatsNear(home, layout, count, radius) {
  const seats = [];
  const offsets = [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,-1],[-1,1],[1,1]];
  if (!home || !layout || layout.unavailable) return seats;
  for (const [x, y] of offsets) {
    const goal = { x: home.x + x * Math.max(100, radius), y: home.y + y * 96 };
    const seat = safePoint(goal, layout.bounds, layout.obstacles);
    if (seat && [home, ...seats].every((other) => Math.abs(other.x - seat.x) >= 86 || Math.abs(other.y - seat.y) >= 77)) {
      seats.push(seat);
      if (seats.length === count) break;
    }
  }
  return seats;
}

function Actor({ id, extra, label }) {
  return h("div", { "data-pet-actor": id, className: extra ? "smooth-pets-actor" : undefined },
    h("canvas", { width: PET_WIDTH, height: PET_HEIGHT, "aria-hidden": true }),
    extra && h("span", { className: "smooth-pets-tag" }, label),
  );
}

function PetScene({ chat, options, pet, home, actors, overflow, overflowWaiting, homeKey, scale }) {
  const saved = useRef(home);
  const element = useRef(null);
  const layers = useRef(null);
  const scene = useRef(null);
  const input = useRef(null);
  const [saveError, setSaveError] = useState(false);
  const action = actionForChat(chat);

  useLayoutEffect(() => {
    saved.current = home;
    scene.current?.placement.refresh();
  }, [home, homeKey]);
  useLayoutEffect(() => {
    let active = true;
    const root = element.current;
    const placement = bindPlacement(root, () => saved.current, (point) => {
      saved.current = point;
      setSaveError(false);
      host.storage.set(homeKey, point).catch(() => { if (active && saved.current === point) setSaveError(true); });
    }, () => scene.current?.clock.redraw());
    const behave = createBehavior(placement);
    let activeInput;
    let actorsById = new Map();
    let cachedGeneration;
    let seats = [];
    const clock = connectPetClock(root.ownerDocument, (time, still) => {
      const current = input.current;
      if (!current) return;
      if (current !== activeInput) {
        const nodes = [root, layers.current].flatMap((node) => [...node.querySelectorAll("[data-pet-actor]")]);
        const next = new Map();
        for (const node of nodes) {
          const id = node.dataset.petActor;
          const def = id === "main" ? current.pet : current.actors.find((actor) => actor.id === id)?.pet;
          if (!def) continue;
          const previous = actorsById.get(id);
          if (previous?.node === node && previous.def === def) next.set(id, previous);
          else {
            const canvas = node.querySelector("canvas");
            const rig = createPetPlayer(canvas, "rig", def.color);
            next.set(id, { node, canvas, def, player: def.data ? legacyPlayer(canvas, def, rig) : rig, arrival: time });
          }
        }
        actorsById = next;
        activeInput = current;
        cachedGeneration = undefined;
      }
      const main = actorsById.get("main");
      const layout = placement.layout;
      if (cachedGeneration !== placement.generation) {
        cachedGeneration = placement.generation;
        const anchor = layout && safePoint(homePoint(current.home, layout.bounds), layout.bounds, layout.obstacles);
        seats = current.actors.length ? seatsNear(anchor, layout, current.actors.length, current.options.radius) : [];
      }
      const buddy = current.actors[0]?.id === "companion" ? seats[0] : null;
      const frozen = still || current.options.quiet;
      const result = behave(time, frozen, { status: current.action, identity: current.identity, options: { ...current.options, home: current.home, scale: current.scale }, partner: buddy, seats });
      function render(actor, pose, face) {
        if (!actor) return;
        actor.player.set(pose, time);
        actor.player.frame(time, frozen);
        actor.canvas.style.transform = `scale(${face * current.scale},${current.scale})`;
        if (actor.node.dataset.petState !== pose) actor.node.dataset.petState = pose;
      }
      render(main, result.main, result.face);
      current.actors.forEach((actor, index) => {
        const view = actorsById.get(actor.id);
        if (!view) return;
        const point = actor.id === "companion" ? result.point : seats[index];
        const show = Boolean(point && placement.position && !placement.held);
        view.node.hidden = !show;
        if (!show) return;
        const pose = actor.id === "companion" ? result.buddy : !frozen && time - view.arrival < 550 && actor.action === "work" ? "greet" : actor.action;
        view.node.style.transform = `translate3d(${point.x}px,${point.y}px,0)`;
        render(view, pose, actor.id === "companion" ? result.buddyFace : -1);
      });
      const clipped = current.actors.slice(seats.length).filter((actor) => actor.id !== "companion").length;
      const badge = layers.current.querySelector("[data-pet-overflow]");
      badge.hidden = !placement.position || current.overflow + clipped === 0;
      const count = current.overflow + clipped;
      if (badge.dataset.count !== String(count)) {
        badge.dataset.count = count;
        badge.textContent = `+${count}`;
      }
      if (!badge.hidden) badge.style.transform = `translate3d(${placement.position.x + 90}px,${placement.position.y + 69}px,0)`;
    });
    scene.current = { placement, clock };
    return () => {
      active = false;
      clock.dispose();
      placement.dispose();
      scene.current = null;
    };
  }, [homeKey]);

  useLayoutEffect(() => {
    input.current = { pet, actors, home, options, action, scale, overflow,
      identity: `${chat?.environmentId ?? ""}:${chat?.threadKey?.threadId ?? chat?.threadKey ?? ""}:${pet.id}` };
    scene.current.clock.setStill(options.quiet);
    scene.current.clock.redraw();
  });
  return h(host.React.Fragment, null,
    h("div", { ref: element, className: "smooth-pets-overlay", tabIndex: 0,
      "aria-label": `${pet.name}. Use the arrow keys to move and save its home. Press Enter to get its attention.`, "data-pet-action": action,
      onKeyDown(event) {
        if (event.key !== "Enter") return;
        event.preventDefault();
        event.stopPropagation();
        scene.current.placement.refresh();
        scene.current.clock.redraw();
      } },
      h(Actor, { id: "main" }),
      action !== "idle" && h("span", { className: "smooth-pets-tag" }, { work: "Working", wait: "Waiting", error: "Error" }[action]),
      saveError && h("span", { role: "status", className: "smooth-pets-save-error" }, "Pet home couldn’t be saved."),
    ),
    h("div", { ref: layers, className: "smooth-pets-layer" },
      ...actors.map((actor) => h(Actor, { key: actor.id, id: actor.id, extra: true, label: actor.label })),
      h("span", { className: "smooth-pets-overflow", "data-pet-overflow": "", title: overflowWaiting ? "A subagent needs attention" : "More subagents", "data-waiting": overflowWaiting }),
    ),
  );
}

function WindowPets({ chat }) {
  const stored = host.storage.use("preferences", PREFS);
  const options = preferencesOf(stored);
  const imported = libraryOf(host.storage.use("library", EMPTY));
  const assignments = host.storage.use("assignments", ASSIGNMENTS) ?? ASSIGNMENTS;
  const pets = [...COMPANIONS, ...imported];
  const pet = resolvePet(pets, assignments, chat?.providerInstanceId ?? chat?.driver ?? "default");
  // Keep the first companion's original home key when upgrading a profile.
  const homeKey = pet.id === "ember" ? "home" : `home:${pet.id}`;
  const home = host.storage.use(homeKey, DEFAULT_HOME);
  const { visible, overflow, waiting } = activeSubagents(chat?.subagents);
  const actors = visible.map((child) => ({
    id: `child:${chat?.environmentId ?? ""}:${chat?.threadKey?.threadId ?? chat?.threadKey ?? ""}:${child.id}`,
    pet: resolvePet(pets, assignments, child.providerInstanceId ?? child.driver ?? "default"),
    action: child.status === "waiting" ? "wait" : "work",
    label: child.status === "waiting" ? "Waiting" : child.status === "pending" ? "Queued" : "Working",
  }));
  if (options.companion && actors.length === 0) {
    actors.push({ id: "companion", pet: pet.id === "brook" ? COMPANIONS[0] : COMPANIONS[1], action: "idle" });
  }
  return options.hidden ? null : h(PetScene, { chat, options, pet, home, actors, overflow, overflowWaiting: waiting, homeKey, scale: options.scale });
}

function ChatPets(chat) {
  return chat.embedded ? null : h(WindowPets, { chat });
}

function PlacementSettings() {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [agent, setAgent] = useState("default");
  const preferences = host.storage.use("preferences", PREFS);
  const library = libraryOf(host.storage.use("library", EMPTY));
  const assignments = host.storage.use("assignments", ASSIGNMENTS) ?? ASSIGNMENTS;
  const providers = host.chat?.last()?.providers ?? EMPTY;
  const checked = preferencesOf(preferences);
  const save = (key, value) => {
    setMessage("");
    return host.storage.set(key, value).catch(() => setMessage("Couldn’t save pet settings."));
  };
  const change = (key, value) => save("preferences", { ...preferencesOf(host.storage.get("preferences", PREFS)), [key]: value });
  const pet = resolvePet([...COMPANIONS, ...library], assignments, agent);
  return h("div", { className: "smooth-pets-settings" },
    h("p", null, "Drag the pet to set its home, or focus it with Tab and use the arrow keys."),
    ...[["hidden", "Hide pets"], ["pinned", "Pin the main pet"], ["quiet", "Quiet mode"], ["companion", "Show a playmate when no subagents are active"]].map(([key, label]) =>
      h("label", { key }, h("input", { type: "checkbox", checked: checked[key], onChange: (e) => change(key, e.target.checked) }), label)),
    ...[["radius", "Roaming radius (pixels)", 40, 220, 10], ["sleepAfter", "Sleep after (seconds)", 15, 180, 5], ["scale", "Size", 0.65, 1, 0.05]].map(([key, label, min, max, step]) =>
      h("label", { key }, label, h("input", { type: "range", min, max, step, value: checked[key], onChange: (e) => change(key, Number(e.target.value)) }), h("output", null, checked[key]))),
    h("label", null, "Agent", h("select", { value: agent, onChange: (e) => setAgent(e.target.value) },
      h("option", { value: "default" }, "Default"), ...providers.map((provider) => h("option", { key: provider.instanceId, value: provider.instanceId }, provider.displayName ?? provider.name ?? provider.driver ?? provider.instanceId)))),
    h("label", null, "Pet", h("select", { value: assignments[agent] ?? "ember", onChange: (e) => save("assignments", { ...host.storage.get("assignments", ASSIGNMENTS), [agent]: e.target.value }) },
      ...[...COMPANIONS, ...library].map((item) => h("option", { key: item.id, value: item.id }, item.name)))),
    h("button", { type: "button", onClick: () => save(pet.id === "ember" ? "home" : `home:${pet.id}`, DEFAULT_HOME) }, "Reset pet home"),
    h("label", null, "Import legacy sprite sheet", h("input", {
      type: "file", accept: "image/png,image/webp", disabled: busy || library.length >= 4,
      async onChange(event) {
        const { currentTarget: control } = event;
        const file = control.files[0];
        if (!file) return;
        control.value = "";
        setBusy(true);
        setMessage("");
        try {
          const sheet = await importSheet(file, control.ownerDocument);
          const latest = libraryOf(host.storage.get("library", EMPTY));
          if (latest.length >= 4) throw new Error("The local library already has four imports.");
          await host.storage.set("library", [...latest, sheet]);
          setMessage(`Imported ${sheet.name}.`);
        } catch (error) {
          setMessage(error.message || "Couldn’t import the sprite sheet.");
        } finally {
          setBusy(false);
        }
      },
    })),
    pet.data && h("button", { type: "button", onClick: () => save("library", libraryOf(host.storage.get("library", EMPTY)).filter((item) => item.id !== pet.id)) }, "Remove imported pet"),
    message && h("p", { role: "status" }, message),
  );
}

const hasWindowSlot = host.supportsSlot?.("window.overlay");
host.register(hasWindowSlot ? "window.overlay" : "chat.overlay", hasWindowSlot ? WindowPets : ChatPets);
host.settings(PlacementSettings);
