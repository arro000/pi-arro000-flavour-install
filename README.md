<div align="center">
  <h1>Pi Flavour</h1>
  <p><strong>Install Pi with arro000’s extensions, theme and settings.</strong></p>

  [![Platforms](https://img.shields.io/badge/platform-Linux%20%7C%20macOS%20%7C%20Windows%20%7C%20Termux-66D9EF?style=flat-square)](#requirements)
  [![Node.js](https://img.shields.io/badge/runtime-Node.js-A6E22E?style=flat-square)](#installation)
  [![MIT License](https://img.shields.io/badge/license-MIT-F92672?style=flat-square)](LICENSE)
</div>

## Installation

Choose **[manual](#manual-installation)** to keep your Pi installation and add the flavour yourself, or **[managed](#managed-installation)** to install the same extensions and presets with a separate manager.

## Manual installation

1. **Install Pi only if you don’t already have it.** The [official Pi quickstart](https://docs.pi.dev/latest/quickstart#1-install-pi) offers a standalone release with pinned dependencies, plus npm and Nix options. For the npm route, with Node.js 22.19+ and npm (see [Termux setup](https://docs.pi.dev/latest/termux) on Android):

   ```sh
   npm install -g --ignore-scripts @earendil-works/pi-coding-agent
   pi --version
   ```

2. **Add the extensions you want.** In your home directory (or outside a Pi project), run one `pi install` per source in [packages.json](https://github.com/arro000/pi-arro000-flavour-install/blob/main/packages.json). For example, `pi install npm:pi-goal-x`. Guardrails is separate and optional: `pi install npm:@aliou/pi-guardrails`. Review each package before installing it: extensions can run code with your account’s permissions.

   <!-- manual-commands -->

3. **Apply the optional presets.** Back up existing files, then merge the desired keys into the files below. Paths are relative to `~/.pi/agent` (or `$PI_CODING_AGENT_DIR` if set). Create any missing files and parent directories. Don’t replace `settings.json`: keep your `packages` list and other preferences, and replace any `-codemode` with `+codemode` in `defaultTools` if you want Codemode enabled (add it if neither is present). Keep your own provider and model if the sample defaults don’t suit you.

   | Preset | Destination |
   | --- | --- |
   | [Pi settings](https://github.com/arro000/pi-arro000-flavour-install/blob/main/pi-settings.json) | `settings.json` |
   | [Open TUI](https://github.com/arro000/pi-arro000-flavour-install/blob/main/open-tui.json) | `open-tui.json` |
   | [RTK optimizer](https://github.com/arro000/pi-arro000-flavour-install/blob/main/rtk-settings.json) | `extensions/pi-rtk-optimizer/config.json` |

4. **Install RTK separately if you want it.** Follow [RTK’s installation guide](https://www.rtk-ai.app/docs/getting-started/installation/) for your platform and use `rtk --version` to check it’s on PATH. The optimizer can run without the RTK binary.

Start `pi`, then use `/login` and `/model` as needed. Use `pi update --extensions` to update the extensions, `pi remove <source>` to remove one, and update Pi the same way you installed it. No flavour manager or replacement launcher is installed.

## Managed installation

**No private copy or custom `pi` launcher.** If `pi` is already on PATH, setup uses it as-is. Otherwise it runs the same `npm install -g --ignore-scripts @earendil-works/pi-coding-agent` as the manual route, with an engine check. npm creates the normal `pi` command in its configured global prefix. Extensions are installed with `pi install` and presets are optional.

Install Node.js **22.19.0 or newer** with npm through your usual package manager or from [nodejs.org](https://nodejs.org/en/download). You’ll also need Git for the GitHub install command below. Make sure your npm global command directory (`$(npm prefix -g)/bin` on Unix, the prefix itself on Windows) is on PATH and writable by your account. For permission errors, see [npm’s guide to user-writable global installs](https://docs.npmjs.com/resolving-eacces-permissions-errors-when-installing-packages-globally).

```sh
npm install -g --ignore-scripts --allow-git=all github:arro000/pi-arro000-flavour-install
pi-arro000-flavour-install
```

The first command installs **only the manager and setup command**. The second sets up Pi and missing packages, and offers the optional presets and Guardrails. It does not change PATH or install Node.js or RTK. If a package install fails, setup stops at that package; fix the error and rerun. Already configured packages are kept, including any pins or filters. To install RTK separately, follow [RTK’s installation guide](https://www.rtk-ai.app/docs/getting-started/installation/). It works independently of the manager.

The installer never calls `sudo`. If you’re already in a root login shell on Linux or macOS, the same commands run as root and use root’s npm prefix and Pi configuration. That prefix can expose the binaries system-wide, but extensions and presets still belong to the current account. Use root’s own environment, and prefer a regular account outside isolated environments: Pi and its extensions can run with root privileges.

## Update or remove the manager

```sh
pi-flavour-manager
```

The menu can update your user extensions with `pi update --extensions` and apply or remove the tracked presets. Rerun `pi-arro000-flavour-install` to install missing flavour packages. Update Pi and any external tools the same way you installed them. To update the manager, repeat its `npm install -g` command.

**To remove only the manager and setup command:**

```sh
npm uninstall -g pi-arro000-flavour-install
```

Pi, installed extensions, presets, credentials, sessions, Node.js and RTK are left alone. Remove presets from the menu first if you don’t want to keep them. To remove an extension separately, run `pi remove <source>`.

On Node.js 24+ with the optional [Vercel TUI](https://github.com/vercel-labs/tui) dependency, the manager uses an arrow-key menu and a color torus on capable terminals. Otherwise it falls back to a numbered menu and text progress.

## Switch from an older Pi Flavour

Versions before 0.4 installed their own Pi launcher and could redirect an existing standalone launcher. The new setup stops if it finds an old flavour launcher on PATH. It doesn’t rewrite your launchers, remove the old files, or change your shell profiles.

1. Check what your shell sees with `type -a pi pi-flavour-manager` (Bash/Zsh) or `where.exe pi pi-flavour-manager` (Windows). Back up and move the old flavour launchers out of PATH, or remove their dedicated directory from PATH. On Unix, check where the symlinks point first: the old flavour used `~/.local/bin`, `$PREFIX/bin` or `/usr/local/bin` with targets under `pi-arro000`; older versions also used `~/.pi/agent/flavour-bin`. Don’t rename unrelated launchers. For machine-wide launchers, ask the administrator or put the native commands ahead of them.
2. If the old installer redirected `~/.pi/agent/bin/pi`, check for `pi.before-flavour` in the same folder. If it’s the original standalone launcher and `pi` is the old bridge, back up the bridge and restore `pi.before-flavour` as `pi`. If neither launcher works, install a fresh Pi via the official quickstart. Don’t delete `~/.pi/agent` or run the old manager’s Uninstall action if you want to keep the extensions.
3. Open a new shell, verify `pi --version`, then follow the managed steps above, or keep the native Pi and follow the manual route. Ensure your shell selects the new manager if both versions are installed (`pi-flavour-manager --version`).

## Development

Run `bash test.sh` for the offline installer checks. The [Pages source](site/) shares the torus shader and package list with the installer and generates the copyable `pi install` commands from that same list. To deploy, select **GitHub Actions** under **Settings → Pages** and run the [Pages workflow](.github/workflows/pages.yml).

[MIT](LICENSE) · Pi and its extensions retain their own licenses.
