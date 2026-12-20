import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import fsPromises from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { after, before, describe, test } from "node:test";
import {
  deleteWorkspaceEntry,
  duplicateWorkspaceEntry,
  GIT_BUSY,
  NO_DESKTOP,
  NO_FILE_MANAGER,
  renameWorkspaceEntry,
  revealCommand,
  revealProblem,
  revealWorkspaceEntry,
  SYMLINK_NEEDS_DEVELOPER_MODE,
} from "../server/actions";
import { createWorkspaceEntry } from "../server/create";
import { findExecutable, launchDetached, resetExecutableCache, runTool } from "../server/exec";
import { clearGitCache, GIT_CACHE_MS, gitCacheSize, gitFileList, ignoredNames, isGitRepo } from "../server/git";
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
      assert.equal(svg.match(/<svg\b/gi)?.length, 1, name);
      for (const [, href] of svg.matchAll(/\b(?:xlink:)?href\s*=\s*["']([^"']*)["']/gi)) assert.ok(href.startsWith("#"), `${name}: ${href}`);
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

  test("marks a link that leads outside the workspace, not one that stays inside", async () => {
    const root = tempDir();
    write(root, "real/data.txt");
    dirLink(join(root, "real"), join(root, "target-in"));
    dirLink(tempDir(), join(root, "target-out"));
    clearSearchCache();
    const r = await searchWorkspace({ root, query: "target", showHidden: false });
    const byPath = Object.fromEntries(r.matches.map((m) => [m.path, m]));
    assert.equal(byPath["target-out"].outsideLink, true);
    assert.equal(byPath["target-in"].outsideLink, undefined);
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

const WIN = process.platform === "win32";
const gitOut = (root: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], { cwd: root, encoding: "utf8" });
function dirLink(target: string, link: string) {
  symlinkSync(target, link, WIN ? "junction" : "dir");
}
function withEnv(patch: Record<string, string | undefined>, run: () => Promise<void>): () => Promise<void> {
  return async () => {
    const saved = Object.fromEntries(Object.keys(patch).map((k) => [k, process.env[k]]));
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    resetExecutableCache();
    clearGitCache();
    try {
      await run();
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
      resetExecutableCache();
      clearGitCache();
    }
  };
}
function plantProgram(dir: string, name: string, marker: string) {
  if (WIN) {
    writeFileSync(join(dir, `${name}.bat`), `@echo off\r\necho x > "${marker}"\r\n`);
    writeFileSync(join(dir, `${name}.cmd`), `@echo off\r\necho x > "${marker}"\r\n`);
  } else {
    writeFileSync(join(dir, name), `#!/bin/sh\necho x > '${marker}'\n`);
    chmodSync(join(dir, name), 0o755);
  }
}
function caseInsensitive(dir: string): boolean {
  writeFileSync(join(dir, "case-probe"), "");
  const result = existsSync(join(dir, "CASE-PROBE"));
  rmSync(join(dir, "case-probe"));
  return result;
}

describe("findExecutable", () => {
  test("uses only absolute PATH entries", () => {
    const dir = tempDir();
    const file = WIN ? "tool.exe" : "tool";
    mkdirSync(join(dir, "rel"));
    for (const d of [dir, join(dir, "rel")]) {
      writeFileSync(join(d, file), "");
      if (!WIN) chmodSync(join(d, file), 0o755);
    }
    const cwd = process.cwd();
    process.chdir(dir);
    try {
      resetExecutableCache();
      const PATH = ["", ".", "rel", '"rel"', "./rel"].join(delimiter);
      assert.equal(findExecutable("tool", { PATH, Path: PATH }), null);
      resetExecutableCache();
      assert.equal(findExecutable("tool", { PATH: ["", ".", dir].join(delimiter), Path: ["", ".", dir].join(delimiter) }), join(dir, file));
    } finally {
      process.chdir(cwd);
    }
  });

  test("strips quotes around absolute entries", () => {
    const dir = tempDir();
    const file = WIN ? "tool.exe" : "tool";
    writeFileSync(join(dir, file), "");
    if (!WIN) chmodSync(join(dir, file), 0o755);
    resetExecutableCache();
    assert.equal(findExecutable("tool", { PATH: `"${dir}"`, Path: `"${dir}"` }), join(dir, file));
  });

  test("reads a Windows Path key whatever its case", { skip: !WIN }, () => {
    const dir = tempDir();
    writeFileSync(join(dir, "tool.exe"), "");
    resetExecutableCache();
    assert.equal(findExecutable("tool", { Path: dir }, "win32"), join(dir, "tool.exe"));
    resetExecutableCache();
    assert.equal(findExecutable("tool", { pAtH: dir }, "win32"), join(dir, "tool.exe"));
  });

  test("reads PATH on POSIX", { skip: WIN }, () => {
    const dir = tempDir();
    writeFileSync(join(dir, "tool"), "");
    chmodSync(join(dir, "tool"), 0o755);
    resetExecutableCache();
    assert.equal(findExecutable("tool", { PATH: dir }), join(dir, "tool"));
  });

  test("win32 ignores .bat and .cmd", { skip: !WIN }, () => {
    const dir = tempDir();
    writeFileSync(join(dir, "tool.bat"), "");
    writeFileSync(join(dir, "tool.cmd"), "");
    writeFileSync(join(dir, "tool.com"), "");
    resetExecutableCache();
    assert.equal(findExecutable("tool", { Path: dir }, "win32"), null);
  });

  test("POSIX ignores files that are not executable", { skip: WIN }, () => {
    const dir = tempDir();
    writeFileSync(join(dir, "tool"), "");
    chmodSync(join(dir, "tool"), 0o644);
    resetExecutableCache();
    assert.equal(findExecutable("tool", { PATH: dir }), null);
  });

  test("the cache resets", () => {
    const dir = tempDir();
    const file = join(dir, WIN ? "tool.exe" : "tool");
    writeFileSync(file, "");
    if (!WIN) chmodSync(file, 0o755);
    const env = { PATH: dir, Path: dir };
    resetExecutableCache();
    assert.equal(findExecutable("tool", env), file);
    rmSync(file);
    assert.equal(findExecutable("tool", env), file);
    resetExecutableCache();
    assert.equal(findExecutable("tool", env), null);
  });
});

describe("git caches", () => {
  test("entries older than GIT_CACHE_MS are evicted on the next write", async (t) => {
    const a = tempDir();
    const b = tempDir();
    git(a, "init", "-q");
    git(b, "init", "-q");
    clearGitCache();
    t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
    try {
      await ignoredNames(a, [{ name: "x", dir: false, modified: 0 }]);
      assert.equal(gitCacheSize(), 2);
      t.mock.timers.tick(GIT_CACHE_MS + 1);
      await ignoredNames(b, [{ name: "x", dir: false, modified: 0 }]);
      assert.equal(gitCacheSize(), 2);
      assert.equal(await isGitRepo(b), true);
    } finally {
      t.mock.timers.reset();
      clearGitCache();
    }
  });
});

describe("runTool", () => {
  test("stops a read-only tool at its timeout and reports nothing", async () => {
    const started = Date.now();
    assert.equal(await runTool(process.execPath, ["-e", "setTimeout(() => {}, 10000)"], { timeoutMs: 300 }), null);
    assert.ok(Date.now() - started < 3000);
  });

  test("returns the exit code, stdout and stderr", async () => {
    const r = await runTool(process.execPath, ["-e", "process.stdout.write('out'); process.stderr.write('err'); process.exit(3)"]);
    assert.deepEqual(r, { code: 3, stdout: "out", stderr: "err" });
  });
});

describe("a planted git in the workspace never runs", () => {
  async function exercise(root: string) {
    await ignoredNames(root, [{ name: "a.log", dir: false, modified: 0 }]);
    return gitFileList(root);
  }

  test("with the real PATH plus empty and . entries", async () => {
    const root = tempDir();
    git(root, "init", "-q");
    write(root, "a.log");
    const marker = join(root, "PLANTED-RAN");
    plantProgram(root, "git", marker);
    const cwd = process.cwd();
    process.chdir(root);
    try {
      await withEnv({ PATH: [process.env.PATH, "", "."].join(delimiter) }, async () => {
        assert.notEqual(await exercise(root), null);
      })();
    } finally {
      process.chdir(cwd);
    }
    assert.ok(!existsSync(marker));
  });

  test("with PATH holding only empty, . and an empty absolute folder", async () => {
    const root = tempDir();
    git(root, "init", "-q");
    write(root, ".gitignore", "*.log\n");
    write(root, "a.log");
    const marker = join(root, "PLANTED-RAN");
    plantProgram(root, "git", marker);
    const empty = tempDir();
    const cwd = process.cwd();
    process.chdir(root);
    try {
      await withEnv({ PATH: ["", ".", empty].join(delimiter) }, async () => {
        const ignored = await ignoredNames(root, [{ name: "a.log", dir: false, modified: 0 }]);
        assert.equal(ignored.size, 0);
        assert.equal(await gitFileList(root), null);
      })();
    } finally {
      process.chdir(cwd);
    }
    assert.ok(!existsSync(marker));
  });

  test("GIT_ variables in the daemon's environment neither redirect nor configure git", async () => {
    const other = tempDir();
    git(other, "init", "-q");
    write(other, "excludes", "*.md\n");
    const root = tempDir();
    git(root, "init", "-q");
    write(root, ".gitignore", "*.log\n");
    write(root, "a.log");
    write(root, "b.md");
    const patch = {
      [WIN ? "Git_Dir" : "GIT_DIR"]: join(other, ".git"),
      GIT_WORK_TREE: other,
      GIT_COMMON_DIR: join(other, ".git"),
      GIT_OBJECT_DIRECTORY: join(other, "missing-objects"),
      GIT_INDEX_FILE: join(other, "missing-index"),
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "core.excludesFile",
      GIT_CONFIG_VALUE_0: join(other, "excludes"),
    };
    await withEnv(patch, async () => {
      const ignored = await ignoredNames(root, [
        { name: "a.log", dir: false, modified: 0 },
        { name: "b.md", dir: false, modified: 0 },
      ]);
      assert.deepEqual([...ignored], ["a.log"]);
      assert.deepEqual((await gitFileList(root))?.files.sort(), [".gitignore", "b.md"]);
    })();
  });
});

describe("containment", () => {
  test("a link to outside the workspace is refused for list, create, duplicate and reveal", async () => {
    const root = tempDir();
    const outside = tempDir();
    write(outside, "marker", "keep");
    dirLink(outside, join(root, "link"));
    await assert.rejects(listWorkspaceFolder({ root, path: "link" }), /outside the workspace/);
    await assert.rejects(createWorkspaceEntry({ root, path: "link/new.txt", dir: false }), /outside the workspace/);
    await assert.rejects(createWorkspaceEntry({ root, path: "link/sub/new.txt", dir: false }), /outside the workspace/);
    await assert.rejects(duplicateWorkspaceEntry({ root, path: "link" }), /outside the workspace/);
    await assert.rejects(revealWorkspaceEntry({ root, path: "link" }), /outside the workspace/);
    assert.deepEqual(readdirSync(outside), ["marker"]);
  });

  test("rename and delete act on the link itself", async () => {
    const root = tempDir();
    const outside = tempDir();
    write(outside, "marker", "keep");
    dirLink(outside, join(root, "link"));
    assert.deepEqual(await renameWorkspaceEntry({ root, path: "link", newName: "link2" }), { path: "link2" });
    assert.ok(lstatSync(join(root, "link2")).isSymbolicLink());
    await deleteWorkspaceEntry({ root, path: "link2" });
    assert.ok(!existsSync(join(root, "link2")));
    assert.equal(readFileSync(join(outside, "marker"), "utf8"), "keep");
  });

  test("\\, drive letters, .. and NUL are refused on every OS", async () => {
    const root = tempDir();
    for (const bad of ["a\\b", "C:/x", "c:x", "../x", "a/../b", "./a", "a\0b", "/abs"]) {
      await assert.rejects(resolveReal(root, bad), Error, JSON.stringify(bad));
    }
  });

  test("results stay relative to the requested, unresolved temp folder", async () => {
    const root = mkdtempSync(join(tmpdir(), "material-files-"));
    temp.push(root);
    write(root, "src/a.ts");
    assert.equal(await resolveReal(root, "src/a.ts"), join(root, "src", "a.ts"));
    assert.deepEqual((await listWorkspaceFolder({ root, path: "src" })).entries.map((e) => e.name), ["a.ts"]);
    assert.deepEqual(await createWorkspaceEntry({ root, path: "src/b.ts", dir: false }), { path: "src/b.ts" });
    assert.deepEqual(await duplicateWorkspaceEntry({ root, path: "src/b.ts" }), { path: "src/b copy.ts" });
  });

  test("a listing shows a link that leads outside or nowhere as the link itself", async () => {
    const root = tempDir();
    const outside = tempDir();
    write(outside, "big.txt", "123456789");
    const old = new Date("2020-01-02T03:04:05Z");
    utimesSync(outside, old, old);
    dirLink(outside, join(root, "out-dir"));
    if (!WIN) symlinkSync(join(outside, "big.txt"), join(root, "out-file"));
    const gone = join(root, "gone");
    mkdirSync(gone);
    dirLink(gone, join(root, "dangling"));
    rmSync(gone, { recursive: true });
    const r = await listWorkspaceFolder({ root, path: "" });
    const byName = Object.fromEntries(r.entries.map((e) => [e.name, e]));
    for (const name of WIN ? ["out-dir", "dangling"] : ["out-dir", "out-file", "dangling"]) {
      assert.equal(byName[name].dir, false, name);
      assert.equal(byName[name].size, 0, name);
      assert.equal(byName[name].modified, lstatSync(join(root, name)).mtimeMs, name);
      assert.notEqual(byName[name].modified, old.getTime(), name);
      assert.equal(byName[name].iconOpen, undefined, name);
      assert.equal(byName[name].outsideLink, true, name);
    }
  });

  test("a listing shows a link that stays inside as what it points to", async () => {
    const root = tempDir();
    write(root, "real/data.txt", "12345");
    dirLink(join(root, "real"), join(root, "in-dir"));
    if (!WIN) symlinkSync(join(root, "real", "data.txt"), join(root, "in-file"));
    const r = await listWorkspaceFolder({ root, path: "" });
    const byName = Object.fromEntries(r.entries.map((e) => [e.name, e]));
    assert.equal(byName["in-dir"].dir, true);
    assert.equal(byName["in-dir"].outsideLink, undefined);
    assert.equal(byName["in-dir"].modified, statSync(join(root, "real")).mtimeMs);
    if (!WIN) assert.equal(byName["in-file"].size, 5);
    assert.deepEqual((await listWorkspaceFolder({ root, path: "in-dir" })).entries.map((e) => e.name), ["data.txt"]);
  });
});

describe("broken links", () => {
  function brokenLink(root: string, name: string) {
    const target = join(root, "missing-target");
    mkdirSync(target);
    dirLink(target, join(root, name));
    rmSync(target, { recursive: true });
  }

  test("a dangling link is reported as broken and still refused for list, create, duplicate and reveal", async () => {
    const root = tempDir();
    mkdirSync(join(root, "dir"));
    brokenLink(root, "dir/dangling");
    for (const run of [
      () => listWorkspaceFolder({ root, path: "dir/dangling" }),
      () => createWorkspaceEntry({ root, path: "dir/dangling/new.txt", dir: false }),
      () => duplicateWorkspaceEntry({ root, path: "dir/dangling" }),
      () => revealWorkspaceEntry({ root, path: "dir/dangling" }),
    ]) {
      await assert.rejects(run(), (error: Error) => error.message === "dir/dangling is a broken link");
    }
    assert.ok(!existsSync(join(root, "missing-target")));
    assert.deepEqual(readdirSync(join(root, "dir")), ["dangling"]);
  });

  test("a dangling link can still be renamed and deleted", async () => {
    const root = tempDir();
    brokenLink(root, "dangling");
    assert.deepEqual(await renameWorkspaceEntry({ root, path: "dangling", newName: "gone" }), { path: "gone" });
    await deleteWorkspaceEntry({ root, path: "gone" });
    assert.deepEqual(readdirSync(root), []);
  });
});

describe("links inside folders", () => {
  const WINDOWS_REFUSAL = "; Windows can't duplicate a link without reading its target";

  test("delete and duplicate never touch a link's outside target", async () => {
    const root = tempDir();
    const outside = tempDir();
    write(outside, "marker", "keep");
    mkdirSync(join(root, "dir"));
    write(root, "dir/file.txt");
    dirLink(outside, join(root, "dir", "out"));
    if (WIN) {
      await assert.rejects(duplicateWorkspaceEntry({ root, path: "dir" }), /dir\/out points outside the workspace/);
    } else {
      assert.deepEqual(await duplicateWorkspaceEntry({ root, path: "dir" }), { path: "dir copy" });
      assert.ok(lstatSync(join(root, "dir copy", "out")).isSymbolicLink());
      assert.ok(existsSync(join(root, "dir copy", "file.txt")));
      await deleteWorkspaceEntry({ root, path: "dir copy" });
    }
    await deleteWorkspaceEntry({ root, path: "dir" });
    assert.deepEqual(readdirSync(outside), ["marker"]);
    assert.equal(readFileSync(join(outside, "marker"), "utf8"), "keep");
  });

  test("a relative symlink stays relative", { skip: WIN }, async () => {
    const root = tempDir();
    write(root, "target/x.txt");
    mkdirSync(join(root, "dir"));
    symlinkSync("../target", join(root, "dir", "rel"));
    await duplicateWorkspaceEntry({ root, path: "dir" });
    assert.equal(readlinkSync(join(root, "dir copy", "rel")), "../target");
  });

  test("a junction stays a junction", { skip: !WIN }, async () => {
    const root = tempDir();
    mkdirSync(join(root, "target"));
    mkdirSync(join(root, "dir"));
    symlinkSync(join(root, "target"), join(root, "dir", "j"), "junction");
    await duplicateWorkspaceEntry({ root, path: "dir" });
    const tag = execFileSync("fsutil", ["reparsepoint", "query", join(root, "dir copy", "j")], { encoding: "utf8" });
    assert.match(tag, /0xa0000003/i);
    assert.equal(readlinkSync(join(root, "dir copy", "j")), readlinkSync(join(root, "dir", "j")));
  });

  test("a link Windows won't create without Developer Mode fails with a clear message and leaves no copy", { skip: !WIN }, async (t) => {
    const root = tempDir();
    mkdirSync(join(root, "target"));
    write(root, "dir/a.txt");
    symlinkSync(join(root, "target"), join(root, "dir", "j"), "junction");
    t.mock.method(fsPromises, "symlink", async () => {
      throw Object.assign(new Error("EPERM: operation not permitted, symlink"), { code: "EPERM" });
    });
    syncBuiltinESMExports();
    try {
      await assert.rejects(duplicateWorkspaceEntry({ root, path: "dir" }), new RegExp(SYMLINK_NEEDS_DEVELOPER_MODE));
    } finally {
      t.mock.restoreAll();
      syncBuiltinESMExports();
    }
    assert.ok(!existsSync(join(root, "dir copy")));
    assert.ok(lstatSync(join(root, "dir", "j")).isSymbolicLink());
  });

  test("on Windows a folder holding a junction to outside is refused before anything is copied", { skip: !WIN }, async () => {
    const root = tempDir();
    const outside = tempDir();
    write(outside, "marker", "keep");
    write(root, "dir/a.txt");
    mkdirSync(join(root, "target"));
    symlinkSync(join(root, "target"), join(root, "dir", "inside"), "junction");
    mkdirSync(join(root, "dir", "sub"));
    symlinkSync(outside, join(root, "dir", "sub", "out"), "junction");
    await assert.rejects(duplicateWorkspaceEntry({ root, path: "dir" }), (error: Error) => {
      assert.equal(error.message, `dir/sub/out points outside the workspace${WINDOWS_REFUSAL}`);
      return true;
    });
    assert.deepEqual(readdirSync(root).sort(), ["dir", "target"]);
    assert.deepEqual(readdirSync(outside), ["marker"]);
  });

  test("on Windows a folder holding a dangling link is refused before anything is copied", { skip: !WIN }, async () => {
    const root = tempDir();
    mkdirSync(join(root, "dir"));
    write(root, "dir/file.txt");
    symlinkSync(join(root, "missing-target"), join(root, "dir", "dangling"), "junction");
    await assert.rejects(duplicateWorkspaceEntry({ root, path: "dir" }), (error: Error) => {
      assert.equal(error.message, `dir/dangling is broken${WINDOWS_REFUSAL}`);
      return true;
    });
    assert.deepEqual(readdirSync(root), ["dir"]);
  });

  test("a file symlink inside the workspace is copied where Windows allows symlinks", async (t) => {
    const root = tempDir();
    write(root, "target.txt");
    mkdirSync(join(root, "dir"));
    try {
      symlinkSync(join(root, "target.txt"), join(root, "dir", "f"), "file");
    } catch (error) {
      if (!WIN || (error as NodeJS.ErrnoException).code !== "EPERM") throw error;
      return t.skip("symbolic links need Developer Mode");
    }
    assert.deepEqual(await duplicateWorkspaceEntry({ root, path: "dir" }), { path: "dir copy" });
    assert.ok(lstatSync(join(root, "dir copy", "f")).isSymbolicLink());
    assert.equal(readlinkSync(join(root, "dir copy", "f")), readlinkSync(join(root, "dir", "f")));
  });
});

describe("nested repositories and submodules", () => {
  test("a nested repo under a plain folder still marks its ignored entries", async () => {
    const root = tempDir();
    mkdirSync(join(root, "inner"));
    git(join(root, "inner"), "init", "-q");
    write(root, "inner/.gitignore", "*.log\n");
    write(root, "inner/a.log");
    write(root, "inner/a.ts");
    write(root, "top.log");
    clearGitCache();
    const top = await listWorkspaceFolder({ root, path: "" });
    assert.equal(top.entries.find((e) => e.name === "top.log")?.ignored, false);
    const inner = await listWorkspaceFolder({ root, path: "inner" });
    const byName = Object.fromEntries(inner.entries.map((e) => [e.name, e.ignored]));
    assert.equal(byName["a.log"], true);
    assert.equal(byName["a.ts"], false);
  });

  test("search lists a nested repo and a submodule as folders and doesn't walk into them", async () => {
    const root = tempDir();
    git(root, "init", "-q");
    write(root, "src/app.ts");
    git(root, "add", "-A");
    git(root, "commit", "-qm", "init");
    mkdirSync(join(root, "inner"));
    git(join(root, "inner"), "init", "-q");
    write(root, "inner/hidden-inside.ts");
    mkdirSync(join(root, "sub"));
    const sha = gitOut(root, "rev-parse", "HEAD").trim();
    git(root, "update-index", "--add", "--cacheinfo", `160000,${sha},sub`);
    clearSearchCache();
    clearGitCache();
    const inner = await searchWorkspace({ root, query: "inner", showHidden: false });
    assert.deepEqual(inner.matches.map((m) => [m.path, m.dir]), [["inner", true]]);
    const sub = await searchWorkspace({ root, query: "sub", showHidden: false });
    assert.deepEqual(sub.matches.map((m) => [m.path, m.dir]), [["sub", true]]);
    assert.equal((await searchWorkspace({ root, query: "hidden-inside", showHidden: false })).matches.length, 0);
    const all = await searchWorkspace({ root, query: "s", showHidden: true });
    for (const m of all.matches) assert.ok(m.path && !m.path.endsWith("/") && !m.path.split("/").includes(""), m.path);
  });
});

describe("rename", () => {
  test("renames, and refuses existing names and separators", async () => {
    const root = tempDir();
    write(root, "a.txt", "a");
    write(root, "b.txt", "b");
    assert.deepEqual(await renameWorkspaceEntry({ root, path: "a.txt", newName: "c.txt" }), { path: "c.txt" });
    assert.equal(readFileSync(join(root, "c.txt"), "utf8"), "a");
    await assert.rejects(renameWorkspaceEntry({ root, path: "c.txt", newName: "b.txt" }), /already exists/);
    assert.equal(readFileSync(join(root, "b.txt"), "utf8"), "b");
    await assert.rejects(renameWorkspaceEntry({ root, path: "c.txt", newName: "x/y.txt" }), /\//);
    await assert.rejects(renameWorkspaceEntry({ root, path: "c.txt", newName: "x\\y.txt" }), /\\/);
    await assert.rejects(renameWorkspaceEntry({ root, path: "", newName: "x" }), /root/);
  });

  test("a tracked file is renamed with git mv", async () => {
    const root = tempDir();
    git(root, "init", "-q");
    write(root, "src/a.ts", "export const a = 1;\n");
    git(root, "add", "-A");
    git(root, "commit", "-qm", "init");
    await renameWorkspaceEntry({ root, path: "src/a.ts", newName: "b.ts" });
    assert.match(gitOut(root, "status", "--porcelain"), /^R {2}src\/a\.ts -> src\/b\.ts$/m);
  });

  test("tracked names with pathspec characters are found through :(literal)", async () => {
    const root = tempDir();
    git(root, "init", "-q");
    const names = WIN ? ["[id].tsx"] : ["[id].tsx", ":x"];
    for (const n of names) write(root, n, `content of ${n}\n`);
    write(root, "i.tsx", "decoy\n");
    git(root, "add", "-A");
    git(root, "commit", "-qm", "init");
    for (const n of names) await renameWorkspaceEntry({ root, path: n, newName: `renamed-${n.replace(/[[\]:]/g, "")}` });
    const status = gitOut(root, "status", "--porcelain");
    for (const n of names) assert.ok(status.includes(`R  ${n} -> renamed-`), status);
  });

  test("a stale index.lock gives the git-busy error and leaves the file", async () => {
    const root = tempDir();
    git(root, "init", "-q");
    write(root, "a.ts", "a\n");
    git(root, "add", "-A");
    git(root, "commit", "-qm", "init");
    writeFileSync(join(root, ".git", "index.lock"), "");
    await assert.rejects(renameWorkspaceEntry({ root, path: "a.ts", newName: "b.ts" }), new RegExp(GIT_BUSY.replace(/[()]/g, "\\$&")));
    assert.ok(existsSync(join(root, "a.ts")));
    assert.ok(!existsSync(join(root, "b.ts")));
  });

  test("a tracked case-only rename shows as R in git", async () => {
    const root = tempDir();
    git(root, "init", "-q");
    write(root, "readme", "hello\n");
    git(root, "add", "-A");
    git(root, "commit", "-qm", "init");
    assert.deepEqual(await renameWorkspaceEntry({ root, path: "readme", newName: "README" }), { path: "README" });
    assert.match(gitOut(root, "status", "--porcelain"), /^R {2}readme -> README$/m);
    assert.ok(readdirSync(root).includes("README"));
  });

  test("a tracked folder's case-only rename shows as R in git", async () => {
    const root = tempDir();
    git(root, "init", "-q");
    write(root, "src/a.ts", "a\n");
    git(root, "add", "-A");
    git(root, "commit", "-qm", "init");
    assert.deepEqual(await renameWorkspaceEntry({ root, path: "src", newName: "Src" }), { path: "Src" });
    assert.match(gitOut(root, "status", "--porcelain"), /^R {2}src\/a\.ts -> Src\/a\.ts$/m);
    assert.deepEqual(readdirSync(root).filter((n) => n !== ".git"), ["Src"]);
  });

  test("an untracked case-only folder rename is allowed", async () => {
    const root = tempDir();
    write(root, "lib/x.txt");
    await renameWorkspaceEntry({ root, path: "lib", newName: "Lib" });
    assert.deepEqual(readdirSync(root), ["Lib"]);
  });

  test("an untracked case-only rename of the same file is allowed", async () => {
    const root = tempDir();
    write(root, "notes", "n");
    await renameWorkspaceEntry({ root, path: "notes", newName: "NOTES" });
    assert.ok(readdirSync(root).includes("NOTES"));
    assert.ok(!readdirSync(root).includes("notes"));
  });

  test("a case-only rename onto a separate file is refused", async (t) => {
    const root = tempDir();
    if (caseInsensitive(root)) return t.skip("case-insensitive file system");
    write(root, "readme", "lower");
    write(root, "README", "upper");
    await assert.rejects(renameWorkspaceEntry({ root, path: "readme", newName: "README" }), /already exists/);
    assert.equal(readFileSync(join(root, "README"), "utf8"), "upper");
  });
});

describe("duplicate and delete", () => {
  test("names copies like Paseo and keeps timestamps", async () => {
    const root = tempDir();
    write(root, "x.ts", "x");
    const old = new Date("2020-01-02T03:04:05Z");
    utimesSync(join(root, "x.ts"), old, old);
    mkdirSync(join(root, "v1.2"));
    write(root, "v1.2/inner.txt");
    write(root, ".gitignore", "a\n");
    assert.deepEqual(await duplicateWorkspaceEntry({ root, path: "x.ts" }), { path: "x copy.ts" });
    assert.deepEqual(await duplicateWorkspaceEntry({ root, path: "x.ts" }), { path: "x copy 2.ts" });
    assert.deepEqual(await duplicateWorkspaceEntry({ root, path: "v1.2" }), { path: "v1.2 copy" });
    assert.deepEqual(await duplicateWorkspaceEntry({ root, path: ".gitignore" }), { path: ".gitignore copy" });
    assert.equal(readFileSync(join(root, "x copy.ts"), "utf8"), "x");
    assert.equal(statSync(join(root, "x copy.ts")).mtimeMs, statSync(join(root, "x.ts")).mtimeMs);
    assert.ok(existsSync(join(root, "v1.2 copy", "inner.txt")));
    await assert.rejects(duplicateWorkspaceEntry({ root, path: "" }), /root/);
  });

  test("a duplicated folder keeps the original's mode and timestamps", async () => {
    const root = tempDir();
    write(root, "private/inner.txt");
    if (!WIN) chmodSync(join(root, "private"), 0o700);
    const old = new Date("2020-01-02T03:04:05Z");
    utimesSync(join(root, "private"), old, old);
    assert.deepEqual(await duplicateWorkspaceEntry({ root, path: "private" }), { path: "private copy" });
    const source = statSync(join(root, "private"));
    const copy = statSync(join(root, "private copy"));
    assert.equal(copy.mtimeMs, source.mtimeMs);
    assert.equal(copy.mtimeMs, old.getTime());
    if (!WIN) assert.equal(copy.mode & 0o777, 0o700);
  });

  test("a copy that can't be created gives a short message without the absolute path", async (t) => {
    if (WIN) return t.skip("a read-only folder doesn't block creating files on Windows");
    if (process.getuid?.() === 0) return t.skip("root ignores folder permissions");
    const root = tempDir();
    write(root, "locked/a.txt");
    chmodSync(join(root, "locked"), 0o555);
    try {
      await assert.rejects(duplicateWorkspaceEntry({ root, path: "locked/a.txt" }), (error: Error) => {
        assert.equal(error.message, "No permission to change locked/a.txt");
        return true;
      });
    } finally {
      chmodSync(join(root, "locked"), 0o755);
    }
  });

  test("deletes a file and a folder recursively, never the root", async () => {
    const root = tempDir();
    write(root, "a.txt");
    write(root, "dir/sub/b.txt");
    await deleteWorkspaceEntry({ root, path: "a.txt" });
    await deleteWorkspaceEntry({ root, path: "dir" });
    assert.deepEqual(readdirSync(root), []);
    await assert.rejects(deleteWorkspaceEntry({ root, path: "" }), /root/);
    await assert.rejects(deleteWorkspaceEntry({ root, path: "gone.txt" }), /no longer exists/);
  });
});

describe("reveal", () => {
  test("revealCommand builds the right program for each OS", () => {
    assert.deepEqual(revealCommand("win32", "C:\\w\\a b,c.txt", { SystemRoot: "D:\\Win" }), {
      program: "D:\\Win\\explorer.exe",
      args: ['/select,"C:\\w\\a b,c.txt"'],
      ignoreExit: true,
      verbatim: true,
    });
    assert.deepEqual((revealCommand("win32", "C:\\w\\a,b.txt", {}) as { args: string[] }).args, ['/select,"C:\\w\\a,b.txt"']);
    assert.equal((revealCommand("win32", "C:\\a", {}) as { program: string }).program, "C:\\Windows\\explorer.exe");
    assert.deepEqual(revealCommand("darwin", "/w/a.txt", {}), { program: "/usr/bin/open", args: ["-R", "/w/a.txt"], ignoreExit: false });
    assert.deepEqual(revealCommand("linux", "/w/a.txt", {}), { error: NO_DESKTOP });
    assert.deepEqual(revealCommand("linux", "/w/a.txt", { DISPLAY: ":0", PATH: "" }), { error: NO_FILE_MANAGER });
  });

  test("revealCommand finds xdg-open on PATH and opens the parent folder", { skip: WIN }, () => {
    const bin = tempDir();
    writeFileSync(join(bin, "xdg-open"), "#!/bin/sh\nexit 0\n");
    chmodSync(join(bin, "xdg-open"), 0o755);
    resetExecutableCache();
    assert.deepEqual(revealCommand("linux", "/w/dir/a.txt", { WAYLAND_DISPLAY: "wayland-0", PATH: bin }), {
      program: join(bin, "xdg-open"),
      args: ["/w/dir"],
      ignoreExit: false,
    });
  });

  test("an opener that keeps running is neither waited on past ~3 s nor killed", async () => {
    const dir = tempDir();
    const pidFile = join(dir, "pid");
    const script = join(dir, "slow.js");
    writeFileSync(script, `require("fs").writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); setTimeout(() => {}, 10000);`);
    const started = Date.now();
    const result = await launchDetached(process.execPath, [script]);
    const elapsed = Date.now() - started;
    assert.deepEqual(result, { started: true, code: null });
    assert.ok(elapsed < 4500, `took ${elapsed} ms`);
    const pid = Number(readFileSync(pidFile, "utf8"));
    assert.doesNotThrow(() => process.kill(pid, 0));
    process.kill(pid);
  });

  test("a verbatim launch passes the quoted path through untouched and quotes the program itself", { skip: !WIN }, async () => {
    const dir = tempDir();
    const out = join(dir, "argv.json");
    const script = join(dir, "argv.js");
    writeFileSync(script, `require("fs").writeFileSync(${JSON.stringify(out)}, JSON.stringify(process.argv.slice(2)));`);
    const target = "C:\\w\\a,b.txt";
    const result = await launchDetached(process.execPath, [`"${script}"`, `/select,"${target}"`], { verbatim: true });
    assert.deepEqual(result, { started: true, code: 0 });
    assert.deepEqual(JSON.parse(readFileSync(out, "utf8")), [`/select,${target}`]);
  });

  test("an opener that exits non-zero straight away is an error, except explorer", async () => {
    const result = await launchDetached(process.execPath, ["-e", "process.exit(4)"]);
    assert.deepEqual(result, { started: true, code: 4 });
    assert.match(revealProblem({ program: "xdg-open", ignoreExit: false }, result) ?? "", /exit code 4/);
    assert.equal(revealProblem({ program: "explorer.exe", ignoreExit: true }, result), null);
    assert.match(revealProblem({ program: "x", ignoreExit: false }, { started: false, code: null }) ?? "", /Couldn't start/);
  });

  test("on Linux without a desktop session, reveal says so", { skip: process.platform !== "linux" }, async () => {
    const root = tempDir();
    write(root, "a.txt");
    await withEnv({ DISPLAY: undefined, WAYLAND_DISPLAY: undefined }, async () => {
      await assert.rejects(revealWorkspaceEntry({ root, path: "a.txt" }), new RegExp(NO_DESKTOP.replace(/[;']/g, ".")));
    })();
  });

  test("on Linux a failing xdg-open is reported", { skip: process.platform !== "linux" }, async () => {
    const root = tempDir();
    write(root, "a.txt");
    const bin = tempDir();
    writeFileSync(join(bin, "xdg-open"), "#!/bin/sh\nexit 4\n");
    chmodSync(join(bin, "xdg-open"), 0o755);
    await withEnv({ DISPLAY: ":99", PATH: bin }, async () => {
      await assert.rejects(revealWorkspaceEntry({ root, path: "a.txt" }), /exit code 4/);
    })();
  });
});
