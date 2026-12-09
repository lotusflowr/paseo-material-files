import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

/**
 * M modified · A added (staged new file) · R renamed or copied · U untracked ·
 * D deleted · C merge conflict.
 */
export const gitStatusCode = z.enum(["M", "A", "R", "U", "D", "C"]);
export type GitStatusCode = z.infer<typeof gitStatusCode>;

/** Which status a folder shows when several of its files changed: the first one present. */
export const STATUS_PRIORITY: readonly GitStatusCode[] = ["C", "M", "D", "R", "A", "U"];

/** The git status of a workspace, keyed by "/" paths relative to the workspace directory. */
export const workspaceStatus = defineRpc({
  name: "materialfiles.status",
  input: z.object({ root: z.string() }),
  output: z.object({
    /** False outside a repository; the maps are empty then. */
    repo: z.boolean(),
    files: z.record(z.string(), gitStatusCode),
    /** Every folder with a changed file somewhere inside it. */
    folders: z.record(z.string(), gitStatusCode),
  }),
});
