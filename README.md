# Material Files for Paseo

A [Paseo](https://paseo.sh) plugin that adds a file tree to the Explorer with [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme) icons, the colored file and folder icons from VS Code. It sits beside Paseo's built-in Files tab, with the same toolbar: sort, new file, new folder, hidden files, refresh and search.

See [OVERVIEW.md](OVERVIEW.md) for what it does, its settings, and everything it reads, writes and runs.

## Install

```bash
paseo plugin add git:lotusflowr/paseo-material-files
```

Plugins must be enabled on the daemon (**Settings → Plugins**). Then open the Explorer's tab menu and pick **Material Files**.

## Develop

Requires Node 20+ and git.

```bash
git clone https://github.com/lotusflowr/paseo-material-files
cd paseo-material-files
npm install
npm run typecheck
npm test
paseo plugin install "$PWD"          # once
paseo plugin reload paseo-material-files   # after each change
paseo plugin logs paseo-material-files
```

| Path | Runs in | What it does |
| --- | --- | --- |
| `index.client.tsx`, `client/` | the Paseo app | the panel, its toolbar and search, the settings screen, opening files |
| `index.server.ts`, `server/` | the daemon | folder listing, search, creating entries, icon lookup, git calls |
| `shared/` | both | RPC and settings contracts, path rules, sorting, search ranking |
| `tests/` | Node | `npm test` (node:test via tsx) |

`client/web.ts` is the only file that touches browser globals: it reads Paseo's Explorer Files open-location setting from the app's `localStorage`, because plugins have no API for it.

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

## License

MIT, see [LICENSE](LICENSE). The icons are from material-icon-theme, also MIT; see [THIRD-PARTY-NOTICES](THIRD-PARTY-NOTICES).
