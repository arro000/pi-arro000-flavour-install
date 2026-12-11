<div align="center">
  <h1>Pi Flavour</h1>
  <p><strong>A curated set of extensions, a theme, and optional presets for the Pi coding agent.</strong></p>

  [![Install guide](https://img.shields.io/badge/guide-Pi%20Flavour-17162F?style=flat-square)](https://arro000.github.io/pi-arro000-flavour-install/)
  [![Node.js 22.19+](https://img.shields.io/badge/Node.js-22.19%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white)](#requirements)
  [![GitHub Pages](../../actions/workflows/pages.yml/badge.svg)](../../actions/workflows/pages.yml)
  [![MIT License](https://img.shields.io/badge/license-MIT-A8FF60?style=flat-square&labelColor=17162F)](LICENSE)
</div>

## Why Pi Flavour?

Setting up Pi on another machine means remembering which extensions to install and which settings to bring over. Pi Flavour puts arro000’s setup in one place: pick individual pieces from the manual guide or let the installer handle the repeatable steps. It uses a regular Pi installation, not a fork or a custom launcher.

## Highlights

- **Curated extensions**: add project navigation, persistent goals, usage indicators, and terminal tools from a single [package list](packages.json).
- **A consistent terminal setup**: use the Monokai Contrast theme and opt into presets for Pi, Open TUI, and the RTK optimizer.
- **Setup that works with an existing Pi**: reuse `pi` on `PATH` and skip curated packages already configured, including pinned entries.
- **Presets you can undo**: the manager restores values it changed when they still match the preset and leaves later edits alone.

## How It Works

1. Choose [manual installation](#manual-installation) to pick individual packages, or [managed installation](#managed-installation) to add the curated set in one run.
2. In managed setup, decide whether to add Guardrails and apply the presets. Both prompts default to **No**.
3. Run `pi` and use `/login` if you still need to connect a provider. Run `pi-flavour-manager` later to update Pi extensions or apply or remove the presets.

## Requirements

- **Shell installer**: Linux, macOS, or Termux with Bash, `curl`, and `tar`. If a compatible Node.js and npm are not already available, setup uses fnm and Node.js 24 LTS on Linux/macOS (`unzip` is needed to install fnm) or `pkg` on Termux.
- **npm installer**: Node.js 22.19 or newer, npm, Git, and a writable global npm prefix with its command directory on `PATH`. Use this route on Windows.
- **Manual setup**: a working `pi` command. RTK is optional and uses its own binary.

## Manual installation

1. **Get Pi.** Already have `pi`? Skip this step. Otherwise follow the [official Pi quickstart](https://docs.pi.dev/latest/quickstart#1-install-pi). With Node.js 22.19+ and npm, you can also run:

   ```sh
   npm install -g --ignore-scripts @earendil-works/pi-coding-agent
   ```

2. **Pick your extensions.** Run `pi install <source>` for each entry you want from the [package list](https://github.com/arro000/pi-arro000-flavour-install/blob/main/packages.json). The [install guide](https://arro000.github.io/pi-arro000-flavour-install/) shows ready-to-copy commands. Extensions run with your permissions; [Guardrails](https://www.npmjs.com/package/@aliou/pi-guardrails) is optional.

   <!-- manual-commands -->

3. **Merge the presets you want.** Back up your settings first, then merge the preset keys into the files under `~/.pi/agent` (or `$PI_CODING_AGENT_DIR`). Don’t replace `settings.json` or its `packages` list.

   | Preset | Destination |
   | --- | --- |
   | [Pi](https://github.com/arro000/pi-arro000-flavour-install/blob/main/pi-settings.json) | `settings.json` |
   | [Open TUI](https://github.com/arro000/pi-arro000-flavour-install/blob/main/open-tui.json) | `open-tui.json` |
   | [RTK optimizer](https://github.com/arro000/pi-arro000-flavour-install/blob/main/rtk-settings.json) | `extensions/pi-rtk-optimizer/config.json` |

Optional: [install RTK](https://www.rtk-ai.app/docs/getting-started/installation/). Start `pi` and use `/login` if you haven’t connected a provider yet.

## Managed installation

### Linux, macOS, or Termux

You’ll need Bash, `curl`, and `tar`. If Node.js and npm aren’t ready to use, setup uses fnm and Node.js 24 LTS on Linux/macOS (`unzip` is needed to install fnm) or `pkg` on Termux. Download the installer as your regular user, review it, then run it:

```sh
curl -fsSLo pi-flavour-install.sh https://raw.githubusercontent.com/arro000/pi-arro000-flavour-install/main/install.sh
```

```sh
bash pi-flavour-install.sh
```

Setup adds RTK if it’s missing on Linux (x86-64/ARM64) and macOS (Intel/Apple Silicon), but not on Termux. Open a **new terminal** after setup to pick up any `PATH` changes. The installer configures Bash, Zsh, and Fish when needed; in other shells, [set up fnm](https://fnm.vercel.app/) and add `~/.local/bin` to `PATH` if RTK was installed there.

### npm alternative (including Windows)

With [Node.js 22.19+ and npm](https://nodejs.org/en/download) plus Git, install the manager directly from GitHub:

```sh
npm install -g --ignore-scripts --allow-git=all github:arro000/pi-arro000-flavour-install
pi-arro000-flavour-install
```

Use a [writable npm prefix](https://docs.npmjs.com/resolving-eacces-permissions-errors-when-installing-packages-globally) on `PATH`. This route doesn’t install RTK; [install it separately](https://www.rtk-ai.app/docs/getting-started/installation/) if you want it.

### Manage or uninstall

Run `pi-flavour-manager` to update Pi extensions or apply or remove the presets. To revert settings applied by the manager, choose **Remove presets** before uninstalling it.

```sh
npm uninstall -g pi-arro000-flavour-install
```

This removes only the installer and manager commands. Pi, fnm, Node.js, RTK, extensions, and settings stay installed.

## Development

From the repository root, run `bash test.sh` with Node.js 22.19+ and npm. It uses a temporary home and npm prefix with a stub Pi executable. The [Pages workflow](.github/workflows/pages.yml) publishes the manual and managed guides from this README and generates the extension commands from `packages.json`.

## Safety And Configuration

- Run setup as your regular user. The installer doesn’t call `sudo`, but Pi and its extensions run with the permissions of the account that starts them.
- Review the [package list](packages.json) before running managed setup. It installs the curated set without individual approval prompts, and setup downloads code from GitHub, npm, and, when needed, the fnm and RTK projects.
- The optional Pi preset sets the default theme, model and provider, and enables the `codemode` tool. Review the [preset files](#manual-installation) before applying them, especially if you already have preferred defaults.

## Project Structure

```text
├── install.sh              # Shell bootstrap for Linux, macOS, and Termux
├── installer.mjs           # npm setup command
├── manager.mjs             # Setup flow and interactive manager
├── packages.json           # Curated extension sources
├── presets.mjs             # Preset merge and removal logic
├── site/                   # GitHub Pages install guide
└── test.sh                 # Installer and manager checks
```

## License

Pi Flavour is available under the [MIT License](LICENSE). Pi and third-party extensions retain their own licenses.
