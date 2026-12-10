# Material Files for Paseo

![Material Files: the colored file and folder icons from VS Code's Material Icon Theme, in Paseo's Explorer](assets/banner.png)

A [Paseo](https://paseo.sh) plugin that adds a file tree to the Explorer with the colored file and folder icons from [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme), the VS Code extension. It opens beside Paseo's built-in Files tab and has the same toolbar: sort, new file, new folder, hidden files, refresh and search. Right-click an entry to rename, duplicate or permanently delete it, copy its path, reveal it in the file manager, or open a folder in VS Code.

![The Material Files tab in Paseo's Explorer, showing a project tree](assets/screenshot-tree.png)

## Install

Requires Paseo 0.20.2 or later.

```bash
paseo plugin add npm:paseo-material-files
```

Turn on plugins for the daemon under **Settings → Plugins**, then pick **Material Files** from the Explorer's tab menu.

[OVERVIEW.md](OVERVIEW.md) covers the settings, the right-click menu, everything the plugin reads, writes and runs, which platforms were tested, and its limits. The main ones: no drag and drop, no git status colors, and folders show at most 5,000 entries.

## Develop

Requires Node 24 or later (Paseo 0.20.2 runs plugins on Node 24) and git.

```bash
git clone https://github.com/lotusflowr/paseo-material-files
cd paseo-material-files
npm install
npm run typecheck
npm run lint:platform
npm test
paseo plugin install "$PWD"                # once
paseo plugin reload paseo-material-files   # after each change
paseo plugin logs paseo-material-files
```

| Path | Runs in | What it does |
| --- | --- | --- |
| `index.client.tsx`, `client/` | the Paseo app | the panel (`material-files-panel.tsx`), toolbar, right-click menu and delete dialog (`context-menu.tsx`), inline name editing (`entry-name-row.tsx`), the icon cache (`icons.ts`), row building (`rows.ts`, free of React Native so tests run it in Node), opening files, the settings screen |
| `index.server.ts`, `server/` | the daemon | the only program launcher (`exec.ts`), git calls (`git.ts`), workspace containment (`workspace.ts`), listing, search, create, rename, duplicate, delete and reveal (`actions.ts`), icon lookup, host info |
| `shared/` | both | RPC and settings contracts, path rules, sorting, search ranking |
| `scripts/` | Node | `build-icons.mjs` regenerates the icons; `release-state.mjs` decides what the update workflow does; `lint-platform.mjs` (`npm run lint:platform`) fails on DOM globals, `className`, `onClick` or `onContextMenu` in `client/` outside `client/web.ts` |
| `tests/` | Node | `npm test` (node:test via tsx); CI runs them on Ubuntu, macOS and Windows |

`client/web.ts` is the only file that touches browser globals. It reads Paseo's Explorer Files open-location setting from the app's `localStorage` (plugins have no API for it), attaches the web right-click handler, and listens for Escape to close the menu.

The daemon starts programs only through `server/exec.ts`. It looks each one up as an absolute path in the absolute folders on `PATH` (on Windows, only `.exe` files), runs it without a shell from the system temp folder, and removes every `GIT_` environment variable. Git always gets `-C <folder>`.

## Icons

`server/icons.generated.ts` holds the SVGs and lookup tables from material-icon-theme, and its first line names the release. The file is generated, about 1.4 MB, and only the daemon loads it. To rebuild it by hand:

```bash
mkdir /tmp/mit && cd /tmp/mit
npm pack material-icon-theme && tar -xzf material-icon-theme-*.tgz
cd -
npm run build:icons -- /tmp/mit/package
git diff --stat
```

The script keeps every SVG that follows Paseo's inline icon rules (one `<svg>`, at most 64 KiB, no scripts, styles, event handlers or external links) and lists the ones it skips; so far that is only `vedic`. It copies the theme's license to `server/MATERIAL-ICON-THEME-LICENSE` and writes the release into `THIRD-PARTY-NOTICES`. It writes nothing if the folder isn't a material-icon-theme package with an `x.y.z` version (or the version given as a second argument), if a file it reads is a link or leads outside the folder, or if the package has more than 5,000 icons or 8 MiB of SVG.

## Releases

The `Update icons` workflow (`.github/workflows/update-icons.yml`) runs every Monday on `main`, and can be started by hand under Actions. It publishes to npm through a trusted publisher, with provenance, so no npm token is stored anywhere. `scripts/release-state.mjs` reads npm, the tags and the bundled icon release, and picks one of these:

- `package.json`'s version isn't on npm yet and `main`'s latest commit is tagged `v<version>`: it publishes that commit. This is also how to release by hand: run `npm version patch --no-git-tag-version`, commit, tag `v<version>`, push the commit and the tag, and start the workflow.
- `main`'s latest commit is the latest release and material-icon-theme has a newer one: it rebuilds the icons. If the rebuild changed only `server/icons.generated.ts` and the release line in `THIRD-PARTY-NOTICES`, it runs the tests on Ubuntu, macOS and Windows, bumps the patch version, commits, tags, pushes both to `main` at once and publishes. A changed upstream license stops it so someone can review it.
- `main` has unreleased commits and material-icon-theme has a newer release: it fails rather than publish those commits as an icon update. Release them by hand and the icon updates resume.
- Otherwise it does nothing.

When the workflow fails, it opens an "Icon update failed" issue, or leaves the open one alone.

GitHub turns off scheduled workflows in a public repository after 60 days without a commit. If material-icon-theme goes that long without a release, GitHub emails the owner, and the workflow can be turned back on under Actions.

The screenshots in `assets/` show a demo repository in the web app, in English with the dark theme. The first image in `paseo-plugin.json`'s `media` is the registry card's thumbnail. Retake them when the panel changes, with no private paths visible. `assets/banner.png` is drawn from the bundled icons.

## Issues

Report bugs on [GitHub Issues](https://github.com/lotusflowr/paseo-material-files/issues). The bug report template asks for your Paseo version, OS and the plugin logs.

## License

MIT, see [LICENSE](LICENSE). The icons come from material-icon-theme under its MIT license; the theme lists Material Design Icons and Material Symbols, both Apache-2.0, as its icon sources. See [THIRD-PARTY-NOTICES](THIRD-PARTY-NOTICES).
