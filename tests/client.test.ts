import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";
import type { Entry } from "../shared/files";
import type { PluginWorkspaceLayout } from "@getpaseo/plugin/client";
import { openFileLikePaseo } from "../client/open-file";
import {
  buildRows,
  type FolderState,
  folderState,
  initialSelection,
  isDraftValid,
  type Listing,
  pickSvg,
  pruneExpanded,
} from "../client/rows";
import { renamePrefix } from "../shared/paths";
import { isLightBackground, luminance } from "../client/theme";
import { type MenuGroup, menuHeight, menuSize, placeMenu } from "../client/menu-layout";

const entry = (name: string, dir: boolean, extra: Partial<Entry> = {}): Entry => ({
  name,
  dir,
  icon: dir ? "folder" : "file",
  iconOpen: dir ? "folder-open" : undefined,
  ignored: false,
  modified: 0,
  size: 0,
  ...extra,
});

const icons = {
  icons: { file: "<svg>file</svg>", folder: "<svg>folder</svg>", "folder-open": "<svg>open</svg>", next: "<svg>dark</svg>", next_light: "<svg>light</svg>" },
  light: { next: "next_light" },
};

const listing = (entries: Entry[], truncated = false): Listing => ({ entries, truncated });

const options = {
  expanded: new Set<string>(),
  sort: "name" as const,
  showHidden: true,
  hideIgnored: false,
  light: false,
  maxEntries: 5000,
  icons,
};

describe("buildRows", () => {
  test("walks expanded folders depth-first with the open icon", () => {
    const folders = new Map<string, FolderState>([
      ["", { loading: false, data: listing([entry("src", true), entry("a.ts", false)]) }],
      ["src", { loading: false, data: listing([entry("b.ts", false)]) }],
    ]);
    const rows = buildRows(folders, { ...options, expanded: new Set(["src"]) });
    assert.deepEqual(
      rows.map((r) => (r.kind === "entry" ? `${r.depth}:${r.path}:${r.svg}` : r.kind === "note" ? r.text : r.key)),
      ["0:src:<svg>open</svg>", "1:src/b.ts:<svg>file</svg>", "0:a.ts:<svg>file</svg>"],
    );
  });

  test("shows loading and error notes for folders without data", () => {
    const folders = new Map<string, FolderState>([
      ["", { loading: false, data: listing([entry("a", true), entry("b", true)]) }],
      ["a", { loading: true }],
      ["b", { loading: false, error: new Error("EACCES") }],
    ]);
    const notes = buildRows(folders, { ...options, expanded: new Set(["a", "b"]) }).filter((r) => r.kind === "note");
    assert.deepEqual(notes.map((r) => r.kind === "note" && [r.text, r.tone]), [["Loading…", "muted"], ["EACCES", "error"]]);
  });

  test("hides dotfiles and ignored entries when asked, and says why the root is empty", () => {
    const folders = new Map<string, FolderState>([
      ["", { loading: false, data: listing([entry(".env", false), entry("dist", true, { ignored: true })]) }],
    ]);
    const rows = buildRows(folders, { ...options, showHidden: false, hideIgnored: true });
    assert.deepEqual(rows.map((r) => r.kind === "note" && r.text), ["No visible files"]);
  });

  test("notes a truncated folder", () => {
    const folders = new Map<string, FolderState>([["", { loading: false, data: listing([entry("a", false)], true) }]]);
    const last = buildRows(folders, options).at(-1);
    assert.ok(last?.kind === "note" && last.text.includes("5000"));
  });

  test("pickSvg swaps in the light twin only on light themes", () => {
    const l = icons;
    assert.equal(pickSvg(l, "next", false), "<svg>dark</svg>");
    assert.equal(pickSvg(l, "next", true), "<svg>light</svg>");
    assert.equal(pickSvg(l, "file", true), "<svg>file</svg>");
    assert.equal(pickSvg(l, "missing", true), undefined);
  });
});

describe("theme", () => {
  test("luminance parses hex and rgb", () => {
    assert.equal(luminance("#000"), 0);
    assert.equal(Math.round((luminance("#ffffff") ?? 0) * 100), 100);
    assert.ok((luminance("rgb(255, 255, 255)") ?? 0) > 0.99);
    assert.ok((luminance("rgba(0,0,0,0.5)") ?? 1) < 0.01);
    assert.equal(luminance("var(--x)"), null);
  });
  test("light backgrounds are detected, unknown counts as dark", () => {
    assert.ok(isLightBackground("#fafafa"));
    assert.ok(!isLightBackground("#101014"));
    assert.ok(!isLightBackground("hotpink-ish"));
  });
});

describe("drafts and pruning", () => {
  const folders = new Map<string, FolderState>([
    ["", { loading: false, data: listing([entry("src", true), entry("a.ts", false)]) }],
    ["src", { loading: false, data: listing([entry("b.ts", false)]) }],
  ]);
  const shape = (rows: ReturnType<typeof buildRows>) =>
    rows.map((r) => (r.kind === "draft" ? `${r.depth}:draft:${r.draft.kind}` : r.kind === "entry" ? `${r.depth}:${r.path}` : r.text));

  test("a new-entry draft sits at the top of its parent's children", () => {
    const expanded = new Set(["src"]);
    assert.deepEqual(shape(buildRows(folders, { ...options, expanded, draft: { kind: "new", parent: "src", dir: false } })), [
      "0:src",
      "1:draft:new",
      "1:src/b.ts",
      "0:a.ts",
    ]);
    assert.deepEqual(shape(buildRows(folders, { ...options, expanded, draft: { kind: "new", parent: "", dir: true } }))[0], "0:draft:new");
  });

  test("a rename draft replaces the entry's row and keeps its icon", () => {
    const rows = buildRows(folders, { ...options, draft: { kind: "rename", path: "a.ts" } });
    assert.deepEqual(shape(rows), ["0:src", "0:draft:rename"]);
    const draft = rows[1];
    assert.ok(draft.kind === "draft" && draft.entry?.name === "a.ts" && draft.svg === "<svg>file</svg>");
  });

  test("a draft whose entry or parent disappeared is cancelled", () => {
    assert.ok(isDraftValid({ kind: "rename", path: "src/b.ts" }, folders));
    assert.ok(!isDraftValid({ kind: "rename", path: "src/gone.ts" }, folders));
    assert.ok(!isDraftValid({ kind: "new", parent: "gone", dir: false }, folders));
    assert.ok(isDraftValid({ kind: "new", parent: "", dir: false }, folders));
    const failing = new Map<string, FolderState>([["src", { loading: false, error: new Error("EIO") }]]);
    assert.ok(isDraftValid({ kind: "rename", path: "src/gone.ts" }, failing));
  });

  test("refresh pruning only trusts listings that loaded", () => {
    const state = new Map<string, FolderState>([
      ["", { loading: false, data: listing([entry("src", true), entry(".cache", true)]) }],
      ["src", { loading: false, error: new Error("EIO") }],
      ["lib", { loading: true }],
    ]);
    const expanded = ["src", "gone", "src/deep", "lib/x", ".cache"];
    assert.deepEqual(pruneExpanded(expanded, state, true), ["src", "src/deep", "lib/x", ".cache"]);
    assert.deepEqual(pruneExpanded(expanded, state, false), ["src", "src/deep", "lib/x"]);
    const same = ["src"];
    assert.equal(pruneExpanded(same, state, true), same);
  });

  test("a listing that is refetching never prunes, so a just-renamed folder stays open", () => {
    const stale = listing([entry("old", true)]);
    const refetching = folderState({ data: stale, error: null, isLoading: false, isFetching: true });
    assert.equal(refetching.loading, true);
    assert.deepEqual(pruneExpanded(["new"], new Map([["", refetching]]), true), ["new"]);
    const settled = folderState({ data: stale, error: null, isLoading: false, isFetching: false });
    assert.deepEqual(pruneExpanded(["new"], new Map([["", settled]]), true), []);
    assert.deepEqual(folderState(undefined), { loading: true });
  });

  test("renamed paths carry over to expanded folders", () => {
    const expanded = ["src", "src/a", "src2", "lib"].map((p) => renamePrefix(p, "src", "source"));
    assert.deepEqual(expanded, ["source", "source/a", "src2", "lib"]);
  });
});

type StubTab = { id: string; panelId: string; params: Record<string, unknown>; modified?: boolean };

function stubLayout(tabs: StubTab[], panes: { id: string; activeTabId: string | null }[], focusedPaneId: string | null) {
  const calls: string[] = [];
  const layout = {
    get: () => ({ tabs, panes, focusedPaneId }),
    focus: (id: string) => calls.push(`focus:${id}`),
    close: (id: string) => calls.push(`close:${id}`),
    open: (target: { params: { path: string } }, opts?: { placement?: { type: string; paneId?: string } }) => {
      const p = opts?.placement;
      calls.push(`open:${target.params.path}:${p ? `${p.type}${p.paneId ? `=${p.paneId}` : ""}` : "default"}`);
      return { tabId: "new", paneId: p?.type === "beside" ? "side" : (p?.paneId ?? "main") };
    },
  };
  return { layout: layout as unknown as PluginWorkspaceLayout, calls };
}

describe("openFileLikePaseo", () => {
  const same = (a: string, b: string) => a === b;

  test("reuses a tab that already shows the file", () => {
    const { layout, calls } = stubLayout([{ id: "t1", panelId: "paseo/file", params: { path: "a.ts" } }], [], "main");
    openFileLikePaseo(layout, "a.ts", same, false);
    assert.deepEqual(calls, ["focus:t1"]);
  });

  test("replaces an unmodified active file tab and keeps a modified one", () => {
    const panes = [{ id: "main", activeTabId: "t1" }];
    const clean = stubLayout([{ id: "t1", panelId: "paseo/file", params: { path: "old.ts" } }], panes, "main");
    openFileLikePaseo(clean.layout, "b.ts", same, false);
    assert.deepEqual(clean.calls, ["open:b.ts:pane=main", "close:t1"]);
    const dirty = stubLayout([{ id: "t1", panelId: "paseo/file", params: { path: "old.ts" }, modified: true }], panes, "main");
    openFileLikePaseo(dirty.layout, "b.ts", same, false);
    assert.deepEqual(dirty.calls, ["open:b.ts:pane=main"]);
  });

  test("uses the side pane when the setting says so", () => {
    const { layout, calls } = stubLayout([], [{ id: "main", activeTabId: null }], "main");
    openFileLikePaseo(layout, "c.ts", same, true);
    assert.deepEqual(calls, ["open:c.ts:beside"]);
  });
});

describe("context menu layout", () => {
  const item = (id: string) => ({ id, label: id, icon: "File", onPress: () => {} });
  const groups: MenuGroup[] = [
    [item("a"), item("b")],
    [item("c")],
    [item("d"), item("e"), item("f")],
    [item("g"), item("h")],
    [item("i")],
  ];

  test("a menu that fits keeps its full height and doesn't scroll", () => {
    const size = menuSize(groups, { width: 400, height: 800 });
    assert.deepEqual(size, { width: 230, height: menuHeight(groups), scrolls: false });
  });

  test("a panel shorter than the menu caps it to the panel, scrolls, and keeps it fully visible", () => {
    const bounds = { width: 300, height: 200 };
    assert.ok(menuHeight(groups) > bounds.height);
    const size = menuSize(groups, bounds);
    assert.equal(size.scrolls, true);
    assert.equal(size.height, 192);
    for (const y of [0, 100, 199]) {
      const { top } = placeMenu({ x: 10, y }, bounds, size);
      assert.ok(top >= 0 && top + size.height <= bounds.height - 4, `y=${y} top=${top}`);
    }
  });
});

describe("rename selection", () => {
  test("files select the stem, folders the whole name", () => {
    assert.deepEqual(initialSelection("notes.v1.md", false), { start: 0, end: 8 });
    assert.deepEqual(initialSelection(".gitignore", false), { start: 0, end: 10 });
    assert.deepEqual(initialSelection("v1.2", true), { start: 0, end: 4 });
    assert.deepEqual(initialSelection(".claude", true), { start: 0, end: 7 });
    assert.equal(initialSelection("", false), undefined);
  });
});

describe("lint:platform", () => {
  test("scans index.client.tsx as well as client/", () => {
    const dir = mkdtempSync(join(tmpdir(), "material-files-lint-"));
    try {
      mkdirSync(join(dir, "scripts"));
      mkdirSync(join(dir, "client"));
      copyFileSync(join(import.meta.dirname, "..", "scripts", "lint-platform.mjs"), join(dir, "scripts", "lint-platform.mjs"));
      writeFileSync(join(dir, "client", "ok.ts"), "export const ok = 1;\n");
      writeFileSync(join(dir, "index.client.tsx"), "export const w = window.innerWidth;\n");
      const run = spawnSync(process.execPath, [join(dir, "scripts", "lint-platform.mjs")], { encoding: "utf8" });
      assert.equal(run.status, 1);
      assert.match(run.stderr, /index\.client\.tsx:1: window\./);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
