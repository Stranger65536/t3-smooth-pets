"use strict";

// Seeded, identical timing for the same input across visual profiles.
const sequence = [
  [0, "idle"], [950, "walk"], [1750, "turn"], [2050, "walk"],
  [2950, "work"], [3410, "wait"], [4600, "sleep"], [6100, "present"],
  [6850, "arrive"], [7450, "work"], [8230, "celebrate"], [9250, "recover"],
  [10500, "retreat"], [11400, "bow"], [12250, "hop"], [13050, "turn"], [13850, "idle"],
];
const interruption = [[0, "walk"], [370, "turn"], [500, "work"],
  [605, "wait"], [780, "walk"], [1200, "arrive"], [1440, "recover"], [1990, "idle"]];
const sustained = [[0, "idle"], [150000, "work"], [300000, "wait"], [450000, "sleep"]];
const theatre = [[0, "idle"], [480, "theatrical acting"], [2680, "work"]];
const rest = [[0, "idle"], [550, "sleep"], [3700, "idle"]];
let cues = sequence;
let zero = 0;
let clock;
const replayPets = [...MASCOT_CATALOG, ...COMPANIONS];
const lanes = ["archive-codex", "desk-clawd", "desk-moffy", "desk-dafeiyu"].map((id) => {
  const section = document.createElement("section");
  section.className = "lane";
  const title = document.createElement("h2");
  const select = document.createElement("select");
  select.setAttribute("aria-label", "Choose mascot");
  for (const pet of replayPets) {
    const option = new Option(pet.name, pet.id);
    select.add(option);
  }
  select.value = id;
  title.append(select);
  const arena = document.createElement("div");
  arena.className = "arena";
  const canvas = document.createElement("canvas");
  canvas.width = PET_WIDTH;
  canvas.height = PET_HEIGHT;
  arena.append(canvas);
  section.append(title, arena);
  document.querySelector("#lanes").append(section);
  const lane = { player: null, canvas, arena, serial: 0, id };
  async function load() {
    const revision = ++lane.serial;
    const pet = replayPets.find((item) => item.id === select.value);
    const art = pet.path ? new Image() : null;
    if (art) {
      art.src = "../" + pet.path;
      await art.decode();
    }
    if (revision !== lane.serial) return;
    lane.id = pet.id;
    lane.pet = pet;
    const rig = createPetPlayer(canvas, "rig", pet.color, art ? undefined : makeActing(pet.id, motionProfile({ form: "animal" })));
    if (!art) canvas.dataset.petArt = pet.id;
    lane.player = art ? spritePlayer(canvas, pet, rig, null, art) : rig;
    clock?.redraw();
  }
  select.addEventListener("change", () => load().catch(console.error));
  load().catch(console.error);
  return lane;
});

const output = document.querySelector("#cue");
function durationOf(cues) {
  return cues === sustained ? 600000 : cues.at(-1)[0] + 1800;
}

function draw(now, still) {
  const time = Math.max(0, now - zero) % durationOf(cues);
  const [start, action] = cues.findLast(([at]) => at <= time);
  const movingReplay = cues === sequence || cues === interruption;
  const face = movingReplay && time >= (cues === sequence ? 1750 : 370) ? -1 : 1;
  const startWalk = cues === sequence ? 950 : 0;
  const turnAt = cues === sequence ? 1750 : 370;
  const resumeAt = cues === sequence ? 2050 : 780;
  const outward = Math.max(0, Math.min(turnAt - startWalk, time - startWalk)) * 0.082;
  const inward = Math.min(outward, Math.max(0, time - resumeAt) * 0.085);
  const travel = movingReplay ? outward - inward : 0;
  if (output.value !== action) output.value = action;
  for (const lane of lanes) {
    if (cues === theatre) {
      const age = time - start;
      const performing = action === "theatrical acting" && !still;
      const card = performing && lane.id === "archive-codex" ? taskCardBeat(age) : null;
      const crumb = performing && lane.id === "desk-clawd" ? crumbBeat(age) : null;
      lane.canvas.style.transform = `translateX(${18 * (crumb?.travel ?? 0)}px)`;
      lane.player?.set(card?.pose ?? crumb?.pose ?? (action === "work" ? "work" : "idle"), now);
      lane.player?.frame(now, still, 1, crumb ? age * .04 : undefined, 0,
        card ? { ...card, kind: "task-card" } : crumb && { kind: "crumb", age, travel: crumb.travel });
      continue;
    }
    const rear = cues === sequence && start === 13050 ? Math.min(1, (time - start) / 510) : 0;
    lane.canvas.style.transform = `translate(${still ? 0 : travel}px, ${still ? 0 : -16 * rear}px)`;
    const loopOffset = now - time;
    lane.player?.set(action, loopOffset + start);
    const impact = still || !lane.pet ? null : landingAccent(lane.pet, action, time - start);
    lane.player?.frame(now, still, face, outward + inward, rear, impact);
  }
}
clock = connectPetClock(document, draw);
function replay(next) {
  cues = next;
  zero = clock.time;
  clock.redraw();
}
document.querySelector("#replay").addEventListener("click", () => replay(sequence));
document.querySelector("#interruption").addEventListener("click", () => replay(interruption));
document.querySelector("#theatre").addEventListener("click", () => replay(theatre));
document.querySelector("#sleep").addEventListener("click", () => replay(rest));
document.querySelector("#sustained").addEventListener("click", () => replay(sustained));
document.querySelector("#next-pose").addEventListener("click", () => {
  const elapsed = (clock.time - zero) % durationOf(cues);
  const next = cues.find(([at]) => at > elapsed)?.[0] ?? 0;
  zero = clock.time - next;
  clock.redraw();
});
document.querySelector("#hide-cue").addEventListener("click", (event) => {
  output.hidden = !output.hidden;
  event.currentTarget.setAttribute("aria-pressed", String(output.hidden));
});
