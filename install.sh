#!/usr/bin/env bash
set -euo pipefail

if [[ ${1:-} == --help && $# == 1 ]]; then echo 'Usage: bash install.sh'; exit 0; fi
[[ $# == 0 ]] || { echo 'Usage: bash install.sh' >&2; exit 2; }
fail() { printf '%s\n' "$*" >&2; exit 1; }
[[ ${HOME:-} == /* && -d $HOME ]] || fail 'Set HOME to your home directory.'
[[ $EUID != 0 || -O $HOME ]] || fail 'Use a clean root login shell.'

work=$(mktemp -d)
stage=
trap 'rm -rf -- "$work"; if [[ -n $stage ]]; then rm -rf -- "$stage"; fi' EXIT
node_ok() {
  command -v npm >/dev/null && node -e '
    const [major, minor] = process.versions.node.split(".").map(Number);
    process.exit(major > 22 || major === 22 && minor >= 19 ? 0 : 1);
  ' >/dev/null 2>&1
}

runtime="$HOME/.local/opt/nodejs"
if ! node_ok; then
  if [[ -x ${PREFIX:-}/bin/termux-info && -x ${PREFIX:-}/bin/pkg ]]; then
    "$PREFIX/bin/pkg" install -y nodejs npm
    export PATH="$PREFIX/bin:$PATH"
  else
    case $(uname -s) in Linux) os=linux ;; Darwin) os=darwin ;; *) fail 'Install Node.js 22.19+ and npm for this platform first.' ;; esac
    case $(uname -m) in x86_64) arch=x64 ;; aarch64|arm64) arch=arm64 ;; *) fail 'Install Node.js 22.19+ and npm for this architecture first.' ;; esac
    if [[ $EUID == 0 ]]; then
      for dir in "$HOME/.local" "$HOME/.local/opt" "$runtime"; do
        [[ ! -L $dir && ( ! -e $dir || -O $dir ) ]] || fail "Refusing to use $dir as root."
      done
    fi
    if [[ ! -e $runtime && ! -L $runtime ]]; then
      version=v24.18.0
      base="node-$version-$os-$arch"
      url="https://nodejs.org/dist/$version"
      echo 'Downloading Node.js and npm...'
      curl -fsSL "$url/$base.tar.gz" -o "$work/$base.tar.gz"
      curl -fsSL "$url/SHASUMS256.txt" -o "$work/SHASUMS256.txt"
      checksum=(sha256sum)
      if [[ $os == darwin ]]; then checksum=(shasum -a 256); fi
      (cd "$work"; awk -v file="$base.tar.gz" '$2 == file {print}' SHASUMS256.txt | "${checksum[@]}" -c -)
      mkdir -p "$(dirname "$runtime")"
      stage=$(mktemp -d "$(dirname "$runtime")/.nodejs.XXXXXXXX")
      tar --no-same-owner -xzf "$work/$base.tar.gz" -C "$stage"
      if ! "$stage/$base/bin/node" --version; then
        fail 'Node.js could not start. If libatomic.so.1 is missing, install libatomic1 (Debian/Ubuntu) or libatomic (Fedora) and retry.'
      fi
      "$stage/$base/bin/node" -e 'require("node:fs").renameSync(process.argv[1], process.argv[2])' "$stage/$base" "$runtime"
    fi
    export PATH="$runtime/bin:$PATH"
    node_ok || fail "Node.js 22.19+ with npm is required. Check $runtime."
    echo 'Add this to your shell profile to keep these commands on PATH:'
    printf '%s\n' '  export PATH="$HOME/.local/opt/nodejs/bin:$PATH"'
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
node "$(npm root -g)/pi-arro000-flavour-install/installer.mjs"
