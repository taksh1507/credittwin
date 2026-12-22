// Creates the application database and its "_test" sibling if they are missing. Existing data is kept.
import { existsSync, readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

const fromFile = existsSync(".env") ? /^DATABASE_URL="?([^"\r\n]+)"?/m.exec(readFileSync(".env", "utf8"))?.[1] : undefined;
const base = process.env.DATABASE_URL ?? fromFile;
if (!base) {
  console.error("DATABASE_URL is not set. Run `npm run setup` first.");
  process.exit(1);
}

const url = new URL(base);
const name = decodeURIComponent(url.pathname.slice(1)).replace(/_test$/, "");
if (!/^[A-Za-z0-9_-]+$/.test(name)) {
  console.error("The database name in DATABASE_URL may use only letters, numbers, - and _.");
  process.exit(1);
}

// Connect to the maintenance database that every PostgreSQL server has.
url.pathname = "/postgres";
const db = new PrismaClient({ datasourceUrl: url.toString() });
try {
  for (const database of [name, `${name}_test`]) {
    const found = await db.$queryRaw`SELECT 1 FROM pg_database WHERE datname = ${database}`;
    if (found.length) continue;
    await db.$executeRawUnsafe(`CREATE DATABASE "${database}"`);
    console.log(`Created database ${database}`);
  }
} catch (error) {
  // `prisma migrate deploy` can still succeed when the database already exists or the host manages it.
  console.warn(`Could not check or create databases (${error instanceof Error ? error.name : "error"}). Create "${name}" and "${name}_test" by hand if the next step fails.`);
} finally {
  await db.$disconnect();
}
