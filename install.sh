#!/usr/bin/env bash
set -euo pipefail

case ${1:-} in
  --help) echo 'Usage: bash install.sh'; exit 0 ;;
  '') ;;
  *) echo 'Unexpected arguments. Use --help for usage.' >&2; exit 2 ;;
esac
[[ $EUID != 0 && ( $(uname -s) == Linux || $(uname -s) == Darwin ) ]] || {
  echo 'Run as a regular user on Linux, macOS or Termux.' >&2; exit 1;
}
entry=${BASH_SOURCE[0]}
while [[ -L $entry ]]; do
  target=$(readlink "$entry")
  if [[ $target == /* ]]; then entry=$target; else entry=$(dirname "$entry")/$target; fi
done
dir=$(cd -- "$(dirname -- "$entry")" && pwd -P)
root=/usr/local/lib/pi-arro000
if [[ -n ${PREFIX:-} && -x $PREFIX/bin/pkg && -x $PREFIX/bin/termux-info ]]; then
  root=$PREFIX/lib/pi-arro000
fi
node_probe='const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||a===22&&b>=19?0:1)'
compatible() {
  local error
  if error=$("$1" -e "$node_probe" 2>&1); then return 0; fi
  [[ $(uname -s) == Linux && $root == /usr/local/lib/pi-arro000 && $error == *'libatomic.so.1: cannot open shared object file'* ]] || {
    if [[ -n $error ]]; then printf '%s\n' "$error" >&2; fi
    return 1
  }
  printf '%s\n' "$error" >&2
  if command -v sudo >/dev/null && command -v apt-get >/dev/null; then
    echo 'Node.js requires libatomic.so.1. Installing libatomic1 inside this environment.' >&2
    if sudo apt-get update && sudo apt-get install -y libatomic1; then
      "$1" -e "$node_probe"
      return
    fi
  fi
  echo 'Install libatomic1 (Debian/Ubuntu) or libatomic (Fedora) inside this environment and retry. If sudo is unavailable, ask the sandbox administrator.' >&2
  exit 1
}
node=$(command -v node || true)
[[ -n $node ]] && compatible "$node" && exec "$node" "$dir/installer.mjs"
[[ -x $root/node/bin/node ]] && compatible "$root/node/bin/node" && exec "$root/node/bin/node" "$dir/installer.mjs"
answer=
if [[ -t 0 ]]; then
  if [[ $root != /usr/local/lib/pi-arro000 ]]; then
    printf 'Install compatible Node.js and npm via Termux pkg? [y/N] ' >&2
  else
    printf 'Install a shared Node.js runtime via fnm? [y/N] ' >&2
  fi
  read -r answer || true
fi
[[ $answer =~ ^([yY]|[yY][eE][sS])$ ]] || { echo 'Node.js >=22.19.0 is required.' >&2; exit 1; }
if [[ $root != /usr/local/lib/pi-arro000 ]]; then
  "$PREFIX/bin/pkg" install -y nodejs npm
  compatible "$PREFIX/bin/node"
  exec "$PREFIX/bin/node" "$dir/installer.mjs"
fi
stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT
fnm=$(command -v fnm || true)
if [[ -z $fnm && -x $root/fnm/fnm ]]; then fnm=$root/fnm/fnm; fi
if [[ -z $fnm ]]; then
  mkdir "$stage/fnm"
  curl -fsSL https://fnm.vercel.app/install -o "$stage/fnm.sh"
  bash "$stage/fnm.sh" --install-dir "$stage/fnm" --skip-shell --force-no-brew </dev/null
  fnm=$stage/fnm/fnm
fi
export FNM_DIR="$stage/runtime"
"$fnm" install --lts
# Resolve Node without starting it so its first launch can recover missing libraries.
node=$("$fnm" exec --using=lts-latest /bin/sh -c 'command -v node')
compatible "$node"
PI_FLAVOUR_NODE_SOURCE=$(dirname "$(dirname "$node")") PI_FLAVOUR_FNM_SOURCE="${fnm#"$stage"/}" \
  "$node" "$dir/installer.mjs" "$stage"
