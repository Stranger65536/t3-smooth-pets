"use strict";

const CUSTOM_LIMIT = 4;
const PET_PACK_LIMIT = 5 * 1024 * 1024;
const NATIVE_ATLAS_SIZE = 4096;
const NATIVE_RIG_JSON_LIMIT = 256 * 1024;
const PET_PACK_NAMES = /^(?:pet\.json|rig\.json|(?:sheet|layers)\.(?:png|webp))$/;

class PetPackError extends Error {}

function packError(message) { throw new PetPackError(message); }

function jsonObject(bytes, label, max = 96 * 1024) {
  if (!bytes?.length || bytes.length > max) packError(`${label} is missing or too large.`);
  let value;
  try { value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
  catch { packError(`${label} must contain valid UTF-8 JSON.`); }
  if (!value || typeof value !== "object" || Array.isArray(value)) packError(`${label} must contain a JSON object.`);
  return value;
}

function crcPetBytes(bytes) {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ -1) >>> 0;
}

async function inflatePetEntry(bytes, expected, view) {
  if (!view.DecompressionStream) packError("This host cannot open compressed pet packs. Import the sprite sheet or use an uncompressed ZIP.");
  const stream = new view.Blob([bytes]).stream().pipeThrough(new view.DecompressionStream("deflate-raw"));
  const reader = stream.getReader();
  const out = new Uint8Array(expected);
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.length > expected) packError("A pet pack entry expanded beyond its declared size.");
      out.set(value, length);
      length += value.length;
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  if (length !== expected) packError("A pet pack entry is incomplete.");
  return out;
}

async function readPetZip(bytes, view) {
  if (bytes.length < 22 || bytes.length > PET_PACK_LIMIT) packError("Choose a pet pack under 5 MiB.");
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (p) => data.getUint16(p, true);
  const u32 = (p) => data.getUint32(p, true);
  const nameAt = (p, length) => new TextDecoder().decode(bytes.subarray(p, p + length));
  const invalid = () => packError("The pet pack ZIP structure is invalid.");
  let end = bytes.length - 22;
  for (; end >= Math.max(0, bytes.length - 65557); end--) {
    if (u32(end) === 0x06054b50 && end + 22 + u16(end + 20) === bytes.length) break;
  }
  if (end < Math.max(0, bytes.length - 65557) || u16(end + 4) || u16(end + 6)) invalid();
  const count = u16(end + 10);
  let pos = u32(end + 16);
  const directory = pos;
  if (count < 2 || count > 4 || count !== u16(end + 8) || pos + u32(end + 12) !== end) invalid();
  const files = new Map();
  const ranges = [];
  let total = 0;
  for (let i = 0; i < count; i++) {
    if (pos + 46 > end || u32(pos) !== 0x02014b50) invalid();
    const flags = u16(pos + 8), method = u16(pos + 10), checksum = u32(pos + 16);
    const packed = u32(pos + 20), size = u32(pos + 24);
    const nameLength = u16(pos + 28), offset = u32(pos + 42);
    const next = pos + 46 + nameLength + u16(pos + 30) + u16(pos + 32);
    if (next > end || u16(pos + 34) || offset + 30 > directory || u32(offset) !== 0x04034b50) invalid();
    const name = nameAt(pos + 46, nameLength);
    if (!PET_PACK_NAMES.test(name) || files.has(name)) packError("Pet packs can only contain declared manifest, sheet and rig files.");
    if ((flags & ~0x080e) || ![0, 8].includes(method) || flags !== u16(offset + 6) ||
      method !== u16(offset + 8) || nameLength !== u16(offset + 26) || name !== nameAt(offset + 30, nameLength)) invalid();
    const start = offset + 30 + nameLength + u16(offset + 28);
    if (!size || start + packed > directory || ranges.some(([lo, hi]) => offset < hi && start + packed > lo) ||
      (total += size) > PET_PACK_LIMIT) invalid();
    ranges.push([offset, start + packed]);
    const source = bytes.subarray(start, start + packed);
    const content = method === 0 ? source : await inflatePetEntry(source, size, view);
    if (content.length !== size || crcPetBytes(content) !== checksum) packError(`The pet pack entry ${name} is damaged.`);
    files.set(name, content);
    pos = next;
  }
  if (pos !== end) invalid();
  return files;
}

function writePetZip(files) {
  const encoder = new TextEncoder();
  const entries = [...files].map(([name, bytes]) => ({ name: encoder.encode(name), bytes, crc: crcPetBytes(bytes) }));
  const localLength = entries.reduce((n, e) => n + 30 + e.name.length + e.bytes.length, 0);
  const directoryLength = entries.reduce((n, e) => n + 46 + e.name.length, 0);
  const out = new Uint8Array(localLength + directoryLength + 22);
  const data = new DataView(out.buffer);
  const set16 = (p, v) => data.setUint16(p, v, true);
  const set32 = (p, v) => data.setUint32(p, v, true);
  let local = 0, dir = localLength;
  for (const { name, bytes, crc } of entries) {
    set32(local, 0x04034b50); set16(local + 4, 20); set32(local + 14, crc);
    set32(local + 18, bytes.length); set32(local + 22, bytes.length); set16(local + 26, name.length);
    out.set(name, local + 30); out.set(bytes, local + 30 + name.length);
    set32(dir, 0x02014b50); set16(dir + 4, 20); set16(dir + 6, 20);
    set32(dir + 16, crc); set32(dir + 20, bytes.length); set32(dir + 24, bytes.length);
    set16(dir + 28, name.length); set32(dir + 42, local); out.set(name, dir + 46);
    local += 30 + name.length + bytes.length;
    dir += 46 + name.length;
  }
  set32(dir, 0x06054b50); set16(dir + 8, entries.length); set16(dir + 10, entries.length);
  set32(dir + 12, directoryLength); set32(dir + 16, localLength);
  return out;
}

function petManifest(value) {
  const native = value.schemaVersion === 2 && value.format === "native-rig";
  const legacy = value.schemaVersion === 1 && value.format === "legacy-8x11";
  const color = (input) => typeof input === "string" && /^#[0-9a-f]{6}$/i.test(input);
  const paper = value.paper;
  if ((!native && !legacy) ||
    typeof value.name !== "string" || !value.name.trim() || value.name.length > 48 ||
    (legacy && !/^sheet\.(png|webp)$/.test(value.sheet)) ||
    (native && (Object.keys(value).some((key) => !["schemaVersion", "format", "name", "rig", "facing", "sampling", "behavior", "paper"].includes(key)) ||
      value.rig !== "rig.json" || !color(paper?.stock) || !color(paper?.accent) ||
      Object.keys(paper).some((key) => !["stock", "accent", "motion"].includes(key)) ||
      !["glide", "toss", "slide"].includes(paper?.motion))) || !["left", "right"].includes(value.facing) ||
    !["pixel", "smooth"].includes(value.sampling) || !["grounded", "floating"].includes(value.behavior) ||
    (value.rig !== undefined && value.rig !== "rig.json")) {
    packError("The pet manifest has an unsupported preset or invalid settings.");
  }
  return { schemaVersion: value.schemaVersion, format: value.format, name: value.name.trim(),
    ...(legacy ? { sheet: value.sheet } : { paper: { stock: paper.stock, accent: paper.accent, motion: paper.motion } }),
    facing: value.facing, sampling: value.sampling, behavior: value.behavior, ...(value.rig ? { rig: value.rig } : {}) };
}

function atlasInk(image, document) {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(image, 0, 0);
  const { width, height } = image;
  const stride = width + 1;
  const sums = new Uint32Array(stride * (height + 1));
  const rowsPerRead = 64;
  for (let top = 0; top < height; top += rowsPerRead) {
    const rows = Math.min(rowsPerRead, height - top);
    const pixels = ctx.getImageData(0, top, width, rows).data;
    for (let y = 0; y < rows; y++) {
      let row = 0;
      const offset = (top + y) * stride;
      for (let x = 0; x < width; x++) {
        row += Number(pixels[(y * width + x) * 4 + 3] >= 32);
        sums[offset + stride + x + 1] = row + sums[offset + x + 1];
      }
    }
  }
  canvas.width = 0;
  return ([x, y, w, h]) => {
    const top = y * stride;
    const bottom = (y + h) * stride;
    return sums[bottom + x + w] - sums[bottom + x] - sums[top + x + w] + sums[top + x] > 0;
  };
}

function inspectRigRaster(raw, image, document, sampling) {
  const hasInk = atlasInk(image, document);
  const canvas = document.createElement("canvas");
  canvas.width = 120;
  canvas.height = 100;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingEnabled = sampling !== "pixel";
  return validatePetRig(raw, image.width, image.height, hasInk, (layers, clip, age) => {
    ctx.clearRect(0, 0, 120, 100);
    for (const part of layers) {
      const key = rigLayerPose(part, clip, age);
      paintRigLayer(ctx, image, part, key.region, key.pose);
    }
    const pixels = ctx.getImageData(0, 0, 120, 100).data;
    let ink = 0;
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] >= 32 && ++ink === 4) return true;
    return false;
  });
}

async function petRaster(bytes, filename, document, exact = false, inspect, atlasSize = 2048) {
  const view = document.defaultView;
  const mime = filename.endsWith(".png") ? "image/png" : "image/webp";
  const signature = filename.endsWith(".png") ? bytes?.[0] === 137 : bytes?.[0] === 82;
  const [w, h] = bytes ? sheetSize(bytes) : [];
  if (!signature || !w || !h || bytes.length > LEGACY_LIMIT ||
      (exact ? w !== SHEET_WIDTH || h !== SHEET_HEIGHT : w > atlasSize || h > atlasSize)) {
    packError(exact ? "The sheet must be a 1536 × 2288 PNG or WebP under 2 MiB." :
      `The layer atlas must be a PNG or WebP up to ${atlasSize} × ${atlasSize} and under 2 MiB.`);
  }
  let image;
  const blob = new view.Blob([bytes], { type: mime });
  try { image = await view.createImageBitmap(blob); }
  catch { packError(`Couldn’t decode ${filename}.`); }
  let inspected;
  try {
    if (image.width !== w || image.height !== h) packError(`The decoded dimensions of ${filename} do not match its header.`);
    if (exact) {
      const sample = document.createElement("canvas");
      sample.width = 24 * 8;
      sample.height = 26 * 11;
      const ctx = sample.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(image, 0, 0, sample.width, sample.height);
      const pixels = ctx.getImageData(0, 0, sample.width, sample.height).data;
      for (const [clip, [row, count]] of Object.entries(LEGACY_ROWS)) {
        for (let frame = 0; frame < count; frame++) {
          let clear = false, ink = false;
          for (let y = row * 26; y < (row + 1) * 26 && !(clear && ink); y++) {
            for (let x = frame * 24; x < (frame + 1) * 24; x++) {
              const alpha = pixels[(y * sample.width + x) * 4 + 3];
              clear ||= alpha < 20;
              ink ||= alpha > 130;
            }
          }
          if (!clear || !ink) packError(`${clip}, frame ${frame + 1}, needs visible art on a transparent background.`);
        }
      }
    } else if (inspect) inspected = inspect(image);
  } finally { image.close(); }
  const data = await new Promise((resolve, reject) => {
    const reader = new view.FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(`Couldn’t read ${filename}.`));
    reader.readAsDataURL(blob);
  });
  return { data, inspected };
}

async function validatePetPack(files, document) {
  const manifest = petManifest(jsonObject(files.get("pet.json"), "pet.json", 4096));
  if (manifest.schemaVersion === 2) {
    if (files.size !== 3) packError("Native packs must contain exactly pet.json, rig.json and one layer atlas.");
    const raw = jsonObject(files.get("rig.json"), "rig.json", NATIVE_RIG_JSON_LIMIT);
    if (raw.version !== 2 || !/^layers\.(png|webp)$/.test(raw.atlas)) packError("Native packs require rig version 2 and layers.png or layers.webp.");
    try {
      const atlas = await petRaster(files.get(raw.atlas), raw.atlas, document, false,
        (image) => inspectRigRaster(raw, image, document, manifest.sampling), NATIVE_ATLAS_SIZE);
      return { pet: { name: manifest.name, manifest, rig: atlas.inspected, rigData: atlas.data,
        form: manifest.behavior === "floating" ? "hover" : "animal" }, warning: "" };
    } catch (error) { packError(error.message); }
  }
  const sheet = await petRaster(files.get(manifest.sheet), manifest.sheet, document, true);
  const pet = { name: manifest.name, data: sheet.data, manifest,
    form: manifest.behavior === "floating" ? "hover" : "animal" };
  if (!manifest.rig && files.size !== 2) packError("Sprite packs must contain only pet.json and the sprite sheet.");
  if (manifest.rig) {
    const { rig: omitted, ...spriteManifest } = manifest;
    pet.manifest = spriteManifest;
    try {
      if (files.size !== 4) packError("Layered packs need rig.json and a layer atlas.");
      const raw = jsonObject(files.get("rig.json"), "rig.json");
      if (raw.version !== 1 || !/^layers\.(png|webp)$/.test(raw.atlas)) packError("Sprite sheet packs require rig version 1 and layers.png or layers.webp.");
      const atlas = await petRaster(files.get(raw.atlas), raw.atlas, document, false,
        (image) => inspectRigRaster(raw, image, document, manifest.sampling));
      pet.rig = atlas.inspected;
      pet.rigData = atlas.data;
      pet.manifest = manifest;
    } catch (error) {
      return { pet, warning: error.message };
    }
  }
  return { pet, warning: "" };
}

async function importPetFile(file, document) {
  if (!/\.(?:t3pet|zip)$/i.test(file.name)) {
    const pet = await importSheet(file, document);
    return { pet, warning: "", exportWarning: await legacyPetExportWarning(pet, document) };
  }
  const stream = await readPetStream(file);
  if (stream) return importStreamedPet(file, stream, document);
  if (file.size > PET_PACK_LIMIT) packError("Choose a pet pack under 5 MiB.");
  return validatePetPack(await readPetZip(new Uint8Array(await file.arrayBuffer()), document.defaultView), document);
}

async function legacyPetExportWarning(pet, document) {
  if (pet.manifest || pet.stream) return "";
  const filename = pet.data.startsWith("data:image/png") ? "sheet.png" : "sheet.webp";
  try { await petRaster(petDataBytes(pet.data, document.defaultView), filename, document, true); }
  catch (error) { return error.message; }
  return "";
}

function petDataBytes(data, view) {
  return Uint8Array.from(view.atob(data.split(",")[1]), (ch) => ch.charCodeAt(0));
}

function encodeCustomPet(pet, view) {
  const encoder = new TextEncoder();
  const manifest = { schemaVersion: 1, format: "legacy-8x11", facing: "right", sampling: "pixel",
    behavior: "grounded", ...(pet.data ? { sheet: pet.data.startsWith("data:image/png") ? "sheet.png" : "sheet.webp" } : {}),
    ...pet.manifest, name: pet.name };
  const files = new Map([["pet.json", encoder.encode(JSON.stringify(manifest))]]);
  if (manifest.sheet) files.set(manifest.sheet, petDataBytes(pet.data, view));
  if (pet.rig && pet.rigData) {
    const clips = Object.fromEntries(Object.entries(pet.rig.clips).map(([name, clip]) => {
      const tracks = Object.fromEntries(Object.entries(clip.tracks).map(([layer, keys]) => [layer,
        keys.map(({ at, pose, region, ease }) => ({ at, pose,
          ...(region ? { region } : {}), ...(ease === "smooth" ? {} : { ease }),
        })),
      ]));
      return [name, { ...clip, still: pet.rig.version === 1 && clip.still === clip.duration ? undefined : clip.still, tracks }];
    }));
    files.set("rig.json", encoder.encode(JSON.stringify({ ...pet.rig, clips })));
    files.set(pet.rig.atlas, petDataBytes(pet.rigData, view));
  }
  return writePetZip(files);
}

async function validatePetExport(pet, document) {
  if (pet.stream) {
    const file = await petStreamStorage(document.defaultView, "get", pet.stream.key);
    if (!file) packError("The streamed pet file is missing. Import the original pack again.");
    return file;
  }
  const bytes = encodeCustomPet(pet, document.defaultView);
  const validated = await validatePetPack(await readPetZip(bytes, document.defaultView), document);
  if (validated.warning) packError(validated.warning);
  return bytes;
}

if (typeof module === "object" && module.exports) module.exports = { readPetZip, writePetZip, petManifest };
