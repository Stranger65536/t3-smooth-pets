const { readFileSync, writeFileSync } = require("node:fs");

const manifest = JSON.parse(readFileSync("plugin.json", "utf8"));
const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(manifest.version);
if (!match) throw new Error("plugin.json must contain a stable major.minor.patch version");

const [, major, minor, patch] = match;
manifest.version = `${major}.${minor}.${BigInt(patch) + 1n}`;
writeFileSync("plugin.json", JSON.stringify(manifest, null, 2) + "\n");
console.log(manifest.version);
