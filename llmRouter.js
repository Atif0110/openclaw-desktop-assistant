const axios = require("axios");
require("./config");

const OLLAMA_BASE_URL = (process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/$/, "");
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "phi3:mini";

function selectedProvider() {
  const configured = (process.env.OPENCLAW_LLM_PROVIDER || "auto").toLowerCase();
  if (configured === "auto") {
    return process.env.OPENAI_API_KEY ? "openai" : "ollama";
  }
  if (configured === "openai" || configured === "ollama") {
    return configured;
  }
  throw new Error("OPENCLAW_LLM_PROVIDER must be auto, openai, or ollama.");
}

async function localLLM(prompt) {
  const response = await axios.post(
    `${OLLAMA_BASE_URL}/api/generate`,
    { model: OLLAMA_MODEL, prompt, stream: false },
    { timeout: 20_000 },
  );
  const answer = response.data?.response;
  if (typeof answer !== "string" || !answer.trim()) {
    throw new Error("Ollama returned an empty response.");
  }
  return answer.trim();
}

async function externalLLM(prompt) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) {
    throw new Error("OPENAI_API_KEY is not configured.");
  }

  const response = await axios.post(
    "https://api.openai.com/v1/chat/completions",
    {
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
      messages: [{ role: "user", content: prompt }],
      max_tokens: 500,
    },
    { headers: { Authorization: `Bearer ${key}` }, timeout: 30_000 },
  );
  const answer = response.data?.choices?.[0]?.message?.content;
  if (typeof answer !== "string" || !answer.trim()) {
    throw new Error("OpenAI returned an empty response.");
  }
  return answer.trim();
}

async function chat(prompt) {
  if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 2_000) {
    throw new TypeError("Message must contain 1 to 2000 characters.");
  }
  return selectedProvider() === "openai" ? externalLLM(prompt) : localLLM(prompt);
}

module.exports = { chat, selectedProvider };
