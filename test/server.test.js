const assert = require("node:assert/strict");
const { once } = require("node:events");
const test = require("node:test");

const { createDatabase } = require("../db");
const { createApp } = require("../server");
const { createAgent } = require("../agentManager");

async function withServer(options, run) {
  const server = createApp(options).listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    options.database.close();
  }
}

test("health reports local provider without claiming live actions", async () => {
  const database = createDatabase(":memory:");
  await withServer({ database, providerName: () => "ollama" }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/health`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      status: "ok",
      provider: "ollama",
      live_actions_enabled: false,
    });
  });
});

test("root serves the interactive local workbench", async () => {
  const database = createDatabase(":memory:");
  await withServer({ database }, async (baseUrl) => {
    const response = await fetch(baseUrl);
    const html = await response.text();

    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /text\/html/);
    assert.match(html, /LOCAL WORKBENCH/);
    assert.match(html, /dry-run only/);
    assert.match(html, /focus-visible/);
    assert.match(html, /Skip to conversation/);
    assert.match(html, /id="main-content" tabindex="-1"/);
  });
});

test("agent preview requires approval and saves only a sandbox job", async () => {
  const database = createDatabase(":memory:");
  let scheduled = null;
  await withServer({
    database,
    providerName: () => "ollama",
    onAgentCreated: (agent) => { scheduled = agent; },
  }, async (baseUrl) => {
    const preview = await fetch(`${baseUrl}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "create a trending job" }),
    });
    assert.equal(preview.status, 200);
    assert.match((await preview.json()).reply, /does not discover trends or publish content/);
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM agents").get().count, 0);

    const approval = await fetch(`${baseUrl}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "approve" }),
    });
    assert.equal(approval.status, 200);
    assert.equal(scheduled.sandbox, true);
    assert.equal(scheduled.schedule, "*/5 * * * *");

    const logs = await fetch(`${baseUrl}/logs?limit=10`);
    assert.deepEqual((await logs.json()).logs, []);
    assert.equal((await fetch(`${baseUrl}/createAgent`, { method: "POST" })).status, 404);
    assert.equal((await fetch(`${baseUrl}/setKey`, { method: "POST" })).status, 404);
  });
});

test("chat validates input and hides provider failures", async () => {
  const database = createDatabase(":memory:");
  await withServer({
    database,
    providerName: () => "ollama",
    chatAssistant: async () => { throw new Error("private provider response"); },
  }, async (baseUrl) => {
    const invalid = await fetch(`${baseUrl}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "  " }),
    });
    assert.equal(invalid.status, 400);

    const unavailable = await fetch(`${baseUrl}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "hello" }),
    });
    assert.equal(unavailable.status, 503);
    const result = await unavailable.json();
    assert.match(result.error, /language model is unavailable/);
    assert.doesNotMatch(JSON.stringify(result), /private provider response/);
  });
});

test("JSON requests over the configured size limit return 413", async () => {
  const database = createDatabase(":memory:");
  await withServer({ database }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "x".repeat(20_000) }),
    });

    assert.equal(response.status, 413);
    assert.deepEqual(await response.json(), { error: "Request body exceeds the 16 KB limit." });
  });
});

test("agent input rejects live execution and unsupported schedules", () => {
  const database = createDatabase(":memory:");
  assert.throws(() => createAgent({
    name: "unsafe",
    type: "post",
    content: "send a post",
    schedule: "*/5 * * * *",
    sandbox: false,
  }, database), /Live actions are not implemented/);
  assert.throws(() => createAgent({
    name: "too frequent",
    type: "comment",
    content: "comment",
    schedule: "* * * * * *",
    sandbox: true,
  }, database), /supported five or ten minute schedule/);
  database.close();
});

test("logs endpoint validates and caps query limits", async () => {
  const database = createDatabase(":memory:");
  await withServer({ database, providerName: () => "ollama" }, async (baseUrl) => {
    assert.equal((await fetch(`${baseUrl}/logs?limit=1001`)).status, 400);
    assert.equal((await fetch(`${baseUrl}/logs?limit=5.5`)).status, 400);
  });
});
