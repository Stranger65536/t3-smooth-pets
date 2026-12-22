"use strict";

const { useLayoutEffect, useRef, useState } = host.React;
const h = host.h;
const EMPTY = Object.freeze([]);
const PREFS = Object.freeze({ quiet: false, pinned: false, hidden: false, playmateEnabled: false, visibleSubagents: 0, scale: 1, ...AMBIENT });
const ASSIGNMENTS = Object.freeze({});

function preferencesOf(value) {
  const range = (key, min, max) => Number.isFinite(value?.[key])
    ? Math.min(max, Math.max(min, value[key])) : PREFS[key];
  return {
    quiet: value?.quiet === true,
    pinned: value?.pinned === true,
    hidden: value?.hidden === true,
    playmateEnabled: value?.playmateEnabled === true,
    visibleSubagents: Math.round(range("visibleSubagents", 0, 10)),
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
  const offsets = [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,-1],[-1,1],[1,1],[-2,0],[2,0],[-2,-1],[2,-1]];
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

function petMenu(pets, current, quiet) {
  return [
    { id: "switch", label: "Switch pet", icon: "refresh-cw",
      children: pets.map((pet) => ({ id: `pet:${pet.id}`, label: pet.name, checked: pet.id === current })) },
    { id: "greet", label: "Say hi", icon: "message-square" },
    { id: "quiet", label: "Quiet mode", checked: quiet },
    { id: "settings", label: "Desk pet settings…", icon: "settings", separatorBefore: true },
    { id: "hide", label: "Hide desk pet", icon: "pin-off" },
  ];
}

function Actor({ id, extra, label, openMenu }) {
  return h("div", { "data-pet-actor": id, className: extra ? "smooth-pets-actor" : undefined },
    h("canvas", { width: PET_WIDTH, height: PET_HEIGHT, "aria-hidden": true }),
    h("span", { className: "smooth-pets-hit", "data-pet-hit": id, tabIndex: extra ? 0 : undefined,
      "aria-label": extra ? `${label ?? "Companion"} pet menu` : undefined,
      onContextMenu: (event) => openMenu(event, id),
      onKeyDown: (event) => {
        if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) openMenu(event, id);
      } }),
    extra && h("span", { className: "smooth-pets-tag" }, label),
  );
}

function PetScene({ chat, options, pet, pets, home, actors, overflow, overflowWaiting, homeKey, scale, changePet }) {
  const saved = useRef(home);
  const element = useRef(null);
  const layers = useRef(null);
  const scene = useRef(null);
  const input = useRef(null);
  const greeting = useRef(null);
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
            next.set(id, { node, canvas, def, player: def.data || def.path ? spritePlayer(canvas, def, rig) : rig, arrival: time });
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
        const waving = greeting.current?.id === actor.node.dataset.petActor;
        if (waving) pose = "greet";
        actor.player.set(pose, time);
        actor.player.frame(time, still || (frozen && !waving));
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
      if (greeting.current) clearTimeout(greeting.current.timer);
      greeting.current = null;
      clock.dispose();
      placement.dispose();
      scene.current = null;
    };
  }, [homeKey]);

  useLayoutEffect(() => {
    input.current = { pet, actors, home, options, action, scale, overflow,
      identity: `${chat?.environmentId ?? ""}:${chat?.threadKey?.threadId ?? chat?.threadKey ?? ""}:${pet.id}` };
    scene.current.clock.setStill(options.quiet && !greeting.current);
    scene.current.clock.redraw();
  });

  function greet(id) {
    if (greeting.current) clearTimeout(greeting.current.timer);
    const runtime = scene.current;
    greeting.current = { id, timer: setTimeout(() => {
      greeting.current = null;
      runtime.clock.setStill(input.current.options.quiet);
      runtime.clock.redraw();
    }, 700) };
    runtime.clock.setStill(false);
    runtime.clock.redraw();
  }

  async function openMenu(event, id) {
    event.preventDefault();
    event.stopPropagation();
    const targetPet = id === "main" ? pet : actors.find((actor) => actor.id === id)?.pet;
    if (!targetPet) return;
    const runtime = scene.current;
    const rect = event.currentTarget.getBoundingClientRect();
    const choice = await host.contextMenu(petMenu(pets, targetPet.id, options.quiet), {
      x: event.clientX || rect.left + rect.width / 2,
      y: event.clientY || rect.top + rect.height / 2,
    }).catch(() => null);
    if (scene.current !== runtime) return;
    if (choice === "settings") host.openSettings();
    else if (choice === "greet") greet(id);
    else if (choice === "quiet") {
      const current = preferencesOf(host.storage.get("preferences", PREFS));
      host.storage.set("preferences", { ...current, quiet: !current.quiet }).catch(() => {});
    } else if (choice === "hide" || choice?.startsWith("pet:")) {
      changePet(id, choice === "hide" ? "none" : choice.slice(4));
    }
  }
  return h(host.React.Fragment, null,
    h("div", { ref: element, className: "smooth-pets-overlay", tabIndex: 0,
      "aria-label": `${pet.name}. Use the arrow keys to move and save its home. Press Enter to get its attention.`, "data-pet-action": action,
      onKeyDown(event) {
        if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
          openMenu(event, "main");
          return;
        }
        if (event.key !== "Enter") return;
        event.preventDefault();
        event.stopPropagation();
        greet("main");
      } },
      h(Actor, { id: "main", openMenu }),
      action !== "idle" && h("span", { className: "smooth-pets-tag" }, { work: "Working", wait: "Waiting", error: "Error" }[action]),
      saveError && h("span", { role: "status", className: "smooth-pets-save-error" }, "Pet home couldn’t be saved."),
    ),
    h("div", { ref: layers, className: "smooth-pets-layer" },
      ...actors.map((actor) => h(Actor, { key: actor.id, id: actor.id, extra: true, label: actor.label, openMenu })),
      h("span", { className: "smooth-pets-overflow", "data-pet-overflow": "", title: overflowWaiting ? "A subagent needs attention" : "More subagents", "data-waiting": overflowWaiting }),
    ),
  );
}

function WindowPets({ chat }) {
  const stored = host.storage.use("preferences", PREFS);
  const options = preferencesOf(stored);
  const imported = libraryOf(host.storage.use("library", EMPTY));
  const assignments = host.storage.use("assignments", ASSIGNMENTS) ?? ASSIGNMENTS;
  const [overrides, setOverrides] = useState({});
  const pets = [...MASCOT_CATALOG, ...COMPANIONS, ...imported];
  const key = chat?.providerInstanceId ?? chat?.driver ?? "default";
  const pet = resolvePet(pets, assignments, key, chat?.driver, chat?.model);
  // Keep the first companion's original home key when upgrading a profile.
  const inheritedHome = host.storage.use("home", DEFAULT_HOME);
  const homeKey = pet?.id === "ember" ? "home" : `home:${pet?.id ?? "hidden"}`;
  const home = host.storage.use(homeKey, inheritedHome);
  const eligible = (chat?.subagents ?? []).map((child) => ({
    ...child, pet: resolvePet(pets, assignments, child.providerInstanceId ?? child.driver ?? "default", child.driver, child.model),
  })).filter((child) => child.pet);
  const { visible, overflow, waiting } = activeSubagents(eligible, options.visibleSubagents);
  const actors = visible.map((child) => ({
    id: `child:${chat?.environmentId ?? ""}:${chat?.threadKey?.threadId ?? chat?.threadKey ?? ""}:${child.id}`,
    pet: child.pet,
    action: child.status === "waiting" ? "wait" : "work",
    label: child.status === "waiting" ? "Waiting" : child.status === "pending" ? "Queued" : "Working",
  }));
  if (options.playmateEnabled && actors.length === 0 && overflow === 0 && pet) {
    actors.push({ id: "companion", pet: pets.find((candidate) => candidate.id === (pet.id === "desk-codex" ? "desk-clawd" : "desk-codex")), action: "idle" });
  }
  const shown = actors.filter((actor) => overrides[actor.id] !== "none").map((actor) => ({
    ...actor, pet: pets.find((item) => item.id === overrides[actor.id]) ?? actor.pet,
  }));
  function changePet(id, next) {
    if (id === "main") {
      if (next === "none") {
        const current = preferencesOf(host.storage.get("preferences", PREFS));
        host.storage.set("preferences", { ...current, hidden: true }).catch(() => {});
      } else {
        host.storage.set("assignments", { ...host.storage.get("assignments", ASSIGNMENTS), [key]: next }).catch(() => {});
      }
    } else {
      setOverrides((previous) => Object.fromEntries([...Object.entries(previous).filter(([actorId]) => actors.some((actor) => actor.id === actorId)), [id, next]]));
    }
  }
  return h(host.React.Fragment, null,
    h("span", { "data-smooth-pets-owner": "", hidden: true }),
    options.hidden || !pet ? null : h(PetScene, { chat, options, pet, pets, home, actors: shown, overflow,
      overflowWaiting: waiting, homeKey, scale: options.scale, changePet }),
  );
}

function ChatPets(chat) {
  return chat.embedded ? null : h(WindowPets, { chat });
}

const PROVIDER_LABELS = {
  codex: "Codex", claude: "Claude", agy: "Antigravity (Gemini)", cursor: "Cursor",
  opencode: "OpenCode", fx: "fx", kiro: "Kiro", muse: "Muse Code", pi: "Pi",
};

function previewFor(pet) {
  const src = pet.path ? host.files.url(pet.path) : pet.data;
  if (!src) return null;
  const columns = pet.legacy || pet.data ? 8 : pet.columns ?? 1;
  const rows = pet.legacy || pet.data ? 11 : Math.ceil((pet.durations?.length ?? 1) / columns);
  return h("span", { className: "smooth-pets-preview", "aria-hidden": true,
    style: { backgroundImage: `url("${src}")`, backgroundSize: `${columns * 100}% ${rows * 100}%` } });
}

function RigPreview({ pet }) {
  const canvas = useRef(null);
  useLayoutEffect(() => createPetPlayer(canvas.current, "rig", pet.color).frame(0, true), [pet.color]);
  return h("span", { className: "smooth-pets-preview", "aria-hidden": true }, h("canvas", { ref: canvas }));
}

function PlacementSettings({ ui }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef(null);
  const preferences = host.storage.use("preferences", PREFS);
  const library = libraryOf(host.storage.use("library", EMPTY));
  const assignments = host.storage.use("assignments", ASSIGNMENTS) ?? ASSIGNMENTS;
  const chat = host.chat?.last();
  const providers = new Map(Object.entries(PROVIDER_LABELS));
  for (const provider of chat?.providers ?? EMPTY) {
    if (provider.instanceId) providers.set(provider.instanceId, provider.displayName ?? provider.name ?? PROVIDER_LABELS[provider.driver] ?? provider.instanceId);
  }
  providers.set("default", "Other agents");
  const checked = preferencesOf(preferences);
  const save = (key, value) => {
    setMessage("");
    return host.storage.set(key, value).catch(() => setMessage("Couldn’t save pet settings."));
  };
  const change = (key, value) => save("preferences", { ...preferencesOf(host.storage.get("preferences", PREFS)), [key]: value });
  const pets = [...MASCOT_CATALOG, ...COMPANIONS, ...library];
  const selection = (label, value, values, onValueChange) => h(ui.Select, { value, onValueChange },
    h(ui.SelectTrigger, { size: "sm", className: "w-full sm:w-52", "aria-label": label },
      h(ui.SelectValue, null, values.find(([key]) => key === value)?.[1] ?? label)),
    h(ui.SelectPopup, { align: "end", alignItemWithTrigger: false },
      values.map(([key, name]) => h(ui.SelectItem, { key, value: key }, name))),
  );
  const row = (key, title, control, description) => h(ui.Row, { key, title, control, description });
  const resetPet = resolvePet(pets, assignments, chat?.providerInstanceId ?? chat?.driver ?? "default", chat?.driver, chat?.model);
  return h("div", { className: "smooth-pets-settings" },
    h(ui.Section, { title: "Pet for each agent" }, [...providers].map(([key, label]) => {
      const options = [["auto", key === "default" ? "Dafeiyu (default)" : "By model name / fallback"],
        ...pets.map((pet) => [pet.id, pet.name]), ["none", "Hide pet"]];
      const value = options.some(([id]) => id === assignments[key]) ? assignments[key] : "auto";
      return row(key, label, selection(label, value, options, (next) => {
        if (next) save("assignments", { ...host.storage.get("assignments", ASSIGNMENTS), [key]: next });
      }), key === "default" ? "Default pet for agents without a matching mascot or assignment." : undefined);
    })),
    h(ui.Section, { title: "Subagents" }, row("visibleSubagents", "Show at most",
      selection("Show at most", String(checked.visibleSubagents), Array.from({ length: 11 }, (_, i) => [String(i), String(i)]),
        (value) => { if (value != null) change("visibleSubagents", Number(value)); }),
      "Choose 0 for one main pet. Extra subagents are counted in +N.")),
    h(ui.Section, { title: "Pet library", headerAction: h(ui.Button, {
      size: "xs", variant: "outline", disabled: busy || library.length >= 4, onClick: () => input.current.click(),
    }, busy ? "Importing…" : "Add desk pet") },
      h("input", { ref: input, hidden: true, type: "file", accept: "image/png,image/webp",
        async onChange(event) {
          const control = event.currentTarget;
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
      }),
      message && h("p", { role: "status", className: "smooth-pets-settings-message" }, message),
      h("div", { className: "smooth-pets-library" }, pets.map((pet) =>
        h("article", { key: pet.id, className: "smooth-pets-library-card" },
          h("span", { className: "smooth-pets-library-badge" }, pet.data ? "Custom" : pet.id.startsWith("desk-") ? "Desk Pets" : pet.path ? "Mascot pack" : "Built-in"),
          previewFor(pet) ?? h(RigPreview, { pet }),
          h("strong", null, pet.name),
          pet.data && h(ui.Button, { size: "xs", variant: "ghost", onClick: () =>
            save("library", libraryOf(host.storage.get("library", EMPTY)).filter((item) => item.id !== pet.id)) }, "Remove"),
        )))),
    h(ui.Section, { title: "Behavior and placement" },
      ...[["hidden", "Hide pets"], ["pinned", "Pin the main pet"], ["quiet", "Quiet mode"], ["playmateEnabled", "Show an idle playmate"]].map(([key, label]) =>
        row(key, label, h(ui.Switch, { checked: checked[key], "aria-label": label, onCheckedChange: (value) => change(key, value) }))),
      ...[["radius", "Roaming radius (pixels)", 40, 220, 10], ["sleepAfter", "Sleep after (seconds)", 15, 180, 5], ["scale", "Size", 0.65, 1, 0.05]].map(([key, label, min, max, step]) =>
        row(key, label, h("label", { className: "smooth-pets-slider" },
          h("input", { "aria-label": label, type: "range", min, max, step, value: checked[key], onChange: (e) => change(key, Number(e.target.value)) }),
          h("output", null, checked[key])))),
      row("home", "Pet home", h(ui.Button, { size: "xs", variant: "outline", disabled: !resetPet,
        onClick: () => save(resetPet.id === "ember" ? "home" : `home:${resetPet.id}`, DEFAULT_HOME) }, "Reset pet home"),
        "Drag the pet or focus it with Tab and use the arrow keys to set its home."),
    ),
  );
}

const hasWindowSlot = host.supportsSlot?.("window.overlay");
host.register(hasWindowSlot ? "window.overlay" : "chat.overlay", hasWindowSlot ? WindowPets : ChatPets);
host.settings(PlacementSettings);

