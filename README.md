<div align="center">
  <h1>Pi Flavour</h1>
  <p><strong>Install Pi with arro000’s extensions, theme and settings.</strong></p>

  [![Platforms](https://img.shields.io/badge/platform-Linux%20%7C%20macOS%20%7C%20Windows%20%7C%20Termux-66D9EF?style=flat-square)](#requirements)
  [![Node.js](https://img.shields.io/badge/runtime-Node.js-A6E22E?style=flat-square)](#installation)
  [![MIT License](https://img.shields.io/badge/license-MIT-F92672?style=flat-square)](LICENSE)
</div>

## What gets installed

- **Per-user installation:** on Linux, macOS and WSL, Pi and the manager live in `$XDG_DATA_HOME/pi-arro000` (default `~/.local/share/pi-arro000`) with launchers in `~/.local/bin`. On Windows they live under `%LOCALAPPDATA%\PiArro000` with a user PATH entry. Termux uses its own `$PREFIX`. Existing unrelated launchers are not overwritten.
- **Tools:** the installer reuses a compatible Node.js, including one from a version manager. If needed, it installs a private Node.js runtime via fnm (or `pkg` on Termux). RTK is reused if available; otherwise the supported desktop binary is downloaded and checksum-verified.
- **Per user:** [20 Pi packages](packages.json) under the user’s Pi setup. Optional presets enable Codemode (`+codemode`), Monokai Contrast, Open TUI and the RTK optimizer configuration. Guardrails remains opt-in.

## Requirements

Run as your regular user. Installing and removing Pi Flavour itself does not require `sudo`, UAC or Android root. You need internet access, Node.js **22.19.0 or newer** with npm (installed automatically if missing), and `tar` on desktop. Installing fnm on Linux/macOS also needs Bash, `curl` and `unzip`. Git is needed for the `npx` GitHub route and for Pi’s shell tools on Windows.

## Installation

If `npx` and Git are already available, run this on any supported platform:

```sh
npx --yes --allow-git=all github:arro000/pi-arro000-flavour-install
```

## Installation without Node.js

### Linux, macOS and WSL

Run in Bash (`tar` required):

```sh
(
  set -e
  work=$(mktemp -d)
  trap 'rm -rf "$work"' EXIT
  curl -fsSL https://github.com/arro000/pi-arro000-flavour-install/archive/refs/heads/main.tar.gz \
    -o "$work/source.tar.gz"
  tar -xzf "$work/source.tar.gz" -C "$work"
  bash "$work/pi-arro000-flavour-install-main/install.sh"
)
```

On Debian/Ubuntu (including Debian-based sandboxes), Node may need `libatomic1`. If Node cannot load `libatomic.so.1`, install the OS dependency in the sandbox (or ask its administrator), then retry. Pi Flavour does not install OS packages with `sudo`.

### Native Windows

Run in PowerShell:

```powershell
$work = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $work | Out-Null
try {
    $zip = Join-Path $work 'source.zip'
    Invoke-WebRequest -UseBasicParsing 'https://github.com/arro000/pi-arro000-flavour-install/archive/refs/heads/main.zip' -OutFile $zip
    Expand-Archive -LiteralPath $zip -DestinationPath $work
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $work 'pi-arro000-flavour-install-main/install.ps1')
} finally {
    Remove-Item -LiteralPath $work -Recurse -Force
}
```

### Android (Termux)

```sh
pkg install -y git &&
  git clone https://github.com/arro000/pi-arro000-flavour-install.git &&
  bash pi-arro000-flavour-install/install.sh
```

## Manage, migrate or uninstall

Open a new shell and run (on Unix, make sure `~/.local/bin` or Termux’s `$PREFIX/bin` is on PATH):

```sh
pi-flavour-manager
```

Updating from a system-wide flavour installs a separate per-user copy and leaves the old shared files intact. Settings, sessions and extensions keep their current paths. If the shell still selects the old commands, put the user launcher directory first on PATH (`fish_add_path -m ~/.local/bin` in Fish), or use the absolute launcher path printed by the installer. On Windows, Machine PATH entries can precede User PATH entries; use `%LOCALAPPDATA%\PiArro000\bin\pi-flavour-manager.cmd` directly if an older machine-wide launcher takes precedence.

1. **Update** checks the installer version on GitHub, asks before installing a newer revision, and otherwise updates Pi and RTK if installed by the flavour. It also updates all configured user packages, including ones you added yourself, and installs any missing flavour packages. Pi still respects pinned versions and ignores project-local packages for this command. This action does not update or replace Node.js or fnm. `pi-flavour-manager --version` prints the installed flavour version.
2. **Apply / remove presets** changes only this user’s settings. Removal restores tracked values if they haven’t changed since application. Older settings with no ownership record are not guessed or removed.
3. **Migrate legacy installation** checks the new Pi first, imports the prior extension tracking, and disables the old flavour’s launchers, symlinks and PATH entries. It keeps old binaries and config; legacy launcher files are renamed to `.legacy`. Open a new shell after migration.
4. **Uninstall** removes this user’s Pi Flavour launchers, installation and tracked extensions. It asks separately about presets and about each flavour-installed tool (RTK, fnm and the fallback Node runtime). External tools and Termux packages are kept.

On Node.js 24 or newer, the manager uses [Vercel Labs TUI](https://github.com/vercel-labs/tui) for its arrow-key menu and a color torus on terminals with 256 colors or more. During installation and updates, the torus and progress stay above a scrolling live log. If a step fails, the recent log is printed after the terminal is restored. Smaller terminals fall back to plain text, and Node.js 22 can still use the numbered menu and ASCII progress.

Start Pi with `pi`, then use `/login` to connect a provider and `/model` to select an available model. Close Pi before updating or uninstalling. Pi extensions can execute code under your user account; review the package list before installing. There is no global rollback if a later step fails.

## Development

Run `bash test.sh` for the offline installer checks. The [Pages source](site/) shares the torus shader and package list with the installer. To deploy, select **GitHub Actions** under **Settings → Pages** and run the [Pages workflow](.github/workflows/pages.yml).

[MIT](LICENSE) · Pi and its extensions retain their own licenses.
