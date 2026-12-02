// Halime Beyza Eşgünoğlu, 2024502111
import { assertEquals } from "@std/assert";
import { createApp } from "../src/app.ts";
import { createDb, migrate } from "../src/db.ts";

async function createAppWithAdmin() {
  const file = await Deno.makeTempFile({ suffix: ".db" });
  const db = createDb(`file:${file}`);
  await migrate(db);
  return createApp(db, { adminEmail: "admin@example.com" });
}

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

Deno.test("GET /api/admin/users returns 401 without token", async () => {
  const app = await createAppWithAdmin();
  const res = await app.request("/api/admin/users");
  assertEquals(res.status, 401);
});

Deno.test("GET /api/admin/users returns 403 for a normal user", async () => {
  const app = await createAppWithAdmin();
  const token = await registerAndLogin(app, "normal@example.com");
  const res = await app.request("/api/admin/users", {
    headers: { authorization: `Bearer ${token}` },
  });
  assertEquals(res.status, 403);
  assertEquals(await res.json(), { error: "forbidden" });
});

Deno.test("GET /api/admin/users returns 200 and user list for an admin", async () => {
  const app = await createAppWithAdmin();
  await registerAndLogin(app, "normal@example.com");
  const adminToken = await registerAndLogin(app, "admin@example.com");

  const res = await app.request("/api/admin/users", {
    headers: { authorization: `Bearer ${adminToken}` },
  });
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.users.length, 2);
  assertEquals("passwordHash" in body.users[0], false);
});
