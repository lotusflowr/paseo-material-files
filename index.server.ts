import type { PluginServerContext } from "@getpaseo/plugin/server";
import { listWorkspaceFolder } from "./server/files";
import { getWorkspaceStatus } from "./server/status";
import { listFolder } from "./shared/files";
import { displaySettings } from "./shared/settings";
import { workspaceStatus } from "./shared/status";

export default function contribute(server: PluginServerContext) {
  server.registerSettings(displaySettings);
  server.handle(listFolder, listWorkspaceFolder);
  server.handle(workspaceStatus, getWorkspaceStatus);
  return () => {};
}
