// Halime Beyza Eşgünoğlu, 2024502111
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { createDb, migrate } from "./db.ts";

const config = loadConfig();
const db = createDb(config.DATABASE_URL);
await migrate(db);

Deno.serve({ port: config.PORT }, createApp(db).fetch);
