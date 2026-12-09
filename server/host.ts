import { sep } from "node:path";
import type { RpcOutput } from "@getpaseo/plugin";
import type { hostInfo } from "../shared/files";

export function revealLabel(platform: NodeJS.Platform): string {
  if (platform === "win32") return "Reveal in Explorer";
  if (platform === "darwin") return "Reveal in Finder";
  return "Open containing folder";
}

export function describeHost(): RpcOutput<typeof hostInfo> {
  return { platform: process.platform, pathSeparator: sep, revealLabel: revealLabel(process.platform) };
}
