"use strict";

const { useEffect, useRef } = host.React;
const h = host.h;

function actionForChat(chat) {
  if (chat?.awaiting) return "wait";
  if (chat?.working) return "work";
  if (chat?.error) return "error";
  return "idle";
}

function PetCanvas({ action, kind }) {
  const canvas = useRef(null);
  const scene = useRef(null);
  useEffect(() => {
    const player = createPetPlayer(canvas.current, kind);
    const clock = connectPetClock(canvas.current.ownerDocument, (time, still) => player.frame(time, still));
    scene.current = { player, clock };
    return () => {
      scene.current = null;
      clock.dispose();
    };
  }, [kind]);
  useEffect(() => {
    const { player, clock } = scene.current;
    player.set(action, clock.time);
    clock.redraw();
  }, [action, kind]);
  return h("canvas", { ref: canvas, width: PET_WIDTH, height: PET_HEIGHT, "aria-hidden": true });
}

function WindowPets({ chat }) {
  const kind = host.storage.use("prototype", "rig");
  const action = actionForChat(chat);
  return h("div", { className: "smooth-pets-overlay", "data-pet-action": action },
    h(PetCanvas, { action, kind }),
  );
}

function ChatPets(chat) {
  return chat.embedded ? null : h(WindowPets, { chat });
}

function PrototypeSettings() {
  const kind = host.storage.use("prototype", "rig");
  const [message, setMessage] = host.React.useState("");
  return h("div", null,
    h("label", null, "Animation prototype ", h("select", {
      value: kind,
      onChange(event) {
        setMessage("");
        host.storage.set("prototype", event.target.value).catch(() => setMessage("Couldn’t save the animation choice."));
      },
    }, h("option", { value: "rig" }, "Rigged"), h("option", { value: "frames" }, "Authored frames"))),
    message && h("p", { role: "status" }, message),
  );
}

if (host.supportsSlot?.("window.overlay")) {
  host.register("window.overlay", WindowPets);
} else {
  host.register("chat.overlay", ChatPets);
}
host.settings(PrototypeSettings);
