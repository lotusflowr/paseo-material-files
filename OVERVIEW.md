Material Files adds a file tree to the Explorer with [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme) icons, the colored file and folder icons from VS Code. Open it from the Explorer's tab menu as **Material Files**. It sits beside Paseo's Files tab and can also open as a tab in the main area.

Folders such as `src`, `tests` or `.claude` get their own icons. Files match by full name (`CLAUDE.md`, `package.json`) before extension (`d.ts`, `ts`). Light themes use an icon's light variant where one exists.

## Requirements

- Paseo 0.20.2 or later, with a macOS, Linux or Windows daemon.
- Tested by hand in the Windows desktop app and the web app (Chrome), on a Windows daemon. Automated tests cover macOS, Linux and Windows daemons. The iOS and Android apps are untested.
- Reveal on Linux needs a desktop session (`DISPLAY` or `WAYLAND_DISPLAY`) and `xdg-open` on `PATH`.

## Toolbar

The toolbar matches Paseo's Files tab.

| Button | Action |
| --- | --- |
| Sort | Name, last modified or size, folders first |
| New file, New folder | Creates an empty one at the workspace root. `a/b` creates `a` too |
| Hidden files | Shows or hides dotfiles and dot folders |
| Refresh | Reads open folders again. The panel does this every 10 s on its own |
| Search files | Finds files and folders by name or path. `mfp` finds `material-files-panel` |

Files open the way Paseo's Files tab opens them. An open tab is reused, and an unmodified file tab gets replaced. On desktop and web, **Settings → Layout → Open location → Explorer Files** picks the main panel or the side pane.

## Right-click menu

Right-click a row or the empty space below the tree. On touch screens, long-press a row. Phones and narrow windows show the menu as a sheet.

| Target | Actions |
| --- | --- |
| Folder | New file, New folder, Open in VS Code, Copy path, Copy relative path, Reveal, Rename, Duplicate, Delete |
| File | Open to side, Copy path, Copy relative path, Reveal, Rename, Duplicate, Delete |
| Empty space | New file, New folder, Open in VS Code, Copy path, Reveal |

On a folder, New file and New folder create inside it. Empty space acts on the workspace.

| Action | What it does |
| --- | --- |
| Delete | Deletes permanently after asking, without the Recycle Bin or Trash. A folder goes with everything in it. A link goes without its target |
| Rename | Edits the name in place. Git-tracked entries are renamed with `git mv`, case-only renames included, so git records a rename |
| Duplicate | Creates `name copy`, then `name copy 2`, next to the original |
| Copy path | Copies the absolute path on the daemon |
| Copy relative path | Copies the path inside the workspace |
| Reveal | Opens the file manager on the daemon's machine. Desktop app only |
| Open in VS Code | Opens a `vscode://file/…` link on the app's machine, after Paseo's consent prompt. Desktop app only |

New file, New folder, Rename and Duplicate never overwrite an existing name. Reveal and Open in VS Code work only when the daemon runs on the same machine as the app.

## Settings

**Settings → Plugins → Material Files** has two options for gitignored files:

- Hide them. Off by default.
- Dim them. On by default, at 20 to 80%, for the whole row or only the name.

The daemon stores the settings, so every connected app shares them. Each tab remembers its sort order, hidden files and open folders.

## What it reads, writes and runs

Everything runs on the daemon, inside the workspace folder. The daemon refuses any path that leaves it.

| Access | Detail |
| --- | --- |
| Reads | Listings, sizes and modification times of open folders, and the file list for search |
| Writes | Only through New file, New folder, Rename, Duplicate and Delete |
| Network | None. The icons are bundled |
| Programs | `git` (`rev-parse`, `check-ignore`, `ls-files`, `mv`), and `explorer.exe`, `open -R` or `xdg-open` for Reveal |

- Programs run from absolute folders on the daemon's `PATH`, never from the workspace, and without a shell.
- Git runs with every `GIT_*` environment variable removed. Without git, a folder counts as not a repository.
- On macOS, when git is Apple's `/usr/bin/git` and the developer tools are missing, the plugin skips git, so no install dialog appears.
- Git results are cached for 30 s. A `.gitignore` change can take that long to show.
- On desktop and web, the app reads one Paseo setting: the Explorer Files open location. Plugins have no API for it. If it can't be read, files open in the main panel.

## Links

- A link that points inside the workspace shows as its target.
- A link that points outside the workspace, or nowhere, shows as a file in muted italics with a link mark. Paseo's Files tab hides these.
- Clicking such a link shows why it can't open. Its menu has Copy path, Copy relative path, Rename and Delete.
- Listing, creating, duplicating or revealing through such a link is refused.
- Rename and Delete act on the link itself. Duplicate copies links as links.

## Limits

- Folders show at most 5,000 entries.
- Search covers up to 200,000 paths in a repository, 50,000 outside one.
- In a repository, search skips gitignored files, empty folders, and the inside of nested repositories and submodules.
- Without git, search skips `node_modules` and `.git` and includes ignored files.
- Names containing `\` can't be renamed, duplicated, deleted or revealed.
- Renaming a file doesn't update its open tab.
- On Windows, duplicating a folder with symbolic links needs Developer Mode. Junctions copy without it, and folder symbolic links with an absolute target copy as junctions.
- On Windows, Duplicate refuses a folder holding a link that points outside the workspace or nowhere. The error names the link.
- No drag and drop, keyboard navigation or git status colors.
