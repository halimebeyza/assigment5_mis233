// Halime Beyza Eşgünoğlu, 2024502111
import { assertEquals, assertStringIncludes } from "@std/assert";
import { freshApp } from "./helpers.ts";

Deno.test("GET /openapi.json lists all routes and Bearer security scheme", async () => {
  const app = await freshApp();
  const res = await app.request("/openapi.json");
  assertEquals(res.status, 200);

  const spec = await res.json();
  assertEquals(spec.openapi, "3.0.0");
  assertEquals(spec.components.securitySchemes.Bearer.scheme, "bearer");
  assertEquals(Boolean(spec.paths["/health"]?.get), true);
  assertEquals(Boolean(spec.paths["/auth/register"]?.post), true);
  assertEquals(Boolean(spec.paths["/auth/login"]?.post), true);
  assertEquals(Boolean(spec.paths["/api/tasks"]?.get), true);
  assertEquals(Boolean(spec.paths["/api/tasks"]?.post), true);
  assertEquals(Boolean(spec.paths["/api/tasks/{id}"]?.get), true);
  assertEquals(Boolean(spec.paths["/api/tasks/{id}"]?.put), true);
  assertEquals(Boolean(spec.paths["/api/tasks/{id}"]?.delete), true);
  assertEquals(Boolean(spec.paths["/api/tasks/{id}/restore"]?.post), true);
});

Deno.test("GET /docs serves Swagger UI HTML", async () => {
  const app = await freshApp();
  const res = await app.request("/docs");
  assertEquals(res.status, 200);
  const html = await res.text();
  assertStringIncludes(html, "SwaggerUIBundle");
  assertStringIncludes(html, "/openapi.json");
});
