import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationPath = path.resolve(__dirname, "../server/migrations/20261220_001_create_communication_push.sql");
const {
  closeAuthDb,
  isAuthDbConfigured,
  queryAuthDatabase
} = await import("../server/authDb.js");

if (!isAuthDbConfigured()) {
  console.error("PostgreSQL is not configured. Set DATABASE_URL or the PGHOST/PGUSER/PGPASSWORD/PGDATABASE variables first.");
  process.exit(1);
}

const sql = fs.readFileSync(migrationPath, "utf8");
try {
  await queryAuthDatabase(sql);
  console.log(`Applied incremental push migration: ${path.basename(migrationPath)}`);
} catch (error) {
  console.error("Push migration failed:", error.message);
  process.exitCode = 1;
} finally {
  await closeAuthDb();
}
