import { readFile, readdir } from "node:fs/promises";
import { pool } from "../src/db";
try {
  const directory = new URL("../db/", import.meta.url);
  for (const file of (await readdir(directory))
    .filter((f) => /^\d+.*\.sql$/.test(f))
    .sort()) {
    const table = await pool.query(
      "SELECT to_regclass('public.schema_migrations') AS name",
    );
    const version = file.replace(/\.sql$/, "");
    if (
      table.rows[0].name &&
      (
        await pool.query("SELECT 1 FROM schema_migrations WHERE version=$1", [
          version,
        ])
      ).rowCount
    )
      continue;
    await pool.query(await readFile(new URL(file, directory), "utf8"));
    console.log(`Applied ${version}`);
  }
} finally {
  await pool.end();
}
