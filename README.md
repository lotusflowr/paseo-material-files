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

`server/icons.generated.ts` holds the SVGs and lookup tables from material-icon-theme; its first line names the release. It is generated, large (about 1.4 MB) and only loaded by the daemon. To rebuild it from a release:

```bash
mkdir /tmp/mit && cd /tmp/mit
npm pack material-icon-theme && tar -xzf material-icon-theme-*.tgz
cd -
npm run build:icons -- /tmp/mit/package
git diff --stat
```

The script copies every SVG that follows Paseo's inline icon rules (one `<svg>`, at most 64 KiB, no scripts, styles, event handlers or external links) and lists the ones it skips (`vedic` so far). It also copies the theme's license to `server/MATERIAL-ICON-THEME-LICENSE` and writes the release into `THIRD-PARTY-NOTICES`. It stops without writing anything when the folder isn't a material-icon-theme package with an `x.y.z` version (or not the version given as a second argument), when a file it reads is a link or leads outside the folder, or when there are more than 5,000 icons or 8 MiB of SVG.

`.github/workflows/update-icons.yml` runs every Monday, and only on `main`. `scripts/release-state.mjs` decides what it does from npm, the tags and the bundled release:

- The package isn't on npm yet: nothing. The first release is manual.
- `package.json`'s version isn't on npm, but its tag `v<version>` is on `main`'s latest commit: an earlier publish failed, so it publishes that commit again without rebuilding.
- `main`'s latest commit is the released tag and material-icon-theme has a newer release: it rebuilds the icons. When the rebuild changes nothing but `server/icons.generated.ts` and the release line in `THIRD-PARTY-NOTICES`, it runs the tests on Ubuntu, macOS and Windows, bumps the patch version, commits, tags, pushes both to `main` at once and publishes to npm. A changed upstream license stops it for review.
- `main` has commits since the last release and material-icon-theme has a newer release: it fails, because it would publish those commits under an icon update. Release them by hand so icon updates can continue.

Whenever it fails, it opens an issue, or leaves the one already open.

## Release

The screenshots in `assets/` show a demo repository in the web app, in English with the dark theme. The first one in `media` is the registry card's thumbnail. Retake them when the panel changes, with no private paths visible. `assets/banner.png` is drawn from the bundled icons and credits Material Icon Theme.

First release, once:

1. Push to a public GitHub repository (npm only adds provenance for public repositories).
2. Publish `0.1.0` by hand: `npm login`, then `npm publish`, then tag that commit `v0.1.0` and push the tag.
3. On npmjs.com, open the package's settings and add a trusted publisher: GitHub Actions, owner `lotusflowr`, repository `paseo-material-files`, workflow `update-icons.yml`. The update workflow then publishes without a stored token.
4. Submit the npm package to the Paseo registry. The registry proposes each new npm version itself and reviews it before registry users get it.

After that, icon updates need no one, as long as every hand release is published and tagged `v<version>` on its commit. GitHub turns off scheduled workflows in a public repository after 60 days without commits; if material-icon-theme doesn't release for that long, GitHub emails the owner and the workflow can be turned back on under Actions.

## License

MIT, see [LICENSE](LICENSE). The icons come from material-icon-theme under its MIT license; the theme lists Material Design Icons and Material Symbols, both Apache-2.0, as its icon sources. See [THIRD-PARTY-NOTICES](THIRD-PARTY-NOTICES).
