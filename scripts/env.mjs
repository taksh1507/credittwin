// DATABASE_URL from the environment, or from .env when the shell has not set it.
import { existsSync, readFileSync } from "node:fs";

export function databaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  if (!existsSync(".env")) return null;
  return /^DATABASE_URL="?([^"\r\n]+)"?/m.exec(readFileSync(".env", "utf8"))?.[1] ?? null;
}
