import "server-only";

import { ApiError, GoogleGenAI } from "@google/genai";
import { z } from "zod";

import { getDb } from "@/db/client";
import { aiRuns } from "@/db/schema";
import { env, isConfigured } from "@/lib/env";
import { createPrivacyFilter, restoreDeep } from "@/lib/privacy";
import { listPrivacyTerms } from "@/server/services/privacy-terms";

// The only module that talks to Gemini. Every call:
//   1. passes all text through the privacy filter,
//   2. asks for JSON matching a Zod schema and validates the reply,
//   3. walks the model fallback chain (GEMINI_MODELS) until one answers,
//   4. records metadata for each attempt (never prompt/response text) in ai_runs.

export type AiPurpose = (typeof aiRuns.$inferInsert)["purpose"];

export type AiErrorCode =
  | "not_configured"
  | "invalid_key"
  | "rate_limited"
  | "timeout"
  | "blocked"
  | "invalid_response"
  | "api_error";

const USER_MESSAGES: Record<AiErrorCode, string> = {
  not_configured: "AI isn't set up yet. Add GEMINI_API_KEY to .env.",
  invalid_key: "Gemini rejected the API key. Check GEMINI_API_KEY in .env.",
  rate_limited: "Every Gemini model is rate limited right now. Try again in a minute.",
  timeout: "Gemini took too long to answer. Try again.",
  blocked: "Gemini declined to answer this one.",
  invalid_response: "Gemini returned something unexpected. Try again.",
  api_error: "Gemini had a problem. Try again later.",
};

export class AiError extends Error {
  constructor(
    readonly code: AiErrorCode,
    /** HTTP status from the API, when there was one. */
    readonly status?: number,
  ) {
    super(USER_MESSAGES[code]);
    this.name = "AiError";
  }
}

/** Errors worth trying the next model for. Blocks and a bad key would fail everywhere. */
const TRY_NEXT: ReadonlySet<AiErrorCode> = new Set([
  "rate_limited",
  "timeout",
  "invalid_response",
  "api_error",
]);

const TOTAL_BUDGET_MS = 90_000; // the whole chain, so a click never hangs for long
const ATTEMPT_TIMEOUT_MS = 45_000;
const MIN_ATTEMPT_MS = 5_000;
const RATE_LIMIT_COOLDOWN_MS = 60_000;
const UNAVAILABLE_COOLDOWN_MS = 60 * 60_000; // model not found on this key

/** Models to skip for a while (per process) after a rate limit or "not available". */
const coolingUntil = new Map<string, number>();

let client: GoogleGenAI | undefined;
function getClient() {
  client ??= new GoogleGenAI({ apiKey: env.gemini().GEMINI_API_KEY });
  return client;
}

export function isAiConfigured() {
  return isConfigured("gemini");
}

function toAiError(error: unknown): AiError {
  if (error instanceof AiError) return error;
  if (error instanceof ApiError) {
    if (error.status === 429) return new AiError("rate_limited", 429);
    if (error.status === 401 || error.status === 403)
      return new AiError("invalid_key", error.status);
    if (error.status === 408 || error.status === 504) return new AiError("timeout", error.status);
    return new AiError("api_error", error.status);
  }
  if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
    return new AiError("timeout");
  }
  if (error instanceof SyntaxError || error instanceof z.ZodError) {
    return new AiError("invalid_response");
  }
  return new AiError("api_error");
}

function jsonSchemaFor(schema: z.ZodType) {
  const jsonSchema = z.toJSONSchema(schema) as Record<string, unknown>;
  delete jsonSchema.$schema; // Gemini rejects the meta-schema key
  return jsonSchema;
}

/**
 * Gemma models on the Gemini API don't document strict JSON mode, so they get
 * the schema in the prompt instead. Replies are validated the same way.
 */
function usesPromptJson(model: string) {
  return /^(models\/)?gemma-/.test(model);
}

/** JSON from a reply that may be wrapped in ``` fences or have text around it. */
function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  const body = (fenced ? fenced[1] : text).trim();
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  return JSON.parse(start !== -1 && end > start ? body.slice(start, end + 1) : body);
}

async function recordRun(run: typeof aiRuns.$inferInsert) {
  try {
    await getDb().insert(aiRuns).values(run);
  } catch {
    // Metadata only; never fail the request because of it.
  }
}

/** Models to try, in order: ones not cooling down first; cooling ones only as a last resort. */
function modelOrder(models: string[], now: number) {
  const ready = models.filter((m) => (coolingUntil.get(m) ?? 0) <= now);
  const cooling = models.filter((m) => (coolingUntil.get(m) ?? 0) > now);
  return [...ready, ...cooling];
}

export type GenerateRequest<S extends z.ZodType> = {
  purpose: AiPurpose;
  system: string;
  prompt: string;
  schema: S;
  temperature?: number;
};

/** Like generateJson, but also says which model answered. */
export async function generateJsonWithModel<S extends z.ZodType>(
  request: GenerateRequest<S>,
): Promise<{ data: z.infer<S>; model: string }> {
  if (!isAiConfigured()) throw new AiError("not_configured");
  const { models } = env.gemini();

  const filter = createPrivacyFilter(await listPrivacyTerms());
  const system = filter.redact(request.system);
  const prompt = filter.redact(request.prompt);
  const jsonSchema = jsonSchemaFor(request.schema);
  const deadline = Date.now() + TOTAL_BUDGET_MS;

  const errors: AiError[] = [];
  for (const model of modelOrder(models, Date.now())) {
    const remaining = deadline - Date.now();
    if (remaining < MIN_ATTEMPT_MS) break;

    const promptJson = usesPromptJson(model);
    const contents = promptJson
      ? `${prompt}\n\nReply with only a JSON object (no code fences, no other text) that matches this JSON Schema:\n${JSON.stringify(jsonSchema)}`
      : prompt;
    const started = Date.now();
    let outputChars = 0;

    try {
      const response = await getClient().models.generateContent({
        model,
        contents,
        config: {
          systemInstruction: system,
          temperature: request.temperature ?? 0.3,
          ...(promptJson
            ? {}
            : { responseMimeType: "application/json", responseJsonSchema: jsonSchema }),
          abortSignal: AbortSignal.timeout(Math.min(ATTEMPT_TIMEOUT_MS, remaining)),
        },
      });

      const text = response.text;
      if (!text) {
        throw new AiError(response.promptFeedback?.blockReason ? "blocked" : "invalid_response");
      }
      outputChars = text.length;
      const data = request.schema.parse(promptJson ? extractJson(text) : JSON.parse(text));

      coolingUntil.delete(model);
      await recordRun({
        purpose: request.purpose,
        model,
        inputChars: system.length + contents.length,
        outputChars,
        durationMs: Date.now() - started,
        status: "success",
      });
      return { data: restoreDeep(data, filter.restore), model };
    } catch (error) {
      const aiError = toAiError(error);
      errors.push(aiError);
      await recordRun({
        purpose: request.purpose,
        model,
        inputChars: system.length + contents.length,
        outputChars,
        durationMs: Date.now() - started,
        status: "error",
        errorCode: aiError.code,
      });

      if (aiError.code === "rate_limited") {
        coolingUntil.set(model, Date.now() + RATE_LIMIT_COOLDOWN_MS);
      } else if (aiError.status === 404) {
        coolingUntil.set(model, Date.now() + UNAVAILABLE_COOLDOWN_MS);
      }
      if (!TRY_NEXT.has(aiError.code)) throw aiError;
    }
  }

  // Every model failed: report the most useful reason.
  if (errors.length && errors.every((e) => e.code === "rate_limited")) {
    throw new AiError("rate_limited");
  }
  throw errors.find((e) => e.code !== "rate_limited") ?? new AiError("timeout");
}

export async function generateJson<S extends z.ZodType>(
  request: GenerateRequest<S>,
): Promise<z.infer<S>> {
  return (await generateJsonWithModel(request)).data;
}
