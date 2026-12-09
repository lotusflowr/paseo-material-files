import type { PluginTabPlacement, PluginWorkspaceLayout } from "@getpaseo/plugin/client";

export function openFileLikePaseo(
  layout: PluginWorkspaceLayout,
  path: string,
  samePath: (a: string, b: string) => boolean,
  onSide: boolean,
): void {
  const before = layout.get();
  const existing = before.tabs.find(
    (t) => t.panelId === "paseo/file" && typeof t.params.path === "string" && samePath(t.params.path, path),
  );
  if (existing) {
    layout.focus(existing.id);
    return;
  }

  const placement: PluginTabPlacement | undefined = onSide
    ? { type: "beside" }
    : before.focusedPaneId
      ? { type: "pane", paneId: before.focusedPaneId }
      : undefined;
  const opened = layout.open({ panelId: "paseo/file", params: { path } }, { placement });

  const pane = before.panes.find((p) => p.id === opened.paneId);
  const previous = pane?.activeTabId ? before.tabs.find((t) => t.id === pane.activeTabId) : undefined;
  if (previous && previous.id !== opened.tabId && previous.panelId === "paseo/file" && !previous.modified) {
    layout.close(previous.id);
  }
}
