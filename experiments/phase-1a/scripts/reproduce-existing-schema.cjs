const fs = require("node:fs");
const path = require("node:path");
const { Client } = require("pg");

const connectionString =
  "postgresql://cmcs_phase1a@127.0.0.1:55432/cmcs_phase1a?sslmode=disable";
const databaseUrl = new URL(connectionString);

if (
  databaseUrl.hostname !== "127.0.0.1" ||
  databaseUrl.port !== "55432" ||
  databaseUrl.pathname !== "/cmcs_phase1a"
) {
  throw new Error("Refusing to run SQL outside the isolated Phase 1A database.");
}

const migrationsDirectory = path.resolve(
  __dirname,
  "../../../lib/migrations",
);
const migrationFiles = fs
  .readdirSync(migrationsDirectory)
  .filter((file) => /^\d{3}_.*\.sql$/.test(file))
  .sort();

async function main() {
  const client = new Client({ connectionString });
  await client.connect();

  try {
    const identity = await client.query(
      "SELECT current_database() AS database, inet_server_addr()::text AS address, current_setting('server_version') AS version",
    );
    if (
      identity.rows[0].database !== "cmcs_phase1a" ||
      identity.rows[0].address?.split("/")[0] !== "127.0.0.1" ||
      !identity.rows[0].version.startsWith("18.")
    ) {
      throw new Error("Connected server did not match the local PostgreSQL 18 fixture.");
    }

    for (const file of migrationFiles) {
      await client.query(fs.readFileSync(path.join(migrationsDirectory, file), "utf8"));
      console.log(`Applied existing migration in test DB: ${file}`);
    }

    const result = await client.query(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      ORDER BY table_name
    `);
    console.log(`Public tables created: ${result.rows.length}`);
    console.log(result.rows.map((row) => row.table_name).join(", "));
    if (result.rows.length !== 9) {
      throw new Error(`Expected nine legacy tables; found ${result.rows.length}.`);
    }
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
