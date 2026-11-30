// Halime Beyza Eşgünoğlu, 2024502111
import { z } from "zod";

const ConfigSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(8000),
  DATABASE_URL: z.string().min(1).default("file:./tasks.db"),
  JWT_SECRET: z.string().min(1).default("dev-secret"),
  APP_ENV: z.enum(["development", "test", "production"]).default("development"),
}).refine(
  (cfg) =>
    !(cfg.APP_ENV === "production" &&
      (cfg.JWT_SECRET === "dev-secret" || cfg.JWT_SECRET === "change-me")),
  {
    message: "JWT_SECRET must not be a default value in production",
    path: ["JWT_SECRET"],
  },
);

export type Config = z.infer<typeof ConfigSchema>;

export function parseConfig(env: Record<string, string | undefined>): Config {
  const result = ConfigSchema.safeParse(env);
  if (!result.success) {
    const details = result.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid configuration: ${details}`);
  }
  return result.data;
}

export function loadConfig(): Config {
  return parseConfig(Deno.env.toObject());
}
