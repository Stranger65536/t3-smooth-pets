"use strict";

const { useEffect, useRef } = host.React;
const h = host.h;

function actionForChat(chat) {
  if (chat?.awaiting) return "wait";
  if (chat?.working) return "work";
  if (chat?.error) return "error";
  return "idle";
}

function PetCanvas({ action }) {
  const canvas = useRef(null);
  const scene = useRef(null);
  useEffect(() => {
    const player = createPetPlayer(canvas.current, "rig");
    const clock = connectPetClock(canvas.current.ownerDocument, (time, still) => player.frame(time, still));
    scene.current = { player, clock };
    return () => {
      scene.current = null;
      clock.dispose();
    };
  }, []);
  useEffect(() => {
    const { player, clock } = scene.current;
    player.set(action, clock.time);
    clock.redraw();
  }, [action]);
  return h("canvas", { ref: canvas, width: PET_WIDTH, height: PET_HEIGHT, "aria-hidden": true });
}

function WindowPets({ chat }) {
  const home = host.storage.use("home", DEFAULT_HOME);
  const saved = useRef(home);
  const element = useRef(null);
  const placement = useRef(null);
  const [saveError, setSaveError] = host.React.useState(false);
  const action = actionForChat(chat);
  host.React.useLayoutEffect(() => {
    saved.current = home;
    placement.current?.refresh();
  }, [home]);
  host.React.useLayoutEffect(() => {
    let active = true;
    let revision = 0;
    const controller = bindPlacement(element.current, () => saved.current, (point) => {
      const version = ++revision;
      saved.current = point;
      setSaveError(false);
      host.storage.set("home", point).catch(() => {
        if (active && version === revision) setSaveError(true);
      });
    });
    placement.current = controller;
    return () => {
      active = false;
      controller.dispose();
      placement.current = null;
    };
  }, []);
  return h("div", { ref: element, className: "smooth-pets-overlay", tabIndex: 0,
    "aria-label": "Pet. Use the arrow keys to move and save its home.", "data-pet-action": action },
    h(PetCanvas, { action }),
    saveError && h("span", { role: "status", className: "smooth-pets-save-error" }, "Pet home couldn’t be saved."),
  );
}

function ChatPets(chat) {
  return chat.embedded ? null : h(WindowPets, { chat });
}

function PlacementSettings() {
  const [message, setMessage] = host.React.useState("");
  return h("div", null,
    h("p", null, "Drag the pet to set its home, or focus it with Tab and use the arrow keys."),
    h("button", { type: "button",
      onClick() {
        setMessage("");
        host.storage.set("home", DEFAULT_HOME).catch(() => setMessage("Couldn’t save the default home."));
      },
    }, "Reset pet home"),
    message && h("p", { role: "status" }, message),
  );
}

if (host.supportsSlot?.("window.overlay")) {
  host.register("window.overlay", WindowPets);
} else {
  host.register("chat.overlay", ChatPets);
}
host.settings(PlacementSettings);
