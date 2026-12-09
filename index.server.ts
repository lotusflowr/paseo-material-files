import type { PluginHandlerContext, PluginServerContext } from "@getpaseo/plugin/server";
import {
  deleteWorkspaceEntry,
  duplicateWorkspaceEntry,
  renameWorkspaceEntry,
  revealWorkspaceEntry,
} from "./server/actions";
import { createWorkspaceEntry } from "./server/create";
import { listWorkspaceFolder } from "./server/files";
import { clearGitCache } from "./server/git";
import { describeHost } from "./server/host";
import { iconPayload } from "./server/icons";
import { clearSearchCache, searchWorkspace } from "./server/search";
import { clearWorkspaceCache, type Rooted, workspaceDirectory } from "./server/workspace";
import {
  createEntry,
  deleteEntry,
  duplicateEntry,
  fetchIcons,
  hostInfo,
  listFolder,
  renameEntry,
  revealEntry,
  searchFiles,
} from "./shared/files";
import { displaySettings } from "./shared/settings";

function withRoot<I extends { workspaceId: string }, O>(handler: (input: Rooted<I>) => Promise<O>) {
  return async (input: I, { paseo }: PluginHandlerContext) => {
    const { workspaceId, ...rest } = input;
    return handler({ ...rest, root: await workspaceDirectory(paseo, workspaceId) });
  };
}

export default function contribute(server: PluginServerContext) {
  server.registerSettings(displaySettings);
  server.handle(hostInfo, describeHost);
  server.handle(fetchIcons, ({ keys }) => iconPayload(keys));
  server.handle(listFolder, withRoot(listWorkspaceFolder));
  server.handle(searchFiles, withRoot(searchWorkspace));
  server.handle(createEntry, withRoot(createWorkspaceEntry));
  server.handle(renameEntry, withRoot(renameWorkspaceEntry));
  server.handle(duplicateEntry, withRoot(duplicateWorkspaceEntry));
  server.handle(deleteEntry, withRoot(deleteWorkspaceEntry));
  server.handle(revealEntry, withRoot(revealWorkspaceEntry));
  return () => {
    clearSearchCache();
    clearGitCache();
    clearWorkspaceCache();
  };
}
