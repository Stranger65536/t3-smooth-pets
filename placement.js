"use strict";

const DEFAULT_HOME = Object.freeze({ x: 0.87, y: 0.94 });
const clampHome = (value) => Math.min(1, Math.max(0, value));
const BODY = { left: 24, top: 12, right: 99, bottom: 88 };
const RIG_BODY = { left: 0, top: 0, right: 120, bottom: 100 };
const PET_GROUND = 90;
const COMPOSER = "[data-chat-composer-main-surface], [data-chat-composer-surface]";
const DRAG_THRESHOLD = 5;
const MODALS = '[role="dialog"][aria-modal="true"], [role="alertdialog"], dialog:modal';
const SETTINGS_SURFACE = '[role="dialog"][data-app-modal]:has([data-settings-page-scroll])';
const CONTROLS = [
  "button", 'a[href]', "input", "select", "textarea", "summary", "[contenteditable]:not([contenteditable=false])",
  '[role="button"]:not([data-pet-hit])', '[role="menu"]', '[role="listbox"]', '[role="combobox"]', '[role="tab"]',
  '[data-slot="sidebar-trigger"]', COMPOSER, MODALS,
].join(",");

function homePoint(home, bounds) {
  return {
    x: bounds.left + clampHome(Number.isFinite(home?.x) ? home.x : DEFAULT_HOME.x) * (bounds.right - bounds.left),
    y: bounds.top + clampHome(Number.isFinite(home?.y) ? home.y : DEFAULT_HOME.y) * (bounds.bottom - bounds.top),
  };
}

function composerPerch(home, layout) {
  if (!layout.composer || home?.x !== DEFAULT_HOME.x || home?.y !== DEFAULT_HOME.y) return null;
  const scale = layout.body.right / (layout.rig ? RIG_BODY.right : BODY.right);
  const { left, right, top } = layout.composer;
  const minimum = Math.max(layout.bounds.left, left);
  const maximum = Math.min(layout.bounds.right, right - PET_WIDTH * scale);
  const y = top - (layout.rig ? RIG_BODY.bottom : PET_GROUND) * scale;
  return minimum <= maximum && y >= layout.bounds.top && y <= layout.bounds.bottom
    ? { left: minimum, right: maximum, y } : null;
}

function restingHome(home, layout) {
  const perch = composerPerch(home, layout);
  if (!perch) return homePoint(home, layout.bounds);
  return { x: perch.left + (perch.right - perch.left) * home.x, y: perch.y };
}

function normalizedHome(point, bounds, previous) {
  return {
    x: bounds.right === bounds.left ? (previous?.x ?? DEFAULT_HOME.x) : clampHome((point.x - bounds.left) / (bounds.right - bounds.left)),
    y: bounds.bottom === bounds.top ? (previous?.y ?? DEFAULT_HOME.y) : clampHome((point.y - bounds.top) / (bounds.bottom - bounds.top)),
  };
}

function safePoint(point, bounds, obstacles, body = BODY) {
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const x = clamp(point.x, bounds.left, bounds.right);
  const y = clamp(point.y, bounds.top, bounds.bottom);
  // Expand each native control by the pet's visible footprint. A placement
  // then collides only when the canvas origin lands inside an expanded rect.
  const blocked = obstacles.map((rect) => ({
    left: rect.left - body.right, right: rect.right - body.left,
    top: rect.top - body.bottom, bottom: rect.bottom - body.top,
  }));
  if (!blocked.some((r) => x > r.left && x < r.right && y > r.top && y < r.bottom)) return { x, y };
  const xs = new Set([x, bounds.left, bounds.right]);
  const ys = new Set([y, bounds.top, bounds.bottom]);
  for (const r of blocked) {
    if (r.left >= bounds.left && r.left <= bounds.right) xs.add(r.left);
    if (r.right >= bounds.left && r.right <= bounds.right) xs.add(r.right);
    if (r.top >= bounds.top && r.top <= bounds.bottom) ys.add(r.top);
    if (r.bottom >= bounds.top && r.bottom <= bounds.bottom) ys.add(r.bottom);
  }
  let best = null;
  let distance = Infinity;
  for (const px of xs) {
    const dx = (px - x) ** 2;
    if (dx >= distance) continue;
    const vertical = blocked.filter((r) => px > r.left && px < r.right);
    for (const py of ys) {
      const d = dx + (py - y) ** 2;
      if (d >= distance || vertical.some((r) => py > r.top && py < r.bottom)) continue;
      best = { x: px, y: py };
      distance = d;
    }
  }
  return best;
}

function clearSegment(from, to, layout) {
  if (!from || !to || layout.unavailable) return false;
  const { bounds, obstacles, body = BODY } = layout;
  if ([from, to].some(({ x, y }) => x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom)) return false;
  return !obstacles.some((rect) => {
    const ranges = [
      [from.x, to.x, rect.left - body.right, rect.right - body.left],
      [from.y, to.y, rect.top - body.bottom, rect.bottom - body.top],
    ];
    let enter = 0;
    let leave = 1;
    for (const [start, end, lo, hi] of ranges) {
      if (start === end) {
        if (start <= lo || start >= hi) return false;
        continue;
      }
      const a = (lo - start) / (end - start);
      const b = (hi - start) / (end - start);
      enter = Math.max(enter, Math.min(a, b));
      leave = Math.min(leave, Math.max(a, b));
    }
    return enter < leave;
  });
}

function layoutAtScale(layout, scale, pet) {
  const { left, top, right, bottom } = layout.area;
  const width = PET_WIDTH * scale, height = PET_HEIGHT * scale;
  const rig = Boolean(pet?.rig);
  const envelope = rig ? RIG_BODY : BODY;
  return {
    ...layout,
    scale,
    rig,
    bounds: { left, top, right: Math.max(left, right - width), bottom: Math.max(top, bottom - height) },
    body: { left: envelope.left * scale, top: envelope.top * scale, right: envelope.right * scale, bottom: envelope.bottom * scale },
    unavailable: layout.modal || right - left < width || bottom - top < height,
  };
}

function fitPetLayout(areaLayout, scale, pet) {
  const requested = layoutAtScale(areaLayout, scale, pet);
  if (scale <= 2 || requested.modal) return requested;

  const fits = (layout) => !layout.unavailable &&
    safePoint(homePoint(DEFAULT_HOME, layout.bounds), layout.bounds, layout.obstacles, layout.body);
  if (fits(requested)) return requested;

  // Find the largest safe size in 5% steps without changing the saved size.
  let low = 20;
  let high = Math.floor(Math.min(scale, (areaLayout.area.right - areaLayout.area.left) / PET_WIDTH,
    (areaLayout.area.bottom - areaLayout.area.top) / PET_HEIGHT) * 20);
  let best = layoutAtScale(areaLayout, 1, pet);
  while (low <= high) {
    const step = Math.floor((low + high) / 2);
    const candidate = layoutAtScale(areaLayout, step / 20, pet);
    if (fits(candidate)) {
      best = candidate;
      low = step + 1;
    } else high = step - 1;
  }
  return best;
}

function bindPlacement(element, readHome, saveHome, onLayout, menuOpen, hidden, readScale, readPet) {
  const document = element.ownerDocument;
  const view = document.defaultView;
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  let drag = null;
  let suppressClick = false;
  let position = null;
  let scheduled = 0;
  let generation = 0;
  let layout;
  let protectedNodes = new Set();
  const controlSizes = new view.ResizeObserver(schedule);

  function measure() {
    const root = document.documentElement;
    const viewport = view.visualViewport;
    const left = 4 + (viewport?.offsetLeft ?? 0);
    const top = 36 + (viewport?.offsetTop ?? 0);
    const right = (viewport?.width ?? root.clientWidth) + left - 8;
    const bottom = (viewport?.height ?? root.clientHeight) + top - 40;
    const obstacles = [];
    const visibleControls = new Set();
    let modal = false;
    let composer = null;
    let mainComposer = false;
    for (const node of document.querySelectorAll(CONTROLS)) {
      if (element.contains(node) || (menuOpen?.() && node.closest('[role="menu"]')) || node.matches(SETTINGS_SURFACE)) continue;
      const rect = node.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0 || rect.right < left || rect.left > right || rect.bottom < top || rect.top > bottom) continue;
      const style = view.getComputedStyle(node);
      if (style.visibility !== "visible" || style.pointerEvents === "none") continue;
      if (node.matches(MODALS)) modal = true;
      if (node.matches(COMPOSER) && !node.closest(SETTINGS_SURFACE)) {
        const main = node.hasAttribute("data-chat-composer-main-surface");
        if (!mainComposer) {
          composer = rect;
          mainComposer = main;
        }
      }
      obstacles.push(rect);
      visibleControls.add(node);
    }
    for (const node of protectedNodes) if (!visibleControls.has(node)) controlSizes.unobserve(node);
    for (const node of visibleControls) if (!protectedNodes.has(node)) controlSizes.observe(node);
    protectedNodes = visibleControls;
    return fitPetLayout({ area: { left, top, right, bottom }, obstacles, modal, composer }, readScale(), readPet?.());
  }

  function paint(point) {
    position = point;
    element.style.visibility = point ? "" : "hidden";
    if (point) element.style.transform = `translate3d(${point.x}px, ${point.y}px, 0)`;
  }

  function refresh(keepPosition = false) {
    if (hidden?.()) return;
    const previous = layout;
    layout = measure();
    generation++;
    if (drag?.active) finish(false, layout);
    else {
      drag = null;
      const savedHome = readHome();
      let target = restingHome(savedHome, layout);
      const perch = composerPerch(savedHome, layout);
      const oldPerch = previous && composerPerch(savedHome, previous);
      if (keepPosition === true && position) {
        if (perch && oldPerch) target = { x: Math.min(perch.right, Math.max(perch.left, position.x)), y: perch.y };
        else if (!perch && !oldPerch) target = position;
      }
      paint(layout.unavailable ? null : safePoint(target, layout.bounds, layout.obstacles, layout.body));
    }
    onLayout?.();
  }

  function schedule() {
    if (scheduled || drag) return;
    scheduled = view.requestAnimationFrame(() => {
      scheduled = 0;
      if (!drag) refresh(true);
    });
  }

  function finish(commit, nextLayout = measure()) {
    if (!drag) return;
    const previous = drag;
    drag = null;
    if (!previous.active) return;
    layout = nextLayout;
    generation++;
    delete element.dataset.dragging;
    if (previous.hit.hasPointerCapture(previous.id)) previous.hit.releasePointerCapture(previous.id);
    const point = commit && !layout.unavailable && safePoint(previous.desired, layout.bounds, layout.obstacles, layout.body);
    if (point) {
      paint(point);
      saveHome(normalizedHome(point, layout.bounds, readHome()));
    } else {
      paint(layout.unavailable ? null : safePoint(previous.origin, layout.bounds, layout.obstacles, layout.body));
    }
  }

  document.addEventListener("pointerdown", (event) => {
    if (event.button === 0) suppressClick = false;
    if (drag || !position || event.defaultPrevented || !event.isPrimary || event.button !== 0 ||
        event.target.closest?.(CONTROLS) || view.getComputedStyle(element).visibility !== "visible") return;
    const hit = event.target.closest?.("[data-pet-hit]");
    if (!hit || !element.contains(hit)) return;
    const x = event.clientX - position.x;
    const y = event.clientY - position.y;
    const layout = measure();
    const { body } = layout;
    if (layout.unavailable || x < body.left || x > body.right || y < body.top || y > body.bottom) return;
    drag = { id: event.pointerId, hit, x, y, layout, origin: position, desired: position, active: false };
  }, { ...options, capture: true });

  function track(event) {
    const desired = { x: event.clientX - drag.x, y: event.clientY - drag.y };
    if (!drag.active) {
      if (Math.hypot(desired.x - drag.origin.x, desired.y - drag.origin.y) < DRAG_THRESHOLD) return;
      try {
        // Touch already captures the hit target implicitly. Moving capture up
        // to the overlay would emit a lost capture on the child mid-gesture.
        drag.hit.setPointerCapture(event.pointerId);
      } catch {
        drag = null;
        return;
      }
      drag.active = true;
      suppressClick = true;
      element.dataset.dragging = "true";
      generation++;
    }
    drag.desired = desired;
    paint(safePoint(desired, drag.layout.bounds, drag.layout.obstacles, drag.layout.body));
    event.preventDefault();
  }

  element.addEventListener("click", (event) => {
    if (!suppressClick || event.detail === 0) return;
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, { ...options, capture: true });

  document.addEventListener("pointermove", (event) => {
    if (drag?.id !== event.pointerId) return;
    if (event.pointerType === "touch" || (event.buttons & 1)) track(event);
    else finish(false);
  }, { ...options, capture: true });
  document.addEventListener("pointerup", (event) => {
    if (drag?.id !== event.pointerId) return;
    const moved = drag.active;
    if (moved) track(event);
    finish(moved);
    if (!moved) return;
    event.preventDefault();
    event.stopPropagation();
  }, { ...options, capture: true });
  document.addEventListener("pointercancel", (event) => {
    if (drag?.id === event.pointerId) finish(false);
  }, { ...options, capture: true });
  document.addEventListener("lostpointercapture", (event) => {
    if (drag?.id === event.pointerId && event.target === drag.hit) finish(false);
  }, { ...options, capture: true });
  document.addEventListener("keydown", (event) => {
    if (drag && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      finish(false);
    }
  }, { ...options, capture: true });
  element.addEventListener("keydown", (event) => {
    const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!position || !direction || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    event.stopPropagation();
    const layout = measure();
    if (layout.unavailable) return;
    // Step past a control if it occupies the next few pixels in this direction.
    for (let step = event.shiftKey ? 40 : 12; step <= 160; step += 12) {
      const target = { x: position.x + direction[0] * step, y: position.y + direction[1] * step };
      const point = safePoint(target, layout.bounds, layout.obstacles, layout.body);
      if (!point || (point.x - position.x) * direction[0] + (point.y - position.y) * direction[1] < 1) continue;
      paint(point);
      saveHome(normalizedHome(point, layout.bounds, readHome()));
      break;
    }
  }, options);
  view.addEventListener("blur", () => finish(false), options);
  view.addEventListener("resize", refresh, options);
  view.addEventListener("hashchange", () => refresh(true), options);
  view.visualViewport?.addEventListener("resize", refresh, options);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) finish(false);
    else refresh(true);
  }, options);
  document.addEventListener("scroll", schedule, { ...options, capture: true });
  const observer = new MutationObserver((changes) => {
    const hasControl = (node) => node.nodeType === 1 && !(menuOpen?.() && node.closest('[role="menu"]')) &&
      (node.matches(CONTROLS) || node.querySelector(CONTROLS));
    const affectsControls = changes.some(({ target, addedNodes, removedNodes, type }) =>
      !element.contains(target) && (type === "attributes" ? hasControl(target) :
        [...addedNodes, ...removedNodes].some(hasControl)));
    if (!affectsControls) return;
    if (drag && document.querySelector(MODALS)) finish(false);
    else schedule();
  });
  observer.observe(document.body, { childList: true, subtree: true, attributeFilter: ["aria-modal", "aria-expanded", "open", "role"] });
  refresh();
  return {
    refresh,
    cancelDrag() {
      if (drag?.active) paint(drag.origin);
      const previous = drag;
      drag = null;
      delete element.dataset.dragging;
      if (previous?.hit.hasPointerCapture(previous.id)) previous.hit.releasePointerCapture(previous.id);
    },
    get layout() { return layout; },
    get position() { return position; },
    get generation() { return generation; },
    get held() { return Boolean(drag); },
    move(point) { if (!drag) paint(point); },
    dispose() {
      listeners.abort();
      observer.disconnect();
      controlSizes.disconnect();
      view.cancelAnimationFrame(scheduled);
      if (drag?.hit.hasPointerCapture(drag.id)) drag.hit.releasePointerCapture(drag.id);
    },
  };
}

if (typeof module === "object" && module.exports) {
  module.exports = { homePoint, restingHome, layoutAtScale, normalizedHome, safePoint, clearSegment };
}
