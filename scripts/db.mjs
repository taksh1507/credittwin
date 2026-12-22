// Runs a private PostgreSQL cluster for this project, using the PostgreSQL binaries already installed.
// It never touches other clusters or databases. Set DATABASE_URL in .env to use your own server instead.
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, appendFileSync } from "node:fs";
import { join, resolve } from "node:path";

const port = process.env.CREDITTWIN_PG_PORT ?? "54329";
const dataDir = resolve(process.env.CREDITTWIN_PGDATA ?? ".data/postgres");
const command = process.argv[2] ?? "start";
const exe = process.platform === "win32" ? ".exe" : "";

function binDir() {
  if (process.env.PG_BIN) return process.env.PG_BIN;
  const roots = ["C:\\Program Files\\PostgreSQL", "/usr/lib/postgresql", "/opt/homebrew/opt", "/usr/local/opt"];
  for (const root of roots) {
    if (!existsSync(root)) continue;
    const found = readdirSync(root)
      .filter((v) => existsSync(join(root, v, "bin", `pg_ctl${exe}`)))
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    if (found.length) return join(root, found[0], "bin");
  }
  return ""; // fall back to PATH
}

const tool = (name) => (binDir() ? join(binDir(), `${name}${exe}`) : name);
const envUrl = () => {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  if (!existsSync(".env")) return null;
  return /^DATABASE_URL="?([^"\r\n]+)"?/m.exec(readFileSync(".env", "utf8"))?.[1] ?? null;
};
const running = () => spawnSync(tool("pg_ctl"), ["-D", dataDir, "status"], { stdio: "ignore" }).status === 0;

if (command === "stop") {
  if (existsSync(dataDir) && running()) execFileSync(tool("pg_ctl"), ["-D", dataDir, "-m", "fast", "stop"], { stdio: "inherit" });
  else console.log("The project database is not running.");
  process.exit(0);
}

if (command === "status") {
  console.log(existsSync(dataDir) && running() ? `Running on 127.0.0.1:${port}` : "Stopped");
  process.exit(0);
}

const url = envUrl();
if (url && !existsSync(join(dataDir, "PG_VERSION"))) {
  console.log("DATABASE_URL is already set and no project cluster exists. Using your server.");
  process.exit(0);
}

if (!existsSync(join(dataDir, "PG_VERSION"))) {
  const password = randomBytes(18).toString("hex");
  mkdirSync(dataDir, { recursive: true });
  const pwFile = `${dataDir}.pw`;
  writeFileSync(pwFile, password, { mode: 0o600 });
  try {
    execFileSync(tool("initdb"), ["-D", dataDir, "-U", "credittwin", "-A", "scram-sha-256", "--pwfile", pwFile, "-E", "UTF8", "--locale=C"], { stdio: "inherit" });
  } catch (error) {
    console.error("\nCould not create a PostgreSQL cluster. Install PostgreSQL 14 or newer, or set PG_BIN,");
    console.error("or run `docker compose up -d` and set DATABASE_URL as shown in .env.example.");
    throw error;
  } finally {
    rmSync(pwFile, { force: true });
  }
  appendFileSync(".env", `DATABASE_URL="postgresql://credittwin:${password}@127.0.0.1:${port}/credittwin"\n`);
  console.log("Created a new project cluster and wrote DATABASE_URL to .env");
}

if (running()) console.log(`PostgreSQL already running on 127.0.0.1:${port}`);
else {
  // stdio is ignored so the server process does not hold this terminal open.
  const started = spawnSync(tool("pg_ctl"), ["-D", dataDir, "-l", join(dataDir, "server.log"), "-o", `-p ${port} -c listen_addresses=127.0.0.1${process.platform === "win32" ? "" : " -c unix_socket_directories=''"}`, "-w", "start"], { stdio: "ignore" });
  if (started.status !== 0) {
    console.error(`PostgreSQL did not start. See ${join(dataDir, "server.log")}`);
    process.exit(1);
  }
  console.log(`PostgreSQL started on 127.0.0.1:${port}`);
}
