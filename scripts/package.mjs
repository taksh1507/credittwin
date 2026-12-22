// Builds CreditTwin_Source.zip from an explicit allow-list, so secrets and build output cannot slip in.
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { zipSync } from "fflate";

const FILES = [
  ".env.example", ".gitignore", "README.md", "TEST_RESULTS.md", "SUBMISSION.md",
  "docker-compose.yml", "eslint.config.mjs", "next.config.ts", "package.json", "package-lock.json",
  "playwright.config.ts", "tsconfig.json", "vitest.config.mts",
];
const FOLDERS = [".github", "src", "tests", "prisma", "scripts", "docs"];
const LIMIT = 10_000_000;
const output = "CreditTwin_Source.zip";

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)],
  );

const paths = [...FILES, ...FOLDERS.flatMap(walk)].map((p) => p.replaceAll("\\", "/")).sort();
const entries = Object.fromEntries(paths.map((p) => [`CreditTwin/${p}`, new Uint8Array(readFileSync(p))]));
writeFileSync(output, zipSync(entries, { level: 9 }));

const size = statSync(output).size;
console.log(`${output}: ${paths.length} files, ${size.toLocaleString("en-US")} bytes`);
if (size > LIMIT) {
  console.error(`Over the ${LIMIT.toLocaleString("en-US")} byte limit.`);
  process.exit(1);
}
