// Halime Beyza Eşgünoğlu, 2024502111
import { assertEquals, assertThrows } from "@std/assert";
import { createApp } from "../src/app.ts";
import { parseConfig } from "../src/config.ts";
import { createDb, migrate } from "../src/db.ts";
import { freshApp } from "./helpers.ts";

Deno.test("GET /healthz and GET /readyz answer 200 when healthy", async () => {
  const app = await freshApp();

  const h = await app.request("/healthz");
  assertEquals(h.status, 200);
  assertEquals(await h.json(), { ok: true });

  const r = await app.request("/readyz");
  assertEquals(r.status, 200);
  assertEquals(await r.json(), { ready: true });
});

Deno.test("GET /readyz answers 503 when database is unavailable", async () => {
  const file = await Deno.makeTempFile({ suffix: ".db" });
  const db = createDb(`file:${file}`);
  await migrate(db);
  const app = createApp(db);

  db.client.close();

  const r = await app.request("/readyz");
  assertEquals(r.status, 503);
  assertEquals(await r.json(), { ready: false });
});

Deno.test("parseConfig rejects invalid port and default secret in production", () => {
  assertThrows(
    () => parseConfig({ PORT: "not-a-number" }),
    Error,
    "Invalid configuration",
  );
  assertThrows(
    () => parseConfig({ APP_ENV: "production", JWT_SECRET: "dev-secret" }),
    Error,
    "JWT_SECRET",
  );
  const ok = parseConfig({ APP_ENV: "production", JWT_SECRET: "super-strong-secret" });
  assertEquals(ok.PORT, 8000);
  assertEquals(ok.APP_ENV, "production");
});
