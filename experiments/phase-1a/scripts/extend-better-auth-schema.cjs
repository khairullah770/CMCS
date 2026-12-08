const { Client } = require("pg");

const connectionString =
  "postgresql://cmcs_phase1a@127.0.0.1:55432/cmcs_phase1a?sslmode=disable";
const databaseUrl = new URL(connectionString);

if (
  databaseUrl.hostname !== "127.0.0.1" ||
  databaseUrl.port !== "55432" ||
  databaseUrl.pathname !== "/cmcs_phase1a"
) {
  throw new Error("Refusing to extend a database outside the isolated Phase 1A fixture.");
}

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

    await client.query(`
      ALTER TABLE public.users
        ADD COLUMN IF NOT EXISTS auth_name VARCHAR(255) NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS role VARCHAR(50) NOT NULL DEFAULT 'user',
        ADD COLUMN IF NOT EXISTS banned BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS ban_reason TEXT,
        ADD COLUMN IF NOT EXISTS ban_expires TIMESTAMP(6);

      UPDATE public.users
      SET auth_name = concat_ws(' ', first_name, last_name)
      WHERE auth_name = '';

      CREATE TABLE IF NOT EXISTS public.auth_accounts (
        id UUID PRIMARY KEY,
        account_id VARCHAR(255) NOT NULL,
        provider_id VARCHAR(100) NOT NULL,
        user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
        access_token TEXT,
        refresh_token TEXT,
        id_token TEXT,
        access_token_expires_at TIMESTAMP(6),
        refresh_token_expires_at TIMESTAMP(6),
        scope TEXT,
        password TEXT,
        created_at TIMESTAMP(6) NOT NULL,
        updated_at TIMESTAMP(6) NOT NULL,
        CONSTRAINT auth_accounts_provider_account_key UNIQUE (provider_id, account_id)
      );

      CREATE INDEX IF NOT EXISTS auth_accounts_user_id_idx
        ON public.auth_accounts(user_id);

      CREATE TABLE IF NOT EXISTS public.auth_sessions (
        id UUID PRIMARY KEY,
        expires_at TIMESTAMP(6) NOT NULL,
        token VARCHAR(255) NOT NULL UNIQUE,
        created_at TIMESTAMP(6) NOT NULL,
        updated_at TIMESTAMP(6) NOT NULL,
        ip_address INET,
        user_agent TEXT,
        user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
        impersonated_by TEXT
      );

      CREATE INDEX IF NOT EXISTS auth_sessions_user_id_idx
        ON public.auth_sessions(user_id);

      CREATE TABLE IF NOT EXISTS public.auth_verifications (
        id UUID PRIMARY KEY,
        identifier VARCHAR(255) NOT NULL,
        value TEXT NOT NULL,
        expires_at TIMESTAMP(6) NOT NULL,
        created_at TIMESTAMP(6) NOT NULL,
        updated_at TIMESTAMP(6) NOT NULL
      );

      CREATE INDEX IF NOT EXISTS auth_verifications_identifier_idx
        ON public.auth_verifications(identifier);
    `);

    console.log("Added test-only Better Auth columns and tables to cmcs_phase1a.");
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
