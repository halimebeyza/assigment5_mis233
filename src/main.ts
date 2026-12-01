// Halime Beyza Eşgünoğlu, 2024502111
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { createDb, migrate } from "./db.ts";
import { purgeOldDone } from "./jobs.ts";

const config = loadConfig();
const db = createDb(config.DATABASE_URL);
await migrate(db);

Deno.cron("purge old done tasks", "0 3 * * *", async () => {
  const removed = await purgeOldDone(db, 30);
  console.log(JSON.stringify({ job: "purge", removed }));
});

const kv = await Deno.openKv();
Deno.serve({ port: config.PORT }, createApp(db, { kv }).fetch);
