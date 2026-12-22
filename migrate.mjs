import pg from "pg";
import fs from "node:fs";
if (fs.existsSync(".env.local")) process.loadEnvFile(".env.local");
if (!process.env.DIRECT_DATABASE_URL) throw Error("Missing direct URL");
const client = new pg.Client({
  connectionString: process.env.DIRECT_DATABASE_URL,
});
await client.connect();
await client.query(fs.readFileSync("migration.sql", "utf8"));
await client.end();
