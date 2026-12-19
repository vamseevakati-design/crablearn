import { queryAuthDatabase } from "../server/authDb.js";

export default async function handler(_request, response) {
  const raw = String(process.env.DATABASE_URL || "");
  const info = {
    configured: Boolean(raw),
    pgpoolMax: process.env.PGPOOL_MAX || "(default)",
    pgpoolConnectionTimeout: process.env.PGPOOL_CONNECTION_TIMEOUT || "(default)"
  };
  if (raw) {
    try {
      const url = new URL(raw);
      const params = {};
      for (const key of ["sslmode", "pgbouncer", "connect_timeout", "schema", "options"]) {
        if (url.searchParams.has(key)) {
          params[key] = url.searchParams.get(key);
        }
      }
      info.host = url.hostname;
      info.port = url.port || "(default)";
      info.database = url.pathname.replace(/^\//, "");
      info.params = params;
      info.hostKind = /pooler\.supabase\.com$/i.test(url.hostname)
        ? "supabase-pooler"
        : /\.supabase\.(co|com)$/i.test(url.hostname)
          ? "supabase-direct-candidate"
          : "other";
    } catch (_error) {
      info.hostKind = "invalid-url";
    }
  }
  try {
    const result = await queryAuthDatabase(
      "SELECT current_setting('max_connections') AS max_connections, current_setting('server_version') AS version"
    );
    info.maxConnections = result.rows?.[0]?.max_connections || null;
    info.serverVersion = result.rows?.[0]?.version || null;
  } catch (error) {
    info.queryError = String(error.message || error).slice(0, 200);
  }
  console.log("OPS_DB_DIAG", JSON.stringify(info));
  response.statusCode = 200;
  response.setHeader("Content-Type", "application/json");
  response.end(JSON.stringify({ ok: true }));
}
