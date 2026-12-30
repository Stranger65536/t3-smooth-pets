"use strict";

const { useLayoutEffect, useRef, useState } = host.React;
const h = host.h;
const EMPTY = Object.freeze([]);
const PREFS = Object.freeze({ quiet: false, pinned: false, hidden: false, playmateEnabled: false, buddyPet: "", visibleSubagents: 5, scale: 1, subagentScale: 0.8, ...AMBIENT });
const ASSIGNMENTS = Object.freeze({});
const MAIN_HOME_KEY = "main-home";
const MAX_PET_SCALE = 10;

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
    scale: range("scale", 0.65, MAX_PET_SCALE),
    subagentScale: range("subagentScale", 0.4, MAX_PET_SCALE),
    radius: range("radius", 40, 220),
    sleepAfter: range("sleepAfter", 5, 180),
    roamEvery: range("roamEvery", 1, 90),
    socialEvery: range("socialEvery", 3, 120),
  };
}

function libraryOf(value) {
  return Array.isArray(value)
    ? value.slice(0, 4).filter((pet) => typeof pet?.id === "string" && pet.id.startsWith("sheet-") &&
      typeof pet.name === "string" && (typeof pet.data === "string" && pet.data.length <= LEGACY_LIMIT * 1.4 ||
        pet.manifest?.schemaVersion === 2 && pet.rig?.version === 2 &&
        typeof pet.rigData === "string" && pet.rigData.length <= LEGACY_LIMIT * 1.4 ||
        pet.stream?.key && PET_STREAM_KEY.test(pet.stream.key) && pet.stream.clips?.idle))
    : EMPTY;
}

function actionForChat(chat) {
  if (chat?.awaiting) return "wait";
  if (chat?.error) return "error";
  if (["preparing", "starting", "queued"].includes(chat?.runStatus)) return "present";
  if (chat?.working) return "work";
  return "idle";
}

const PET_STATUS_LABELS = { work: "Working", wait: "Waiting", error: "Agent error", present: "Starting" };

function updatePetStatus(node, previous, scope, action, cue) {
  const sameScope = previous?.scope === scope;
  const cueId = cue && (cue.key ?? `${cue.kind}:${cue.at}`);
  const newCue = cueId && (!sameScope || cueId !== previous.cueId);
  const canAnnounceCue = newCue && action !== "wait" && action !== "error";
  if (canAnnounceCue) {
    const text = cue.group > 1 ? "Subagent activity" : CEREMONIES[cue.kind].label;
    // Replace the text node so distinct events that share a label still speak.
    node.replaceChildren(text);
  } else if (!sameScope || action !== previous.action) {
    node.textContent = PET_STATUS_LABELS[action] ?? "";
  }
  return { scope, action, cueId: cueId || (sameScope ? previous.cueId : null) };
}

function castScope(chat) {
  const key = chat?.threadKey?.threadId ?? chat?.threadKey;
  return key ? `${chat?.threadKey?.environmentId ?? chat?.environmentId ?? ""}:${key}` : "";
}

function useCast(chat, quiet, limit, pets, assignments) {
  const scope = castScope(chat);
  const records = chat?.subagents ?? EMPTY;
  const [state, setState] = useState(null);
  const [run, setRun] = useState(null);
  const [, setClock] = useState(0);
  useLayoutEffect(() => {
    setRun((previous) => observeRun(previous, chat, scope, performance.now(), quiet));
  }, [scope, chat?.runStatus, chat?.working, chat?.awaiting, quiet]);
  useLayoutEffect(() => {
    setState((previous) => reconcileCast(previous, records, scope, performance.now(),
      chat?.threadKey?.threadId ?? chat?.threadKey, quiet));
  }, [records, scope, quiet]);
  useLayoutEffect(() => {
    if (!state || quiet) return;
    const time = performance.now();
    const timed = [...state.cast.values()].flatMap(({ event }) => event ? [event] : []);
    if (run?.event) timed.push(run.event);
    const timers = timed.filter(({ kind, at }) => at + CEREMONIES[kind].duration > time)
      .map(({ kind, at }) => setTimeout(() => setClock(performance.now()), at + CEREMONIES[kind].duration - time + 30));
    return () => timers.forEach(clearTimeout);
  }, [state, run, quiet]);
  if (!state || state.scope !== scope) return { visible: [], overflow: 0, waiting: false, cues: [] };
  const allowed = new Map([...state.cast].flatMap(([id, record]) => {
    const child = record.child;
    const pet = resolvePet(pets, assignments, child.providerInstanceId ?? child.driver ?? "default", child.driver, child.model);
    return pet ? [[id, { ...record, pet }]] : [];
  }));
  const cast = visibleCast(allowed, performance.now(), limit, quiet);
  const cues = [...allowed.values()].flatMap(({ event }) => event ? [event] : []);
  if (run?.scope === scope && run.event) cues.push(run.event);
  return { ...cast, cues };
}

function seatsNear(home, layout, actors, options) {
  const seats = [];
  const offsets = [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,-1],[-1,1],[1,1],[-2,0],[2,0],[-2,-1],[2,-1]];
  if (!home || !layout || layout.unavailable) return seats;
  const occupants = [{ ...home, body: layout.body }];
  for (const actor of actors) {
    const obstacles = [...layout.obstacles, ...occupants.map(({ x, y, body }) => ({
      left: x + body.left - 9, right: x + body.right + 9,
      top: y + body.top - 9, bottom: y + body.bottom + 9,
    }))];
    const seatLayout = actor.id === "companion"
      ? layoutAtScale(layout, layout.scale, actor.pet)
      : fitPetLayout({ ...layout, obstacles }, options.subagentScale, actor.pet);
    if (seatLayout.unavailable) break;
    const { scale } = seatLayout;
    const stride = Math.max(layout.scale, scale);
    const centerX = PET_WIDTH * (layout.scale - scale) / 2;
    const feetY = PET_GROUND * (layout.scale - scale);
    let placed;
    for (const [x, y] of offsets) {
      const goal = {
        x: home.x + centerX + x * Math.max(100 * stride, options.radius),
        y: home.y + feetY + y * 96 * stride,
      };
      const seat = safePoint(goal, seatLayout.bounds, obstacles, seatLayout.body);
      if (!seat) continue;
      placed = { ...seat, body: seatLayout.body, scale };
      break;
    }
    if (!placed) break;
    seats.push(placed);
    occupants.push(placed);
  }
  return seats;
}

function sortedPets(pets) {
  const names = new Intl.Collator(undefined, { sensitivity: "base" });
  return [...pets].sort((left, right) => names.compare(left.name, right.name));
}

function petMenu(pets, current, quiet) {
  return [
    { id: "switch", label: "Switch pet", icon: "refresh-cw", children: sortedPets(pets).map((pet) => ({
      id: `pet:${pet.id}`, label: pet.name, checked: pet.id === current,
    })) },
    { id: "greet", label: "Say hi", icon: "message-square" },
    { id: "quiet", label: "Quiet mode", checked: quiet },
    { id: "settings", label: "Desk pet settings…", icon: "settings", separatorBefore: true },
    { id: "hide", label: "Hide desk pet", icon: "pin-off" },
  ];
}

function previewPose(time) {
  const phase = time % 6900;
  const face = phase >= 1650 && phase < 6000 ? -1 : 1;
  const action = phase < 850 ? "idle" : phase < 1900 ? "walk" : phase < 2850 ? "work"
    : phase < 3800 ? "wait" : phase < 4770 ? "greet" : phase < 5610 ? "celebrate" : "sleep";
  return { action, face };
}

function menuPoint(rect, view, width = 192, height = 0) {
  const gap = 8;
  const right = view.innerWidth - rect.right;
  const left = rect.left;
  if (height && Math.max(right, left) < width + gap) {
    const below = view.innerHeight - rect.bottom;
    const y = below >= height + gap || below >= rect.top ? rect.bottom + gap : rect.top - height - gap;
    return {
      x: Math.max(4, Math.min(rect.left, view.innerWidth - width - 4)),
      y: Math.max(4, Math.min(y, view.innerHeight - height - 4)),
    };
  }
  const x = right >= width + gap || right >= left ? rect.right + gap : rect.left - width - gap;
  return {
    x: Math.max(4, Math.min(x, view.innerWidth - width - 4)),
    y: Math.max(4, Math.min(rect.top, view.innerHeight - height - 4)),
  };
}

function pickerColumn(root, pet, width, viewportWidth) {
  const gap = 4;
  const left = root.left - width;
  const right = root.right;
  const candidates = root.left < pet.left ? [left, right] : [right, left];
  return candidates.find((x) => x >= gap && x + width <= viewportWidth - gap &&
    (x + width + gap <= pet.left || x >= pet.right + gap));
}

function renderPreview(canvas, pet, redraw, size = 1) {
  const sprite = Boolean(pet.path || pet.data);
  // Streamed clips are video, so large pets can use a sharper canvas.
  const rig = createPetPlayer(canvas, "rig", pet.color, sprite ? undefined : makeActing(pet.id, motionProfile({ form: "animal" })), size, pet.stream ? 8 : 4);
  if (!sprite) canvas.dataset.petArt = pet.id;
  const base = sprite ? spritePlayer(canvas, pet, rig, redraw) : rig;
  if (pet.stream) return streamedPetPlayer(canvas, pet, base, redraw);
  return pet.rig && pet.rigData ? layeredPetPlayer(canvas, pet, base, redraw) : base;
}

function observePetMenu(document, rect, choices, preview, pets = EMPTY, sourceCanvas) {
  const view = document.defaultView;
  const selector = ".dropdown-glass[role=menu]";
  const itemSelector = '[role="menuitemradio"],[role="menuitemcheckbox"],[role="menuitem"]';
  const existing = new Set(document.querySelectorAll(selector));
  const events = new AbortController();
  let root;
  let panel;
  let pointer;
  let lastPointer;
  let dock;
  let dockName;
  let dockFrame;
  let thumbnails;
  const thumbnailPlayers = new Set();
  let search = "";
  let typedAt = 0;
  const byId = new Map(pets.map((pet) => [pet.id, pet]));

  function paintDock() {
    if (!dock?.isConnected) return;
    const canvas = dock.firstElementChild;
    canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
    canvas.getContext("2d").drawImage(sourceCanvas, 0, 0, canvas.width, canvas.height);
    dockFrame = view.requestAnimationFrame(paintDock);
  }

  function placePanel() {
    if (!panel?.isConnected) return;
    const bounds = panel.getBoundingClientRect();
    const rootBounds = root.getBoundingClientRect();
    const x = pickerColumn(rootBounds, sourceCanvas.getBoundingClientRect(), bounds.width, view.innerWidth);
    root.toggleAttribute("data-smooth-pets-picker-left", x !== undefined && x < rootBounds.left);
    if (x !== undefined) {
      panel.style.setProperty("--smooth-pets-picker-x", `${x}px`);
      dock?.remove();
      dock = null;
      dockName = null;
    } else {
      panel.style.removeProperty("--smooth-pets-picker-x");
      if (!dock && sourceCanvas) {
        dock = document.createElement("div");
        dock.className = "smooth-pets-picker-dock";
        dock.setAttribute("aria-hidden", "true");
        const canvas = document.createElement("canvas");
        canvas.width = PET_WIDTH;
        canvas.height = PET_HEIGHT;
        dockName = document.createElement("span");
        dockName.textContent = choices.find((choice) => choice.checked)?.label ?? "Preview";
        dock.append(canvas, dockName);
        panel.prepend(dock);
        paintDock();
      }
    }
  }

  function inspect() {
    const menus = [...document.querySelectorAll(selector)];
    if (!root?.isConnected) {
      root = menus.find((menu) =>
        !existing.has(menu) && menu.querySelector('[role="menuitem"][aria-haspopup]')?.textContent.trim() === "Switch pet");
      // Older hosts do not expose aria-haspopup on their submenu trigger.
      root ??= menus.find((menu) =>
        !existing.has(menu) && menu.firstElementChild?.textContent.trim().startsWith("Switch pet"));
      if (!root) return;
      root.dataset.smoothPetsMenu = "";
      const bounds = root.getBoundingClientRect();
      const point = menuPoint(rect, view, bounds.width, bounds.height);
      root.style.left = `${point.x}px`;
      root.style.top = `${point.y}px`;
    }
    if (!sourceCanvas || panel?.isConnected) return;
    const candidate = menus.find((menu) => menu !== root && !existing.has(menu));
    const rows = candidate && [...candidate.querySelectorAll(itemSelector)];
    if (!rows?.length || rows.length !== choices.length ||
        rows.some((row, index) => row.textContent.trim() !== choices[index].label)) return;
    panel = candidate;
    panel.dataset.smoothPetsPicker = "";
    panel.setAttribute("aria-description", "Type a pet name to jump to it.");
    dock = null;
    dockName = null;
    search = "";
    thumbnails?.disconnect();
    for (const player of thumbnailPlayers) player.dispose?.();
    thumbnailPlayers.clear();
    thumbnails = new view.IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        thumbnails.unobserve(target);
        const pet = byId.get(target.dataset.petThumbnail);
        const player = renderPreview(target, pet, () => player.frame(0, true, 1));
        if (player.dispose) thumbnailPlayers.add(player);
        player.frame(0, true, 1);
      }
    }, { root: panel });
    for (const [index, row] of rows.entries()) {
      const canvas = document.createElement("canvas");
      canvas.className = "smooth-pets-picker-thumbnail";
      canvas.dataset.petThumbnail = choices[index].id.slice(4);
      canvas.setAttribute("aria-hidden", "true");
      row.prepend(canvas);
      thumbnails.observe(canvas);
    }
    placePanel();
  }

  function reveal(node) {
    const item = node?.closest?.(itemSelector);
    const panel = item?.closest(selector);
    const index = root && panel && panel !== root && !existing.has(panel)
      ? [...panel.querySelectorAll(itemSelector)].indexOf(item) : -1;
    const choice = choices[index];
    const selected = choice && item.textContent.trim() === choice.label ? choice : null;
    if (dockName) dockName.textContent = selected?.label ?? choices.find((option) => option.checked)?.label ?? "Preview";
    preview(selected?.id.slice(4) ?? null);
  }

  const listener = { capture: true, signal: events.signal };
  document.addEventListener("pointermove", (event) => {
    // Chromium may retarget an unmoved pointer as the menu opens or scrolls.
    if (event.clientX === lastPointer?.[0] && event.clientY === lastPointer?.[1]) return;
    pointer = [event.clientX, event.clientY];
    lastPointer = pointer;
    reveal(event.target);
  }, listener);
  document.addEventListener("wheel", (event) => {
    if (panel?.contains(event.target)) pointer = [event.clientX, event.clientY];
  }, { ...listener, passive: true });
  document.addEventListener("scroll", () => {
    if (pointer) reveal(document.elementFromPoint(...pointer));
  }, listener);
  document.addEventListener("focusin", (event) => {
    const focused = event.target?.closest?.(itemSelector);
    const hovered = pointer && document.elementFromPoint(...pointer)?.closest?.(itemSelector);
    // Scrolling a newly focused row into view must not replay an old pointer.
    if (focused !== hovered) pointer = null;
    reveal(event.target);
  }, listener);
  document.addEventListener("keydown", (event) => {
    if (!panel?.isConnected || !(panel.contains(event.target) || root.contains(event.target)) ||
        event.key.length !== 1 || !event.key.trim() ||
        event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    const letters = event.key.toLocaleLowerCase();
    const rows = [...panel.querySelectorAll(itemSelector)];
    const start = rows.indexOf(event.target.closest(itemSelector));
    const now = view.performance.now();
    search = now - typedAt < 650 ? search + letters : letters;
    typedAt = now;
    const match = (prefix, after) => [...rows.slice(after + 1), ...rows.slice(0, after + 1)]
      .find((row) => row.textContent.trim().toLocaleLowerCase().startsWith(prefix));
    let next = match(search, search.length === 1 ? start : -1);
    if (!next && search.length > 1 && [...search].every((letter) => letter === letters)) {
      search = letters;
      next = match(search, start);
    }
    if (!next) return;
    event.preventDefault();
    event.stopPropagation();
    next.focus();
    if (dock) next.scrollIntoView({ block: "center" });
  }, listener);
  view.addEventListener?.("resize", placePanel, listener);
  const observer = new MutationObserver(inspect);
  observer.observe(document.body, { childList: true, subtree: true });
  return () => {
    events.abort();
    observer.disconnect();
    thumbnails?.disconnect();
    for (const player of thumbnailPlayers) player.dispose();
    thumbnailPlayers.clear();
    if (dockFrame) view.cancelAnimationFrame(dockFrame);
  };
}

function Actor({ id, extra, label, name, openMenu, greet }) {
  return h("div", { "data-pet-actor": id, className: extra ? "smooth-pets-actor" : undefined },
    h("canvas", { width: PET_WIDTH, height: PET_HEIGHT, "aria-hidden": true }),
    h("span", { className: "smooth-pets-hit", "data-pet-hit": id, tabIndex: extra ? 0 : undefined,
      role: extra ? "button" : undefined,
      "aria-label": extra ? `Greet ${name ?? "companion pet"}` : undefined,
      "aria-description": extra ? "Press Shift+F10 for the pet menu." : undefined,
      "aria-keyshortcuts": extra ? "Shift+F10" : undefined,
      onContextMenu: (event) => openMenu(event, id),
      onClick: (event) => { if (event.button === 0) greet(id); },
      onKeyDown: (event) => {
        if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) openMenu(event, id);
        else if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          greet(id);
        }
      } }),
    extra && h("span", { className: "smooth-pets-tag smooth-pets-arrival-label", "aria-hidden": true }, "Task received"),
    extra && h("span", { className: "smooth-pets-tag" }, label),
  );
}

function PetScene({ chat, options, pet, pets, home, actors, overflow, overflowWaiting, changePet, cues }) {
  const saved = useRef(home);
  const element = useRef(null);
  const layers = useRef(null);
  const scene = useRef(null);
  const input = useRef(null);
  const greeting = useRef(null);
  const menu = useRef(null);
  const statusRegion = useRef(null);
  const announcedStatus = useRef(null);
  const [temporary, setTemporary] = useState(null);
  const [saveError, setSaveError] = useState(false);
  const mainScale = useRef(options.scale);
  const mainEnvelope = useRef(null);
  const preview = temporary && pets.find((item) => item.id === temporary.petId);
  const riggedPlacement = Boolean((temporary?.actorId === "main" && preview ? preview : pet).rig ||
    actors.some((actor) => actor.id === "companion" &&
      (temporary?.actorId === actor.id && preview ? preview : actor.pet).rig));
  const action = actionForChat(chat);

  useLayoutEffect(() => {
    const previousHome = saved.current;
    saved.current = home;
    mainScale.current = options.scale;
    mainEnvelope.current = riggedPlacement ? { rig: true } : null;
    scene.current?.placement.refresh(previousHome === home);
  }, [home, options.scale, riggedPlacement]);
  useLayoutEffect(() => {
    let active = true;
    const root = element.current;
    const document = root.ownerDocument;
    const page = root.querySelector("[data-pet-document]");
    const inSettings = () => Boolean(document.querySelector(SETTINGS_SURFACE));
    const manualPositions = new Map();
    let draggedExtra;
    const placement = bindPlacement(root, () => saved.current, (point) => {
      saved.current = point;
      setSaveError(false);
      host.storage.set(MAIN_HOME_KEY, point).catch(() => { if (active && saved.current === point) setSaveError(true); });
    }, () => scene.current?.clock.redraw(), () => Boolean(menu.current), inSettings,
      () => mainScale.current, () => mainEnvelope.current, (hit) => {
        if (!layers.current?.contains(hit)) return;
        const node = hit.closest("[data-pet-actor]");
        if (!node || node.hidden) return;
        const { x, y } = node.getBoundingClientRect();
        const id = node.dataset.petActor;
        return { node, point: { x, y },
          paint(point) {
            draggedExtra = node.dataset.dragging ? { id, point } : null;
            const actor = actorsById.get(id);
            if (actor) actor.lastPoint = point;
          },
          save(point) { manualPositions.set(id, point); } };
      });
    const behave = createBehavior(placement);
    let activeInput;
    let actorsById = new Map();
    let cachedGeneration;
    let seatKey;
    let seats = [];
    let buddyAnchor;
    let handoffCue = null;
    const badgeSizes = new WeakMap();
    function positionBadge(node, x, y, petHeight, layout, side = "bottom") {
      if (!node || !node.textContent) return;
      let bounds = badgeSizes.get(node);
      if (!bounds || bounds.text !== node.textContent || bounds.generation !== placement.generation) {
        const width = node.offsetWidth;
        const height = node.offsetHeight;
        if (!width || !height) return;
        bounds = { width, height, text: node.textContent, generation: placement.generation };
        badgeSizes.set(node, bounds);
      }
      const { width, height } = bounds;
      const fits = (left, top) => overlayRectFits({ left, top, right: left + width, bottom: top + height }, layout);
      const below = side === "bottom" && fits(x - width / 2, y + petHeight - height);
      const above = side === "above" || (!below && side === "bottom");
      const safe = side === "overflow" ? fits(x, y) : below || fits(x - width / 2, y - height - 3);
      node.toggleAttribute("data-pet-badge-above", above);
      node.toggleAttribute("data-pet-badge-obscured", !safe);
    }
    let suppressThrough = -1;
    let resetAmbient = false;
    const suppress = () => {
      suppressThrough = document.defaultView.performance.now();
      resetAmbient = true;
    };
    document.addEventListener("visibilitychange", suppress);
    const clock = connectPetClock(root.ownerDocument, (time, still) => {
      const current = input.current;
      if (!current) return;
      const layout = placement.layout;
      const scale = layout?.scale ?? current.options.scale;
      if (current !== activeInput || cachedGeneration !== placement.generation) {
        if (current.identity !== activeInput?.identity) manualPositions.clear();
        const anchor = saved.current?.manual ? placement.manualHome :
          layout && safePoint(restingHome(current.home, layout), layout.bounds, layout.obstacles, layout.body);
        const nextSeatKey = JSON.stringify([current.identity, saved.current, current.options.scale, current.options.subagentScale,
          current.options.radius, current.actors.map(({ id, pet }) => [id, Boolean(pet.rig)])]);
        if (nextSeatKey !== seatKey || !seats.length) {
          seats = current.actors.length ? seatsNear(anchor, layout, current.actors, current.options) : [];
          seatKey = nextSeatKey;
        }
        const nodes = [root, layers.current].flatMap((node) => [...node.querySelectorAll("[data-pet-actor]")]);
        const next = new Map();
        for (const node of nodes) {
          const id = node.dataset.petActor;
          const index = current.actors.findIndex((actor) => actor.id === id);
          const def = id === "main" ? current.pet : current.actors[index]?.pet;
          if (!def) continue;
          const size = id === "main" || id === "companion" ? scale : seats[index]?.scale ?? current.options.subagentScale;
          const previous = actorsById.get(id);
          if (previous?.node === node && previous.def === def && previous.size === size) next.set(id, previous);
          else {
            node.style.width = `${PET_WIDTH * size}px`;
            node.style.height = `${PET_HEIGHT * size}px`;
            const canvas = node.querySelector("canvas");
            const sprite = Boolean(def.data || def.path || def.rigData || def.stream);
            next.set(id, { node, canvas, def, sprite, size, player: renderPreview(canvas, def, () => scene.current?.clock.redraw(), size),
              distance: 0, lastPoint: previous?.lastPoint ?? null, lastFrame: previous?.lastFrame });
          }
        }
        for (const [id, actor] of actorsById) if (next.get(id) !== actor) actor.player.dispose?.();
        actorsById = next;
        activeInput = current;
        cachedGeneration = placement.generation;
      }
      const main = actorsById.get("main");
      const manualBuddy = manualPositions.get("companion");
      const buddySeat = current.actors[0]?.id === "companion"
        ? manualBuddy ? manualPetPoint(document, manualBuddy) : seats[0] : null;
      if ((menu.current || greeting.current) && buddySeat && !buddyAnchor) {
        buddyAnchor = actorsById.get("companion")?.lastPoint;
      }
      if (!buddySeat || (buddyAnchor && !clearSegment(buddySeat, buddyAnchor, layout))) buddyAnchor = null;
      const buddy = buddyAnchor ?? buddySeat;
      const frozen = still || current.options.quiet;
      const now = root.ownerDocument.defaultView.performance.now();
      const blocked = current.options.quiet || menu.current || greeting.current || placement.held ||
        current.action === "wait" || current.action === "error";
      if (blocked) suppressThrough = now;
      let cue = blocked ? null : parentCue(current.cues, now, suppressThrough);
      if (frozen || blocked || handoffCue?.at <= suppressThrough) handoffCue = null;
      if (handoffCue) {
        const stillLinked = current.actors.some((actor) => actor.event?.key === handoffCue.key);
        const geometryChanged = placement.generation !== handoffCue.generation;
        if (geometryChanged) suppressThrough = now;
        if (!stillLinked || geometryChanged || now - handoffCue.at >= HANDOFF_TIME ||
            (cue && cue.kind !== "delegate")) handoffCue = null;
        else cue = handoffCue;
        if (geometryChanged && cue?.kind === "delegate") cue = null;
      }
      const forms = [current.pet.form, current.actors[0]?.pet.form];
      const stream = current.pet.stream;
      const walkClip = stream?.clips.walk;
      const result = behave(time, frozen, { status: current.action, identity: current.identity, mascot: current.pet.id,
        clips: stream?.clips, greetMs: main?.player.greetMs?.(),
        // Streamed walks are drawn at one pace; 16 px/s at 100% unless the pack says otherwise.
        gait: walkClip && { speed: (stream.walkSpeed ?? 16) * scale, step: walkClip.duration / 2 },
        options: { ...current.options, home: saved.current, scale }, partner: buddy, forms, seats,
        mascots: [current.pet.id, current.actors[0]?.pet.id],
        menuOpen: Boolean(menu.current || greeting.current || cue || resetAmbient) });
      resetAmbient = false;
      function render(actor, pose, face, point, effect, rigTime) {
        if (!actor) return;
        const waving = !menu.current && greeting.current?.id === actor.node.dataset.petActor;
        if (waving) pose = "greet";
        const previewing = current.previewActor === actor.node.dataset.petActor;
        if (previewing) {
          actor.previewStart ??= time;
          const preview = previewPose(time - actor.previewStart);
          pose = preview.action;
          face = preview.face;
        } else actor.previewStart = null;
        const locomoting = pose === "walk" || pose === "arrive" || pose === "retreat";
        let away = 0;
        if (point && actor.lastPoint && locomoting) {
          const dx = point.x - actor.lastPoint.x;
          const dy = point.y - actor.lastPoint.y;
          actor.distance += Math.min(8, Math.hypot(dx, dy));
          away = awayFromViewer(dx, dy);
        }
        actor.lastPoint = point;
        if (actor.pose !== pose) {
          actor.pose = pose;
          actor.poseAt = time;
        }
        const reduced = still || (frozen && !waving && !previewing);
        const accent = reduced || previewing ? null : effect ?? eventAccent(actor.def, pose, time - actor.poseAt);
        actor.player.set(pose, time);
        actor.player.frame(time, reduced, face,
          locomoting && !previewing ? actor.distance / actor.size : undefined, away, accent, rigTime);
        actor.canvas.style.transform = `scaleX(${actor.sprite ? 1 : face})`;
        if (actor.node.dataset.petState !== pose) actor.node.dataset.petState = pose;
      }
      const ceremony = root.querySelector("[data-pet-ceremony]");
      const mainCue = cue && current.action !== "wait" &&
        (current.action !== "error" || cue.kind === "run-failure");
      ceremony.hidden = !mainCue;
      const text = mainCue && (cue.group > 1 ? "Subagent activity" : CEREMONIES[cue.kind].label);
      if (text && ceremony.textContent !== text) ceremony.textContent = text;
      const partnerIndex = mainCue ? current.actors.findIndex((actor) => actor.event?.key === cue.key) : -1;
      const partnerSeat = partnerIndex < 0 || manualPositions.has(current.actors[partnerIndex].id) ? null : seats[partnerIndex];
      const partnerSize = partnerSeat?.scale ?? scale;
      const partnerLayout = partnerSeat ? layoutAtScale(layout, partnerSize, current.actors[partnerIndex].pet) : null;
      const partnerDirection = partnerSeat && placement.position
        ? Math.sign(partnerSeat.x - placement.position.x) || 1 : result.face;
      const parentStage = mainCue ? ceremonyAt(cue, now - cue.at, partnerDirection, false) : null;
      const canMeet = partnerSeat && placement.position &&
        Math.abs(partnerSeat.y + BODY.bottom * partnerSize - placement.position.y - BODY.bottom * scale) < 20 &&
        !current.options.pinned && !still;
      const meeting = canMeet && {
        x: placement.position.x + PET_WIDTH * (scale - partnerSize) / 2 + partnerDirection * 67 * (scale + partnerSize) / 2,
        y: partnerSeat.y,
      };
      const safeMeeting = meeting && clearSegment(partnerSeat, meeting, partnerLayout) ? meeting : null;
      const childPet = current.actors[partnerIndex]?.pet;
      const canTouch = contactForm(current.pet.form, current.pet.id) && contactForm(childPet?.form, childPet?.id);
      const gesture = cue?.kind === "success" && safeMeeting
        ? !canTouch ? "bow" : actingSeed(cue.childId) % 2 === 1 ? "high-five" : "celebrate"
        : "celebrate";
      const mainPose = cue?.kind === "success" ? parentStage?.marker || still ? gesture : "present" : CEREMONIES[cue?.kind]?.pose;
      const handoffAge = cue?.kind === "delegate" ? now - cue.at : Infinity;
      let handoff = null;
      if (!frozen && childPet && partnerSeat && placement.position && handoffAge < HANDOFF_TIME) {
        handoffCue ??= { ...cue, generation: placement.generation };
        if (handoffCue.seat !== partnerSeat) {
          const obstacles = [...partnerLayout.obstacles];
          seats.forEach((seat, index) => {
            if (index !== partnerIndex) obstacles.push({ left: seat.x + seat.body.left, right: seat.x + seat.body.right,
              top: seat.y + seat.body.top, bottom: seat.y + seat.body.bottom });
          });
          handoffCue.route = handoffRoute(current.pet, childPet, placement.position, scale,
            partnerSeat, partnerSize, { ...partnerLayout, obstacles });
          const { from, reveal, stationary } = handoffCue.route;
          const { release, flight } = documentMotion(current.pet);
          const catchPoint = handoffReceiver(current.pet, childPet, release + flight,
            from, partnerSeat, reveal, stationary);
          const start = documentAnchor(current.pet, placement.position, scale, partnerDirection);
          const end = documentAnchor(childPet, catchPoint, partnerSize, -partnerDirection, true, catchPoint.scale);
          // Use a smaller page for streamed senders.
          const size = Math.max(0.8, Math.min(1.5, (scale + partnerSize) / 2)) * (current.pet.stream ? 0.55 : 1);
          const split = stationary || !documentPathClear(current.pet, start, end, size, layout);
          handoffCue.document = { start, end, split, size, receiptAt: release + 330, receiptEnd: release + flight + 225 };
          handoffCue.seat = partnerSeat;
        }
        const { from, reveal, stationary } = handoffCue.route;
        handoff = { reveal, stage: handoffReceiver(current.pet, childPet, handoffAge, from, partnerSeat, reveal, stationary) };
      }
      const sender = handoff && handoffSender(current.pet, handoffAge, handoff.reveal);
      const senderRig = handoff && (current.pet.rig?.clips ?? current.pet.stream?.clips)?.["handoff-send"];
      const release = handoff ? documentMotion(current.pet).release : 0;
      render(main, senderRig ? "handoff-send" : sender?.pose ?? (mainCue && cue.kind !== "delegate" ? mainPose : result.main),
        partnerDirection, placement.position, sender?.effect ?? result.effect,
        senderRig ? rigHandoffTime(current.pet, "handoff-send", handoffAge, release, HANDOFF_TIME) : undefined);
      const paper = handoff && handoffCue.document;
      let receiverGrip = null;
      if (placement.position) {
        const center = placement.position.x + PET_WIDTH * scale / 2;
        root.toggleAttribute("data-pet-transfer-active", Boolean(handoff));
        if (!ceremony.hidden) positionBadge(ceremony, center, placement.position.y + PET_HEIGHT * scale * 0.04 + 3,
          PET_HEIGHT * scale, layout, "above");
        positionBadge(root.querySelector(".smooth-pets-tag"), center, placement.position.y, PET_HEIGHT * scale, layout);
      }
      current.actors.forEach((actor, index) => {
        const view = actorsById.get(actor.id);
        if (!view) return;
        const savedPoint = manualPositions.get(actor.id);
        const dragged = draggedExtra?.id === actor.id ? draggedExtra.point : null;
        const manual = savedPoint && manualPetPoint(document, savedPoint);
        const point = dragged ?? (actor.id === "companion" ? result.point : manual ?? seats[index]) ?? manual ?? view.lastPoint;
        const show = Boolean(point && (dragged || manual || placement.position));
        view.node.hidden = !show;
        if (!show) return;
        const direction = Math.sign(point.x - (placement.position?.x ?? point.x)) || 1;
        const arrival = !manual && index === partnerIndex ? handoff?.stage : null;
        const event = actor.event?.kind === "delegate" && !arrival ? { ...actor.event, kind: "join" } : actor.event;
        const stage = arrival ?? ceremonyAt(event, now - (event?.at ?? now), direction,
          frozen || Boolean(menu.current) || actor.event?.at <= suppressThrough ||
          current.action === "wait" || current.action === "error");
        const goal = goodMeeting(actor) ? safeMeeting : point;
        const shifted = arrival ? { x: arrival.x, y: arrival.y } :
          { x: point.x + stage.x + (goal.x - point.x) * (stage.approach ?? 0), y: point.y };
        const actorLayout = layoutAtScale(layout, view.size, actor.pet);
        const target = arrival ? shifted : shifted.x !== point.x && clearSegment(point, shifted, actorLayout) ? shifted : point;
        const shown = dragged ?? advancePetPosition(view.lastPoint, target, still ? 0 : time - (view.lastFrame ?? time));
        view.lastFrame = time;
        const travelling = Math.hypot(shown.x - target.x, shown.y - target.y) > 1;
        const pose = actor.id === "companion" ? result.buddy : stage.marker && goodMeeting(actor) ? gesture : stage.pose ?? actor.action;
        view.node.style.transform = `translate3d(${shown.x}px,${shown.y}px,0)`;
        view.node.style.opacity = String(manual ? 1 : stage.opacity);
        view.canvas.style.scale = arrival && arrival.scale !== 1 ? String(arrival.scale) : "";
        view.canvas.style.clipPath = arrival?.clip ? `inset(0 ${direction > 0 ? arrival.clip : 0}% 0 ${direction < 0 ? arrival.clip : 0}%)` : "";
        view.node.toggleAttribute("data-pet-entering", Boolean(arrival && arrival.opacity < 0.95));
        const paperReceived = arrival && paper?.split && handoffAge >= paper.receiptAt && handoffAge < paper.receiptEnd;
        const receiving = Boolean(arrival?.receive || paperReceived);
        view.node.toggleAttribute("data-pet-receiving", receiving);
        positionBadge(view.node.querySelector(receiving ? ".smooth-pets-arrival-label" : ".smooth-pets-tag:not(.smooth-pets-arrival-label)"),
          shown.x + PET_WIDTH * view.size / 2, shown.y, PET_HEIGHT * view.size, layout, receiving ? "above" : "bottom");
        const receiverRig = arrival && (actor.pet.rig?.clips ?? actor.pet.stream?.clips)?.["handoff-receive"];
        const face = travelling && view.lastPoint ? Math.sign(target.x - view.lastPoint.x) || -direction : -direction;
        render(view, receiverRig ? "handoff-receive" : travelling && !still ? "walk" : pose,
          actor.id === "companion" && !travelling ? result.buddyFace : face, shown,
          arrival ? DOCUMENT_MOTION_ONLY : undefined, receiverRig
            ? rigHandoffTime(actor.pet, "handoff-receive", handoffAge, release + documentMotion(current.pet).flight, HANDOFF_TIME) : undefined);
        if (receiverRig) receiverGrip = placeDocumentGrip(view.player.grip, shown, view.size, arrival.scale);
      });
      const held = paper && { sender: placeDocumentGrip(main?.player.grip, placement.position, scale), receiver: receiverGrip };
      const frame = paper && documentFrame(current.pet, handoffAge, paper.start, paper.end, partnerDirection, paper.split, paper.size, held);
      const visiblePage = frame && documentFrameFits(frame, paper.size, layout);
      drawHandoffDocument(page, visiblePage && { ...frame, x: frame.x - placement.position.x, y: frame.y - placement.position.y },
        paper?.size);
      for (const [index, actor] of current.actors.entries()) {
        actorsById.get(actor.id)?.node.toggleAttribute("data-pet-transfer-active", index === partnerIndex && Boolean(visiblePage));
      }
      function goodMeeting(actor) {
        return safeMeeting && cue?.kind === "success" && actor.event?.key === cue.key;
      }
      const marker = layers.current.querySelector("[data-pet-result]");
      const markContact = mainCue && cue.kind === "success" && gesture === "high-five" && parentStage.contact > 0 && safeMeeting;
      marker.hidden = !markContact;
      if (markContact) {
        const x = (safeMeeting.x + placement.position.x) / 2 + PET_WIDTH * (scale + partnerSize) / 4;
        const y = safeMeeting.y + PET_HEIGHT * scale * 0.38;
        marker.style.opacity = String(parentStage.contact);
        marker.style.transform = `translate3d(${x}px,${y}px,0) rotate(45deg) scale(${0.65 + 0.35 * parentStage.contact})`;
      }
      const clipped = current.actors.slice(seats.length).filter((actor) => actor.id !== "companion" && !manualPositions.has(actor.id)).length;
      const badge = layers.current.querySelector("[data-pet-overflow]");
      badge.hidden = !placement.position || current.overflow + clipped === 0;
      const count = current.overflow + clipped;
      if (badge.dataset.count !== String(count)) {
        badge.dataset.count = count;
        badge.textContent = `+${count}`;
      }
      if (!badge.hidden) {
        const x = placement.position.x + 90 * scale, y = placement.position.y + 69 * scale;
        badge.style.transform = `translate3d(${x}px,${y}px,0)`;
        positionBadge(badge, x, y, 0, layout, "overflow");
      }
    });
    let settingsHidden = false;
    function syncSettings() {
      const next = inSettings();
      if (next === settingsHidden) return;
      settingsHidden = next;
      suppress();
      if (next) {
        clock.setPaused(true);
        for (const actor of actorsById.values()) actor.player.pause?.();
        placement.cancelDrag();
        if (greeting.current) clearTimeout(greeting.current.timer);
        greeting.current = null;
        clock.setStill(input.current?.options.quiet === true);
      } else {
        placement.refresh(true);
        clock.setPaused(false);
      }
    }
    const settingsObserver = new MutationObserver(syncSettings);
    settingsObserver.observe(document.body, { childList: true, subtree: true });
    scene.current = { placement, clock };
    syncSettings();
    return () => {
      active = false;
      if (greeting.current) clearTimeout(greeting.current.timer);
      greeting.current = null;
      menu.current?.dispose();
      menu.current = null;
      settingsObserver.disconnect();
      document.removeEventListener("visibilitychange", suppress);
      for (const actor of actorsById.values()) actor.player.dispose?.();
      clock.dispose();
      placement.dispose();
      scene.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    const preview = temporary && pets.find((item) => item.id === temporary.petId);
    const previewActor = preview ? temporary.actorId : null;
    const identity = castScope(chat);
    input.current = {
      pet: previewActor === "main" ? preview : pet,
      actors: previewActor && previewActor !== "main" ? actors.map((actor) => actor.id === previewActor ? { ...actor, pet: preview } : actor) : actors,
      home, options, action, overflow, previewActor, cues,
      identity: `${chat?.environmentId ?? ""}:${chat?.threadKey?.threadId ?? chat?.threadKey ?? ""}` };
    const cue = options.quiet ? null : parentCue(cues, performance.now());
    announcedStatus.current = updatePetStatus(statusRegion.current, announcedStatus.current, identity, action, cue);
    scene.current.clock.setStill(options.quiet && !greeting.current && !temporary);
    scene.current.clock.redraw();
  });

  function greet(id) {
    if (!scene.current || menu.current) return;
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
    const document = event.currentTarget.ownerDocument;
    const sourceCanvas = event.currentTarget.closest("[data-pet-actor]")?.querySelector("canvas") ??
      event.currentTarget.querySelector("[data-pet-actor] canvas");
    const rect = (sourceCanvas ?? event.currentTarget).getBoundingClientRect();
    const items = petMenu(pets, targetPet.id, options.quiet);
    const dispose = observePetMenu(document, rect, items[0].children, (petId) => {
      setTemporary((previous) => previous?.petId === petId || (!previous && !petId) ? previous :
        petId ? { actorId: id, petId } : null);
    }, pets, sourceCanvas);
    menu.current = { dispose };
    runtime.clock.redraw();
    const choice = await host.contextMenu(items,
      menuPoint(rect, document.defaultView)).catch(() => null);
    dispose();
    if (scene.current !== runtime) return;
    menu.current = null;
    setTemporary(null);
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
  return h(host.React.Fragment, null,
    h("div", { ref: element, className: "smooth-pets-overlay", tabIndex: 0,
      "aria-label": `${pet.name}. Use the arrow keys to move and save its home.`, "data-pet-action": action,
      onKeyDown(event) {
        if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
          openMenu(event, "main");
        } else if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          greet("main");
        }
      } },
      h(Actor, { id: "main", openMenu, greet }),
      h("canvas", { "data-pet-document": "", className: "smooth-pets-document", width: 88, height: 88, hidden: true, "aria-hidden": true }),
      h("span", { "data-pet-ceremony": "", className: "smooth-pets-ceremony", hidden: true }),
      h("span", { ref: statusRegion, role: "status", "aria-live": "polite", "aria-atomic": true, className: "smooth-pets-sr-only" }),
      action !== "idle" && h("span", { className: "smooth-pets-tag" }, action === "error" ? "Error" : PET_STATUS_LABELS[action]),
      saveError && h("span", { role: "status", className: "smooth-pets-save-error" }, "Pet home couldn’t be saved."),
    ),
    h("div", { ref: layers, className: "smooth-pets-layer" },
      ...actors.map((actor) => h(Actor, { key: actor.id, id: actor.id, extra: true, label: actor.label, name: actor.pet.name, openMenu, greet })),
      h("span", { "data-pet-result": "", className: "smooth-pets-result", hidden: true, "aria-hidden": true }),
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
  // Start with the currently visible mascot's legacy home, then keep a single
  // saved home for the main actor regardless of its appearance.
  const initialHome = useRef(null);
  if (!initialHome.current && pet) {
    const oldHome = pet.id === "archive-codex" ? host.storage.get("home:desk-codex") : undefined;
    initialHome.current = host.storage.get(`home:${pet.id}`, oldHome ?? host.storage.get("home", DEFAULT_HOME));
  }
  const home = host.storage.use(MAIN_HOME_KEY, initialHome.current ?? DEFAULT_HOME);
  useLayoutEffect(() => {
    if (initialHome.current && host.storage.get(MAIN_HOME_KEY) == null) {
      host.storage.set(MAIN_HOME_KEY, initialHome.current).catch(() => {});
    }
  }, [home]);
  const { visible, overflow, waiting, cues } = useCast(chat, options.quiet || options.hidden, options.visibleSubagents, pets, assignments);
  const actors = visible.map(({ child, pet, phase, event }) => ({
    id: `child:${castScope(chat)}:${child.id}`,
    pet, event,
    action: phase === "wait" ? "wait" : phase === "work" || phase === "queued" ? "work" : "idle",
    label: { wait: "Waiting", queued: "Queued", work: "Working", success: "Finished", failure: "Failed", cancel: "Stopped" }[phase],
  }));
  if (options.playmateEnabled && actors.length === 0 && overflow === 0 && pet) {
    const buddy = pets.find((candidate) => candidate.id === currentPetId(options.buddyPet)) ??
      pets.find((candidate) => candidate.id === (pet.id === "archive-codex" ? "desk-clawd" : "archive-codex"));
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
      overflowWaiting: waiting, changePet, cues }),
  );
}

function ChatPets(chat) {
  return chat.embedded ? null : h(WindowPets, { chat });
}

const PROVIDER_LABELS = {
  codex: "Codex", claude: "Claude", agy: "Antigravity (Gemini)", cursor: "Cursor",
  opencode: "OpenCode", fx: "fx", kiro: "Kiro", muse: "Muse Code", pi: "Pi",
};

function previewBeats(pet) {
  const beats = [["walk", pet.form === "hover" ? "Glide" : "Move", 1200], ["work", "Work", 1350],
    ["greet", "Say hi", 780], ["sleep", "Sleep", 1000]];
  if (["archive-deepseek", "extra-deepseek-desktop-whale", "extra-deepseek-blue-whale"].includes(pet.id)) {
    beats.push(["hop", "Splash", 850]);
  } else if (pet.form !== "hover" && pet.form !== "emblem") {
    beats.push(["hop", "Hop", 860]);
  }
  beats.push(["delegate", "Handoff", HANDOFF_TIME]);
  if (pet.stream) beats.unshift(["idle", "Play idle", pet.stream.clips.idle.duration]);
  if (pet.rig?.version === 2 || pet.stream) {
    const clips = pet.rig?.clips ?? pet.stream.clips;
    for (const [clip, label] of [["idle-alt", "Idle variation"], ["greet-alt", "Alternate hello"], ["turn", "Turn"], ["wake", "Wake up"],
      ["wait", "Wait"], ["present", "Ready"], ["arrive", "Arrive"], ["retreat", "Leave"],
      ["celebrate", "Celebrate"], ["error", "Error"], ["recover", "Recover"], ["bow", "Bow"], ["high-five", "High five"]]) {
      if (clips[clip]) beats.push([clip, label, clips[clip].duration]);
    }
  }
  if (pet.stream) {
    return beats.map(([action, label, duration]) => [action, label,
      action === "delegate" ? duration : pet.stream.clips[action]?.duration ?? duration]);
  }
  return beats;
}

function LibraryAudition({ pet, receiver, receiverControl, onlyHandoff = false, ui }) {
  const canvas = useRef(null);
  const guest = useRef(null);
  const documentProp = useRef(null);
  const control = useRef(null);
  const [beat, setBeat] = useState(onlyHandoff ? "delegate" : null);
  const [previewStatus, setPreviewStatus] = useState("");
  useLayoutEffect(() => {
    const node = canvas.current;
    const guestNode = guest.current;
    const page = documentProp.current;
    const View = node.ownerDocument.defaultView;
    let playback;
    let player;
    let guestPlayer;
    let paper = null;
    const reveal = handoffProfile(pet)[5];
    const seat = { x: 0, y: 0 };
    const from = { x: reveal ? -53 : 20, y: 0 };
    function measurePaper() {
      if (guestNode.hidden) return;
      const { release, flight } = documentMotion(pet);
      const caught = handoffReceiver(pet, receiver, release + flight, from, seat, reveal);
      const sourceSize = node.offsetWidth / PET_WIDTH;
      const guestSize = guestNode.offsetWidth / PET_WIDTH;
      paper = {
        start: documentAnchor(pet, { x: node.offsetLeft, y: node.offsetTop }, sourceSize, 1),
        end: documentAnchor(receiver, { x: guestNode.offsetLeft + caught.x, y: guestNode.offsetTop + caught.y },
          guestSize, -1, true, caught.scale, 60),
        size: sourceSize * (pet.stream ? 0.55 : 1),
      };
    }
    const clock = connectPetClock(node.ownerDocument, (time, still) => {
      if (!player || !guestPlayer) return;
      const [action, , duration] = playback?.beat ?? ["idle", "", 0];
      const age = time - (playback?.at ?? time);
      const handoff = action === "delegate";
      if (guestNode.hidden === handoff) {
        guestNode.hidden = !handoff;
        if (handoff) measurePaper();
        else guestPlayer.pause?.();
      }
      if (!handoff) drawHandoffDocument(page, null);
      if (!still && playback && age >= duration && !handoff) {
        const settle = action === "sleep" ? "sleep" : "idle";
        player.set(settle, time);
        player.frame(time, false, 1);
        if (action !== "sleep" && age >= duration + 420) {
          playback = null;
          clock.setStill(true);
        }
        if (action !== "sleep") return;
      }
      const sender = handoff && handoffSender(pet, still ? 800 : age, reveal);
      const senderRig = handoff && !playback.finished && (pet.rig?.clips ?? pet.stream?.clips)?.["handoff-send"];
      const { release, flight } = handoff ? documentMotion(pet) : {};
      const pose = senderRig ? "handoff-send" : sender ? (playback.finished ? "idle" : still ? "present" : sender.pose) : action;
      player.set(pose, time);
      const accent = sender ? sender.effect : eventAccent(pet, pose, age);
      player.frame(still ? time + ({ hop: 340, greet: 380, work: 460, walk: 390 }[action] ?? 0) : time,
        still, 1, undefined, undefined, accent, senderRig ? rigHandoffTime(pet, pose, age, release, duration) : undefined);
      if (handoff) {
        const stage = handoffReceiver(pet, receiver, age, from, seat, reveal);
        guestNode.style.opacity = String(still ? 1 : stage.opacity);
        guestNode.style.transform = still ? "" : `translate(${stage.x}px,${stage.y}px) scale(${stage.scale})`;
        guestNode.style.clipPath = !still && stage.clip ? `inset(0 ${stage.clip}% 0 0)` : "";
        const receiverRig = !playback.finished && (receiver.rig?.clips ?? receiver.stream?.clips)?.["handoff-receive"];
        guestPlayer.set(receiverRig ? "handoff-receive" : still && !playback.finished ? "present" : stage.pose ?? "idle", time);
        guestPlayer.frame(time, still, -1, undefined, undefined, DOCUMENT_MOTION_ONLY, receiverRig
          ? rigHandoffTime(receiver, "handoff-receive", age, release + flight, duration) : undefined);
        const paperAge = still && !playback.finished ? release + flight : age;
        const guestPoint = { x: guestNode.offsetLeft + (still ? 0 : stage.x), y: guestNode.offsetTop + (still ? 0 : stage.y) };
        const held = paper && {
          sender: placeDocumentGrip(player.grip, { x: node.offsetLeft, y: node.offsetTop }, paper.size),
          receiver: placeDocumentGrip(guestPlayer.grip, guestPoint, guestNode.offsetWidth / PET_WIDTH, still ? 1 : stage.scale, 60),
        };
        drawHandoffDocument(page, paper && documentFrame(pet, paperAge, paper.start, paper.end, 1, false, paper.size, held),
          paper?.size);
        if (!still && age >= duration) {
          playback.finished = true;
          setPreviewStatus(`Handoff complete. ${receiver.name} received the document from ${pet.name}.`);
          clock.setStill(true);
        }
      }
    });
    player = renderPreview(node, pet, () => clock.redraw());
    guestPlayer = renderPreview(guestNode, receiver, () => clock.redraw());
    const observer = new View.ResizeObserver(() => { measurePaper(); clock.redraw(); });
    observer.observe(node.parentElement);
    control.current = (next) => {
      playback = { beat: next, at: clock.time };
      setPreviewStatus(next[0] === "delegate" ? `Previewing ${pet.name} handing a document to ${receiver.name}.` : "");
      player.set("idle", clock.time);
      clock.setStill(false);
      clock.redraw();
    };
    clock.setStill(true);
    if (beat === "delegate") control.current(previewBeats(pet).find(([action]) => action === "delegate"));
    else clock.redraw();
    return () => { control.current = null; observer.disconnect(); clock.dispose(); player.dispose?.(); guestPlayer.dispose?.(); };
  }, [pet, receiver]);
  const beats = previewBeats(pet);
  const compact = !onlyHandoff && pet.rig?.version === 2;
  const shortcuts = ["walk", "greet", "delegate"];
  const extra = compact ? beats.filter(([action]) => !shortcuts.includes(action)) : EMPTY;
  const selectedExtra = extra.find(([action]) => action === beat);
  const play = (motion) => { setBeat(motion[0]); control.current?.(motion); };
  return h(host.React.Fragment, null,
    h("span", { className: "smooth-pets-audition-art", "aria-hidden": true },
      h("canvas", { ref: canvas, width: PET_WIDTH, height: PET_HEIGHT }),
      h("canvas", { ref: guest, hidden: true, className: "smooth-pets-audition-guest", width: PET_WIDTH, height: PET_HEIGHT }),
      h("canvas", { ref: documentProp, hidden: true, className: "smooth-pets-document", width: 88, height: 88 })),
    h("div", { className: "smooth-pets-beats", role: "group", "aria-label": "Preview an animation" },
      beats.filter(([action]) => onlyHandoff ? action === "delegate" : !compact || shortcuts.includes(action)).map((current) =>
        h(ui.Button, { key: current[0], size: "xs", variant: "outline",
          "aria-pressed": current[0] === "delegate" ? undefined : beat === current[0],
          "data-preview-selected": beat === current[0] ? "" : undefined,
          onClick: () => play(current) },
        current[0] === "delegate" && beat === "delegate" ? "Replay handoff" : current[1])),
      compact && h("div", { className: "smooth-pets-create-actions" },
        petSelect("More animations", selectedExtra?.[0] ?? "",
          [["", "Choose an animation"], ...extra.map(([action, label]) => [action, label])],
          (value) => { if (value) play(extra.find(([action]) => action === value)); }),
        selectedExtra && h(ui.Button, { size: "xs", variant: "outline", onClick: () => play(selectedExtra) }, "Replay")),
      beat === "delegate" && h("div", { className: "smooth-pets-handoff-target" },
        receiverControl ? h(host.React.Fragment, null, h("span", null, "Preview receiver"), receiverControl) :
          h("span", null, `Preview receiver: ${receiver.name}`))),
    h("span", { className: "smooth-pets-sr-only", role: "status", "aria-atomic": true }, previewStatus));
}

function LiveLibrary({ pets, remove, ui, onChoose, selected }) {
  const library = useRef(null);
  const signature = pets.map((pet) => pet.revision ? `${pet.id}:${pet.revision}` : pet.id).join("|");
  useLayoutEffect(() => {
    const node = library.current;
    const players = new Map();
    const byId = new Map(pets.map((pet) => [pet.id, pet]));
    let active = null;
    let start = 0;
    const clock = connectPetClock(node.ownerDocument, (time, still) => {
      const player = players.get(active);
      if (!player) return;
      const preview = previewPose(time - start);
      player.set(still ? "idle" : preview.action, time);
      player.frame(time, still, still ? 1 : preview.face);
    });
    function activate(target) {
      const next = target?.closest?.("article")?.querySelector("[data-library-pet]");
      if (active === next) return;
      const previous = players.get(active);
      previous?.set("idle", clock.time);
      previous?.frame(clock.time, true, 1);
      active = next;
      start = clock.time;
      clock.setStill(!players.has(active));
      clock.redraw();
    }
    const handlers = new AbortController();
    const options = { signal: handlers.signal };
    node.addEventListener("pointerover", (event) => activate(event.target), options);
    node.addEventListener("pointerleave", () => activate(node.ownerDocument.activeElement), options);
    node.addEventListener("focusin", (event) => activate(event.target), options);
    node.addEventListener("focusout", (event) => activate(event.relatedTarget), options);
    const observer = new node.ownerDocument.defaultView.IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) {
          players.get(target)?.dispose?.();
          players.delete(target);
        } else if (!players.has(target)) {
          const pet = byId.get(target.dataset.libraryPet);
          if (!pet) continue;
          const paint = () => {
            if (players.get(target) === player) {
              if (active === target) clock.redraw();
              else player.frame(clock.time, true, 1);
            }
          };
          const player = renderPreview(target, pet, paint);
          players.set(target, player);
          paint();
        }
      }
      clock.setStill(!players.has(active));
      clock.redraw();
    });
    clock.setStill(true);
    for (const canvas of node.querySelectorAll("[data-library-pet]")) observer.observe(canvas);
    return () => {
      handlers.abort(); observer.disconnect(); clock.dispose();
      for (const player of players.values()) player.dispose?.();
      players.clear();
    };
  }, [signature]);
  return h("div", { ref: library, className: "smooth-pets-library" }, pets.map((pet) =>
    h("article", { key: pet.id, className: "smooth-pets-library-card", "data-selected": pet.id === selected },
      h("button", { type: "button", className: "smooth-pets-card-button", onClick: () => onChoose(pet.id),
        "aria-label": `Preview ${pet.name}`, "aria-pressed": pet.id === selected },
      h("span", { className: "smooth-pets-library-badge" }, pet.data || pet.rigData ? "Custom" : pet.id.startsWith("desk-") ? "Desk Pets" : pet.path ? "Mascot pack" : "Built-in"),
        h("span", { className: "smooth-pets-preview", "aria-hidden": true },
          h("canvas", { "data-library-pet": pet.id, width: PET_WIDTH, height: PET_HEIGHT })),
        h("strong", null, pet.name)),
      (pet.data || pet.rigData || pet.stream) && h(ui.Button, { size: "xs", variant: "ghost", className: "smooth-pets-card-remove",
        "aria-label": `Remove ${pet.name}`, onClick: () => remove(pet.id) }, "Remove"),
    )));
}

function PlacementSettings({ ui }) {
  const [message, setMessage] = useState("");
  const [importMessage, setImportMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [creatorVersion, setCreatorVersion] = useState(0);
  const [focusAfterAttach, setFocusAfterAttach] = useState(false);
  const [focusCreatorOpener, setFocusCreatorOpener] = useState(false);
  const [checkingInbox, setCheckingInbox] = useState(false);
  const [inboxMessage, setInboxMessage] = useState("");
  const [audition, setAudition] = useState("");
  const [assignmentMessage, setAssignmentMessage] = useState("");
  const [destination, setDestination] = useState("default");
  const [handoffGuest, setHandoffGuest] = useState("");
  const settings = useRef(null);
  const input = useRef(null);
  const creatorOpener = useRef(null);
  const formMemory = useRef(null);
  const inboxCheck = useRef(false);
  const preferences = host.storage.use("preferences", PREFS);
  const library = libraryOf(host.storage.use("library", EMPTY));
  const job = host.storage.use(CUSTOM_JOB, null);
  const inbox = host.storage.use(PET_INBOX, null);
  const drafts = host.storage.use(CUSTOM_DRAFTS, null);
  const oldDraft = host.storage.use(CUSTOM_DRAFT, null);
  const oldPrevious = host.storage.use(CUSTOM_PREVIOUS, null);
  const draft = drafts ? drafts.current : oldDraft;
  const previous = drafts ? drafts.previous : oldPrevious;
  const assignments = host.storage.use("assignments", ASSIGNMENTS) ?? ASSIGNMENTS;
  const chat = host.chat?.last();
  const providers = new Map(Object.entries(PROVIDER_LABELS));
  const instances = new Set();
  for (const provider of chat?.providers ?? EMPTY) {
    if (!provider.instanceId) continue;
    providers.set(provider.instanceId, provider.displayName ?? provider.name ?? PROVIDER_LABELS[provider.driver] ?? provider.instanceId);
    instances.add(provider.instanceId);
  }
  providers.set("default", "Other agents");
  const providerLabels = new Map([...providers].map(([key, label]) =>
    [key, instances.has(key) && [...providers.values()].filter((value) => value === label).length > 1
      ? `${label} (${key})` : label]));
  const checked = preferencesOf(preferences);
  const save = (key, value, confirmation = "", feedback = setMessage) => {
    feedback("");
    return host.storage.set(key, value).then(() => feedback(confirmation))
      .catch(() => feedback("Couldn’t save pet settings. Try that change again."));
  };
  const change = (key, value) => save("preferences", { ...preferencesOf(host.storage.get("preferences", PREFS)), [key]: value });
  const slider = (key, label, min, max, step, percent = false) =>
    row(key, label, h("label", { className: "smooth-pets-slider" },
      h("input", { "aria-label": label, type: "range", min, max, step, value: checked[key],
        "aria-valuetext": percent ? `${Math.round(checked[key] * 100)}%` : undefined,
        onChange: (e) => change(key, Number(e.target.value)) }),
      h("output", null, percent ? `${Math.round(checked[key] * 100)}%` : checked[key])));
  const pets = sortedPets([...MASCOT_CATALOG, ...COMPANIONS, ...library]);
  const selectedPet = pets.find((pet) => pet.id === audition) ??
    resolvePet(pets, assignments, "default") ?? pets[0];
  const receiver = pets.find((pet) => pet.id === handoffGuest) ??
    pets.find((pet) => pet.id === (selectedPet.id === "archive-cursor" ? "archive-codex" : "archive-cursor"));
  const target = providerLabels.has(destination) || destination === "buddy" ? destination : "default";
  const destinations = [...providerLabels, ["buddy", "Idle playmate"]];
  const selection = (label, value, values, onValueChange) => h(ui.Select, { value, onValueChange },
    h(ui.SelectTrigger, { size: "sm", className: "w-full sm:w-52", "aria-label": label },
      h(ui.SelectValue, null, values.find(([key]) => key === value)?.[1] ?? label)),
    h(ui.SelectPopup, { align: "end", alignItemWithTrigger: false },
      values.map(([key, name]) => h(ui.SelectItem, { key, value: key }, name))),
  );
  const row = (key, title, control, description) => h(ui.Row, { key, title, control, description });
  const jump = (section) => {
    const sectionNode = settings.current?.querySelector(`[data-pet-section="${section}"]`);
    const nav = settings.current?.querySelector("nav");
    if (sectionNode && nav) sectionNode.style.scrollMarginBlockStart = `${nav.offsetHeight + 8}px`;
    sectionNode?.scrollIntoView({ block: "start" });
    (sectionNode?.querySelector("[data-pet-jump-focus]") ?? sectionNode)?.focus({ preventScroll: true });
  };
  const section = (key, title, content) =>
    h("div", { "data-pet-section": key, tabIndex: -1, role: "group", "aria-label": title }, content);
  function returnToCard() {
    const card = settings.current?.querySelector('.smooth-pets-card-button[aria-pressed="true"]');
    card?.scrollIntoView({ block: "center" });
    card?.focus({ preventScroll: true });
  }
  const pendingPets = (inbox?.pets ?? EMPTY).filter(({ file }) =>
    !library.some((pet) => pet.id === `sheet-inbox-${file.slice(0, -6)}`));
  async function checkInbox() {
    if (inboxCheck.current) return;
    inboxCheck.current = true;
    setCheckingInbox(true);
    setInboxMessage("Checking the pet inbox…");
    try {
      await scanPetInbox();
      const result = host.storage.get(PET_INBOX, null);
      const count = result?.pets.filter(({ file }) =>
        !library.some((pet) => pet.id === `sheet-inbox-${file.slice(0, -6)}`)).length ?? 0;
      setInboxMessage(result?.error ? "" : count ? `${count} ${count === 1 ? "pet ready" : "pets ready"} to review.` : "No pets ready to review.");
    } catch { setInboxMessage("Couldn’t check the pet inbox. Try again or import the pack."); }
    finally { inboxCheck.current = false; setCheckingInbox(false); }
  }
  const inboxPanel = (importButton, creatorBusy = false) => h("section", { className: "smooth-pets-inbox", "aria-label": "Generated pets" },
    h("div", { className: "smooth-pets-inbox-header" },
      h("div", null, h("strong", null, "Generated pets"),
        h("p", { className: "smooth-pets-creator-help" }, pendingPets.length ?
          "Review a result before adding it." :
          "Local results appear here. You can also import a downloaded pet pack.")),
      h("div", { className: "smooth-pets-create-actions" }, importButton,
        h(ui.Button, { size: "xs", variant: "outline", disabled: busy || creatorBusy || checkingInbox, onClick: checkInbox },
          checkingInbox ? "Checking…" : "Check pet inbox"))),
    h("p", { role: "status", "aria-atomic": true, className: "smooth-pets-inbox-status" }, inboxMessage || inbox?.error),
    pendingPets.length > 0 && h("ul", { className: "smooth-pets-inbox-list" }, pendingPets.map(({ file, name }) =>
      h("li", { key: file },
        h(ui.Button, { size: "xs", variant: "outline", disabled: busy || creatorBusy, async onClick(event) {
          const document = event.currentTarget.ownerDocument;
          setBusy(true);
          setInboxMessage(`Opening ${name}…`);
          try {
            const petName = await openPetInboxPack(file, document);
            setCreatorVersion((version) => version + 1);
            setCreating(true);
            setInboxMessage("");
            setImportMessage(`Review ${petName} before adding it.`);
          } catch (error) { setInboxMessage(error.message || "Couldn’t open the generated pet. Try importing the pack."); }
          finally { setBusy(false); }
        } }, `Review ${name}`)))));
  useLayoutEffect(() => {
    if (!creating && focusAfterAttach) {
      returnToCard();
      setFocusAfterAttach(false);
    }
  }, [creating, focusAfterAttach, selectedPet.id]);
  useLayoutEffect(() => {
    if (!creating && focusCreatorOpener) {
      creatorOpener.current?.focus();
      setFocusCreatorOpener(false);
    }
  }, [creating, focusCreatorOpener]);
  return h("div", { className: "smooth-pets-settings", ref: settings },
    h("nav", { "aria-label": "Desk pet settings sections", className: "smooth-pets-settings-jump" },
      [["agents", "Agent pets"], ["subagents", "Subagents"], ["library", "Pet library"], ["behavior", "Behavior and placement"]]
        .map(([key, label]) => h(ui.Button, { key, size: "xs", variant: "outline", onClick: () => jump(key) }, label))),
    message && h("p", { role: "status", className: "smooth-pets-settings-message" }, message),
    section("agents", "Pet for each agent", h(ui.Section, { title: "Pet for each agent" }, [...providerLabels].map(([key, label]) => {
      const options = [["auto", key === "default" ? "Cursor Calico (default)" : "Automatic"],
        ...pets.map((pet) => [pet.id, pet.name]), ["none", "Hide pet"]];
      const saved = currentPetId(assignments[key]);
      const value = options.some(([id]) => id === saved) ? saved : "auto";
      return row(key, label, selection(label, value, options, (next) => {
        if (next) save("assignments", { ...host.storage.get("assignments", ASSIGNMENTS), [key]: next });
      }), key === "default" ? "Default pet for agents without a matching mascot or assignment."
        : value === "auto" ? "Uses the model’s mascot when available." : undefined);
    }))),
    section("subagents", "Subagents", h(ui.Section, { title: "Subagents" }, row("visibleSubagents", "Show at most",
      selection("Show at most", String(checked.visibleSubagents), Array.from({ length: 11 }, (_, i) => [String(i), String(i)]),
        (value) => { if (value != null) change("visibleSubagents", Number(value)); }),
      "Choose 0 for one main pet. Extra subagents are counted in +N."),
      slider("subagentScale", "Subagent size", 0.4, MAX_PET_SCALE, 0.05, true))),
    section("library", "Pet library", h(ui.Section, { title: "Pet library", headerAction: !creating && h("div", { className: "smooth-pets-create-actions" },
      h(ui.Button, { ref: creatorOpener, size: "xs", variant: "outline", onClick: () => setCreating(true) },
        job || draft ? "Open pet creator" : "Pet generation prompt")) },
      h("input", { ref: input, hidden: true, type: "file", accept: ".png,.webp,.zip,.t3pet",
        async onChange(event) {
          const control = event.currentTarget;
          const file = control.files[0];
          if (!file) return;
          control.value = "";
          setBusy(true);
          setImportMessage("");
          try {
            const result = await importPetFile(file, control.ownerDocument);
            await writePetDraft(result, `sheet-${globalThis.crypto.randomUUID()}`);
            setCreating(true);
            setImportMessage(`Review ${result.pet.name} before adding it.`);
          } catch (error) {
            setImportMessage(error.message || "Couldn’t import the sprite sheet.");
          } finally {
            setBusy(false);
          }
        },
      }),
      h("p", { role: "status", className: "smooth-pets-settings-message smooth-pets-import-message" }, importMessage),
      !creating && inboxPanel(h(ui.Button, { size: "xs", variant: "outline", disabled: busy,
        onClick: () => input.current.click() }, busy ? "Importing…" : "Import pet pack")),
      creating ? h(CustomPetCreator, { key: creatorVersion, ui, job, draft, previous, library, receiver, inbox: inboxPanel, formMemory,
        close: () => { setFocusCreatorOpener(true); setCreating(false); },
        onAttached: (id, name) => { setAudition(id); setImportMessage(`Added ${name} to the library.`); setCreating(false); setFocusAfterAttach(true); } }) :
      h("div", { className: "smooth-pets-audition", "data-pet-section": "audition", tabIndex: -1,
        role: "group", "aria-label": `Preview ${selectedPet.name}` },
        h("div", { className: "smooth-pets-audition-heading" },
          h("strong", { "data-pet-jump-focus": "", tabIndex: -1 }, selectedPet.name),
          h(ui.Button, { size: "xs", variant: "outline", onClick: returnToCard }, "Back to selected pet")),
        h(LibraryAudition, { key: selectedPet.id, pet: selectedPet, receiver, ui,
          receiverControl: selection("Handoff receiver", receiver.id, pets.map((pet) => [pet.id, pet.name]),
            (next) => { if (next) setHandoffGuest(next); }) }),
        h("div", { className: "smooth-pets-audition-assignment" },
          selection("Assign pet to", target, destinations, (next) => { if (next) setDestination(next); }),
          h(ui.Button, { size: "xs", variant: "outline", onClick: () => {
            const confirmation = `Assigned ${selectedPet.name} to ${destinations.find(([key]) => key === target)[1]}.`;
            if (target === "buddy") {
              const current = preferencesOf(host.storage.get("preferences", PREFS));
              save("preferences", { ...current, buddyPet: selectedPet.id },
                current.playmateEnabled ? confirmation : `${confirmation} Enable the playmate in Behavior and placement.`,
                setAssignmentMessage);
            } else {
              save("assignments", { ...host.storage.get("assignments", ASSIGNMENTS), [target]: selectedPet.id },
                confirmation, setAssignmentMessage);
            }
          } }, "Assign pet")),
        h("p", { role: "status", className: "smooth-pets-assignment-message" }, assignmentMessage)),
      !creating && h(LiveLibrary, { ui, pets, selected: selectedPet.id,
        onChoose: (id) => { setAssignmentMessage(""); setAudition(id); jump("audition"); },
        remove: (id) => changePetLibrary((all) => all.filter((item) => item.id !== id))
          .catch(() => setImportMessage("Couldn’t remove the pet. Try again.")) }))),
    section("behavior", "Behavior and placement", h(ui.Section, { title: "Behavior and placement" },
      ...[["hidden", "Hide pets"], ["pinned", "Pin the main pet"], ["quiet", "Quiet mode"], ["playmateEnabled", "Show an idle playmate"]].map(([key, label]) =>
        row(key, label, h(ui.Switch, { checked: checked[key], "aria-label": label, onCheckedChange: (value) => change(key, value) }))),
      row("buddyPet", "Buddy mascot",
        selection("Buddy mascot", pets.some((pet) => pet.id === currentPetId(checked.buddyPet)) ? currentPetId(checked.buddyPet) : "auto",
          [["auto", "Automatic"], ...pets.map((pet) => [pet.id, pet.name])],
          (value) => { if (value != null) change("buddyPet", value === "auto" ? "" : value); }),
        "Used when the idle playmate is enabled."),
      slider("radius", "Roaming radius (pixels)", 40, 220, 10),
      slider("sleepAfter", "Sleep after (seconds)", 15, 180, 5),
      slider("scale", "Main pet size", 0.65, MAX_PET_SCALE, 0.05, true),
      row("home", "Pet home", h(ui.Button, { size: "xs", variant: "outline",
        onClick: () => save(MAIN_HOME_KEY, DEFAULT_HOME) }, "Reset pet home"),
        "Drag the main pet or use its arrow keys to choose where it returns after roaming."),
    )),
  );
}

const hasWindowSlot = host.supportsSlot?.("window.overlay");
host.register(hasWindowSlot ? "window.overlay" : "chat.overlay", hasWindowSlot ? WindowPets : ChatPets);
host.settings(PlacementSettings);
startPetInbox();

