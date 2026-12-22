"use strict";

const { useLayoutEffect, useRef, useState } = host.React;
const h = host.h;
const EMPTY = Object.freeze([]);
const PREFS = Object.freeze({ quiet: false, pinned: false, hidden: false, playmateEnabled: false, buddyPet: "", visibleSubagents: 5, scale: 1, subagentScale: 0.8, ...AMBIENT });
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
    scale: range("scale", 0.65, 2),
    subagentScale: range("subagentScale", 0.4, 2),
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

function actorScale(id, options) {
  return id === "main" || id === "companion" ? options.scale : options.subagentScale;
}

function seatsNear(home, layout, actors, options) {
  const seats = [];
  const offsets = [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,-1],[-1,1],[1,1],[-2,0],[2,0],[-2,-1],[2,-1]];
  if (!home || !layout || layout.unavailable) return seats;
  const occupants = [{ ...home, body: layout.body }];
  const stride = Math.max(options.scale, ...actors.map((actor) => actorScale(actor.id, options)));
  for (const actor of actors) {
    const scale = actorScale(actor.id, options);
    const seatLayout = layoutAtScale(layout, scale);
    if (seatLayout.unavailable) break;
    const obstacles = [...seatLayout.obstacles, ...occupants.map(({ x, y, body }) => ({
      left: x + body.left - 9, right: x + body.right + 9,
      top: y + body.top - 9, bottom: y + body.bottom + 9,
    }))];
    const centerX = PET_WIDTH * (options.scale - scale) / 2;
    const feetY = PET_GROUND * (options.scale - scale);
    let placed;
    for (const [x, y] of offsets) {
      const goal = {
        x: home.x + centerX + x * Math.max(100 * stride, options.radius),
        y: home.y + feetY + y * 96 * stride,
      };
      const seat = safePoint(goal, seatLayout.bounds, obstacles, seatLayout.body);
      if (!seat) continue;
      placed = { ...seat, body: seatLayout.body };
      break;
    }
    if (!placed) break;
    seats.push(placed);
    occupants.push(placed);
  }
  return seats;
}

function petMenu(pets, current, quiet) {
  const names = new Intl.Collator(undefined, { sensitivity: "base" });
  const sorted = [...pets].sort((left, right) => names.compare(left.name, right.name));
  return [
    { id: "switch", label: "Switch pet", icon: "refresh-cw", children: sorted.map((pet) => ({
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

function observePetMenu(document, rect, choices, preview) {
  const view = document.defaultView;
  const selector = ".dropdown-glass[role=menu]";
  const itemSelector = '[role="menuitemradio"],[role="menuitemcheckbox"],[role="menuitem"]';
  const existing = new Set(document.querySelectorAll(selector));
  const events = new AbortController();
  let root;
  let pointer;
  function inspect() {
    if (root?.isConnected) return;
    root = [...document.querySelectorAll(selector)].find((menu) =>
      !existing.has(menu) && menu.querySelector('[role="menuitem"][aria-haspopup]')?.textContent.trim() === "Switch pet");
    // Older hosts do not expose aria-haspopup on their submenu trigger.
    root ??= [...document.querySelectorAll(selector)].find((menu) =>
      !existing.has(menu) && menu.firstElementChild?.textContent.trim().startsWith("Switch pet"));
    if (!root) return;
    root.dataset.smoothPetsMenu = "";
    const bounds = root.getBoundingClientRect();
    const point = menuPoint(rect, view, bounds.width, bounds.height);
    root.style.left = `${point.x}px`;
    root.style.top = `${point.y}px`;
  }

  function reveal(node) {
    const item = node?.closest?.(itemSelector);
    const panel = item?.closest(selector);
    const index = root && panel && panel !== root && !existing.has(panel)
      ? [...panel.querySelectorAll(itemSelector)].indexOf(item) : -1;
    const choice = choices[index];
    preview(choice && item.textContent.trim() === choice.label ? choice.id.slice(4) : null);
  }

  const listener = { capture: true, signal: events.signal };
  document.addEventListener("pointermove", (event) => {
    pointer = [event.clientX, event.clientY];
    reveal(event.target);
  }, listener);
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
  const observer = new MutationObserver(inspect);
  observer.observe(document.body, { childList: true, subtree: true });
  return () => {
    events.abort();
    observer.disconnect();
  };
}

function Actor({ id, extra, label, name, openMenu, greet, scale = 1 }) {
  return h("div", { "data-pet-actor": id, className: extra ? "smooth-pets-actor" : undefined,
    style: { width: PET_WIDTH * scale, height: PET_HEIGHT * scale } },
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
    extra && h("span", { className: "smooth-pets-tag" }, label),
  );
}

function PetScene({ chat, options, pet, pets, home, actors, overflow, overflowWaiting, scale, changePet, cues }) {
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
  const mainScale = useRef(scale);
  const action = actionForChat(chat);

  useLayoutEffect(() => {
    saved.current = home;
    mainScale.current = scale;
    scene.current?.placement.refresh();
  }, [home, scale]);
  useLayoutEffect(() => {
    let active = true;
    const root = element.current;
    const document = root.ownerDocument;
    const inSettings = () => Boolean(document.querySelector(SETTINGS_SURFACE));
    const placement = bindPlacement(root, () => saved.current, (point) => {
      saved.current = point;
      setSaveError(false);
      host.storage.set(MAIN_HOME_KEY, point).catch(() => { if (active && saved.current === point) setSaveError(true); });
    }, () => scene.current?.clock.redraw(), () => Boolean(menu.current), inSettings, () => mainScale.current);
    const behave = createBehavior(placement);
    let activeInput;
    let actorsById = new Map();
    let cachedGeneration;
    let seats = [];
    let buddyAnchor;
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
      if (current !== activeInput) {
        const nodes = [root, layers.current].flatMap((node) => [...node.querySelectorAll("[data-pet-actor]")]);
        const next = new Map();
        for (const node of nodes) {
          const id = node.dataset.petActor;
          const def = id === "main" ? current.pet : current.actors.find((actor) => actor.id === id)?.pet;
          if (!def) continue;
          const size = actorScale(id, current.options);
          const previous = actorsById.get(id);
          if (previous?.node === node && previous.def === def && previous.size === size) next.set(id, previous);
          else {
            const canvas = node.querySelector("canvas");
            const sprite = Boolean(def.data || def.path);
            const rig = createPetPlayer(canvas, "rig", def.color, sprite ? undefined : makeActing(def.id, motionProfile({ form: "animal" })), size);
            if (!sprite) canvas.dataset.petArt = def.id;
            next.set(id, { node, canvas, def, sprite, size, player: sprite ? spritePlayer(canvas, def, rig, () => scene.current?.clock.redraw()) : rig,
              distance: 0, lastPoint: null });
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
        const anchor = layout && safePoint(restingHome(current.home, layout), layout.bounds, layout.obstacles, layout.body);
        seats = current.actors.length ? seatsNear(anchor, layout, current.actors, current.options) : [];
      }
      const buddySeat = current.actors[0]?.id === "companion" ? seats[0] : null;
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
      const cue = blocked ? null : parentCue(current.cues, now, suppressThrough);
      const forms = [current.pet.form, current.actors[0]?.pet.form];
      const result = behave(time, frozen, { status: current.action, identity: current.identity, mascot: current.pet.id,
        options: { ...current.options, home: current.home, scale: current.scale }, partner: buddy, forms, seats,
        mascots: [current.pet.id, current.actors[0]?.pet.id],
        menuOpen: Boolean(menu.current || greeting.current || cue || resetAmbient) });
      resetAmbient = false;
      function render(actor, pose, face, point, effect) {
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
          locomoting && !previewing ? actor.distance / actor.size : undefined, away, accent);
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
      const partnerSeat = partnerIndex < 0 ? null : seats[partnerIndex];
      const partnerSize = partnerIndex < 0 ? current.scale : actorScale(current.actors[partnerIndex].id, current.options);
      const partnerLayout = partnerSeat ? layoutAtScale(layout, partnerSize) : null;
      const partnerDirection = partnerSeat && placement.position
        ? Math.sign(partnerSeat.x - placement.position.x) || 1 : result.face;
      const parentStage = mainCue ? ceremonyAt(cue, now - cue.at, partnerDirection, false) : null;
      const canMeet = partnerSeat && placement.position &&
        Math.abs(partnerSeat.y + BODY.bottom * partnerSize - placement.position.y - BODY.bottom * current.scale) < 20 &&
        !current.options.pinned && !still;
      const meeting = canMeet && {
        x: placement.position.x + PET_WIDTH * (current.scale - partnerSize) / 2 + partnerDirection * 67 * (current.scale + partnerSize) / 2,
        y: partnerSeat.y,
      };
      const safeMeeting = meeting && clearSegment(partnerSeat, meeting, partnerLayout) ? meeting : null;
      const childPet = current.actors[partnerIndex]?.pet;
      const canTouch = contactForm(current.pet.form, current.pet.id) && contactForm(childPet?.form, childPet?.id);
      const gesture = cue?.kind === "success" && safeMeeting
        ? !canTouch ? "bow" : actingSeed(cue.childId) % 2 === 1 ? "high-five" : "celebrate"
        : "celebrate";
      const mainPose = cue?.kind === "success" ? parentStage?.marker || still ? gesture : "present" : CEREMONIES[cue?.kind]?.pose;
      const card = mainCue && !frozen && cue.kind === "delegate" && current.pet.id === "archive-codex"
        ? taskCardBeat(now - cue.at) : null;
      const handoff = mainCue && !frozen && cue.kind === "delegate" && !card ? handoffAccent(now - cue.at) : null;
      render(main, card?.pose ?? (mainCue ? mainPose : result.main), partnerDirection,
        placement.position, card ? { ...card, kind: "task-card" } : handoff ?? result.effect);
      current.actors.forEach((actor, index) => {
        const view = actorsById.get(actor.id);
        if (!view) return;
        const point = actor.id === "companion" ? result.point : seats[index];
        const show = Boolean(point && placement.position && !placement.held);
        view.node.hidden = !show;
        if (!show) return;
        const direction = Math.sign(point.x - placement.position.x) || 1;
        const stage = ceremonyAt(actor.event, now - (actor.event?.at ?? now), direction,
          frozen || Boolean(menu.current) || actor.event?.at <= suppressThrough ||
          current.action === "wait" || current.action === "error");
        const goal = goodMeeting(actor) ? safeMeeting : point;
        const shifted = { x: point.x + stage.x + (goal.x - point.x) * (stage.approach ?? 0), y: point.y };
        const actorLayout = view.size === current.scale ? layout : layoutAtScale(layout, view.size);
        const shown = shifted.x !== point.x && clearSegment(point, shifted, actorLayout) ? shifted : point;
        const pose = actor.id === "companion" ? result.buddy : stage.marker && goodMeeting(actor) ? gesture : stage.pose ?? actor.action;
        view.node.style.transform = `translate3d(${shown.x}px,${shown.y}px,0)`;
        view.node.style.opacity = String(stage.opacity);
        render(view, pose, actor.id === "companion" ? result.buddyFace : -direction, shown);
      });
      function goodMeeting(actor) {
        return safeMeeting && cue?.kind === "success" && actor.event?.key === cue.key;
      }
      const marker = layers.current.querySelector("[data-pet-result]");
      const markContact = mainCue && cue.kind === "success" && gesture === "high-five" && parentStage.contact > 0 && safeMeeting;
      marker.hidden = !markContact;
      if (markContact) {
        const x = (safeMeeting.x + placement.position.x) / 2 + PET_WIDTH * (current.scale + partnerSize) / 4;
        const y = safeMeeting.y + PET_HEIGHT * current.scale * 0.38;
        marker.style.opacity = String(parentStage.contact);
        marker.style.transform = `translate3d(${x}px,${y}px,0) rotate(45deg) scale(${0.65 + 0.35 * parentStage.contact})`;
      }
      const clipped = current.actors.slice(seats.length).filter((actor) => actor.id !== "companion").length;
      const badge = layers.current.querySelector("[data-pet-overflow]");
      badge.hidden = !placement.position || current.overflow + clipped === 0;
      const count = current.overflow + clipped;
      if (badge.dataset.count !== String(count)) {
        badge.dataset.count = count;
        badge.textContent = `+${count}`;
      }
      if (!badge.hidden) badge.style.transform = `translate3d(${placement.position.x + 90 * current.scale}px,${placement.position.y + 69 * current.scale}px,0)`;
    });
    let settingsHidden = false;
    function syncSettings() {
      const next = inSettings();
      if (next === settingsHidden) return;
      settingsHidden = next;
      suppress();
      if (next) {
        clock.setPaused(true);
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
      home, options, action, scale, overflow, previewActor, cues,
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
    const rect = event.currentTarget.getBoundingClientRect();
    const items = petMenu(pets, targetPet.id, options.quiet);
    const dispose = observePetMenu(document, rect, items[0].children, (petId) => {
      setTemporary((previous) => previous?.petId === petId || (!previous && !petId) ? previous :
        petId ? { actorId: id, petId } : null);
    });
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
      h(Actor, { id: "main", openMenu, greet, scale }),
      h("span", { "data-pet-ceremony": "", className: "smooth-pets-ceremony", hidden: true }),
      h("span", { ref: statusRegion, role: "status", "aria-live": "polite", "aria-atomic": true, className: "smooth-pets-sr-only" }),
      action !== "idle" && h("span", { className: "smooth-pets-tag" }, action === "error" ? "Error" : PET_STATUS_LABELS[action]),
      saveError && h("span", { role: "status", className: "smooth-pets-save-error" }, "Pet home couldn’t be saved."),
    ),
    h("div", { ref: layers, className: "smooth-pets-layer" },
      ...actors.map((actor) => h(Actor, { key: actor.id, id: actor.id, extra: true, label: actor.label, name: actor.pet.name, openMenu, greet,
        scale: actorScale(actor.id, options) })),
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
      overflowWaiting: waiting, scale: options.scale, changePet, cues }),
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
        const preview = previewPose(time - start);
        player.set(still ? "idle" : preview.action, time);
        player.frame(time, still, still ? 1 : preview.face);
      }
    });
    const observer = new node.ownerDocument.defaultView.IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) {
          players.delete(target);
        } else if (!players.has(target)) {
          const pet = pets.find((item) => item.id === target.dataset.libraryPet);
          if (!pet) continue;
          const sprite = Boolean(pet.path || pet.data);
          const rig = createPetPlayer(target, "rig", pet.color, sprite ? undefined : makeActing(pet.id, motionProfile({ form: "animal" })));
          if (!sprite) target.dataset.petArt = pet.id;
          const player = sprite ? spritePlayer(target, pet, rig, () => {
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
  const slider = (key, label, min, max, step, percent = false) =>
    row(key, label, h("label", { className: "smooth-pets-slider" },
      h("input", { "aria-label": label, type: "range", min, max, step, value: checked[key],
        "aria-valuetext": percent ? `${Math.round(checked[key] * 100)}%` : undefined,
        onChange: (e) => change(key, Number(e.target.value)) }),
      h("output", null, percent ? `${Math.round(checked[key] * 100)}%` : checked[key])));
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
      const saved = currentPetId(assignments[key]);
      const value = options.some(([id]) => id === saved) ? saved : "auto";
      return row(key, label, selection(label, value, options, (next) => {
        if (next) save("assignments", { ...host.storage.get("assignments", ASSIGNMENTS), [key]: next });
      }), key === "default" ? "Default pet for agents without a matching mascot or assignment." : undefined);
    })),
    h(ui.Section, { title: "Subagents" }, row("visibleSubagents", "Show at most",
      selection("Show at most", String(checked.visibleSubagents), Array.from({ length: 11 }, (_, i) => [String(i), String(i)]),
        (value) => { if (value != null) change("visibleSubagents", Number(value)); }),
      "Choose 0 for one main pet. Extra subagents are counted in +N."),
      slider("subagentScale", "Subagent size", 0.4, 2, 0.05, true)),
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
        selection("Buddy mascot", pets.some((pet) => pet.id === currentPetId(checked.buddyPet)) ? currentPetId(checked.buddyPet) : "auto",
          [["auto", "Automatic"], ...pets.map((pet) => [pet.id, pet.name])],
          (value) => { if (value != null) change("buddyPet", value === "auto" ? "" : value); }),
        "Used when the idle playmate is enabled."),
      slider("radius", "Roaming radius (pixels)", 40, 220, 10),
      slider("sleepAfter", "Sleep after (seconds)", 15, 180, 5),
      slider("scale", "Main pet size", 0.65, 2, 0.05, true),
      row("home", "Pet home", h(ui.Button, { size: "xs", variant: "outline",
        onClick: () => save(MAIN_HOME_KEY, DEFAULT_HOME) }, "Reset pet home"),
        "Drag the pet or focus it with Tab and use the arrow keys to set its home."),
    ),
  );
}

const hasWindowSlot = host.supportsSlot?.("window.overlay");
host.register(hasWindowSlot ? "window.overlay" : "chat.overlay", hasWindowSlot ? WindowPets : ChatPets);
host.settings(PlacementSettings);

