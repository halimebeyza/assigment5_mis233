// Halime Beyza Eşgünoğlu, 2024502111
import { assertEquals } from "@std/assert";
import { createApp } from "../src/app.ts";
import { createDb, migrate } from "../src/db.ts";

async function registerAndLogin(
  app: ReturnType<typeof createApp>,
  email: string,
): Promise<string> {
  await app.request("/auth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: "secret123" }),
  });
  const res = await app.request("/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: "secret123" }),
  });
  return (await res.json()).token;
}

Deno.test("Deno KV caches GET /api/tasks/:id, invalidates on update/delete, and isolates users", async () => {
  const file = await Deno.makeTempFile({ suffix: ".db" });
  const db = createDb(`file:${file}`);
  await migrate(db);

  const kv = await Deno.openKv(":memory:");
  let dbReads = 0;
  const app = createApp(db, { kv, onTaskDbRead: () => dbReads++ });

  try {
    const tokenA = await registerAndLogin(app, "cache-a@example.com");
    const tokenB = await registerAndLogin(app, "cache-b@example.com");
    const authA = { authorization: `Bearer ${tokenA}` };
    const authB = { authorization: `Bearer ${tokenB}` };

    const createRes = await app.request("/api/tasks", {
      method: "POST",
      headers: { "content-type": "application/json", ...authA },
      body: JSON.stringify({ title: "Cached task" }),
    });
    const task = await createRes.json();

    // 1st read: cache miss -> reads DB (dbReads becomes 1)
    const r1 = await app.request(`/api/tasks/${task.id}`, { headers: authA });
    assertEquals(r1.status, 200);
    assertEquals(dbReads, 1);

    // 2nd read: cache hit -> does NOT hit DB (dbReads stays 1)
    const r2 = await app.request(`/api/tasks/${task.id}`, { headers: authA });
    assertEquals(r2.status, 200);
    assertEquals((await r2.json()).title, "Cached task");
    assertEquals(dbReads, 1);

    // User isolation: User B must NOT get User A's cached task
    const rB = await app.request(`/api/tasks/${task.id}`, { headers: authB });
    assertEquals(rB.status, 404);

    // Update invalidates cache -> next read hits DB and gets fresh title
    await app.request(`/api/tasks/${task.id}`, {
      method: "PUT",
      headers: { "content-type": "application/json", ...authA },
      body: JSON.stringify({ title: "Updated task" }),
    });
    const r3 = await app.request(`/api/tasks/${task.id}`, { headers: authA });
    assertEquals(r3.status, 200);
    assertEquals((await r3.json()).title, "Updated task");
    assertEquals(dbReads, 3); // 1 (A miss) + 1 (B miss) + 1 (A after invalidation)

    // Delete invalidates cache -> next read is 404
    await app.request(`/api/tasks/${task.id}`, { method: "DELETE", headers: authA });
    const r4 = await app.request(`/api/tasks/${task.id}`, { headers: authA });
    assertEquals(r4.status, 404);
  } finally {
    kv.close();
  }
});
