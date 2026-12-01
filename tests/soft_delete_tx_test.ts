// Halime Beyza Eşgünoğlu, 2024502111
import { assertEquals, assertRejects } from "@std/assert";
import { count } from "drizzle-orm";
import { createDb, migrate } from "../src/db.ts";
import { tasks, users } from "../src/schema.ts";
import { freshApp } from "./helpers.ts";

Deno.test("soft delete hides task from list and GET, and restore brings it back", async () => {
  const app = await freshApp();
  await app.request("/auth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "soft@example.com", password: "secret123" }),
  });
  const { token } = await (await app.request("/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "soft@example.com", password: "secret123" }),
  })).json();
  const auth = { authorization: `Bearer ${token}` };

  const created = await (await app.request("/api/tasks", {
    method: "POST",
    headers: { "content-type": "application/json", ...auth },
    body: JSON.stringify({ title: "Temporary task" }),
  })).json();

  // Soft delete
  const delRes = await app.request(`/api/tasks/${created.id}`, {
    method: "DELETE",
    headers: auth,
  });
  assertEquals(delRes.status, 200);

  // Not found on GET and excluded from list
  assertEquals(
    (await app.request(`/api/tasks/${created.id}`, { headers: auth })).status,
    404,
  );
  const listAfterDel = await (await app.request("/api/tasks", { headers: auth })).json();
  assertEquals(
    listAfterDel.items.some((t: { id: number }) => t.id === created.id),
    false,
  );

  // Restore brings it back
  const restoreRes = await app.request(`/api/tasks/${created.id}/restore`, {
    method: "POST",
    headers: auth,
  });
  assertEquals(restoreRes.status, 200);
  const restored = await restoreRes.json();
  assertEquals(restored.deletedAt, null);

  // Restoring an already active task returns 404
  const restoreAgain = await app.request(`/api/tasks/${created.id}/restore`, {
    method: "POST",
    headers: auth,
  });
  assertEquals(restoreAgain.status, 404);
});

Deno.test("register transaction rolls back user insert when second insert fails", async () => {
  const file = await Deno.makeTempFile({ suffix: ".db" });
  const db = createDb(`file:${file}`);
  await migrate(db);

  await assertRejects(
    async () => {
      await db.db.transaction(async (tx) => {
        const [user] = await tx
          .insert(users)
          .values({ email: "rollback@example.com", passwordHash: "hash" })
          .returning();
        await tx.insert(tasks).values({ userId: user.id, title: "Welcome!" });
        throw new Error("simulated failure during registration");
      });
    },
    Error,
    "simulated failure",
  );

  const [{ userCount }] = await db.db.select({ userCount: count() }).from(users);
  const [{ taskCount }] = await db.db.select({ taskCount: count() }).from(tasks);
  assertEquals(userCount, 0);
  assertEquals(taskCount, 0);
});
