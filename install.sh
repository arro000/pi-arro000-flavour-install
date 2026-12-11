#!/usr/bin/env bash
set -euo pipefail

if [[ ${1:-} == --help && $# == 1 ]]; then echo 'Usage: bash install.sh'; exit 0; fi
[[ $# == 0 ]] || { echo 'Usage: bash install.sh' >&2; exit 2; }
fail() { printf '%s\n' "$*" >&2; exit 1; }
[[ ${HOME:-} == /* && -d $HOME ]] || fail 'Set HOME to your home directory.'
[[ $EUID != 0 || -O $HOME ]] || fail 'Use a clean root login shell.'

work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
node_ok() {
  command -v npm >/dev/null && node -e '
    const [major, minor] = process.versions.node.split(".").map(Number);
    process.exit(major > 22 || major === 22 && minor >= 19 ? 0 : 1);
  ' >/dev/null 2>&1
}

check_dir() {
  if [[ $EUID == 0 ]]; then
    [[ ! -L $1 && ( ! -e $1 || -O $1 ) ]] || fail "Refusing to use $1 as root."
  fi
}

# Append once; do not overwrite or follow links to another profile.
append_profile() {
  local file=$1 marker=$2
  if [[ -L $file || ( -e $file && ! -f $file ) || ( -e $file && ! -O $file ) ]]; then
    echo "Skipping $file; add the PATH setup shown below there manually." >&2
    cat >&2
    return
  fi
  if [[ -f $file ]] && grep -Fxq "$marker" "$file"; then return; fi
  { printf '\n%s\n' "$marker"; cat; } >> "$file"
}

configure_shell() {
  local mode=$1 shell=${SHELL:-/bin/bash} login dir code path
  shell=${shell##*/}
  if [[ $mode == fnm ]]; then
    code='case ":$PATH:" in *":$HOME/.local/share/fnm:"*) ;; *) export PATH="$HOME/.local/share/fnm:$PATH";; esac
if command -v fnm >/dev/null && [ -z "${FNM_MULTISHELL_PATH:-}" ]; then
  eval "$(fnm env --shell SHELL_TYPE)"
fi'
  else
    code='case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) export PATH="$HOME/.local/bin:$PATH";; esac'
  fi
  case $shell in
    bash)
      login="$HOME/.profile"
      if [[ -e $HOME/.bash_profile || -L $HOME/.bash_profile ]]; then login="$HOME/.bash_profile"
      elif [[ -e $HOME/.bash_login || -L $HOME/.bash_login ]]; then login="$HOME/.bash_login"; fi
      append_profile "$HOME/.bashrc" "# Pi Flavour: $mode" <<< "${code//SHELL_TYPE/bash}"
      append_profile "$login" "# Pi Flavour: $mode" <<< "${code//SHELL_TYPE/bash}"
      ;;
    zsh)
      dir=${ZDOTDIR:-$HOME}
      check_dir "$dir"
      append_profile "$dir/.zshrc" "# Pi Flavour: $mode" <<< "${code//SHELL_TYPE/zsh}"
      ;;
    fish)
      dir=${XDG_CONFIG_HOME:-$HOME/.config}
      for path in "$dir" "$dir/fish" "$dir/fish/conf.d"; do check_dir "$path"; done
      mkdir -p "$dir/fish/conf.d"
      if [[ $mode == fnm ]]; then
        code='fish_add_path --path "$HOME/.local/share/fnm"
if type -q fnm; and not set -q FNM_MULTISHELL_PATH
    fnm env --shell fish | source
end'
      else
        code='fish_add_path --path "$HOME/.local/bin"'
      fi
      append_profile "$dir/fish/conf.d/pi-flavour.fish" "# Pi Flavour: $mode" <<< "$code"
      ;;
    *)
      echo "Set up $mode in your $shell profile: https://github.com/arro000/pi-arro000-flavour-install#managed-installation" >&2
      ;;
  esac
}

install_rtk() {
  local bin="$HOME/.local/bin" stage existing
  existing=$(command -v rtk || true)
  [[ -z $existing || $existing == "$bin/rtk" ]] || return 0
  case $(uname -s):$(uname -m) in Linux:x86_64|Linux:aarch64|Darwin:x86_64|Darwin:arm64) ;; *) return 0 ;; esac
  [[ ! -x ${PREFIX:-}/bin/termux-info ]] || return 0
  check_dir "$HOME/.local"
  check_dir "$bin"
  mkdir -p "$bin" || return
  if [[ ! -e $bin/rtk && ! -L $bin/rtk ]]; then
    stage=$(mktemp -d "$bin/.rtk.XXXXXXXX") || return
    if curl -fsSL https://raw.githubusercontent.com/rtk-ai/rtk/master/install.sh -o "$work/rtk.sh" &&
      TMPDIR="$work" RTK_INSTALL_DIR="$stage" RTK_EDITION=oss RTK_SKIP_CHECKSUM=0 sh "$work/rtk.sh" &&
      ln "$stage/rtk" "$bin/rtk"; then
      rm -rf -- "$stage"
    else
      rm -rf -- "$stage"
      return 1
    fi
  fi
  [[ -f $bin/rtk && -x $bin/rtk ]] || return 1
  case ":$PATH:" in *":$bin:"*) ;; *) export PATH="$bin:$PATH" ;; esac
  configure_shell local-bin
}

if ! node_ok; then
  if [[ -x ${PREFIX:-}/bin/termux-info && -x ${PREFIX:-}/bin/pkg ]]; then
    "$PREFIX/bin/pkg" install -y nodejs npm
    export PATH="$PREFIX/bin:$PATH"
  else
    case $(uname -s) in Linux|Darwin) ;; *) fail 'Install Node.js 22.19+ and npm for this platform first.' ;; esac
    fnm_dir="$HOME/.local/share/fnm"
    if ! command -v fnm >/dev/null; then
      for dir in "$HOME/.local" "$HOME/.local/share" "$fnm_dir" "$fnm_dir/fnm"; do check_dir "$dir"; done
      if [[ ! -x $fnm_dir/fnm ]]; then
        command -v unzip >/dev/null || fail 'Install unzip, then rerun setup.'
        echo 'Installing fnm...'
        curl -fsSL https://fnm.vercel.app/install -o "$work/fnm.sh"
        TMPDIR="$work" bash "$work/fnm.sh" --install-dir "$fnm_dir" --skip-shell --force-no-brew
      fi
      export PATH="$fnm_dir:$PATH"
    fi
    # Node 26 requires libatomic on minimal Debian images; Node 24 LTS works there.
    fnm install 24
    fnm default 24
    activation=$(fnm env --shell bash)
    eval "$activation"
    fnm use 24
    node_ok || fail 'Node.js could not start. If libatomic.so.1 is missing, install libatomic1 (Debian/Ubuntu) or libatomic (Fedora) and retry.'
    configure_shell fnm
  fi
fi
node_ok || fail 'Node.js 22.19+ and npm are required.'

curl -fsSL https://codeload.github.com/arro000/pi-arro000-flavour-install/tar.gz/refs/heads/main -o "$work/flavour.tar.gz"
tar --no-same-owner -xzf "$work/flavour.tar.gz" -C "$work"
cd "$work/pi-arro000-flavour-install-main"
node --input-type=module -e '
  import { checkNpmTarget, onPath } from "./system.mjs";
  try { await checkNpmTarget(onPath("npm")); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
'
archive=$(npm pack --silent --ignore-scripts --pack-destination "$work")
npm install -g --ignore-scripts --engine-strict "$work/$archive"
if ! install_rtk; then
  echo 'RTK could not be installed. Pi still works; rerun setup to try again.' >&2
fi
node "$(npm root -g)/pi-arro000-flavour-install/installer.mjs"
echo 'Open a new terminal to pick up any PATH changes.'
