const cron = require("node-cron");
const { db } = require("./db");

const ALLOWED_SCHEDULES = new Set(["*/5 * * * *", "*/10 * * * *"]);
const ALLOWED_TYPES = new Set(["post", "comment"]);

function validateAgent(agent) {
  if (!agent || typeof agent !== "object" || Array.isArray(agent)) {
    throw new TypeError("Agent configuration must be an object.");
  }

  if (typeof agent.name !== "string" || !agent.name.trim() || agent.name.length > 100) {
    throw new TypeError("Agent name must contain 1 to 100 characters.");
  }

  if (!ALLOWED_TYPES.has(agent.type)) {
    throw new TypeError("Agent type must be post or comment.");
  }

  if (typeof agent.content !== "string" || !agent.content.trim() || agent.content.length > 1000) {
    throw new TypeError("Agent content must contain 1 to 1000 characters.");
  }

  if (!ALLOWED_SCHEDULES.has(agent.schedule) || !cron.validate(agent.schedule)) {
    throw new TypeError("Choose a supported five or ten minute schedule.");
  }

  if (agent.sandbox !== true) {
    throw new TypeError("Live actions are not implemented; agents must stay in dry-run mode.");
  }
}

function createAgent(agent, database = db) {
  validateAgent(agent);
  const record = {
    name: agent.name.trim(),
    type: agent.type,
    content: agent.content.trim(),
    schedule: agent.schedule,
    sandbox: true,
  };

  const result = database.prepare(`
    INSERT INTO agents(name, config, schedule, sandbox)
    VALUES (?, ?, ?, 1)
  `).run(record.name, JSON.stringify(record), record.schedule);

  return { id: Number(result.lastInsertRowid), ...record };
}

function getAgents(database = db) {
  return database.prepare("SELECT * FROM agents ORDER BY id").all();
}

module.exports = { createAgent, getAgents, validateAgent };
