const path = require("node:path");
const express = require("express");

const { db } = require("./db");
const { chat, selectedProvider } = require("./llmRouter");
const { createAgent, getAgents } = require("./agentManager");
const { createScheduler } = require("./scheduler");

function createApp({
  database = db,
  chatAssistant = chat,
  providerName = selectedProvider,
  onAgentCreated = () => {},
} = {}) {
  const app = express();
  let pendingAgent = null;

  app.disable("x-powered-by");
  app.use(express.json({ limit: "16kb" }));

  app.get("/", (_req, res) => {
    res.sendFile(path.join(__dirname, "ui", "index.html"));
  });

  app.get("/health", (_req, res) => {
    let provider = "unavailable";
    try {
      provider = providerName();
    } catch {}
    res.json({ status: "ok", provider, live_actions_enabled: false });
  });

  app.post("/chat", async (req, res) => {
    const message = req.body?.message;
    if (typeof message !== "string" || !message.trim() || message.length > 1000) {
      return res.status(400).json({ error: "Message must contain 1 to 1000 characters." });
    }

    const normalized = message.trim().toLowerCase();
    if (normalized.includes("setup")) {
      return res.json({
        reply: "OpenClaw does not install software automatically. Follow the manual setup steps in the README, then check /health.",
      });
    }

    if (normalized.includes("trending")) {
      pendingAgent = {
        name: "Trending dry-run",
        type: "post",
        content: "Review trending OpenClaw topics (simulation only).",
        schedule: "*/5 * * * *",
        sandbox: true,
      };
      return res.json({
        reply: "Demo preview: a five-minute scheduled task will write a dry-run log. It does not discover trends or publish content. Reply 'approve' to save this simulated job, or 'cancel' to discard it.",
      });
    }

    if (normalized.includes("hashtag")) {
      pendingAgent = {
        name: "Hashtag dry-run",
        type: "comment",
        content: "Review OpenClaw hashtag content (simulation only).",
        schedule: "*/10 * * * *",
        sandbox: true,
      };
      return res.json({
        reply: "Demo preview: a ten-minute scheduled task will write a dry-run log. It does not search for or comment on posts. Reply 'approve' to save this simulated job, or 'cancel' to discard it.",
      });
    }

    if (normalized === "approve") {
      if (!pendingAgent) {
        return res.json({ reply: "There is no pending agent preview to approve." });
      }
      try {
        const agent = createAgent(pendingAgent, database);
        onAgentCreated(agent);
        pendingAgent = null;
        return res.json({ reply: "Dry-run job saved. Scheduled runs only write local logs; no browser or social platform is contacted." });
      } catch (error) {
        console.error("Could not save agent configuration:", error.message);
        return res.status(400).json({ error: "The agent configuration could not be saved." });
      }
    }

    if (normalized === "cancel") {
      pendingAgent = null;
      return res.json({ reply: "Agent preview discarded." });
    }

    try {
      return res.json({ reply: await chatAssistant(message.trim()) });
    } catch {
      return res.status(503).json({
        error: "The language model is unavailable. Start Ollama or configure OPENAI_API_KEY, then try again.",
      });
    }
  });

  app.get("/agents", (_req, res) => {
    const agents = getAgents(database).map((agent) => ({
      id: agent.id,
      name: agent.name,
      schedule: agent.schedule,
      sandbox: agent.sandbox === 1,
    }));
    res.json({ agents });
  });

  app.get("/logs", (req, res) => {
    const rawLimit = req.query.limit === undefined ? "100" : req.query.limit;
    const limit = Number(rawLimit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000) {
      return res.status(400).json({ error: "limit must be an integer from 1 to 1000." });
    }
    const logs = database.prepare(
      "SELECT id, agent_id, message, created_at FROM logs ORDER BY id DESC LIMIT ?",
    ).all(limit);
    return res.json({ logs });
  });

  app.use((error, _req, res, _next) => {
    if (error instanceof SyntaxError && "body" in error) {
      return res.status(400).json({ error: "Request body must be valid JSON." });
    }
    if (error.status === 413) {
      return res.status(413).json({ error: "Request body exceeds the 16 KB limit." });
    }
    console.error("Request failed:", error.message);
    return res.status(500).json({ error: "Request could not be completed." });
  });

  app.use((_req, res) => res.status(404).json({ error: "Route not found." }));
  return app;
}

function startServer({ port = Number(process.env.PORT || 3001), database = db } = {}) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new TypeError("PORT must be an integer from 1 to 65535.");
  }

  const scheduler = createScheduler(database);
  const app = createApp({
    database,
    onAgentCreated: scheduler.scheduleAgent,
  });
  const server = app.listen(port, "127.0.0.1", () => {
    console.log(`OpenClaw is listening at http://127.0.0.1:${port}`);
  });
  scheduler.start();
  return { server, scheduler };
}

if (require.main === module) {
  startServer();
}

module.exports = { app: createApp(), createApp, startServer };
