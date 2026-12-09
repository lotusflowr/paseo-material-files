import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const entrySchema = z.object({
  name: z.string(),
  dir: z.boolean(),
  /** Icon key; its SVG is in the listing's `icons`. */
  icon: z.string(),
  /** Icon key for an expanded folder. */
  iconOpen: z.string().optional(),
  /** Git ignores it (false outside a repository). */
  ignored: z.boolean(),
});
export type Entry = z.infer<typeof entrySchema>;

/** One folder of a workspace, with the SVGs its entries use. */
export const listFolder = defineRpc({
  name: "materialfiles.list",
  input: z.object({
    /** The workspace directory. */
    root: z.string(),
    /** Folder relative to `root`, with "/" separators; "" for the root. */
    path: z.string(),
  }),
  output: z.object({
    entries: z.array(entrySchema),
    icons: z.record(z.string(), z.string()),
    /** Dark icon key -> light-theme twin, for the icons in this listing that have one. */
    light: z.record(z.string(), z.string()),
    truncated: z.boolean(),
  }),
});
