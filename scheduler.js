const cron = require("node-cron");
const { db } = require("./db");
const { getAgents } = require("./agentManager");

function createScheduler(database = db, logger = console) {
  const jobs = new Map();

  function runDryRun(agent) {
    if (agent.sandbox !== 1 && agent.sandbox !== true) {
      logger.warn(`Skipped agent ${agent.id}: live actions are disabled.`);
      return;
    }

    try {
      const config = JSON.parse(agent.config);
      if (config.sandbox !== true) {
        logger.warn(`Skipped agent ${agent.id}: invalid dry-run configuration.`);
        return;
      }
      database.prepare("INSERT INTO logs(agent_id, message) VALUES (?, ?)")
        .run(agent.id, "Scheduled dry run completed; no external action was taken.");
    } catch (error) {
      logger.error(`Agent ${agent.id} dry run failed: ${error.message}`);
    }
  }

  function scheduleAgent(agent) {
    if (jobs.has(agent.id)) {
      jobs.get(agent.id).stop();
    }
    if ((agent.sandbox !== 1 && agent.sandbox !== true) || !cron.validate(agent.schedule)) {
      logger.warn(`Skipped agent ${agent.id}: unsupported schedule or live mode.`);
      return null;
    }

    const job = cron.schedule(agent.schedule, () => runDryRun(agent), { timezone: "UTC" });
    jobs.set(agent.id, job);
    return job;
  }

  function start() {
    for (const agent of getAgents(database)) {
      scheduleAgent(agent);
    }
    return scheduleAgent;
  }

  function stop() {
    for (const job of jobs.values()) {
      job.stop();
    }
    jobs.clear();
  }

  return { start, scheduleAgent, stop };
}

module.exports = { createScheduler };
