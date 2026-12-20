# Material Files for Paseo

![Material Files: the colored file and folder icons from VS Code's Material Icon Theme, in Paseo's Explorer](assets/banner.png)

A [Paseo](https://paseo.sh) plugin that adds a file tree with [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme) icons to the Explorer. It has the same toolbar as Paseo's Files tab. Right-click an entry to rename, duplicate, delete, copy its path, reveal it or open it in VS Code.

![The Material Files tab in Paseo's Explorer, showing a project tree](assets/screenshot-tree.png)

## Install

Requires Paseo 0.20.2 or later, with a macOS, Linux or Windows daemon.

1. Turn on plugins under **Settings → Plugins → Enable plugins**.
2. Install the reviewed release from the Paseo plugin registry:

   ```bash
   paseo plugin add lotusflowr/material-files
   ```

   npm gets new releases before the registry reviews them: `paseo plugin add npm:paseo-material-files`.
3. Check that `paseo plugin ls` lists `paseo-material-files` as `running`.
4. Pick **Material Files** from the Explorer's tab menu.

[OVERVIEW.md](OVERVIEW.md) covers the features, settings, what the plugin runs and platforms. [Limits](OVERVIEW.md#limits): no drag and drop, keyboard navigation or git status colors, and folders show at most 5,000 entries.

## Develop

Requires Node 24 or later and git.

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

| Path | Runs in | Holds |
| --- | --- | --- |
| `index.client.tsx`, `client/` | Paseo app | Panel, toolbar, right-click menu, icon cache, settings screen |
| `index.server.ts`, `server/` | Daemon | Program launcher, git, listing, search, file actions, icon lookup |
| `shared/` | Both | RPC and settings contracts, path rules, sorting, search ranking |
| `scripts/` | Node | Icon build, release check, platform lint |
| `tests/` | Node | `npm test`. CI runs it on Ubuntu, macOS and Windows |

- Only `client/web.ts` touches browser globals. `npm run lint:platform` fails on DOM globals, `className`, `onClick` or `onContextMenu` anywhere else in `client/`.
- Only `server/exec.ts` starts programs. It runs them by absolute path from absolute `PATH` folders (`.exe` only on Windows), without a shell, from the system temp folder.
- `server/exec.ts` removes every `GIT_*` environment variable. Git always gets `-C <folder>`.

## Icons

`server/icons.generated.ts` holds the SVGs and lookup tables from material-icon-theme. Its first line names the release. Only the daemon loads it (about 1.4 MB). Rebuild it by hand:

```bash
mkdir /tmp/mit && cd /tmp/mit
npm pack material-icon-theme && tar -xzf material-icon-theme-*.tgz
cd -
npm run build:icons -- /tmp/mit/package
git diff --stat
```

- The script skips SVGs that break Paseo's inline icon rules and lists them. Rules: one `<svg>`, at most 64 KiB, no scripts, styles, event handlers or external links.
- It copies the theme's license to `server/MATERIAL-ICON-THEME-LICENSE` and writes the release into `THIRD-PARTY-NOTICES`.
- It writes nothing when the folder isn't a material-icon-theme package with an `x.y.z` version, or the version given as a second argument.
- It writes nothing when a file is a link or leads outside the folder, or the package exceeds 5,000 icons or 8 MiB of SVG.

## Releases

The `Update icons` workflow (`.github/workflows/update-icons.yml`) runs every Monday on `main`, on every `v*` tag push, or by hand under Actions. It always works on `main`: a tag publishes only when it marks `main`'s latest commit. It publishes to npm through trusted publishing with provenance. No npm token is stored. `scripts/release-state.mjs` picks the action:

| State | Action |
| --- | --- |
| `package.json`'s version isn't on npm, and `main`'s latest commit is tagged `v<version>` | Tests on Ubuntu, macOS and Windows, then publishes that commit |
| `main`'s latest commit is the latest release, and material-icon-theme has a newer one | Rebuilds the icons, tests on Ubuntu, macOS and Windows, bumps the patch version, then commits, tags, pushes and publishes |
| `main` has unreleased commits, and material-icon-theme has a newer release | Fails. Release by hand to resume icon updates |
| Anything else | Nothing |

- The icon rebuild stops when anything changes beyond `server/icons.generated.ts` and the release line in `THIRD-PARTY-NOTICES`, or when the upstream license changes.
- A failed run opens an "Icon update failed" issue, unless one is already open.
- GitHub turns off scheduled workflows after 60 days without a commit. Turn it back on under Actions.

Release by hand:

1. Run `npm version patch --no-git-tag-version`.
2. Commit, tag `v<version>`, and push both at once: `git push --atomic origin main v<version>`. The tag push starts the publish.

The Paseo plugin registry checks npm twice a day (05:17 and 17:17 UTC) and opens an update PR for each new release. The listing changes after review.

The screenshots in `assets/` show a demo repository in the web app, in English with the dark theme. Retake them when the panel changes, with no private paths visible. The first image in `paseo-plugin.json`'s `media` is the registry card's thumbnail. `assets/banner.png` is drawn from the bundled icons.

## Issues

Report bugs on [GitHub Issues](https://github.com/lotusflowr/paseo-material-files/issues). The template asks for your Paseo version, OS and the plugin logs.

## License

MIT, see [LICENSE](LICENSE). The icons come from material-icon-theme (MIT). Its icon sources, Material Design Icons and Material Symbols, are Apache-2.0. See [THIRD-PARTY-NOTICES](THIRD-PARTY-NOTICES).
