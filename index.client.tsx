import type { PluginClientContext } from "@getpaseo/plugin/client";
import { MaterialFilesPanel } from "./client/material-files-panel";
import { MaterialFilesSettings } from "./client/settings-screen";

export default function contribute(client: PluginClientContext) {
  client.addWorkspacePanel({
    id: "material-files",
    title: "Material Files",
    icon: "FolderTree",
    locations: ["explorer", "workspace"],
    Component: MaterialFilesPanel,
  });
  client.addSettingsScreen({
    id: "display",
    title: "Display",
    icon: "SlidersHorizontal",
    Component: MaterialFilesSettings,
  });
  return () => {};
}
