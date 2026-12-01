// Halime Beyza Eşgünoğlu, 2024502111
import { assertEquals } from "@std/assert";
import { createDb, migrate } from "../src/db.ts";
import { purgeOldDone } from "../src/jobs.ts";
import { tasks, users } from "../src/schema.ts";

Deno.test("purgeOldDone deletes only done tasks older than 30 days and is idempotent", async () => {
  const file = await Deno.makeTempFile({ suffix: ".db" });
  const db = createDb(`file:${file}`);
  await migrate(db);

  const [user] = await db.db.insert(users).values({
    email: "cron@example.com",
    passwordHash: "hash",
  }).returning();

  const nowSec = Math.floor(Date.now() / 1000);
  const oldSec = nowSec - 45 * 24 * 60 * 60; // 45 days ago
  const recentSec = nowSec - 5 * 24 * 60 * 60; // 5 days ago

  await db.db.insert(tasks).values([
    { userId: user.id, title: "Old done", status: "done", createdAt: oldSec },
    { userId: user.id, title: "Recent done", status: "done", createdAt: recentSec },
    { userId: user.id, title: "Old todo", status: "todo", createdAt: oldSec },
  ]);

  const removedFirst = await purgeOldDone(db, 30);
  assertEquals(removedFirst, 1);

  const remaining = await db.db.select().from(tasks);
  assertEquals(remaining.length, 2);
  assertEquals(remaining.map((t) => t.title).sort(), ["Old todo", "Recent done"]);

  // Running a second time removes nothing (idempotent)
  const removedSecond = await purgeOldDone(db, 30);
  assertEquals(removedSecond, 0);
});
