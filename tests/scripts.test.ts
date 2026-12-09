import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";

const WIN = process.platform === "win32";
const repo = join(import.meta.dirname, "..");
const temp: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "material-files-scripts-"));
  temp.push(dir);
  return dir;
}
after(() => {
  for (const dir of temp) rmSync(dir, { recursive: true, force: true });
});

describe("release-state", () => {
  const released = {
    PACKAGE_VERSION: "0.1.3",
    PACKAGE_ON_NPM: "true",
    VERSION_ON_NPM: "true",
    TAG_AT_HEAD: "true",
    BUNDLED_ICONS: "5.41.0",
    LATEST_ICONS: "5.41.0",
  };
  function decide(patch: Partial<typeof released>) {
    const run = spawnSync(process.execPath, [join(repo, "scripts", "release-state.mjs")], {
      encoding: "utf8",
      env: { ...process.env, ...released, ...patch },
    });
    return { status: run.status, action: run.stdout.trim(), log: run.stderr };
  }

  test("does nothing before the first release", () => {
    const r = decide({ PACKAGE_ON_NPM: "false", VERSION_ON_NPM: "false", TAG_AT_HEAD: "false", LATEST_ICONS: "5.42.0" });
    assert.deepEqual([r.status, r.action], [0, "action=none"]);
    assert.match(r.log, /::notice::.*first release by hand/);
  });

  test("publishes a tagged version that npm doesn't have, without rebuilding", () => {
    for (const latest of ["5.41.0", "5.42.0"]) {
      const r = decide({ VERSION_ON_NPM: "false", LATEST_ICONS: latest });
      assert.deepEqual([r.status, r.action], [0, "action=publish"], latest);
    }
  });

  test("updates a released main only when upstream is newer", () => {
    for (const [bundled, latest, action] of [
      ["5.41.0", "5.41.1", "update"],
      ["5.41.0", "5.42.0", "update"],
      ["5.41.0", "6.0.0", "update"],
      ["5.41.9", "5.41.10", "update"],
      ["5.9.0", "5.10.0", "update"],
      ["5.41.0", "5.41.0", "none"],
      ["5.41.0", "5.40.9", "none"],
      ["5.41.10", "5.41.9", "none"],
      ["6.0.0", "5.99.99", "none"],
    ]) {
      const r = decide({ BUNDLED_ICONS: bundled, LATEST_ICONS: latest });
      assert.deepEqual([r.status, r.action], [0, `action=${action}`], `${bundled} -> ${latest}`);
    }
  });

  test("fails when main has unreleased commits and an update is waiting", () => {
    for (const versionOnNpm of ["true", "false"]) {
      const r = decide({ TAG_AT_HEAD: "false", VERSION_ON_NPM: versionOnNpm, LATEST_ICONS: "5.42.0" });
      assert.equal(r.status, 1);
      assert.equal(r.action, "");
      assert.match(r.log, /::error::.*main has unreleased commits; release them by hand so icon updates can continue/);
    }
  });

  test("does nothing when main has unreleased commits and no update is waiting", () => {
    for (const latest of ["5.41.0", "5.40.9"]) {
      const r = decide({ TAG_AT_HEAD: "false", LATEST_ICONS: latest });
      assert.deepEqual([r.status, r.action], [0, "action=none"], latest);
    }
  });

  test("refuses inputs it can't read", () => {
    for (const patch of [
      { LATEST_ICONS: "5.42.0-beta.1" },
      { LATEST_ICONS: "" },
      { BUNDLED_ICONS: "5.41" },
      { PACKAGE_VERSION: "v0.1.3" },
      { TAG_AT_HEAD: "yes" },
      { PACKAGE_ON_NPM: "" },
    ]) {
      const r = decide(patch);
      assert.equal(r.status, 1, JSON.stringify(patch));
      assert.equal(r.action, "", JSON.stringify(patch));
    }
  });
});

describe("build-icons", () => {
  const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="M0 0h16v16H0z"/></svg>';
  const ICONS = ["file", "folder", "folder-open", "typescript"];

  function makeTree(): string {
    const tree = tempDir();
    mkdirSync(join(tree, "scripts"));
    mkdirSync(join(tree, "server"));
    copyFileSync(join(repo, "scripts", "build-icons.mjs"), join(tree, "scripts", "build-icons.mjs"));
    copyFileSync(join(repo, "THIRD-PARTY-NOTICES"), join(tree, "THIRD-PARTY-NOTICES"));
    writeFileSync(join(tree, "server", "icons.generated.ts"), "// before\n");
    writeFileSync(join(tree, "server", "MATERIAL-ICON-THEME-LICENSE"), "old license\n");
    return tree;
  }

  function makePackage(meta: Record<string, unknown> = { name: "material-icon-theme", version: "9.8.7" }, iconsDir?: string) {
    const pkg = join(tempDir(), "package");
    mkdirSync(join(pkg, "dist"), { recursive: true });
    writeFileSync(join(pkg, "package.json"), JSON.stringify(meta));
    writeFileSync(join(pkg, "LICENSE"), "fixture license\n");
    const iconDefinitions = Object.fromEntries(ICONS.map((name) => [name, { iconPath: `./../icons/${name}.svg` }]));
    const manifest = { iconDefinitions, file: "file", folder: "folder", folderExpanded: "folder-open", fileExtensions: { ts: "typescript" } };
    writeFileSync(join(pkg, "dist", "material-icons.json"), JSON.stringify(manifest));
    const icons = iconsDir ?? join(pkg, "icons");
    mkdirSync(icons, { recursive: true });
    for (const name of ICONS) writeFileSync(join(icons, `${name}.svg`), SVG);
    if (iconsDir) symlinkSync(iconsDir, join(pkg, "icons"), WIN ? "junction" : "dir");
    return pkg;
  }

  function snapshot(tree: string): Record<string, string> {
    const files = ["THIRD-PARTY-NOTICES", ...readdirSync(join(tree, "server")).map((f) => `server/${f}`)];
    return Object.fromEntries(files.map((f) => [f, readFileSync(join(tree, f), "utf8")]));
  }

  function build(tree: string, ...args: string[]) {
    return spawnSync(process.execPath, [join(tree, "scripts", "build-icons.mjs"), ...args], { encoding: "utf8" });
  }

  function refuses(pkg: string, message: RegExp, ...extra: string[]) {
    const tree = makeTree();
    const before = snapshot(tree);
    const run = build(tree, pkg, ...extra);
    assert.equal(run.status, 1, run.stdout);
    assert.match(run.stderr, message);
    assert.deepEqual(snapshot(tree), before);
  }

  test("builds from a good package, with and without the expected version", () => {
    for (const expected of [[], ["9.8.7"]]) {
      const tree = makeTree();
      const run = build(tree, makePackage(), ...expected);
      assert.equal(run.status, 0, run.stderr);
      const generated = readFileSync(join(tree, "server", "icons.generated.ts"), "utf8");
      assert.match(generated.split("\n")[0], /from material-icon-theme 9\.8\.7 /);
      assert.ok(generated.includes('"ts":"typescript"'));
      assert.equal(readFileSync(join(tree, "server", "MATERIAL-ICON-THEME-LICENSE"), "utf8"), "fixture license\n");
      assert.match(readFileSync(join(tree, "THIRD-PARTY-NOTICES"), "utf8"), /^material-icon-theme 9\.8\.7$/m);
    }
  });

  test("refuses a package with another name", () => {
    refuses(makePackage({ name: "material-icon-theme-fork", version: "9.8.7" }), /not material-icon-theme/);
  });

  test("refuses a version that isn't x.y.z", () => {
    for (const version of ["9.8.7-beta.1", "9.8.7 */ evil", "", 987]) {
      refuses(makePackage({ name: "material-icon-theme", version }), /Unexpected version/);
    }
  });

  test("refuses a package that isn't the expected version", () => {
    refuses(makePackage(), /The package is 9\.8\.7, not 9\.8\.8/, "9.8.8");
  });

  test("refuses an icon folder that leads outside the package", () => {
    refuses(makePackage(undefined, join(tempDir(), "elsewhere")), /icons\/file\.svg leads outside the package/);
  });

  test("refuses an SVG that is a symbolic link", (t) => {
    const pkg = makePackage();
    const outside = join(tempDir(), "outside.svg");
    writeFileSync(outside, SVG);
    rmSync(join(pkg, "icons", "typescript.svg"));
    try {
      symlinkSync(outside, join(pkg, "icons", "typescript.svg"), "file");
    } catch (error) {
      if (!WIN || (error as NodeJS.ErrnoException).code !== "EPERM") throw error;
      return t.skip("symbolic links need Developer Mode");
    }
    refuses(pkg, /icons\/typescript\.svg is not a regular file in the package/);
  });

  test("refuses more than 5000 icons", () => {
    const pkg = makePackage();
    const manifest = JSON.parse(readFileSync(join(pkg, "dist", "material-icons.json"), "utf8"));
    for (let i = 0; i < 5001; i++) manifest.iconDefinitions[`extra-${i}`] = { iconPath: `./../icons/extra-${i}.svg` };
    writeFileSync(join(pkg, "dist", "material-icons.json"), JSON.stringify(manifest));
    refuses(pkg, /icons, more than 5000/);
  });

  test("refuses more than 8 MiB of SVG", () => {
    const pkg = makePackage();
    writeFileSync(join(pkg, "icons", "typescript.svg"), Buffer.alloc(8 * 1024 * 1024 + 1, " "));
    refuses(pkg, /The SVGs add up to more than 8388608 bytes/);
  });
});
