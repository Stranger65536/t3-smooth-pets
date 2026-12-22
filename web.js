"use strict";

const { useLayoutEffect, useRef, useState } = host.React;
const h = host.h;
const EMPTY = Object.freeze([]);
const PREFS = Object.freeze({ quiet: false, pinned: false, hidden: false, playmateEnabled: false, buddyPet: "", visibleSubagents: 0, scale: 1, ...AMBIENT });
const ASSIGNMENTS = Object.freeze({});
const MAIN_HOME_KEY = "main-home";

function preferencesOf(value) {
  const range = (key, min, max) => Number.isFinite(value?.[key])
    ? Math.min(max, Math.max(min, value[key])) : PREFS[key];
  return {
    quiet: value?.quiet === true,
    pinned: value?.pinned === true,
    hidden: value?.hidden === true,
    playmateEnabled: value?.playmateEnabled === true,
    buddyPet: typeof value?.buddyPet === "string" ? value.buddyPet : "",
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
    { id: "switch", label: "Switch pet", icon: "refresh-cw", detail: pets.find((pet) => pet.id === current)?.name },
    { id: "greet", label: "Say hi", icon: "message-square" },
    { id: "quiet", label: "Quiet mode", checked: quiet },
    { id: "settings", label: "Desk pet settings…", icon: "settings", separatorBefore: true },
    { id: "hide", label: "Hide desk pet", icon: "pin-off" },
  ];
}

function previewPose(time) {
  const phase = time % 5600;
  if (phase < 850) return "idle";
  if (phase < 1750) return "walk";
  if (phase < 2600) return "work";
  if (phase < 3500) return "greet";
  if (phase < 4350) return "hop";
  return "sleep";
}

function MascotPicker({ picker, pets, preview, choose, cancel }) {
  const list = useRef(null);
  const pointer = useRef(null);
  useLayoutEffect(() => {
    const node = list.current;
    const document = node.ownerDocument;
    const view = document.defaultView;
    const bounds = node.getBoundingClientRect();
    node.style.left = `${Math.max(4, Math.min(picker.x, view.innerWidth - bounds.width - 4))}px`;
    node.style.top = `${Math.max(4, Math.min(picker.y, view.innerHeight - bounds.height - 4))}px`;
    const trigger = document.activeElement;
    const current = [...node.querySelectorAll("[data-preview-id]")].find((item) => item.dataset.previewId === picker.current);
    (current ?? node.firstElementChild)?.focus({ preventScroll: true });
    current?.scrollIntoView({ block: "nearest" });
    const outside = (event) => { if (!node.contains(event.target)) cancel(); };
    document.addEventListener("pointerdown", outside, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      if (node.contains(document.activeElement)) trigger?.focus({ preventScroll: true });
    };
  }, [picker]);
  function keyDown(event) {
    if (event.key === "Escape" || event.key === "Tab") {
      if (event.key === "Escape") event.preventDefault();
      cancel();
      return;
    }
    const buttons = [...list.current.querySelectorAll("[data-preview-id]")];
    const index = buttons.indexOf(event.target);
    const page = Math.max(1, Math.floor(list.current.clientHeight / (buttons[0]?.offsetHeight || 30)) - 1);
    const at = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 :
      event.key === "ArrowUp" ? Math.max(0, index - 1) : event.key === "ArrowDown" ? Math.min(buttons.length - 1, index + 1) :
      event.key === "PageUp" ? Math.max(0, index - page) : event.key === "PageDown" ? Math.min(buttons.length - 1, index + page) : null;
    if (at === null) return;
    event.preventDefault();
    buttons[at]?.focus();
  }
  function scrollPreview() {
    if (!pointer.current) return;
    const node = list.current.ownerDocument.elementFromPoint(...pointer.current)?.closest("[data-preview-id]");
    if (node && list.current.contains(node)) preview(node.dataset.previewId);
  }
  return h("div", { ref: list, className: "smooth-pets-picker", role: "menu", "aria-label": "Preview and switch pet",
    onKeyDown: keyDown, onPointerMove: (event) => { pointer.current = [event.clientX, event.clientY]; },
    onWheel: (event) => { pointer.current = [event.clientX, event.clientY]; },
    onPointerLeave: () => { pointer.current = null; }, onScroll: scrollPreview },
    pets.map((pet) => h("button", { type: "button", key: pet.id, role: "menuitemradio",
      "aria-checked": pet.id === picker.current, "data-preview-id": pet.id,
      onPointerEnter: () => preview(pet.id), onFocus: () => preview(pet.id), onClick: () => choose(pet.id),
    }, pet.name)),
  );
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

function PetScene({ chat, options, pet, pets, home, actors, overflow, overflowWaiting, scale, changePet }) {
  const saved = useRef(home);
  const element = useRef(null);
  const layers = useRef(null);
  const scene = useRef(null);
  const input = useRef(null);
  const greeting = useRef(null);
  const menu = useRef(null);
  const [picker, setPicker] = useState(null);
  const [temporary, setTemporary] = useState(null);
  const [saveError, setSaveError] = useState(false);
  const action = actionForChat(chat);

  useLayoutEffect(() => {
    saved.current = home;
    scene.current?.placement.refresh();
  }, [home]);
  useLayoutEffect(() => {
    let active = true;
    const root = element.current;
    const placement = bindPlacement(root, () => saved.current, (point) => {
      saved.current = point;
      setSaveError(false);
      host.storage.set(MAIN_HOME_KEY, point).catch(() => { if (active && saved.current === point) setSaveError(true); });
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
            next.set(id, { node, canvas, def, player: def.data || def.path ? spritePlayer(canvas, def, rig, () => scene.current?.clock.redraw()) : rig, arrival: time });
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
      const result = behave(time, frozen, { status: current.action, identity: current.identity, options: { ...current.options, home: current.home, scale: current.scale }, partner: buddy, seats, menuOpen: Boolean(menu.current) });
      function render(actor, pose, face) {
        if (!actor) return;
        const waving = !menu.current && greeting.current?.id === actor.node.dataset.petActor;
        if (waving) pose = "greet";
        const previewing = current.previewActor === actor.node.dataset.petActor;
        if (previewing) pose = previewPose(time - actor.arrival);
        actor.player.set(pose, time);
        actor.player.frame(time, still || (frozen && !waving && !previewing));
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
        const pose = actor.id === "companion" ? result.buddy : !menu.current && !frozen && time - view.arrival < 550 && actor.action === "work" ? "greet" : actor.action;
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
      menu.current = null;
      clock.dispose();
      placement.dispose();
      scene.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    const preview = temporary && pets.find((item) => item.id === temporary);
    const previewActor = preview ? picker?.id : null;
    input.current = {
      pet: previewActor === "main" ? preview : pet,
      actors: previewActor && previewActor !== "main" ? actors.map((actor) => actor.id === previewActor ? { ...actor, pet: preview } : actor) : actors,
      home, options, action, scale, overflow, previewActor,
      identity: `${chat?.environmentId ?? ""}:${chat?.threadKey?.threadId ?? chat?.threadKey ?? ""}` };
    scene.current.clock.setStill(options.quiet && !greeting.current && !picker);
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
    if (!targetPet || menu.current) return;
    const runtime = scene.current;
    if (!runtime) return;
    menu.current = runtime;
    runtime.clock.redraw();
    const rect = event.currentTarget.getBoundingClientRect();
    const point = {
      x: event.clientX || rect.left + rect.width / 2,
      y: event.clientY || rect.top + rect.height / 2,
    };
    const choice = await host.contextMenu(petMenu(pets, targetPet.id, options.quiet), point).catch(() => null);
    if (scene.current !== runtime) return;
    if (choice === "switch") {
      setPicker({ ...point, id, current: targetPet.id });
      return;
    }
    menu.current = null;
    runtime.clock.redraw();
    if (choice === "settings") host.openSettings();
    else if (choice === "greet") greet(id);
    else if (choice === "quiet") {
      const current = preferencesOf(host.storage.get("preferences", PREFS));
      host.storage.set("preferences", { ...current, quiet: !current.quiet }).catch(() => {});
    } else if (choice === "hide" || choice?.startsWith("pet:")) {
      changePet(id, choice === "hide" ? "none" : choice.slice(4));
    }
  }
  function dismissPicker() {
    menu.current = null;
    setTemporary(null);
    setPicker(null);
  }
  return h(host.React.Fragment, null,
    h("div", { ref: element, className: "smooth-pets-overlay", tabIndex: 0,
      "aria-label": `${pet.name}. Use the arrow keys to move and save its home.`, "data-pet-action": action,
      onKeyDown(event) {
        if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
          openMenu(event, "main");
        }
      } },
      h(Actor, { id: "main", openMenu }),
      action !== "idle" && h("span", { className: "smooth-pets-tag" }, { work: "Working", wait: "Waiting", error: "Error" }[action]),
      saveError && h("span", { role: "status", className: "smooth-pets-save-error" }, "Pet home couldn’t be saved."),
    ),
    h("div", { ref: layers, className: "smooth-pets-layer" },
      ...actors.map((actor) => h(Actor, { key: actor.id, id: actor.id, extra: true, label: actor.label, openMenu })),
      h("span", { className: "smooth-pets-overflow", "data-pet-overflow": "", title: overflowWaiting ? "A subagent needs attention" : "More subagents", "data-waiting": overflowWaiting }),
    ),
    picker && h(MascotPicker, { picker, pets, preview: setTemporary, cancel: dismissPicker, choose: (id) => {
      changePet(picker.id, id);
      dismissPicker();
    } }),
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
  // Start with the currently visible mascot's legacy home, then keep a single
  // saved home for the main actor regardless of its appearance.
  const initialHome = useRef(null);
  if (!initialHome.current && pet) {
    initialHome.current = host.storage.get(`home:${pet.id}`, host.storage.get("home", DEFAULT_HOME));
  }
  const home = host.storage.use(MAIN_HOME_KEY, initialHome.current ?? DEFAULT_HOME);
  useLayoutEffect(() => {
    if (initialHome.current && host.storage.get(MAIN_HOME_KEY) == null) {
      host.storage.set(MAIN_HOME_KEY, initialHome.current).catch(() => {});
    }
  }, [home]);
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
    const buddy = pets.find((candidate) => candidate.id === options.buddyPet) ??
      pets.find((candidate) => candidate.id === (pet.id === "desk-codex" ? "desk-clawd" : "desk-codex"));
    actors.push({ id: "companion", pet: buddy, action: "idle" });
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
    } else if (id === "companion") {
      const current = preferencesOf(host.storage.get("preferences", PREFS));
      const nextPrefs = next === "none" ? { ...current, playmateEnabled: false } : { ...current, buddyPet: next };
      host.storage.set("preferences", nextPrefs).catch(() => {});
    } else {
      setOverrides((previous) => Object.fromEntries([...Object.entries(previous).filter(([actorId]) => actors.some((actor) => actor.id === actorId)), [id, next]]));
    }
  }
  return h(host.React.Fragment, null,
    h("span", { "data-smooth-pets-owner": "", hidden: true }),
    options.hidden || !pet ? null : h(PetScene, { chat, options, pet, pets, home, actors: shown, overflow,
      overflowWaiting: waiting, scale: options.scale, changePet }),
  );
}

function ChatPets(chat) {
  return chat.embedded ? null : h(WindowPets, { chat });
}

const PROVIDER_LABELS = {
  codex: "Codex", claude: "Claude", agy: "Antigravity (Gemini)", cursor: "Cursor",
  opencode: "OpenCode", fx: "fx", kiro: "Kiro", muse: "Muse Code", pi: "Pi",
};

function LiveLibrary({ pets, remove, ui }) {
  const library = useRef(null);
  const signature = pets.map((pet) => pet.id).join("|");
  useLayoutEffect(() => {
    const node = library.current;
    const players = new Map();
    const clock = connectPetClock(node.ownerDocument, (time, still) => {
      for (const { player, start } of players.values()) {
        player.set(still ? "idle" : previewPose(time - start), time);
        player.frame(time, still);
      }
    });
    const observer = new node.ownerDocument.defaultView.IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) {
          players.delete(target);
        } else if (!players.has(target)) {
          const pet = pets.find((item) => item.id === target.dataset.libraryPet);
          if (!pet) continue;
          const rig = createPetPlayer(target, "rig", pet.color);
          const player = pet.path || pet.data ? spritePlayer(target, pet, rig, () => {
            if (players.get(target)?.player === player) clock.redraw();
          }) : rig;
          players.set(target, { player, start: clock.time });
        }
      }
      clock.setStill(players.size === 0);
      clock.redraw();
    });
    clock.setStill(true);
    for (const canvas of node.querySelectorAll("[data-library-pet]")) observer.observe(canvas);
    return () => { observer.disconnect(); players.clear(); clock.dispose(); };
  }, [signature]);
  return h("div", { ref: library, className: "smooth-pets-library" }, pets.map((pet) =>
    h("article", { key: pet.id, className: "smooth-pets-library-card" },
      h("span", { className: "smooth-pets-library-badge" }, pet.data ? "Custom" : pet.id.startsWith("desk-") ? "Desk Pets" : pet.path ? "Mascot pack" : "Built-in"),
      h("span", { className: "smooth-pets-preview", "aria-hidden": true },
        h("canvas", { "data-library-pet": pet.id, width: PET_WIDTH, height: PET_HEIGHT })),
      h("strong", null, pet.name),
      pet.data && h(ui.Button, { size: "xs", variant: "ghost", onClick: () => remove(pet.id) }, "Remove"),
    )));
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
      h(LiveLibrary, { ui, pets, remove: (id) => save("library", libraryOf(host.storage.get("library", EMPTY)).filter((item) => item.id !== id)) })),
    h(ui.Section, { title: "Behavior and placement" },
      ...[["hidden", "Hide pets"], ["pinned", "Pin the main pet"], ["quiet", "Quiet mode"], ["playmateEnabled", "Show an idle playmate"]].map(([key, label]) =>
        row(key, label, h(ui.Switch, { checked: checked[key], "aria-label": label, onCheckedChange: (value) => change(key, value) }))),
      row("buddyPet", "Buddy mascot",
        selection("Buddy mascot", pets.some((pet) => pet.id === checked.buddyPet) ? checked.buddyPet : "auto",
          [["auto", "Automatic"], ...pets.map((pet) => [pet.id, pet.name])],
          (value) => { if (value != null) change("buddyPet", value === "auto" ? "" : value); }),
        "Used when the idle playmate is enabled."),
      ...[["radius", "Roaming radius (pixels)", 40, 220, 10], ["sleepAfter", "Sleep after (seconds)", 15, 180, 5], ["scale", "Size", 0.65, 1, 0.05]].map(([key, label, min, max, step]) =>
        row(key, label, h("label", { className: "smooth-pets-slider" },
          h("input", { "aria-label": label, type: "range", min, max, step, value: checked[key], onChange: (e) => change(key, Number(e.target.value)) }),
          h("output", null, checked[key])))),
      row("home", "Pet home", h(ui.Button, { size: "xs", variant: "outline",
        onClick: () => save(MAIN_HOME_KEY, DEFAULT_HOME) }, "Reset pet home"),
        "Drag the pet or focus it with Tab and use the arrow keys to set its home."),
    ),
  );
}

const hasWindowSlot = host.supportsSlot?.("window.overlay");
host.register(hasWindowSlot ? "window.overlay" : "chat.overlay", hasWindowSlot ? WindowPets : ChatPets);
host.settings(PlacementSettings);

