// Halime Beyza Eşgünoğlu, 2024502111
import { assertEquals } from "@std/assert";
import { createClient } from "@libsql/client";
import { and, count, eq, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "../src/db.ts";
import * as schema from "../src/schema.ts";
import { tasks, users } from "../src/schema.ts";
import { freshApp } from "./helpers.ts";

Deno.test("GET /api/me/summary returns task counts per status (excluding soft-deleted)", async () => {
  const app = await freshApp();
  await app.request("/auth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "sum@example.com", password: "secret123" }),
  });
  const { token } = await (await app.request("/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "sum@example.com", password: "secret123" }),
  })).json();
  const headers = {
    "content-type": "application/json",
    authorization: `Bearer ${token}`,
  };

  // Register already created 1 "todo" (Welcome!). Add 1 in-progress and 2 done.
  await app.request("/api/tasks", {
    method: "POST",
    headers,
    body: JSON.stringify({ title: "WIP task", status: "in-progress" }),
  });
  const done1 = await (await app.request("/api/tasks", {
    method: "POST",
    headers,
    body: JSON.stringify({ title: "Done 1", status: "done" }),
  })).json();
  await app.request("/api/tasks", {
    method: "POST",
    headers,
    body: JSON.stringify({ title: "Done 2", status: "done" }),
  });

  // Soft-delete one done task -> should not be counted
  await app.request(`/api/tasks/${done1.id}`, {
    method: "DELETE",
    headers: { authorization: `Bearer ${token}` },
  });

  const res = await app.request("/api/me/summary", {
    headers: { authorization: `Bearer ${token}` },
  });
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { todo: 1, "in-progress": 1, done: 1 });
});

Deno.test("N+1 naive summary sends 1+N queries while GROUP BY sends 1 query", async () => {
  const file = await Deno.makeTempFile({ suffix: ".db" });
  const client = createClient({ url: `file:${file}` });
  const loggedSql: string[] = [];
  const db = drizzle(client, {
    schema,
    logger: {
      logQuery(query: string) {
        loggedSql.push(query);
      },
    },
  });
  await migrate({ db, client });

  const [user] = await db.insert(users).values({
    email: "nplus1@example.com",
    passwordHash: "hash",
  }).returning();

  await db.insert(tasks).values([
    { userId: user.id, title: "T1", status: "todo" },
    { userId: user.id, title: "T2", status: "in-progress" },
    { userId: user.id, title: "T3", status: "done" },
  ]);

  // 1) Naive N+1 version: 1 query to load tasks + 1 query per status
  loggedSql.length = 0;
  const allTasks = await db.select().from(tasks).where(eq(tasks.userId, user.id));
  const statuses = [...new Set(allTasks.map((t) => t.status))];
  for (const st of statuses) {
    await db
      .select({ n: count() })
      .from(tasks)
      .where(and(eq(tasks.userId, user.id), eq(tasks.status, st)));
  }
  const naiveQueries = [...loggedSql];

  // 2) Good version: 1 single GROUP BY query
  loggedSql.length = 0;
  await db
    .select({ status: tasks.status, n: count() })
    .from(tasks)
    .where(and(eq(tasks.userId, user.id), isNull(tasks.deletedAt)))
    .groupBy(tasks.status);
  const goodQueries = [...loggedSql];

  console.log("Bonus 3 Naive query count:", naiveQueries.length, naiveQueries);
  console.log("Bonus 3 GROUP BY query count:", goodQueries.length, goodQueries);

  assertEquals(naiveQueries.length, 4); // 1 + 3 statuses
  assertEquals(goodQueries.length, 1); // always 1!
  client.close();
});
