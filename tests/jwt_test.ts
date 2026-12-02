// Halime Beyza Eşgünoğlu, 2024502111
import { assertEquals } from "@std/assert";
import { signToken } from "../src/auth.ts";
import { freshApp } from "./helpers.ts";

Deno.test("JWT rejects tampered token with 401", async () => {
  const app = await freshApp();
  await app.request("/auth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "jwt@example.com", password: "secret123" }),
  });
  const { token } = await (await app.request("/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "jwt@example.com", password: "secret123" }),
  })).json();

  // Change the last character of the JWT signature
  const idx = token.length - 5;
  const tampered = token.slice(0, idx) + (token[idx] === "a" ? "b" : "a") +
    token.slice(idx + 1);
  const res = await app.request("/api/me", {
    headers: { authorization: `Bearer ${tampered}` },
  });
  assertEquals(res.status, 401);
});

Deno.test("JWT rejects expired token with 401", async () => {
  const app = await freshApp();
  const expired = await signToken(1, "user", "-1s");
  const res = await app.request("/api/me", {
    headers: { authorization: `Bearer ${expired}` },
  });
  assertEquals(res.status, 401);
});

Deno.test("JWT rejects token signed with a different secret with 401", async () => {
  const app = await freshApp();
  const wrongSecretToken = await signToken(1, "user", "1h", "another-secret-key");
  const res = await app.request("/api/me", {
    headers: { authorization: `Bearer ${wrongSecretToken}` },
  });
  assertEquals(res.status, 401);
});
