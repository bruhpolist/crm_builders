import { readFile } from "node:fs/promises";
import { pool } from "../api/db";
try {
  const result = await pool.query(
    "SELECT to_regclass('public.schema_migrations') AS name",
  );
  if (result.rows[0].name) {
    console.log("Migration already applied");
  } else {
    await pool.query(
      await readFile(new URL("../db/001_initial.sql", import.meta.url), "utf8"),
    );
    console.log("Applied 001_initial");
  }
} finally {
  await pool.end();
}
