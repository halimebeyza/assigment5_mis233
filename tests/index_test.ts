// Halime Beyza Eşgünoğlu, 2024502111
import { assertStringIncludes } from "@std/assert";
import { createDb, migrate } from "../src/db.ts";

Deno.test("EXPLAIN QUERY PLAN uses idx_tasks_user_status after migration", async () => {
  const file = await Deno.makeTempFile({ suffix: ".db" });
  const db = createDb(`file:${file}`);
  await migrate(db);

  const after = await db.client.execute({
    sql: "EXPLAIN QUERY PLAN SELECT * FROM tasks WHERE user_id = ? AND status = ?",
    args: [1, "done"],
  });
  assertStringIncludes(
    String(after.rows[0]?.detail),
    "USING INDEX idx_tasks_user_status",
  );
  db.client.close();

  // Open a fresh connection so no cached statement locks the table before DROP INDEX
  const db2 = createDb(`file:${file}`);
  await db2.client.execute("DROP INDEX idx_tasks_user_status");
  const before = await db2.client.execute({
    sql: "EXPLAIN QUERY PLAN SELECT * FROM tasks WHERE user_id = ? AND status = ?",
    args: [1, "done"],
  });
  assertStringIncludes(String(before.rows[0]?.detail), "SCAN tasks");
  db2.client.close();
});
