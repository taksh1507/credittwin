// Runs integration tests against a separate "<database>_test" database. Demo data is never touched.
import { spawnSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";

const fromFile = existsSync(".env") ? /^DATABASE_URL="?([^"\r\n]+)"?/m.exec(readFileSync(".env", "utf8"))?.[1] : undefined;
const base = process.env.DATABASE_URL ?? fromFile;
if (!base) {
  console.error("DATABASE_URL is not set. Run `npm run setup` first.");
  process.exit(1);
}
const url = new URL(base);
if (!url.pathname.endsWith("_test")) url.pathname = `${url.pathname}_test`;
const env = { ...process.env, DATABASE_URL: url.toString() };

for (const command of ["npx prisma generate", "node scripts/ensure-db.mjs", "npx prisma migrate deploy", "npx vitest run tests/integration"]) {
  const result = spawnSync(command, { stdio: "inherit", shell: true, env });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
