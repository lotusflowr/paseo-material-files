import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { createWorkspaceEntry } from "../server/create";
import { listWorkspaceFolder } from "../server/files";
import { fileIcon, folderIcons, iconPayload } from "../server/icons";
import { ICON_DATA, SVGS } from "../server/icons.generated";
import { clearSearchCache, searchWorkspace } from "../server/search";
import { resolveReal } from "../server/workspace";

const temp: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "material-files-"));
  temp.push(dir);
  return dir;
}
function write(root: string, path: string, content = "x") {
  mkdirSync(join(root, path, ".."), { recursive: true });
  writeFileSync(join(root, path), content);
}
function git(root: string, ...args: string[]) {
  execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], { cwd: root, stdio: "ignore" });
}
after(() => {
  for (const dir of temp) rmSync(dir, { recursive: true, force: true });
});

describe("icons", () => {
  test("file names beat extensions, and the longest extension wins", () => {
    assert.equal(fileIcon("CLAUDE.md"), "claude");
    assert.equal(fileIcon(".gitignore"), "git");
    assert.equal(fileIcon("herdr.d.ts"), "typescript-def");
    assert.equal(fileIcon("index.ts"), "typescript");
    assert.equal(fileIcon("NOTICE"), ICON_DATA.file);
  });
  test("folders get their named icon and its open variant", () => {
    assert.deepEqual(folderIcons("hooks"), { icon: "folder-hook", iconOpen: "folder-hook-open" });
    assert.deepEqual(folderIcons("whatever"), { icon: ICON_DATA.folder, iconOpen: ICON_DATA.folderOpen });
  });
  test("every icon a lookup can return has an SVG", () => {
    const tables = [ICON_DATA.names, ICON_DATA.exts, ICON_DATA.folders, ICON_DATA.foldersOpen, ICON_DATA.light];
    for (const table of tables) for (const icon of Object.values(table)) assert.ok(SVGS[icon], icon);
    for (const key of [ICON_DATA.file, ICON_DATA.folder, ICON_DATA.folderOpen]) assert.ok(SVGS[key], key);
  });
  test("every SVG follows Paseo's inline icon rules", () => {
    for (const [name, svg] of Object.entries(SVGS)) {
      assert.ok(Buffer.byteLength(svg) <= 64 * 1024, name);
      assert.ok(!/<(script|style|foreignObject)\b|\son[a-z]+\s*=|javascript:/i.test(svg), name);
    }
  });
  test("payloads carry light twins", () => {
    const p = iconPayload(["next", undefined, "next"]);
    assert.equal(p.light.next, "next_light");
    assert.ok(p.icons.next && p.icons.next_light);
  });
});

describe("resolveReal", () => {
  const root = tmpdir();
  test("allows the root and paths inside it", async () => {
    assert.equal(await resolveReal(root, ""), join(root));
    assert.equal(await resolveReal(root, "a/b"), join(root, "a", "b"));
  });
  test("refuses escapes and absolute paths", async () => {
    for (const bad of ["..", "../x", "a/../../x", "/etc/passwd", "C:/Windows", "C:\\Windows"]) {
      await assert.rejects(resolveReal(root, bad), Error, bad);
    }
    await assert.rejects(resolveReal("relative/root", "a"));
  });
});

describe("listing a repository folder", () => {
  let root: string;
  before(() => {
    root = tempDir();
    git(root, "init", "-q");
    write(root, ".gitignore", "dist/\n*.log\n");
    write(root, "src/index.ts", "export {};\n");
    write(root, "dist/out.js");
    write(root, "debug.log", "12345");
    write(root, "CLAUDE.md");
  });

  test("lists entries with icons, sizes, times and ignored flags, never .git", async () => {
    const r = await listWorkspaceFolder({ root, path: "" });
    const byName = Object.fromEntries(r.entries.map((e) => [e.name, e]));
    assert.deepEqual(Object.keys(byName).sort(), [".gitignore", "CLAUDE.md", "debug.log", "dist", "src"]);
    assert.equal(byName.src.dir, true);
    assert.equal(byName.src.icon, "folder-src");
    assert.equal(byName["CLAUDE.md"].icon, "claude");
    assert.equal(byName["debug.log"].size, 5);
    assert.ok(byName["debug.log"].modified > 0);
    assert.equal(byName.dist.ignored, true);
    assert.equal(byName["debug.log"].ignored, true);
    assert.equal(byName.src.ignored, false);
    const payload = iconPayload(["file", "folder", ...r.entries.flatMap((e) => [e.icon, e.iconOpen])]);
    for (const key of ["file", "folder", "claude", "folder-src", "folder-src-open"]) assert.ok(payload.icons[key], key);
  });

  test("lists a subfolder and refuses to leave the workspace", async () => {
    const r = await listWorkspaceFolder({ root, path: "src" });
    assert.deepEqual(r.entries.map((e) => e.name), ["index.ts"]);
    await assert.rejects(listWorkspaceFolder({ root, path: "../" }), /outside the workspace/);
  });

  test("outside a repository nothing is ignored", async () => {
    const plain = tempDir();
    write(plain, "a.log");
    const r = await listWorkspaceFolder({ root: plain, path: "" });
    assert.equal(r.entries[0].ignored, false);
  });
});

describe("search", () => {
  test("in a repository: tracked and untracked files, not ignored or deleted ones", async () => {
    const root = tempDir();
    git(root, "init", "-q");
    write(root, ".gitignore", "build/\n");
    write(root, "src/panel.tsx");
    write(root, "gone.ts");
    git(root, "add", "-A");
    git(root, "commit", "-qm", "init");
    rmSync(join(root, "gone.ts"));
    write(root, "build/panel.js");
    write(root, "notes/panel-ideas.md");
    write(root, ".hidden/panel.txt");
    clearSearchCache();

    const r = await searchWorkspace({ root, query: "panel", showHidden: false });
    assert.deepEqual(r.matches.map((m) => m.path), ["src/panel.tsx", "notes/panel-ideas.md"]);
    assert.ok(iconPayload([r.matches[0].icon]).icons[r.matches[0].icon]);

    const withHidden = await searchWorkspace({ root, query: "panel", showHidden: true });
    assert.ok(withHidden.matches.some((m) => m.path === ".hidden/panel.txt"));
    assert.equal((await searchWorkspace({ root, query: "gone", showHidden: true })).matches.length, 0);

    const folders = await searchWorkspace({ root, query: "notes", showHidden: false });
    assert.deepEqual(folders.matches[0], { path: "notes", dir: true, icon: folderIcons("notes").icon });
  });

  test("outside a repository: walks the folder, skipping node_modules", async () => {
    const root = tempDir();
    write(root, "a/target.txt");
    write(root, "node_modules/pkg/target.txt");
    clearSearchCache();
    const r = await searchWorkspace({ root, query: "target", showHidden: false });
    assert.deepEqual(r.matches.map((m) => m.path), ["a/target.txt"]);
  });
});

describe("create", () => {
  test("creates files and folders, with missing parents", async () => {
    const root = tempDir();
    assert.deepEqual(await createWorkspaceEntry({ root, path: "a/b/new.ts", dir: false }), { path: "a/b/new.ts" });
    assert.equal(readFileSync(join(root, "a/b/new.ts"), "utf8"), "");
    await createWorkspaceEntry({ root, path: "x/y", dir: true });
    assert.ok(statSync(join(root, "x/y")).isDirectory());
  });

  test("never overwrites, and refuses bad names and escapes", async () => {
    const root = tempDir();
    write(root, "keep.txt", "precious");
    await assert.rejects(createWorkspaceEntry({ root, path: "keep.txt", dir: false }), /already exists/);
    assert.equal(readFileSync(join(root, "keep.txt"), "utf8"), "precious");
    await assert.rejects(createWorkspaceEntry({ root, path: "keep.txt", dir: true }), /already exists/);
    await assert.rejects(createWorkspaceEntry({ root, path: "../evil.txt", dir: false }), /\.\./);
    await assert.rejects(createWorkspaceEntry({ root, path: "", dir: false }), /Enter a name/);
    await assert.rejects(createWorkspaceEntry({ root, path: "keep.txt/child", dir: false }), /in the way|exists/);
  });
});
