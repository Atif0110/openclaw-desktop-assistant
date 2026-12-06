const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const test = require("node:test");

test("built-in SQLite is used when the native binding cannot load", (t) => {
  if (!process.versions.node || Number(process.versions.node.split(".")[0]) < 22) {
    t.skip("node:sqlite fallback requires Node.js 22 or later");
    return;
  }

  const script = `
    const Module = require("node:module");
    const load = Module._load;
    Module._load = function(request, parent, isMain) {
      if (request === "better-sqlite3") {
        const error = new Error("native module blocked by policy");
        error.code = "ERR_DLOPEN_FAILED";
        throw error;
      }
      return load.call(this, request, parent, isMain);
    };
    const database = require("./db").db;
    if (database.prepare("SELECT 1 AS value").get().value !== 1) process.exit(1);
    database.close();
  `;
  const result = spawnSync(process.execPath, ["-e", script], {
    cwd: path.join(__dirname, ".."),
    env: { ...process.env, OPENCLAW_DB_PATH: ":memory:" },
    encoding: "utf8",
  });

  assert.equal(result.status, 0, result.stderr || result.stdout);
});
