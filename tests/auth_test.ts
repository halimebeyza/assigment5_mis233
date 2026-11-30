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

// altaki test kayıtlı kullanıcı doğru şifreyle girince
// 200 ve boş olmayan token metni alır
Deno.test("POST /auth/login returns a session token for valid credentials", async () => {
  const app = await freshApp();
  await app.request("/auth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "beyza@example.com", password: "secret123" }),
  });

  const res = await app.request("/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "beyza@example.com", password: "secret123" }),
  });
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(typeof body.token, "string");
  assertEquals(body.token.length > 0, true);
});

//alttaki test ile yanlış şifre ve sistemde olmayan maille giriş denenince
//ikisinde de 401 ve aynı hata mesajı döner.
Deno.test("POST /auth/login gives the same 401 message for wrong password and unknown email", async () => {
  const app = await freshApp();
  await app.request("/auth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "beyza@example.com", password: "secret123" }),
  });

  const wrongPassword = await app.request("/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "beyza@example.com", password: "wrongpass" }),
  });
  assertEquals(wrongPassword.status, 401);
  const wrongPassBody = await wrongPassword.json();

  const unknownEmail = await app.request("/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "nobody@example.com", password: "secret123" }),
  });
  assertEquals(unknownEmail.status, 401);
  const unknownEmailBody = await unknownEmail.json();

  assertEquals(wrongPassBody.error, "invalid email or password");
  assertEquals(wrongPassBody.error, unknownEmailBody.error);
});

// token göndermeden ya da sahte token ile /api/tasks adresine girmeye
// çalışınca requireAuth bunu 401 Unauthorized ile geri çevirir.
Deno.test("protected /api/* route returns 401 when token is missing or invalid", async () => {
  const app = await freshApp();

  const noToken = await app.request("/api/tasks");
  assertEquals(noToken.status, 401);
  assertEquals(await noToken.json(), { error: "unauthorized" });

  const badToken = await app.request("/api/tasks", {
    headers: { authorization: "Bearer not-a-real-token" },
  });
  assertEquals(badToken.status, 401);
  assertEquals(await badToken.json(), { error: "unauthorized" });
});

// gerçek kayıtlı bir kullanıcı aldığı token ile /api/me adresine girince
// içeri alınır ve doğru userId döner, 200
Deno.test("protected /api/me route returns 200 and userId with a valid token", async () => {
  const app = await freshApp();
  const regRes = await app.request("/auth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "beyza@example.com", password: "secret123" }),
  });
  const createdUser = await regRes.json();

  const loginRes = await app.request("/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "beyza@example.com", password: "secret123" }),
  });
  const { token } = await loginRes.json();

  const meRes = await app.request("/api/me", {
    headers: { authorization: `Bearer ${token}` },
  });
  assertEquals(meRes.status, 200);
  assertEquals(await meRes.json(), { userId: createdUser.id });
});

Deno.test("POST /auth/login returns 429 with Retry-After after 5 failed attempts", async () => {
  const app = await freshApp();
  await app.request("/auth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "limit@example.com", password: "secret123" }),
  });

  for (let i = 0; i < 5; i++) {
    const bad = await app.request("/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "limit@example.com", password: "wrongpass" }),
    });
    assertEquals(bad.status, 401);
  }

  // 6th attempt is blocked with 429 even with the correct password
  const blocked = await app.request("/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "limit@example.com", password: "secret123" }),
  });
  assertEquals(blocked.status, 429);
  const retryAfter = Number(blocked.headers.get("retry-after"));
  assertEquals(retryAfter >= 1 && retryAfter <= 60, true);
});
