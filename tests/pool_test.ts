// Halime Beyza Eşgünoğlu, 2024502111
import { assertEquals } from "@std/assert";
import { createApp } from "../src/app.ts";
import { createDb, migrate } from "../src/db.ts";
import { createSqlitePool, Pool } from "../src/pool.ts";

Deno.test("Pool limits 20 concurrent jobs to max 3 running at once", async () => {
  const pool = new Pool([1, 2, 3]);
  let active = 0;
  let maxActive = 0;
  let completed = 0;

  const jobs = Array.from({ length: 20 }, () =>
    pool.use(async () => {
      active++;
      if (active > maxActive) maxActive = active;
      await new Promise((r) => setTimeout(r, 10));
      active--;
      completed++;
    }));

  await Promise.all(jobs);
  assertEquals(maxActive, 3);
  assertEquals(completed, 20);
});

Deno.test("createSqlitePool serves concurrent task requests safely", async () => {
  const file = await Deno.makeTempFile({ suffix: ".db" });
  const db = createDb(`file:${file}`);
  await migrate(db);
  const pool = await createSqlitePool(`file:${file}`, 3);
  const app = createApp(db, { pool });

  try {
    await app.request("/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "pool@example.com", password: "secret123" }),
    });
    const { token } = await (await app.request("/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "pool@example.com", password: "secret123" }),
    })).json();
    const headers = {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
    };

    const responses = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        app.request("/api/tasks", {
          method: "POST",
          headers,
          body: JSON.stringify({ title: `Pooled task ${i + 1}` }),
        })),
    );
    for (const res of responses) assertEquals(res.status, 201);

    const listRes = await app.request("/api/tasks", {
      headers: { authorization: `Bearer ${token}` },
    });
    assertEquals(listRes.status, 200);
    // 1 Welcome! + 6 pooled tasks = 7
    assertEquals((await listRes.json()).total, 7);
  } finally {
    pool.close();
    db.client.close();
  }
});
