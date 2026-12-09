import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Entry } from "../shared/files";
import { buildRows, type FolderState, type Listing, pickSvg } from "../client/rows";
import { isLightBackground, luminance } from "../client/theme";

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
