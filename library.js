"use strict";

const LEGACY_ROWS = { idle: [0, 6], walk: [1, 8], greet: [3, 4], "high-five": [4, 5], error: [5, 8], wait: [6, 6], work: [7, 6] };
const LEGACY_LIMIT = 2 * 1024 * 1024;
const SHEET_WIDTH = 1536;
const SHEET_HEIGHT = 2288;

function sheetSize(bytes) {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (offset) => String.fromCharCode(...bytes.subarray(offset, offset + 4));
  if (bytes.length >= 24 && data.getUint32(0) === 0x89504e47 && tag(12) === "IHDR") {
    return [data.getUint32(16), data.getUint32(20)];
  }
  if (bytes.length < 25 || tag(0) !== "RIFF" || tag(8) !== "WEBP") return [];
  const format = tag(12);
  if (format === "VP8L" && bytes[20] === 0x2f) {
    const bits = data.getUint32(21, true);
    return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
  }
  if (bytes.length < 30) return [];
  if (format === "VP8X") {
    const size = (offset) => 1 + bytes[offset] + (bytes[offset + 1] << 8) + (bytes[offset + 2] << 16);
    return [size(24), size(27)];
  }
  if (format === "VP8 " && bytes[23] === 0x9d && bytes[24] === 1 && bytes[25] === 0x2a) {
    return [data.getUint16(26, true) & 0x3fff, data.getUint16(28, true) & 0x3fff];
  }
  return [];
}

async function importSheet(file, document) {
  if (!file || file.size > LEGACY_LIMIT || !["image/png", "image/webp"].includes(file.type)) {
    throw new Error("Choose a PNG or WebP under 2 MiB.");
  }
  const [width, height] = sheetSize(new Uint8Array(await file.slice(0, 32).arrayBuffer()));
  if (width !== SHEET_WIDTH || height !== SHEET_HEIGHT) {
    throw new Error("Choose a 1536 × 2288 sprite sheet with 8 columns and 11 rows.");
  }
  const data = await new Promise((resolve, reject) => {
    const reader = new document.defaultView.FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Couldn’t read the image."));
    reader.readAsDataURL(file);
  });
  const image = new document.defaultView.Image();
  image.src = data;
  await image.decode();
  if (image.naturalWidth !== SHEET_WIDTH || image.naturalHeight !== SHEET_HEIGHT) {
    throw new Error("Choose a 1536 × 2288 sprite sheet with 8 columns and 11 rows.");
  }
  return { id: `sheet-${document.defaultView.crypto.randomUUID()}`, name: file.name.replace(/\.[^.]+$/, "").slice(0, 48) || "Imported pet", data };
}

if (typeof module === "object" && module.exports) module.exports = { sheetSize };

function legacyPlayer(canvas, pet, fallback) {
  const image = new canvas.ownerDocument.defaultView.Image();
  const ctx = canvas.getContext("2d");
  let action = "idle";
  let started = 0;
  if (/^data:image\/(png|webp);base64,/.test(pet.data)) image.src = pet.data;
  return {
    set(next, time) {
      fallback.set(next, time);
      if (next !== action) {
        action = next;
        started = time;
      }
    },
    frame(time, still) {
      if (image.naturalWidth !== SHEET_WIDTH || image.naturalHeight !== SHEET_HEIGHT) {
        fallback.frame(time, still);
        return;
      }
      const [row, count] = LEGACY_ROWS[action] ?? LEGACY_ROWS.idle;
      const first = still || action === "sleep";
      const column = first ? 0 : Math.floor((time - started) / 125) % count;
      ctx.clearRect(0, 0, PET_WIDTH, PET_HEIGHT);
      ctx.drawImage(image, column * 192, row * 208, 192, 208, 15, 0, 90, 98);
    },
  };
}

function resolvePet(pets, assignments, key) {
  return pets.find((pet) => pet.id === assignments[key]) ??
    pets.find((pet) => pet.id === assignments.default) ?? COMPANIONS[0];
}
