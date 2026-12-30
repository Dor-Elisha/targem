import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI } from "@google/genai";
import OpenAI from "openai";
import type { ModelClient } from "@/engine/model";
import { ANTHROPIC, AnthropicModel } from "@/providers/models/anthropic";
import { GEMINI, GeminiModel } from "@/providers/models/gemini";
import { OPENAI, OpenAIModel } from "@/providers/models/openai";

type Env = Record<string, string | undefined>;

/** In order of preference, for a person who has several keys. */
export const COMPANIES = { anthropic: ANTHROPIC, openai: OPENAI, gemini: GEMINI } as const;
export type ProviderId = keyof typeof COMPANIES;
export const PROVIDER_IDS = Object.keys(COMPANIES) as ProviderId[];

export type ModelChoice = { provider: ProviderId; model: string; apiKey: string };

const [ANTHROPIC_KEY, ...OTHER_KEYS] = PROVIDER_IDS.map((id) => COMPANIES[id].keyName);
export const NO_KEY = `No API key. Add ${ANTHROPIC_KEY}, ${OTHER_KEYS.join(" or ")} to .env.local and restart.`;

/** The company follows from the key that was filled in. Returns null when there is none. */
export function chooseModel(env: Env = process.env, only?: ProviderId): ModelChoice | null {
  for (const provider of only ? [only] : PROVIDER_IDS) {
    const { keyName, model } = COMPANIES[provider];
    const apiKey = env[keyName]?.trim();
    if (apiKey) return { provider, model: env.TARGEM_MODEL?.trim() || model, apiKey };
  }
  return null;
}

export function createModel({ provider, model, apiKey }: ModelChoice, deadline?: AbortSignal): ModelClient {
  switch (provider) {
    case "anthropic":
      return new AnthropicModel(new Anthropic({ apiKey }), model, deadline);
    case "openai":
      return new OpenAIModel(new OpenAI({ apiKey }), model, deadline);
    case "gemini":
      return new GeminiModel(new GoogleGenAI({ apiKey, vertexai: false }), model, deadline);
  }
}
