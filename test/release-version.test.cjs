const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const test = require("node:test");

const script = join(__dirname, "../tools/bump-release-version.cjs");

test("the release helper bumps the patch and rejects a prerelease without rewriting it", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "smooth-pets-release-test-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const path = join(cwd, "plugin.json");
  const manifest = { id: "t3-smooth-pets", version: "0.5.99", permissions: ["ui", "system"] };
  const run = () => spawnSync(process.execPath, [script], { cwd, encoding: "utf8" });

  writeFileSync(path, JSON.stringify(manifest));
  const release = run();
  assert.equal(release.status, 0, release.stderr);
  assert.equal(release.stdout.trim(), "0.5.100");
  assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), { ...manifest, version: "0.5.100" });

  const prerelease = JSON.stringify({ ...manifest, version: "0.5.99-beta.1" });
  writeFileSync(path, prerelease);
  const rejected = run();
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /stable major\.minor\.patch version/);
  assert.equal(readFileSync(path, "utf8"), prerelease);
});
