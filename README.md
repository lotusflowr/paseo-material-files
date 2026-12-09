# Material Files for Paseo

A [Paseo](https://paseo.sh) plugin that adds a file tree to the Explorer with [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme) icons, the colored file and folder icons from VS Code. It sits beside Paseo's built-in Files tab, with the same toolbar (sort, new file, new folder, hidden files, refresh and search) and a right-click menu to create, rename, duplicate and permanently delete files, copy paths, reveal them in the file manager and open folders in VS Code.

See [OVERVIEW.md](OVERVIEW.md) for what it does, its settings, and everything it reads, writes and runs.

## Install

```bash
paseo plugin add git:lotusflowr/paseo-material-files
```

Plugins must be enabled on the daemon (**Settings → Plugins**). Then open the Explorer's tab menu and pick **Material Files**.

## Develop

Requires Node 24+ (the Node version inside Paseo 0.20.2) and git.

```bash
git clone https://github.com/lotusflowr/paseo-material-files
cd paseo-material-files
npm install
npm run typecheck
npm run lint:platform
npm test
paseo plugin install "$PWD"          # once
paseo plugin reload paseo-material-files   # after each change
paseo plugin logs paseo-material-files
```

| Path | Runs in | What it does |
| --- | --- | --- |
| `index.client.tsx`, `client/` | the Paseo app | the panel (`material-files-panel.tsx`), toolbar, right-click menu and delete dialog (`context-menu.tsx`), inline name editing (`entry-name-row.tsx`), the icon cache (`icons.ts`), row building (`rows.ts`, free of React Native so tests run it in Node), opening files, the settings screen |
| `index.server.ts`, `server/` | the daemon | the only program launcher (`exec.ts`), git calls (`git.ts`), workspace containment (`workspace.ts`), listing, search, create, rename, duplicate, delete and reveal (`actions.ts`), icon lookup, host info |
| `shared/` | both | RPC and settings contracts, path rules, sorting, search ranking |
| `scripts/` | Node | `build-icons.mjs` (regenerates the icons), `lint-platform.mjs` (`npm run lint:platform`: fails on DOM globals, `className`, `onClick` or `onContextMenu` in `client/` outside `client/web.ts`) |
| `tests/` | Node | `npm test` (node:test via tsx); CI runs them on Ubuntu, macOS and Windows |

`client/web.ts` is the only file that touches browser globals: it reads Paseo's Explorer Files open-location setting from the app's `localStorage` (plugins have no API for it), attaches the web right-click handler, and listens for Escape to close the menu.

The daemon starts external programs only through `server/exec.ts`: from an absolute path found in absolute `PATH` folders (on Windows only `.exe` files), without a shell, from the system temp folder, and with every `GIT_` environment variable removed. Git always gets `-C <folder>`.

## Icons

`server/icons.generated.ts` holds the SVGs and lookup tables from material-icon-theme. It is generated, large (about 1.4 MB) and only loaded by the daemon. To rebuild it, or to check that it matches a release:

```bash
mkdir /tmp/mit && cd /tmp/mit
npm pack material-icon-theme@5.40.0 && tar -xzf material-icon-theme-5.40.0.tgz
cd -
npm run build:icons -- /tmp/mit/package
git diff --stat server/
```

The script copies every SVG that follows Paseo's inline icon rules (one `<svg>`, at most 64 KiB, no scripts, styles, event handlers or external links); release 5.40.0 has one that doesn't (`vedic`). It also copies the theme's license to `server/MATERIAL-ICON-THEME-LICENSE`.

## Release

The screenshots in `assets/` show a demo repository in the web app, in English with the dark theme. The first one in `media` is the registry card's thumbnail. Retake them when the panel changes, with no private paths visible. `assets/banner.png` is drawn from the bundled icons and credits Material Icon Theme.

Then push to GitHub, tag `v0.1.0`, and submit the plugin to the Paseo registry.

## License

MIT, see [LICENSE](LICENSE). The icons come from material-icon-theme under its MIT license; the theme lists Material Design Icons and Material Symbols, both Apache-2.0, as its icon sources. See [THIRD-PARTY-NOTICES](THIRD-PARTY-NOTICES).
