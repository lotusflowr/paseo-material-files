import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const iconPayload = z.object({
  icons: z.record(z.string(), z.string()),
  light: z.record(z.string(), z.string()),
});
export type IconPayload = z.infer<typeof iconPayload>;

export const entrySchema = z.object({
  name: z.string(),
  dir: z.boolean(),
  icon: z.string(),
  iconOpen: z.string().optional(),
  ignored: z.boolean(),
  modified: z.number(),
  size: z.number(),
});
export type Entry = z.infer<typeof entrySchema>;

export const listFolder = defineRpc({
  name: "materialfiles.list",
  input: z.object({
    workspaceId: z.string(),
    path: z.string(),
  }),
  output: iconPayload.extend({
    entries: z.array(entrySchema),
    truncated: z.boolean(),
  }),
});

export const PLAIN_FILE_ICON = "file";
export const PLAIN_FOLDER_ICON = "folder";

export const SEARCH_LIMIT = 100;

export const searchFiles = defineRpc({
  name: "materialfiles.search",
  input: z.object({
    workspaceId: z.string(),
    query: z.string(),
    showHidden: z.boolean(),
  }),
  output: iconPayload.extend({
    matches: z.array(
      z.object({
        path: z.string(),
        dir: z.boolean(),
        icon: z.string(),
      }),
    ),
    truncated: z.boolean(),
  }),
});

export const createEntry = defineRpc({
  name: "materialfiles.create",
  input: z.object({
    workspaceId: z.string(),
    path: z.string(),
    dir: z.boolean(),
  }),
  output: z.object({ path: z.string() }),
});

export const hostInfo = defineRpc({
  name: "materialfiles.host",
  input: z.object({}),
  output: z.object({
    platform: z.string(),
    pathSeparator: z.string(),
    revealLabel: z.string(),
  }),
});
