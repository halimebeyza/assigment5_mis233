// Halime Beyza Eşgünoğlu, 2024502111
// TODO R7: no token is 401, create and list work, a user cannot read or change
// another user's task, an invalid status is 400, pagination returns the right page.
import { assertEquals } from "@std/assert";
import { eq } from "drizzle-orm";
import { createDb, migrate } from "../src/db.ts";
import { tasks, users } from "../src/schema.ts";
import { freshApp } from "./helpers.ts";

Deno.test("tasks table inserts and reads a task row through Drizzle", async () => {
  const file = await Deno.makeTempFile({ suffix: ".db" });
  const db = createDb(`file:${file}`);
  await migrate(db);

  const [user] = await db.db.insert(users).values({
    email: "test@example.com",
    passwordHash: "fake-hash",
  }).returning();

  const [created] = await db.db.insert(tasks).values({
    userId: user.id,
    title: "Learn Drizzle",
  }).returning();

  const [found] = await db.db.select().from(tasks).where(eq(tasks.id, created.id));
  assertEquals(found.title, "Learn Drizzle");
  assertEquals(found.status, "todo");
  assertEquals(found.priority, "medium");
});

async function registerAndLogin(
  app: Awaited<ReturnType<typeof freshApp>>,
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
  const { token } = await res.json();
  return token;
}

Deno.test("tasks CRUD works for the logged-in user", async () => {
  const app = await freshApp();
  const token = await registerAndLogin(app, "beyza@example.com");
  const auth = { authorization: `Bearer ${token}` };

  // Create
  const createRes = await app.request("/api/tasks", {
    method: "POST",
    headers: { "content-type": "application/json", ...auth },
    body: JSON.stringify({ title: "Finish Step 6", description: "CRUD routes" }),
  });
  assertEquals(createRes.status, 201);
  const created = await createRes.json();
  assertEquals(created.title, "Finish Step 6");
  assertEquals(created.description, "CRUD routes");

  // List
  const listRes = await app.request("/api/tasks", { headers: auth });
  assertEquals(listRes.status, 200);
  const list = await listRes.json();
  assertEquals(list.items.length, 1);

  // Get one
  const getRes = await app.request(`/api/tasks/${created.id}`, { headers: auth });
  assertEquals(getRes.status, 200);

  // Update
  const putRes = await app.request(`/api/tasks/${created.id}`, {
    method: "PUT",
    headers: { "content-type": "application/json", ...auth },
    body: JSON.stringify({ title: "Finish Step 6", status: "done", priority: "high" }),
  });
  assertEquals(putRes.status, 200);
  const updated = await putRes.json();
  assertEquals(updated.status, "done");

  // Delete
  const delRes = await app.request(`/api/tasks/${created.id}`, {
    method: "DELETE",
    headers: auth,
  });
  assertEquals(delRes.status, 200);
  assertEquals(await delRes.json(), { ok: true });
});

Deno.test("user B cannot read, update or delete user A's task (404 each)", async () => {
  const app = await freshApp();
  const tokenA = await registerAndLogin(app, "usera@example.com");
  const tokenB = await registerAndLogin(app, "userb@example.com");

  const createRes = await app.request("/api/tasks", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${tokenA}`,
    },
    body: JSON.stringify({ title: "Private task" }),
  });
  const taskA = await createRes.json();

  const authB = { authorization: `Bearer ${tokenB}` };
  assertEquals(
    (await app.request(`/api/tasks/${taskA.id}`, { headers: authB })).status,
    404,
  );
  assertEquals(
    (await app.request(`/api/tasks/${taskA.id}`, {
      method: "PUT",
      headers: { "content-type": "application/json", ...authB },
      body: JSON.stringify({ title: "Hacked" }),
    })).status,
    404,
  );
  assertEquals(
    (await app.request(`/api/tasks/${taskA.id}`, { method: "DELETE", headers: authB }))
      .status,
    404,
  );
});

Deno.test("POST /api/tasks returns 400 for invalid status or empty title", async () => {
  const app = await freshApp();
  const token = await registerAndLogin(app, "beyza@example.com");

  const res = await app.request("/api/tasks", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ title: "", status: "sleeping" }),
  });
  assertEquals(res.status, 400);
  const body = await res.json();
  assertEquals(body.error, "validation failed");
  assertEquals(Array.isArray(body.issues), true);
});
