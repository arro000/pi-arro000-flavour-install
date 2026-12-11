<div align="center">
  <h1>Pi Flavour</h1>
  <p>arro000’s extensions, theme and presets for Pi.</p>
</div>

## Installation

Use the [manual guide](#manual-installation) to pick what you want, or the [manager](#managed-installation) to set it up for you.

## Manual installation

1. **Get Pi.** Already have `pi`? Skip this step. Otherwise follow the [official Pi quickstart](https://docs.pi.dev/latest/quickstart#1-install-pi). With Node.js 22.19+ and npm, you can also run:

   ```sh
   npm install -g --ignore-scripts @earendil-works/pi-coding-agent
   ```

2. **Add extensions.** Run `pi install <source>` for each entry in the [package list](https://github.com/arro000/pi-arro000-flavour-install/blob/main/packages.json). Extensions run with your permissions. [Guardrails](https://www.npmjs.com/package/@aliou/pi-guardrails) is optional.

   <!-- manual-commands -->

3. **Copy the presets you want.** Back up and merge the keys under `~/.pi/agent` (or `$PI_CODING_AGENT_DIR`). Don’t replace `settings.json` or its `packages` list.

   | Preset | File |
   | --- | --- |
   | [Pi](https://github.com/arro000/pi-arro000-flavour-install/blob/main/pi-settings.json) | `settings.json` |
   | [Open TUI](https://github.com/arro000/pi-arro000-flavour-install/blob/main/open-tui.json) | `open-tui.json` |
   | [RTK optimizer](https://github.com/arro000/pi-arro000-flavour-install/blob/main/rtk-settings.json) | `extensions/pi-rtk-optimizer/config.json` |

Optional: [install RTK](https://www.rtk-ai.app/docs/getting-started/installation/). Start `pi` and use `/login` to connect a provider.

## Managed installation

### Linux, macOS or Termux

Needs Bash, `curl` and `tar`. If Node.js is missing, setup uses [fnm](https://fnm.vercel.app/) and Node 24 LTS (`unzip` required). Termux uses `pkg`. On supported Linux and macOS systems it also installs RTK if missing.

```sh
curl -fsSLo pi-flavour-install.sh https://raw.githubusercontent.com/arro000/pi-arro000-flavour-install/main/install.sh &&
  bash pi-flavour-install.sh
```

Open a **new terminal** after setup. Bash, Zsh and Fish pick up the saved `PATH` automatically. Other shells need [fnm setup](https://fnm.vercel.app/) and `~/.local/bin` on `PATH` if RTK was installed there.

### npm alternative (including Windows)

With [Node.js 22.19+ and npm](https://nodejs.org/en/download) plus Git:

```sh
npm install -g --ignore-scripts --allow-git=all github:arro000/pi-arro000-flavour-install
pi-arro000-flavour-install
```

Use a [writable npm prefix](https://docs.npmjs.com/resolving-eacces-permissions-errors-when-installing-packages-globally) on `PATH`. This route needs a [separate RTK install](https://www.rtk-ai.app/docs/getting-started/installation/). Both routes reuse `pi` if it’s already installed and never call `sudo`.

### Keep or remove the manager

Run `pi-flavour-manager` to update extensions or change presets. To remove **only** the manager:

```sh
npm uninstall -g pi-arro000-flavour-install
```

Pi, fnm, Node.js, RTK, extensions and settings stay installed.

## Development

Run `bash test.sh`. The [Pages workflow](.github/workflows/pages.yml) renders these guides and generates the extension commands from `packages.json`.

[MIT](LICENSE) · Pi and its extensions retain their own licenses.
