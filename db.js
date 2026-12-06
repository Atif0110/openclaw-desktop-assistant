const fs = require("node:fs");
const path = require("node:path");
require("./config");

const defaultPath = process.env.OPENCLAW_DB_PATH || path.join(__dirname, "data", "app.db");

function openDatabase(filePath) {
  try {
    const BetterSqlite3 = require("better-sqlite3");
    return new BetterSqlite3(filePath);
  } catch (error) {
    const missingBinding = String(error.message).includes("Could not locate the bindings file");
    if (!missingBinding && error.code !== "ERR_DLOPEN_FAILED") {
      throw error;
    }
    const { DatabaseSync } = require("node:sqlite");
    return new DatabaseSync(filePath);
  }
}

function createDatabase(filePath = defaultPath) {
  if (filePath !== ":memory:") {
    fs.mkdirSync(path.dirname(path.resolve(filePath)), { recursive: true });
  }

  const database = openDatabase(filePath);
  database.exec("PRAGMA foreign_keys = ON");
  database.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS agents (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      config TEXT NOT NULL,
      schedule TEXT NOT NULL,
      sandbox INTEGER NOT NULL DEFAULT 1 CHECK (sandbox IN (0, 1))
    );

    CREATE TABLE IF NOT EXISTS logs (
      id INTEGER PRIMARY KEY,
      agent_id INTEGER NOT NULL,
      message TEXT NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (agent_id) REFERENCES agents(id)
    );

    CREATE INDEX IF NOT EXISTS idx_logs_created_at ON logs(created_at DESC, id DESC);
  `);

  return database;
}

const db = createDatabase();

module.exports = { db, createDatabase };
