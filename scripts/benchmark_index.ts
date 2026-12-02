// Halime Beyza Eşgünoğlu, 2024502111
import { createDb, migrate } from "../src/db.ts";
import { tasks, users } from "../src/schema.ts";

const file = await Deno.makeTempFile({ suffix: ".db" });
const db = createDb(`file:${file}`);
await migrate(db);

// Drop index first so we can measure BEFORE vs AFTER
await db.client.execute("DROP INDEX IF EXISTS idx_tasks_user_status");

// Insert 20 users
const insertedUsers = await db.db.insert(users).values(
  Array.from({ length: 20 }, (_, i) => ({
    email: `bench${i + 1}@example.com`,
    passwordHash: "hash",
  })),
).returning({ id: users.id });

// Insert 20,000 tasks in batches of 500
const statuses = ["todo", "in-progress", "done"] as const;
for (let batch = 0; batch < 40; batch++) {
  const rows = Array.from({ length: 500 }, (_, i) => {
    const idx = batch * 500 + i;
    return {
      userId: insertedUsers[idx % 20].id,
      title: `Task #${idx + 1}`,
      status: statuses[idx % 3],
    };
  });
  await db.db.insert(tasks).values(rows);
}

const targetUserId = insertedUsers[4].id;
const query = "SELECT * FROM tasks WHERE user_id = ? AND status = ?";

const planBefore = await db.client.execute({
  sql: `EXPLAIN QUERY PLAN ${query}`,
  args: [targetUserId, "done"],
});
const t0 = performance.now();
for (let i = 0; i < 20; i++) {
  await db.client.execute({ sql: query, args: [targetUserId, "done"] });
}
const msBefore = (performance.now() - t0) / 20;

await db.client.execute(
  "CREATE INDEX idx_tasks_user_status ON tasks(user_id, status)",
);

const planAfter = await db.client.execute({
  sql: `EXPLAIN QUERY PLAN ${query}`,
  args: [targetUserId, "done"],
});
const t1 = performance.now();
for (let i = 0; i < 20; i++) {
  await db.client.execute({ sql: query, args: [targetUserId, "done"] });
}
const msAfter = (performance.now() - t1) / 20;

console.log(
  "BEFORE index:",
  planBefore.rows[0]?.detail,
  `(${msBefore.toFixed(3)} ms avg)`,
);
console.log("AFTER  index:", planAfter.rows[0]?.detail, `(${msAfter.toFixed(3)} ms avg)`);

db.client.close();
await Deno.remove(file).catch(() => {});
