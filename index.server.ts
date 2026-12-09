import type { PluginServerContext } from "@getpaseo/plugin/server";
import { createWorkspaceEntry } from "./server/create";
import { listWorkspaceFolder } from "./server/files";
import { clearSearchCache, searchWorkspace } from "./server/search";
import { createEntry, listFolder, searchFiles } from "./shared/files";
import { displaySettings } from "./shared/settings";

export default function contribute(server: PluginServerContext) {
  server.registerSettings(displaySettings);
  server.handle(listFolder, listWorkspaceFolder);
  server.handle(searchFiles, searchWorkspace);
  server.handle(createEntry, createWorkspaceEntry);
  return () => clearSearchCache();
}
