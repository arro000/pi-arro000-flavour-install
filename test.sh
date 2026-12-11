#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
export HOME="$work/home" XDG_DATA_HOME="$work/data" PI_CODING_AGENT_DIR="$work/home/.pi/agent"
mkdir -p "$PI_CODING_AGENT_DIR" "$work/bin"
real_npm=$(command -v npm)
ln -s "$(command -v node)" "$work/bin/node"

# Install the actual tarball in a temporary global prefix; no network or optional TUI.
archive=$("$real_npm" pack --ignore-scripts --pack-destination "$work" --silent)
"$real_npm" install -g --prefix "$work" --offline --ignore-scripts --omit=optional "$work/$archive"
[[ ! -e $work/bin/pi ]]
cat > "$work/pi-fixture" <<'SH'
#!/bin/bash
if [[ $1 == --version ]]; then echo 9.8.7; exit; fi
[[ $1 == install && $3 == --no-approve ]] || exit 91
[[ $2 != "${FAIL_SOURCE:-}" ]] || exit 92
printf '%s\n' "$2" >> "$HOME/packages"
SH
chmod +x "$work/pi-fixture"
cat > "$work/bin/npm" <<'SH'
#!/bin/bash
set -eu
if [[ $* == 'prefix -g' ]]; then printf '%s\n' "${TEST_NPM_PREFIX:-${0%/*}/..}"; exit; fi
[[ $* == 'install -g --ignore-scripts --engine-strict @earendil-works/pi-coding-agent' ]]
printf 'npm install\n' >> "$HOME/npm-log"
/bin/cp "${0%/*}/../pi-fixture" "${0%/*}/pi"
SH
chmod +x "$work/bin/npm"

# The no-Node bootstrap rejects a corrupt download before publishing Node.
if [[ $(uname -s) =~ ^(Linux|Darwin)$ && $(uname -m) =~ ^(x86_64|aarch64|arm64)$ ]]; then
  mkdir "$work/bootstrap-bin"
  printf '#!/bin/sh\nexit 1\n' > "$work/bootstrap-bin/node"
  cp "$work/bin/npm" "$work/bootstrap-bin/npm"
  cat > "$work/bootstrap-bin/curl" <<'SH'
#!/bin/bash
set -eu
case $2 in
  https://nodejs.org/dist/*/node-*.tar.gz) printf 'corrupt archive\n' > "$4" ;;
  https://nodejs.org/dist/*/SHASUMS256.txt)
    files=("${4%/*}"/node-*.tar.gz)
    printf '%064d  %s\n' 0 "${files[0]##*/}" > "$4" ;;
  *) exit 99 ;;
esac
SH
  chmod +x "$work/bootstrap-bin/"{node,curl}
  if PATH="$work/bootstrap-bin:$PATH" bash install.sh > "$work/log" 2>&1; then exit 1; fi
  grep -Fq 'FAILED' "$work/log"
  [[ ! -e $HOME/.local && ! -e $HOME/npm-log ]]
fi

# Root must not use a normal user's HOME (UID mapping can prevent chown in user namespaces).
mkdir "$work/foreign-home"
if [[ $EUID == 0 ]] && chown 65534 "$work/foreign-home" 2>/dev/null; then
  if HOME="$work/foreign-home" PATH="$work/bin" pi-arro000-flavour-install > "$work/log" 2>&1; then exit 1; fi
  grep -Fq 'belongs to another user' "$work/log"
  [[ ! -e $work/bin/pi && ! -e $HOME/npm-log ]]
fi

# Do not install into a global prefix whose commands would be off PATH.
if TEST_NPM_PREFIX="$work/hidden prefix" PATH="$work/bin" pi-arro000-flavour-install > "$work/log" 2>&1; then exit 1; fi
grep -Fq 'is not on PATH. Add it and rerun setup; Pi was not installed.' "$work/log"
[[ ! -e $work/bin/pi && ! -e $HOME/npm-log ]]

# No Pi: setup uses normal npm global installation. Already installed: use as-is.
PATH="$work/bin" pi-arro000-flavour-install > "$work/log" 2>&1 || { cat "$work/log"; exit 1; }
if [[ $EUID == 0 ]]; then grep -Fq 'Running as root' "$work/log"; fi
[[ $(cat "$HOME/npm-log") == 'npm install' && -O $work/bin/pi ]]
node -p 'require("./packages.json").join("\n")' > "$work/expected"
cmp "$HOME/packages" "$work/expected"
: > "$HOME/packages"
failed=$(sed -n '3p' "$work/expected")
if FAIL_SOURCE="$failed" PATH="$work/bin" pi-arro000-flavour-install > "$work/log" 2>&1; then exit 1; fi
grep -Fq "Could not install $failed:" "$work/log"
head -n 2 "$work/expected" > "$work/completed"
cmp "$work/completed" "$HOME/packages"
[[ $(PATH="$work/bin" pi --version) == 9.8.7 ]]

# Keep pins, package filters and unrelated settings when retrying setup.
node -p 'JSON.stringify({theme:"custom", packages: require("./packages.json").map(p => ({source:p+"@1.2.3",extensions:[]}))})' > "$PI_CODING_AGENT_DIR/settings.json"
cp "$PI_CODING_AGENT_DIR/settings.json" "$work/expected-settings.json"
: > "$HOME/packages"
PATH="$work/bin" pi-arro000-flavour-install > "$work/log" 2>&1
[[ $(cat "$HOME/npm-log") == 'npm install' && ! -s $HOME/packages ]]
cmp "$work/expected-settings.json" "$PI_CODING_AGENT_DIR/settings.json"

printf '%s\n' '{"schema":1,"presets":[]}' > "$PI_CODING_AGENT_DIR/flavour-manager.json"
if PATH="$work/bin" pi-arro000-flavour-install > "$work/log" 2>&1; then exit 1; fi
grep -Fq 'Unsupported flavour state' "$work/log"
[[ $(cat "$PI_CODING_AGENT_DIR/flavour-manager.json") == '{"schema":1,"presets":[]}' && ! -s $HOME/packages ]]
rm "$PI_CODING_AGENT_DIR/flavour-manager.json"
cmp "$work/pi-fixture" "$work/bin/pi"
[[ ! -e $XDG_DATA_HOME && ! -e $HOME/.local && ! -e $PI_CODING_AGENT_DIR/open-tui.json ]]
[[ $(PATH="$work/bin" pi-flavour-manager --version) == $(node -p 'require("./package.json").version') ]]

# Old flavour launchers are detected, not rewritten or mistaken for native Pi.
mkdir -p "$XDG_DATA_HOME/pi-arro000/launchers" "$PI_CODING_AGENT_DIR/bin"
cp "$work/pi-fixture" "$XDG_DATA_HOME/pi-arro000/launchers/pi"
ln -s "$XDG_DATA_HOME/pi-arro000/launchers/pi" "$PI_CODING_AGENT_DIR/bin/pi"
if PATH="$PI_CODING_AGENT_DIR/bin:$work/bin" pi-arro000-flavour-install > "$work/log" 2>&1; then exit 1; fi
grep -Fq 'PATH selects an old Pi Flavour launcher' "$work/log"
[[ -L $PI_CODING_AGENT_DIR/bin/pi && ! -s $HOME/packages ]]

# npm only removes its manager package; the native Pi and settings are independent.
cp "$PI_CODING_AGENT_DIR/settings.json" "$work/settings.json"
"$real_npm" uninstall -g --prefix "$work" pi-arro000-flavour-install
[[ ! -e $work/bin/pi-flavour-manager && ! -e $work/bin/pi-arro000-flavour-install ]]
[[ $(PATH="$work/bin" pi --version) == 9.8.7 ]]
cmp "$PI_CODING_AGENT_DIR/settings.json" "$work/settings.json"

node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import { applyPreset, removePreset } from './presets.mjs';
import { withProgress } from './progress.mjs';
import { torusShader } from './torus.mjs';
const raster = (time, fill) => {
  const shade = torusShader(54, 26, time, fill);
  return Array.from({ length: 54 * 26 }, (_, i) => shade(i % 54, Math.floor(i / 54)));
};
const art = raster(0, 1);
assert(Math.max(...art.map(color => color >>> 8 & 255)) > 130);
assert.notDeepEqual(art, raster(0, 0));
assert.notDeepEqual(art, raster(1, 1));
const output = { isTTY: true, rows: 24, columns: 80, text: '', write(text) { this.text += text; } };
process.env.TERM = 'xterm';
const enter = '\x1b[?1049h', leave = '\x1b[?1049l';
await withProgress('Test', 2, async step => {
  await step('First', async log => { log('first line'); log('second line'); });
  await step('Second', async log => { log('third line'); });
}, output);
assert.equal(output.text.split(enter).length, 2);
assert.equal(output.text.split(leave).length, 2);
assert.match(output.text, /Test \[1\/2\] — Second[\s\S]*Live log[^\r]*\r\nfirst line\r\nsecond line/);
assert.match(output.text, /Live log[^\r]*\r\nfirst line\r\nsecond line\r\nthird line/);
assert.equal(output.text.split(leave).at(-1), 'Test [2/2] — Done\n');
output.text = '';
await assert.rejects(() => withProgress('Test', 1, step => step('Fail', async log => {
  log('child output');
  throw new Error('test failure');
}), output), /test failure/);
assert(output.text.endsWith(leave + 'child output\n'));
assert(!output.text.includes('Done'));
output.text = '';
output.columns = 20;
await withProgress('Small terminal', 1, step => step('Apply', async log => log('plain log')), output);
assert(!output.text.includes('\x1b'));
assert.match(output.text, /plain log\nSmall terminal \[1\/1\] — Done/);
const values = { theme: 'custom', unrelated: true };
const preset = { theme: 'monokai', tool: { enabled: true }, defaultTools: ['+codemode'] };
const changes = applyPreset(values, preset);
applyPreset(values, preset, changes);
values.tool.custom = true;
values.defaultTools.push('+grep');
removePreset(values, changes);
assert.deepEqual(values, { theme: 'custom', unrelated: true, tool: { custom: true }, defaultTools: ['+codemode', '+grep'] });
JS
printf 'Native Pi setup, manager removal, presets and progress tests passed.\n'
