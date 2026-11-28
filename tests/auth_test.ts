// Halime Beyza Eşgünoğlu, 2024502111
// TODO R7: register works (201), a duplicate email is 409, a wrong password is 401,
// a bad body is 400, login returns a token.

import { assertEquals } from "@std/assert";
import { freshApp } from "./helpers.ts";

Deno.test("POST /auth/register creates a user (201) without passwordHash", async () => {
  const app = await freshApp();
  const res = await app.request("/auth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "beyza@example.com", password: "secret123" }),
  });
  assertEquals(res.status, 201);
  const body = await res.json();
  assertEquals(body.email, "beyza@example.com");
  assertEquals(typeof body.id, "number");
  assertEquals("passwordHash" in body, false);
});

Deno.test("POST /auth/register returns 409 for duplicate email", async () => {
  const app = await freshApp();
  const payload = {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "beyza@example.com", password: "secret123" }),
  };
  await app.request("/auth/register", payload);
  const res = await app.request("/auth/register", payload);
  assertEquals(res.status, 409);
  const body = await res.json();
  assertEquals(typeof body.error, "string");
});

Deno.test("POST /auth/register returns 400 on invalid body", async () => {
  const app = await freshApp();
  const res = await app.request("/auth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "not-an-email", password: "123" }),
  });
  assertEquals(res.status, 400);
  const body = await res.json();
  assertEquals(body.error, "validation failed");
  assertEquals(Array.isArray(body.issues), true);
});
