const defaultLocalUser = process.env.USER ?? "postgres";
const dbUser = process.env.PGUSER ?? defaultLocalUser;
const dbPassword = process.env.PGPASSWORD ?? "";
const dbHost = process.env.PGHOST ?? "127.0.0.1";
const dbPort = process.env.PGPORT ?? "5432";
const databaseName = process.env.PGDATABASE ?? "voidgrid_dev";
const shadowDatabaseName =
  process.env.PGSHADOWDATABASE ?? "voidgrid_shadow";

function formatConnectionAuthority(user: string, password: string) {
  const encodedUser = encodeURIComponent(user);

  if (!password) {
    return encodedUser;
  }

  return `${encodedUser}:${encodeURIComponent(password)}`;
}

process.env.DATABASE_URL ??=
  `postgresql://${formatConnectionAuthority(dbUser, dbPassword)}@${dbHost}:${dbPort}/${databaseName}?schema=public&gssencmode=disable`;
process.env.SHADOW_DATABASE_URL ??=
  `postgresql://${formatConnectionAuthority(dbUser, dbPassword)}@${dbHost}:${dbPort}/${shadowDatabaseName}?schema=public&gssencmode=disable`;
process.env.NODE_ENV ??= "test";
