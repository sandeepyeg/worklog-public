import "server-only";

import { z } from "zod";

import { isTimeOfDay, isValidTimeZone } from "@/lib/dates";

// Environment variables, validated per feature and parsed on first use, so the
// app can run before every integration (auth, Telegram, Gemini) is configured.

const timeOfDay = z.string().refine(isTimeOfDay, "must be HH:MM (24h)");

const MODEL_NAME_RE = /^(models\/)?[a-z0-9][a-z0-9.-]*$/;

/**
 * Default Gemini fallback chain: a strong Flash model, then high-throughput
 * Flash-Lite models, then Gemma as the generous last resort. Each has its own
 * free-tier quota, so a rate limit on one doesn't stop the others.
 */
export const DEFAULT_GEMINI_MODELS = [
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-2.5-flash-lite",
  "gemma-4-31b-it",
];

const schemas = {
  core: z.object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    APP_TIMEZONE: z
      .string()
      .refine(isValidTimeZone, "must be an IANA time zone")
      .default("America/Edmonton"),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    REMINDER_TIME: timeOfDay.default("17:30"),
    STANDUP_TIME: timeOfDay.default("09:30"),
  }),
  auth: z.object({
    AUTH_URL: z.url({ protocol: /^https?$/ }),
    AUTH_SECRET: z.string().min(32),
    AUTH_TRUST_HOST: z.stringbool().default(false),
    AUTH_GOOGLE_ID: z.string().min(1),
    AUTH_GOOGLE_SECRET: z.string().min(1),
    ALLOWED_EMAILS: z
      .string()
      .transform((value) =>
        value
          .split(",")
          .map((email) => email.trim().toLowerCase())
          .filter(Boolean),
      )
      .pipe(z.array(z.email()).min(1)),
  }),
  mcp: z.object({
    AUTH_URL: z.url({ protocol: /^https?$/ }),
  }),
  telegram: z.object({
    TELEGRAM_BOT_TOKEN: z.string().regex(/^\d+:[\w-]{30,}$/),
    TELEGRAM_ALLOWED_USER_ID: z.coerce.number().int().positive(),
  }),
  gemini: z
    .object({
      GEMINI_API_KEY: z.string().min(1),
      /** Ordered fallback chain, best first: "model-a,model-b,model-c". */
      GEMINI_MODELS: z
        .string()
        .transform((value) =>
          value
            .split(",")
            .map((m) => m.trim())
            .filter(Boolean),
        )
        .pipe(z.array(z.string().regex(MODEL_NAME_RE)).min(1).max(8))
        .optional(),
      /** Older single-model setting; used when GEMINI_MODELS isn't set. */
      GEMINI_MODEL: z.string().regex(MODEL_NAME_RE).optional(),
    })
    .transform(({ GEMINI_API_KEY, GEMINI_MODELS, GEMINI_MODEL }) => ({
      GEMINI_API_KEY,
      models: GEMINI_MODELS ?? (GEMINI_MODEL ? [GEMINI_MODEL] : DEFAULT_GEMINI_MODELS),
    })),
};

type Feature = keyof typeof schemas;
type Env<F extends Feature> = z.infer<(typeof schemas)[F]>;

const cache = new Map<Feature, unknown>();

function readProcessEnv(): Record<string, string | undefined> {
  // Treat empty values (e.g. `AUTH_SECRET=` copied from .env.example) as unset.
  return Object.fromEntries(
    Object.entries(process.env).map(([key, value]) => [key, value === "" ? undefined : value]),
  );
}

function parse<F extends Feature>(feature: F) {
  return schemas[feature].safeParse(readProcessEnv());
}

function load<F extends Feature>(feature: F): Env<F> {
  if (cache.has(feature)) return cache.get(feature) as Env<F>;

  const result = parse(feature);
  if (!result.success) {
    // Only variable names are reported, never values.
    const names = [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
    throw new Error(
      `Invalid or missing environment variables for "${feature}": ${names.join(", ")}. See .env.example.`,
    );
  }

  cache.set(feature, result.data);
  return result.data as Env<F>;
}

export const env = {
  core: () => load("core"),
  auth: () => load("auth"),
  telegram: () => load("telegram"),
  mcp: () => load("mcp"),
  gemini: () => load("gemini"),
};

/** True when every variable for a feature is present and valid. Never throws. */
export function isConfigured(feature: Feature): boolean {
  return cache.has(feature) || parse(feature).success;
}
