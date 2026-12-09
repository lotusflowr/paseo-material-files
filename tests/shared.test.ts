import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Entry } from "../shared/files";
import {
  ancestorsOf,
  baseName,
  isHiddenPath,
  isWithin,
  joinPath,
  parentOf,
  toWorkspacePath,
  validateNewEntryName,
} from "../shared/paths";
import { rankMatches } from "../shared/search";
import { nextSort, sortEntries } from "../shared/sort";

describe("paths", () => {
  test("join, parent, base name, ancestors", () => {
    assert.equal(joinPath("", "a"), "a");
    assert.equal(joinPath("a/b", "c"), "a/b/c");
    assert.equal(parentOf("a/b/c"), "a/b");
    assert.equal(parentOf("a"), "");
    assert.equal(baseName("a/b/c.ts"), "c.ts");
    assert.deepEqual(ancestorsOf("a/b/c"), ["a", "a/b"]);
    assert.deepEqual(ancestorsOf("a"), []);
  });

  test("isWithin matches the folder and what is inside, not lookalike siblings", () => {
    assert.ok(isWithin("src", "src"));
    assert.ok(isWithin("src/a", "src"));
    assert.ok(!isWithin("src2/a", "src"));
    assert.ok(isWithin("anything", ""));
  });

  test("hidden means a dot segment anywhere", () => {
    assert.ok(isHiddenPath(".env"));
    assert.ok(isHiddenPath("a/.cache/b"));
    assert.ok(!isHiddenPath("a/b.c"));
  });

  test("toWorkspacePath handles relative, absolute and foreign paths", () => {
    assert.equal(toWorkspacePath("C:\\work\\proj", "src/a.ts"), "src/a.ts");
    assert.equal(toWorkspacePath("C:\\work\\proj", "./src/a.ts"), "src/a.ts");
    assert.equal(toWorkspacePath("C:\\work\\proj", "c:/Work/Proj/src/a.ts"), "src/a.ts");
    assert.equal(toWorkspacePath("C:\\work\\proj", "C:\\work\\proj2\\a.ts"), null);
    assert.equal(toWorkspacePath("/home/u/proj", "/home/u/proj/a.ts"), "a.ts");
    assert.equal(toWorkspacePath("/home/u/proj", "/home/u/Proj/a.ts"), null, "POSIX paths are case-sensitive");
    assert.equal(toWorkspacePath(null, "/abs/a.ts"), null);
  });

  test("validateNewEntryName accepts normal and nested names", () => {
    for (const ok of ["a.ts", ".env", "src/new.ts", "a b.md", "deep/er/x"]) assert.equal(validateNewEntryName(ok), null, ok);
  });

  test("validateNewEntryName rejects unsafe names", () => {
    for (const bad of ["", " ", " a", "a ", "/a", "a\\b", "../a", "a/../b", "a//b", "a/", "con", "aux.txt", "a:b", "a?", "a.", "x/y."]) {
      assert.notEqual(validateNewEntryName(bad), null, JSON.stringify(bad));
    }
  });
});

const entry = (name: string, dir: boolean, modified = 0, size = 0): Entry => ({
  name,
  dir,
  icon: "x",
  ignored: false,
  modified,
  size,
});

describe("sort", () => {
  const entries = [entry("b.ts", false, 3, 10), entry("A", true, 1), entry("a.ts", false, 9, 5), entry("file10", false, 1, 1), entry("file2", false, 1, 1)];

  test("folders first, then names A→Z with numbers in order", () => {
    assert.deepEqual(sortEntries(entries, "name").map((e) => e.name), ["A", "a.ts", "b.ts", "file2", "file10"]);
  });
  test("modified is newest first", () => {
    assert.deepEqual(sortEntries(entries, "modified").map((e) => e.name), ["A", "a.ts", "b.ts", "file2", "file10"]);
  });
  test("size is largest first, ties by name", () => {
    assert.deepEqual(sortEntries(entries, "size").map((e) => e.name), ["A", "b.ts", "a.ts", "file2", "file10"]);
  });
  test("the button cycles name → modified → size → name", () => {
    assert.equal(nextSort("name"), "modified");
    assert.equal(nextSort("modified"), "size");
    assert.equal(nextSort("size"), "name");
  });
});

describe("search ranking", () => {
  const files = ["src/panel.tsx", "client/material-files-panel.tsx", "docs/panels/readme.md", "panel", "x/p/a/n/e/l.txt"].map((path) => ({
    path,
    dir: false,
  }));

  test("exact name, then prefix, then substring, then path, then scattered letters", () => {
    assert.deepEqual(rankMatches(files, "panel", 10).map((c) => c.path), [
      "panel",
      "src/panel.tsx",
      "client/material-files-panel.tsx",
      "docs/panels/readme.md",
      "x/p/a/n/e/l.txt",
    ]);
  });
  test("case-insensitive, trimmed, limited", () => {
    assert.equal(rankMatches(files, "  PANEL ", 2).length, 2);
  });
  test("a query with / matches the path", () => {
    assert.deepEqual(rankMatches(files, "docs/pan", 10).map((c) => c.path), ["docs/panels/readme.md"]);
  });
  test("an empty query matches nothing", () => {
    assert.deepEqual(rankMatches(files, "   ", 10), []);
  });
});
