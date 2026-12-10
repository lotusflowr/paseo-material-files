Material Files adds a file tree to the Explorer that shows [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme) icons, the colored file and folder icons from VS Code. Folders such as `src`, `tests`, `hooks` or `.claude` get their own folder icons, and files are matched by full name (`CLAUDE.md`, `.gitignore`, `package.json`) before extension (`d.ts`, `ts`). It sits beside Paseo's built-in Files tab and does not replace it, and it can also be opened as a tab in the main area.

## Using it

Open it from the Explorer's tab menu as **Material Files**. The toolbar matches Paseo's own Files tab:

- **Sort** cycles between name, last modified and size, with folders first.
- **New file** and **New folder** create an empty file or folder at the workspace root. A name with `/` creates the folders in between. Nothing is ever overwritten.
- **Hidden files** shows or hides dotfiles and dot folders.
- **Refresh** reads the open folders again. Open folders are also read every 10 seconds while the panel is mounted.
- **Search files** finds files and folders anywhere in the workspace by name or path, including scattered letters (`mfp` finds `material-files-panel`).

Clicking a file opens it the way Paseo's own tree does: an open tab is reused, the file replaces the target pane's active tab when that tab is an unmodified file, and **Settings → Layout → Open location → Explorer Files** decides between the main panel and the side pane on desktop and web.

On light themes, icons that have a light variant use it.

## Right-click menu

Right-click a row or the empty area below the tree, or long-press a row on a touch screen. On phones and narrow windows the menu opens as a sheet.

- **Folders:** New file, New folder (inside that folder), Open in VS Code, Copy path, Copy relative path, Reveal, Rename, Duplicate, Delete.
- **Files:** Open to side, Copy path, Copy relative path, Reveal, Rename, Duplicate, Delete.
- **Empty area:** New file, New folder, Open in VS Code (the workspace), Copy path, Reveal.

What each action does:

- **Rename** edits the name in place. A file or folder that git tracks is renamed with `git mv`, including a rename that only changes letter case, so git records it as a rename; anything else is renamed directly. An existing name is never overwritten.
- **Duplicate** makes `name copy`, then `name copy 2` and so on, next to the original. Links inside a copied folder are copied as links, never followed; on Windows a folder holding a link that points outside the workspace can't be duplicated (see Platforms).
- **Delete** asks for confirmation first, then deletes permanently. It does not use the Recycle Bin or Trash, and it cannot be undone. A folder is deleted with everything in it; a link is removed without touching what it points to.
- **Copy path** copies the absolute path as the daemon's operating system writes it. **Copy relative path** copies the path inside the workspace.
- **Reveal** (Reveal in Explorer, Reveal in Finder, or Open containing folder on Linux) opens the file manager on the daemon's machine.
- **Open in VS Code** opens a `vscode://file/…` link on the machine running the app, after Paseo's consent prompt.

**Open in VS Code** and **Reveal** appear only in the desktop app. Both need the daemon to run on the same machine as the app: against a remote daemon, Open in VS Code points at a path that only exists on the daemon's machine, and Reveal opens a window there. Failures show an error message.

## Settings

**Settings → Plugins → Material Files** controls gitignored files:

- Hide them from the tree (off by default).
- Dim them while they are shown (on by default), at 20–80% strength, either the whole row or only the name.

Settings are stored on the daemon, so every app connected to it shares them. Sort order, hidden files and expanded folders are remembered per tab.

## What it reads, writes and runs

Everything runs on the daemon host, inside the workspace directory Paseo has for the workspace. The daemon looks that directory up itself and refuses any path that would leave it. Links can't lead outside the workspace: listing, creating, duplicating or revealing through a symbolic link or junction that points outside is refused, and so is going through a broken link, while rename and delete act on the link itself. A folder listing shows a link that points inside the workspace as what it points to. A link that points outside the workspace, or nowhere, is shown as the link itself: a file of size 0 with the link's own modification time, which doesn't expand.

- **Reads** folder listings, sizes and modification times of the folders you open, and the workspace's file list for search.
- **Writes** only when you use New file, New folder, Rename, Duplicate or Delete, as described above.
- **Runs these programs**, each from its full path and without a shell. They are found only in folders on the daemon's `PATH` that are absolute, never in the workspace or the current folder, and started from the system temp folder:
  - `git`, with `-C <folder>`: `rev-parse` to detect a repository, `check-ignore` to mark gitignored entries, `ls-files` for search and to see whether a file is tracked, and `mv` for Rename. Read-only calls are stopped after a few seconds; `git mv` is never stopped, so it can't leave a lock file behind. Every variable whose name starts with `GIT_` (such as `GIT_DIR`, `GIT_INDEX_FILE` or `GIT_CONFIG_COUNT`, in any letter case on Windows) is removed from git's environment. When git is missing or fails, the folder counts as not a repository. Whether a folder is in a repository, and which of its entries git ignores, is remembered for up to 30 seconds, so a `.gitignore` change or a new or removed repository can take that long to show in the tree.
  - On macOS, when git is Apple's `/usr/bin/git`, `/usr/bin/xcode-select -p` runs once first. If the developer tools are missing, git is skipped, so no install dialog appears.
  - For Reveal: `explorer.exe` from the Windows folder, `/usr/bin/open -R` on macOS, or `xdg-open` with the containing folder on Linux.
- **Reads one Paseo app setting** on desktop and web: the Explorer Files open location, from the app's local settings record. Paseo has no plugin API for it; if the record can't be read, files open in the main panel.

The plugin makes no network requests and sends nothing off the daemon host. The icons are bundled.

## Platforms

Supported on macOS, Linux and Windows daemons, with Paseo 0.20.2 or later. Tested by hand in the Windows desktop app and the web app (Chrome) against a Windows daemon; the macOS and Linux daemons are covered by automated tests only. The panel uses React Native components only and is written for iOS and Android too, but those apps have not been tested by hand.

- On Linux, Reveal needs a desktop session (`DISPLAY` or `WAYLAND_DISPLAY` on the daemon) and an `xdg-open` on `PATH`.
- On Windows, duplicating a folder that holds symbolic links needs Developer Mode; junctions are copied as junctions without it. Windows can't tell a junction from a folder symbolic link with an absolute target, so such links are copied as junctions.
- On Windows, a link can't be copied without reading what it points to, so duplicating a folder is refused, before anything is copied, when a link inside it points outside the workspace or nowhere. The message names the link.

## Limits

- Folders with more than 5,000 entries show the first 5,000.
- Search reads up to 200,000 paths from git, or 50,000 when walking a folder outside a repository.
- In a repository, search lists only files git doesn't ignore, skips empty folders, and shows nested repositories and submodules as folders without searching inside them. When git is unavailable, search walks the folder instead, skipping `node_modules` and `.git`, and includes ignored files.
- Names that contain `\` are shown but can't be renamed, duplicated, deleted or revealed.
- Renaming a file doesn't retarget its open tab.
- There is no drag and drop, no keyboard navigation in the tree, and no git status colors.
