import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

/** Icon keys mapped to SVG markup, plus the light-theme twin of each icon that has one. */
export const iconPayload = z.object({
  icons: z.record(z.string(), z.string()),
  /** Dark icon key → light-theme icon key. */
  light: z.record(z.string(), z.string()),
});
export type IconPayload = z.infer<typeof iconPayload>;

export const entrySchema = z.object({
  name: z.string(),
  dir: z.boolean(),
  /** Icon key; its SVG is in the response's `icons`. */
  icon: z.string(),
  /** Icon key for an expanded folder. */
  iconOpen: z.string().optional(),
  /** Git ignores it (false outside a repository). */
  ignored: z.boolean(),
  /** Last modification, in ms since the epoch; 0 when unknown. */
  modified: z.number(),
  /** Size in bytes; 0 for folders and when unknown. */
  size: z.number(),
});
export type Entry = z.infer<typeof entrySchema>;

/** One folder of a workspace. */
export const listFolder = defineRpc({
  name: "materialfiles.list",
  input: z.object({
    /** The workspace directory, absolute. */
    root: z.string(),
    /** Folder relative to `root`, with "/" separators; "" for the root. */
    path: z.string(),
  }),
  output: iconPayload.extend({
    entries: z.array(entrySchema),
    truncated: z.boolean(),
  }),
});

/** Material Icon Theme keys for a plain file and folder; every listing includes their SVGs. */
export const PLAIN_FILE_ICON = "file";
export const PLAIN_FOLDER_ICON = "folder";

export const SEARCH_LIMIT = 100;

/** Files and folders anywhere in the workspace whose path matches `query`. */
export const searchFiles = defineRpc({
  name: "materialfiles.search",
  input: z.object({
    root: z.string(),
    query: z.string(),
    /** Include dotfiles and anything inside dot folders. */
    showHidden: z.boolean(),
  }),
  output: iconPayload.extend({
    matches: z.array(
      z.object({
        /** Relative to `root`, with "/" separators. */
        path: z.string(),
        dir: z.boolean(),
        icon: z.string(),
      }),
    ),
    /** The workspace had more files than the search reads. */
    truncated: z.boolean(),
  }),
});

/** Creates an empty file, or a folder, inside the workspace. Missing parent folders are created. */
export const createEntry = defineRpc({
  name: "materialfiles.create",
  input: z.object({
    root: z.string(),
    /** Relative to `root`, with "/" separators. */
    path: z.string(),
    dir: z.boolean(),
  }),
  output: z.object({ path: z.string() }),
});
