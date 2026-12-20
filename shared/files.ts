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
  // A link that points outside the workspace or nowhere: listed, never opened.
  outsideLink: z.boolean().optional(),
});
export type Entry = z.infer<typeof entrySchema>;

export const listFolder = defineRpc({
  name: "materialfiles.list",
  input: z.object({
    workspaceId: z.string(),
    path: z.string(),
  }),
  output: z.object({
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
    fresh: z.boolean().optional(),
  }),
  output: z.object({
    matches: z.array(
      z.object({
        path: z.string(),
        dir: z.boolean(),
        icon: z.string(),
        outsideLink: z.boolean().optional(),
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

const entryPath = z.object({ workspaceId: z.string(), path: z.string() });
const pathResult = z.object({ path: z.string() });

export const renameEntry = defineRpc({
  name: "materialfiles.rename",
  input: entryPath.extend({ newName: z.string() }),
  output: pathResult,
});

export const duplicateEntry = defineRpc({ name: "materialfiles.duplicate", input: entryPath, output: pathResult });

export const deleteEntry = defineRpc({ name: "materialfiles.delete", input: entryPath, output: pathResult });

export const revealEntry = defineRpc({ name: "materialfiles.reveal", input: entryPath, output: z.object({}) });

export const MAX_ICON_KEYS = 2000;

export const fetchIcons = defineRpc({
  name: "materialfiles.icons",
  input: z.object({ keys: z.array(z.string()).max(MAX_ICON_KEYS) }),
  output: iconPayload,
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
