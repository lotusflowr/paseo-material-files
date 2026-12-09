Material Files adds a file tree to the Explorer that shows [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme) icons, the colored file and folder icons from VS Code. Folders such as `src`, `tests`, `hooks` or `.claude` get their own folder icons, and files are matched by full name (`CLAUDE.md`, `.gitignore`, `package.json`) before extension (`d.ts`, `ts`). It sits beside Paseo's built-in Files tab and does not replace it.

## Using it

Open it from the Explorer's tab menu as **Material Files**. The toolbar matches Paseo's own Files tab:

- **Sort** cycles between name, last modified and size, with folders first.
- **New file** and **New folder** create an empty file or folder at the workspace root. A name with `/` creates the folders in between. Nothing is ever overwritten.
- **Hidden files** shows or hides dotfiles and dot folders.
- **Refresh** reads the open folders again. Open folders are also read every 4 seconds while the tab is visible.
- **Search files** finds files and folders anywhere in the workspace by name or path, including scattered letters (`mfp` finds `material-files-panel`).

Clicking a file opens it the way Paseo's own tree does: an open tab is reused, an unmodified file tab in the target pane is replaced, and **Settings → Layout → Open location → Explorer Files** decides between the main panel and the side pane on desktop and web.

On light themes, icons that have a light variant use it.

## Settings

**Settings → Plugins → Material Files** controls gitignored files:

- Hide them from the tree (off by default).
- Dim them while they are shown (on by default), at 20–80% strength, either the whole row or only the name.

Settings are stored on the daemon, so every app connected to it shares them. Sort order, hidden files and expanded folders are remembered per tab.

## What it reads, writes and runs

Everything runs on the daemon host, inside the workspace directory Paseo gives the panel. Paths that would leave it are refused.

- **Reads** folder listings and file sizes and modification times of the folders you open, and the workspace's file list for search.
- **Writes** only when you use New file or New folder: one empty file or folder, plus any missing parent folders.
- **Runs git** on the daemon host, without a shell: `git check-ignore` to mark gitignored entries, and `git ls-files` for search. Search therefore skips gitignored files. Outside a git repository it walks the workspace instead, skipping `node_modules` and `.git`, and nothing is marked as ignored.
- **Reads one Paseo app setting** on desktop and web: the Explorer Files open location, from the app's local settings record. Paseo has no plugin API for it; if the record can't be read, files open in the main panel.

The plugin makes no network requests and sends nothing off the daemon host. The icons are bundled.

## Limits

- Folders with more than 5,000 entries show the first 5,000.
- Search reads up to 200,000 paths from git, or 50,000 when walking a folder outside a repository.
- There is no right-click menu, rename, delete or drag and drop, and no git status colors.

Requires Paseo 0.20.2 or later. Written for desktop, web, iOS and Android with React Native components only; tested on the Windows desktop app.
