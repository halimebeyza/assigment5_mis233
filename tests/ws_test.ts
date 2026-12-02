// Halime Beyza Eşgünoğlu, 2024502111
import { assertEquals } from "@std/assert";
import { createApp } from "../src/app.ts";
import { createDb, migrate } from "../src/db.ts";
import { freshApp } from "./helpers.ts";

Deno.test("GET /ws rejects missing or invalid token with 401", async () => {
  const app = await freshApp();

  const noToken = await app.request("/ws");
  assertEquals(noToken.status, 401);

  const badToken = await app.request("/ws?token=invalid-jwt");
  assertEquals(badToken.status, 401);
});

Deno.test("WebSocket sends live task updates only to the task owner", async () => {
  const file = await Deno.makeTempFile({ suffix: ".db" });
  const db = createDb(`file:${file}`);
  await migrate(db);
  const app = createApp(db);

  const server = Deno.serve({ port: 0, onListen() {} }, app.fetch);
  const baseUrl = `http://127.0.0.1:${server.addr.port}`;
  const wsUrl = `ws://127.0.0.1:${server.addr.port}`;

  try {
    await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "ws-a@example.com", password: "secret123" }),
    });
    const { token: tokenA } = await (await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "ws-a@example.com", password: "secret123" }),
    })).json();

    await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "ws-b@example.com", password: "secret123" }),
    });
    const { token: tokenB } = await (await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "ws-b@example.com", password: "secret123" }),
    })).json();

    const received: Array<{ type: string; task: { title: string } }> = [];
    const ws = new WebSocket(`${wsUrl}/ws?token=${tokenA}`);
    await new Promise<void>((resolve, reject) => {
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error("ws failed to open"));
    });

    const gotMessage = new Promise<void>((resolve) => {
      ws.onmessage = (e) => {
        received.push(JSON.parse(String(e.data)));
        resolve();
      };
    });

    // User B creates a task -> User A must NOT receive it
    await fetch(`${baseUrl}/api/tasks`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${tokenB}`,
      },
      body: JSON.stringify({ title: "User B private task" }),
    });

    // User A creates a task -> User A receives it immediately
    await fetch(`${baseUrl}/api/tasks`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ title: "Live task for A" }),
    });

    await gotMessage;
    assertEquals(received.length, 1);
    assertEquals(received[0].type, "created");
    assertEquals(received[0].task.title, "Live task for A");

    ws.close();
    await new Promise<void>((resolve) => {
      ws.onclose = () => resolve();
    });
  } finally {
    await server.shutdown();
    db.client.close();
  }
});
