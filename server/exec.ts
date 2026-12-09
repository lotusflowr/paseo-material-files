import { spawn } from "node:child_process";
import { accessSync, constants, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { posix, win32 } from "node:path";

const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;
const MAX_STDERR_BYTES = 64 * 1024;
export const DETACHED_WAIT_MS = 3_000;

const found = new Map<string, string | null>();

export function resetExecutableCache(): void {
  found.clear();
  xcodeChecked.clear();
}

function pathValue(env: NodeJS.ProcessEnv, platform: NodeJS.Platform): string {
  if (platform !== "win32") return env.PATH ?? "";
  const key = Object.keys(env).find((k) => k.toUpperCase() === "PATH");
  return key ? (env[key] ?? "") : "";
}

function isAbsoluteEntry(dir: string, platform: NodeJS.Platform): boolean {
  if (platform === "win32") return /^[a-zA-Z]:[\\/]/.test(dir) || /^\\\\[^\\]/.test(dir);
  return posix.isAbsolute(dir);
}

function isRunnable(file: string, platform: NodeJS.Platform): boolean {
  try {
    if (!statSync(file).isFile()) return false;
    if (platform !== "win32") accessSync(file, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function findExecutable(
  name: string,
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): string | null {
  const search = pathValue(env, platform);
  const cacheKey = `${platform}\0${name}\0${search}`;
  const hit = found.get(cacheKey);
  if (hit !== undefined) return hit;
  const path = platform === "win32" ? win32 : posix;
  const file = platform === "win32" ? `${name}.exe` : name;
  let result: string | null = null;
  for (const raw of search.split(platform === "win32" ? ";" : ":")) {
    const dir = raw.trim().replace(/^"(.*)"$/, "$1");
    if (!dir || !isAbsoluteEntry(dir, platform)) continue;
    const candidate = path.join(dir, file);
    if (isRunnable(candidate, platform)) {
      result = candidate;
      break;
    }
  }
  found.set(cacheKey, result);
  return result;
}

function isGitVariable(key: string): boolean {
  return (process.platform === "win32" ? key.toUpperCase() : key).startsWith("GIT_");
}

function toolEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!isGitVariable(key)) env[key] = value;
  }
  return env;
}

export type ToolResult = { code: number | null; stdout: string; stderr: string };

export function runTool(
  program: string,
  args: readonly string[],
  options: { input?: string; timeoutMs?: number } = {},
): Promise<ToolResult | null> {
  return new Promise((done) => {
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(program, args, {
        shell: false,
        cwd: tmpdir(),
        env: toolEnv(),
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
      });
    } catch {
      done(null);
      return;
    }
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let outBytes = 0;
    let errBytes = 0;
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (result: ToolResult | null) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      done(result);
    };
    const stop = () => {
      child.kill();
      finish(null);
    };
    child.stdout?.on("data", (chunk: Buffer) => {
      outBytes += chunk.length;
      if (outBytes > MAX_OUTPUT_BYTES) {
        if (options.timeoutMs !== undefined) stop();
        return;
      }
      out.push(chunk);
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      if (errBytes >= MAX_STDERR_BYTES) return;
      errBytes += chunk.length;
      err.push(chunk);
    });
    child.on("error", () => finish(null));
    child.on("close", (code) =>
      finish(
        outBytes > MAX_OUTPUT_BYTES
          ? null
          : { code, stdout: Buffer.concat(out).toString("utf8"), stderr: Buffer.concat(err).toString("utf8") },
      ),
    );
    child.stdin?.on("error", () => {});
    child.stdin?.end(options.input ?? "");
    // CAVEAT: killing git mv mid-write leaves .git/index.lock; only read-only callers pass timeoutMs.
    if (options.timeoutMs !== undefined) timer = setTimeout(stop, options.timeoutMs);
  });
}

export type LaunchResult = { started: boolean; code: number | null };

export type LaunchOptions = { waitMs?: number; verbatim?: boolean };

export function launchDetached(
  program: string,
  args: readonly string[],
  { waitMs = DETACHED_WAIT_MS, verbatim = false }: LaunchOptions = {},
): Promise<LaunchResult> {
  return new Promise((done) => {
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(program, args, {
        shell: false,
        cwd: tmpdir(),
        env: toolEnv(),
        stdio: "ignore",
        detached: true,
        ...(verbatim && process.platform === "win32" ? { windowsVerbatimArguments: true, argv0: `"${program}"` } : {}),
      });
    } catch {
      done({ started: false, code: null });
      return;
    }
    let settled = false;
    const finish = (result: LaunchResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      done(result);
    };
    const timer = setTimeout(() => {
      child.unref();
      finish({ started: true, code: null });
    }, waitMs);
    child.on("error", () => finish({ started: false, code: null }));
    child.on("exit", (code) => finish({ started: true, code }));
  });
}

const APPLE_GIT_STUB = "/usr/bin/git";
const xcodeChecked = new Map<string, Promise<boolean>>();

// CAVEAT: macOS /usr/bin/git is a stub that pops an install dialog when the developer tools are missing.
function developerToolsPresent(): Promise<boolean> {
  let check = xcodeChecked.get(APPLE_GIT_STUB);
  if (!check) {
    check = runTool("/usr/bin/xcode-select", ["-p"], { timeoutMs: 5_000 }).then((r) => r?.code === 0);
    xcodeChecked.set(APPLE_GIT_STUB, check);
  }
  return check;
}

export async function findGit(): Promise<string | null> {
  const git = findExecutable("git");
  if (!git) return null;
  if (process.platform === "darwin" && git === APPLE_GIT_STUB && !(await developerToolsPresent())) return null;
  return git;
}
