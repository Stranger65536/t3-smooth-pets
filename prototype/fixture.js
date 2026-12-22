"use strict";

const normal = [
  [0, "idle"], [740, "walk", 1], [1420, "turn", -1], [1580, "walk", -1],
  [2100, "work"], [2850, "wait"], [3400, "idle"], [3820, "sleep"],
  [5180, "idle"], [5660, "greet"], [6280, "approach"], [7000, "high-five"],
  [7640, "separate"], [8400, "idle"],
];
const interrupted = [
  [0, "idle"], [540, "walk", 1], [850, "turn", -1], [970, "work"],
  [1100, "wait"], [1240, "error"], [1430, "idle"], [1580, "sleep"], [1690, "work"],
  [3100, "greet"], [3540, "approach"], [4260, "high-five"], [4500, "error"],
  [4800, "separate"], [5500, "idle"],
];

const lanes = [...document.querySelectorAll(".lane")].map((lane) => {
  const canvases = [...lane.querySelectorAll("canvas")];
  const arena = lane.querySelector(".arena");
  const item = {
    canvases,
    width: arena.clientWidth,
    arena,
    players: canvases.map((canvas, index) => createPetPlayer(canvas, lane.dataset.kind, index ? "blue" : "orange")),
  };
  const observer = new ResizeObserver(([entry]) => {
    item.width = entry.contentRect.width;
    clock.redraw();
  });
  observer.observe(arena);
  return item;
});

const indicator = document.querySelector("#action");
const pause = document.querySelector("#pause");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let sequence = normal;
let start = 0;
let pausedAt = null;
let actionIndex = -1;
let x = [0.12, 0.9];
let facing = 1;
let widthScale = 1;
let previous = 0;

function draw(now, still) {
  const time = (pausedAt ?? now) - start;
  // In reduced motion, pausing and replays stay at their first pose until a
  // deliberate step. The playback never starts an animation loop in that mode.
  const index = sequence.findLastIndex(([at]) => time >= at);
  const [at, action, direction = 1] = sequence[index];
  if (actionIndex !== index) {
    actionIndex = index;
    indicator.value = action[0].toUpperCase() + action.slice(1);
    const paired = action === "greet" || action === "high-five";
    const travel = action === "approach" || action === "separate";
    if (travel) facing = action === "approach" ? 1 : -1;
    if (action === "walk") facing = direction;
    for (const { players } of lanes) {
      players[0].set(travel ? "walk" : action, at, index === 0);
      players[1].set(travel ? "walk" : paired ? action : "idle", at, index === 0);
    }
  }
  const delta = still ? 0 : time - previous;
  previous = time;
  if (action === "walk") x[0] = clampUnit(x[0] + direction * delta * 0.00056 * easeOut((time - at) / 160));
  const turnPhase = action === "turn" ? clampUnit((time - at) / 160) : 0;
  const turnWidth = 1 - 0.36 * Math.sin(Math.PI * turnPhase);
  widthScale = still ? turnWidth : widthScale + (turnWidth - widthScale) * clampUnit(delta / 40);
  if (turnPhase >= 0.5) facing = direction;
  if (action === "approach" || action === "separate") {
    const closing = action === "approach";
    const curve = easeOut((time - at) / 690);
    x = closing ? [0.12 + curve * 0.38, 0.9 - curve * 0.4] : [0.5 - curve * 0.38, 0.5 + curve * 0.4];
  }
  for (const { canvases, players, width } of lanes) {
    const range = Math.max(0, width - PET_WIDTH);
    canvases[0].style.transform = `translateX(${x[0] * range}px) scaleX(${facing * widthScale})`;
    // Align the painted palm endpoints on the shared high-five frame.
    const distance = width > 200 ? 67 : Math.min(67, range / 2);
    canvases[1].style.transform = `translateX(${Math.min(range, x[1] * range + (1 - Math.abs(x[1] - x[0]) / 0.8) * distance)}px) scaleX(${action === "separate" ? 1 : -1})`;
    players.forEach((player) => player.frame(time, still));
  }
}

const clock = connectPetClock(document, draw);

function replay(next) {
  sequence = next;
  start = clock.time;
  pausedAt = null;
  actionIndex = -1;
  x = [0.12, 0.9];
  facing = 1;
  widthScale = 1;
  previous = 0;
  pause.textContent = "Pause";
  if (reducedMotion.matches) {
    pausedAt = start;
    pause.textContent = "Next pose";
  }
  clock.redraw();
}

document.querySelector("#replay").addEventListener("click", () => replay(normal));
document.querySelector("#interrupt").addEventListener("click", () => replay(interrupted));
pause.addEventListener("click", () => {
  if (reducedMotion.matches) {
    pausedAt = start + sequence[(actionIndex + 1) % sequence.length][0];
    clock.redraw();
    return;
  }
  if (pausedAt === null) {
    pausedAt = clock.time;
    pause.textContent = "Resume";
  } else {
    start += clock.time - pausedAt;
    pausedAt = null;
    pause.textContent = "Pause";
  }
});
reducedMotion.addEventListener("change", () => replay(sequence));
replay(normal);
