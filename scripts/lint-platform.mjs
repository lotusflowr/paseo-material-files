import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const clientDir = join(root, "client");
const allowed = new Set(["client/web.ts"]);
const banned = /document\.|window\.|localStorage|navigator\.|className=|onClick=|onContextMenu/g;

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? files(join(dir, d.name)) : /\.(tsx?|jsx?)$/.test(d.name) ? [join(dir, d.name)] : [],
  );
}

const problems = [];
for (const file of [join(root, "index.client.tsx"), ...files(clientDir)]) {
  const rel = relative(root, file).split("\\").join("/");
  if (allowed.has(rel)) continue;
  readFileSync(file, "utf8")
    .split(/\r?\n/)
    .forEach((line, i) => {
      for (const match of line.matchAll(banned)) problems.push(`${rel}:${i + 1}: ${match[0]} is only allowed in client/web.ts`);
    });
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("lint:platform: index.client.tsx and client/ use no DOM globals outside client/web.ts");
