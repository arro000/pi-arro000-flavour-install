#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
export HOME="$work/home" PREFIX="$work/termux" PI_CODING_AGENT_DIR="$work/home/.pi/agent"
mkdir -p "$PREFIX/bin" "$PI_CODING_AGENT_DIR"
export PATH="$PREFIX/bin:$PATH"
ln -s "$(command -v node)" "$PREFIX/bin/node"
ln -s /bin/sh "$PREFIX/bin/sh"
for command in termux-info pkg rtk; do
  printf '#!/bin/sh\nexit %s\n' "$(if [[ $command == pkg ]]; then echo 99; else echo 0; fi)" > "$PREFIX/bin/$command"
  chmod +x "$PREFIX/bin/$command"
done
if [[ $(uname -s) == Linux ]]; then
  mkdir "$work/libatomic-bin"
  cat > "$work/libatomic-bin/node" <<'MOCK'
#!/bin/sh
case "$1" in
-e) echo 'node: error while loading shared libraries: libatomic.so.1: cannot open shared object file: No such file or directory' >&2; exit 127 ;;
*/installer.mjs) echo 'installer started' ;;
*) exit 95 ;;
esac
MOCK
  printf '#!/bin/sh\ntouch "$HOME/sudo-called"; exit 96\n' > "$work/libatomic-bin/sudo"
  chmod +x "$work/libatomic-bin/node" "$work/libatomic-bin/sudo"
  if PREFIX= PATH="$work/libatomic-bin:$PATH" bash install.sh > "$work/log" 2>&1; then exit 1; fi
  grep -Fq 'Install libatomic1 (Debian/Ubuntu)' "$work/log"
  ! grep -Fq 'installer started' "$work/log"
  [[ ! -e $HOME/sudo-called ]]
fi
root="$PREFIX/lib/pi-arro000"
cat > "$work/npm-mock.mjs" <<'JS'
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
if (process.argv[1]?.endsWith('/npm-cli.js') || process.argv[1]?.endsWith('/bin/npm')) {
  const [, , install, flag, stage, ...rest] = process.argv;
  assert.equal(install, 'install');
  assert.equal(flag, '--prefix');
  assert(rest.includes('--ignore-scripts'));
  assert(rest.includes('--engine-strict'));
  if (rest.at(-1) === 'tui@0.4.1') process.exit(0);
  const cli = join(stage, 'node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js');
  mkdirSync(dirname(cli), { recursive: true });
  writeFileSync(cli, `const fs = require('node:fs');
    if (process.argv[2] === '--version') console.log('9.8.7');
    else {
      if (process.env.FAIL_EXTENSION) process.exit(92);
      if (process.argv[4] !== '--no-approve') process.exit(91);
      fs.appendFileSync(process.env.HOME + '/packages', process.argv.slice(2, 4).join(' ') + '\\n');
    }`);
  process.exit(0);
}
if (process.argv[1]?.endsWith('/installer.mjs')) {
  globalThis.fetch = () => { throw new Error('Unexpected network request'); };
}
JS
user_bin="$HOME/.pi/agent/bin"
mkdir -p "$user_bin"
cat > "$user_bin/pi" <<'SH'
#!/bin/sh
pi_current_file=$pi_agent_dir/install/current-version
pi_release_bin=/bin/false
exec "$pi_release_bin" "$@"
SH
chmod +x "$user_bin/pi"
cp "$user_bin/pi" "$work/original-pi"
export PATH="$user_bin:$PATH"
mkdir "$work/other-bin"
printf '#!/bin/sh\necho custom-pi\n' > "$work/other-bin/pi"
chmod +x "$work/other-bin/pi"
PATH="$work/other-bin:$PATH" NODE_OPTIONS="--import=$work/npm-mock.mjs" bash install.sh > "$work/log" 2>&1 || { cat "$work/log"; exit 1; }
grep -Fq "pi: PATH currently selects $work/other-bin/pi" "$work/log"
[[ $("$work/other-bin/pi") == custom-pi ]]
[[ $(pi-flavour-manager --version) == $(node -p 'require("./package.json").version') ]]
[[ $(readlink "$user_bin/pi") == "$PREFIX/bin/pi" ]]
cmp "$work/original-pi" "$user_bin/pi.before-flavour"
[[ $(pi --version) == 9.8.7 ]]
if command -v fish >/dev/null; then
  fish --no-config -c 'test (pi --version) = 9.8.7'
fi
[[ $(wc -l < "$HOME/packages") -eq 20 ]]
[[ ! -e $root/node && ! -e $root/fnm && ! -e $root/rtk && ! -e $HOME/.bashrc ]]
[[ ! -e $PI_CODING_AGENT_DIR/open-tui.json ]]
cp "$root/manager/installation.json" "$work/manifest"
printf '%s\n' '{"schema":999,"version":"99.0.0"}' > "$root/manager/installation.json"
if NODE_OPTIONS="--import=$work/npm-mock.mjs" bash install.sh > "$work/log" 2>&1; then exit 1; fi
grep -q 'Refusing to overwrite' "$work/log"
cp "$work/manifest" "$root/manager/installation.json"
node --input-type=module <<'JS' > "$HOME/installed-sources"
import { readFileSync } from 'node:fs';
const packages = JSON.parse(readFileSync('packages.json'));
console.log(JSON.stringify({ packages: [...packages.slice(1), 'npm:my-extra-extension'] }));
JS
cp "$HOME/installed-sources" "$PI_CODING_AGENT_DIR/settings.json"
: > "$HOME/packages"
NODE_OPTIONS="--import=$work/npm-mock.mjs" node --input-type=module <<'JS' > "$work/log" 2>&1 || { cat "$work/log"; exit 1; }
import { readFileSync } from 'node:fs';
import { update } from './manager.mjs';
const version = JSON.parse(readFileSync('package.json')).version;
const sha = 'a'.repeat(40);
globalThis.fetch = async url => {
  if (url.endsWith('/commits/main')) return Response.json({ sha });
  if (url.endsWith(`/${sha}/package.json`)) return Response.json({ version });
  throw new Error(`Unexpected request: ${url}`);
};
await update({ packages: [] }, async () => {});
JS
[[ $(cat "$HOME/packages") == $'update --extensions\ninstall npm:pi-goal-x' ]]
: > "$HOME/packages"
NODE_OPTIONS="--import=$work/npm-mock.mjs" bash install.sh > "$work/log" 2>&1 || { cat "$work/log"; exit 1; }
[[ $(cat "$HOME/packages") == $'update --extensions\ninstall npm:pi-goal-x' ]]
rm "$PI_CODING_AGENT_DIR/settings.json"

node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import { mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { applyPreset, removePreset } from './presets.mjs';
import { newer } from './manager.mjs';
import { migrate } from './migration.mjs';
import { execute, removeInstallation, scratch } from './system.mjs';
import { setupRtk } from './rtk.mjs';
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
assert(newer('0.10.0', '0.2.0'));
assert(!newer('0.2.0', '0.2.0'));
assert.throws(() => newer('banana', '0.2.0'));
const values = { theme: 'custom', unrelated: true };
const preset = { theme: 'monokai', tool: { enabled: true }, defaultTools: ['+codemode'] };
const changes = applyPreset(values, preset);
applyPreset(values, preset, changes);
values.tool.custom = true;
values.defaultTools.push('+grep');
removePreset(values, changes);
assert.deepEqual(values, { theme: 'custom', unrelated: true, tool: { custom: true }, defaultTools: ['+codemode', '+grep'] });
const agent = process.env.PI_CODING_AGENT_DIR;
const home = process.env.HOME;
const old = join(agent, 'flavour-bin');
const path = join(home, '.bashrc');
const line = `case ":$PATH:" in *:'${old}':*) ;; *) export PATH='${old}':"$PATH" ;; esac # pi-arro000-flavour`;
await mkdir(old);
await mkdir(join(home, '.local/bin'), { recursive: true });
await writeFile(path, `# keep me\n${line}\n`);
await writeFile(join(old, 'pi'), 'legacy launcher');
await writeFile(join(agent, 'settings.json'), '{"keep":true}');
await symlink(join(old, 'pi'), join(home, '.local/bin/pi'));
await writeFile(join(old, '.flavour.json'), JSON.stringify({ packages: ['npm:pi-open-tui', 'npm:other'], profiles: [{ path, line }] }));
const tracked = { packages: [] };
assert(await migrate(agent, tracked, ['npm:pi-open-tui'], async () => {}));
assert(!await migrate(agent, tracked, ['npm:pi-open-tui'], async () => {}));
assert.deepEqual(tracked.packages, ['npm:pi-open-tui']);
assert(!existsSync(join(old, 'pi')));
assert(existsSync(join(old, 'pi.legacy')));
assert.equal(await readFile(path, 'utf8'), '# keep me\n');
assert.equal(await readFile(join(agent, 'settings.json'), 'utf8'), '{"keep":true}');
if (['linux', 'darwin'].includes(process.platform) && ['x64', 'arm64'].includes(process.arch)) {
  await scratch(async stage => {
    const arch = process.arch === 'arm64' ? 'aarch64' : 'x86_64';
    const target = process.platform === 'darwin' ? 'apple-darwin' : 'unknown-linux-musl';
    const asset = `rtk-oss-${arch}-${target}.tar.gz`;
    await mkdir(join(stage, 'fixture'));
    await writeFile(join(stage, 'fixture/rtk'), '#!/bin/sh\necho rtk 1.2.3\n');
    execute('tar', ['-czf', join(stage, asset), '-C', join(stage, 'fixture'), 'rtk']);
    const bytes = await readFile(join(stage, asset));
    let checksum = '0'.repeat(64);
    globalThis.fetch = async url => {
      if (url.endsWith('/latest')) return new Response(null, { status: 302, headers: { location: '/tag/v1.2.3' } });
      if (url.endsWith('/checksums.txt')) return new Response(`${checksum}  ${asset}\n`);
      assert(url.endsWith(`/${asset}`));
      return new Response(bytes);
    };
    const run = async (command, args) => execute(command, args, { stdio: 'pipe', encoding: 'utf8' });
    await assert.rejects(() => setupRtk(stage, false, run, () => {}), /checksum mismatch/);
    checksum = createHash('sha256').update(bytes).digest('hex');
    assert(await setupRtk(stage, false, run, () => {}));
    assert(!await setupRtk(stage, false, run, () => {}));
  });
}
await removeInstallation(['pi', 'launchers', 'manager']);
assert(!existsSync(join(process.env.PREFIX, 'bin/pi')));
assert(existsSync(join(process.env.PREFIX, 'bin/rtk')));
assert(existsSync(join(process.env.PREFIX, 'bin/node')));
JS
cmp "$work/original-pi" "$user_bin/pi"
[[ ! -L $user_bin/pi && ! -e $user_bin/pi.before-flavour ]]
printf 'Installer, presets and migration tests passed.\n'

# Desktop/SBX: no privileges, including when a system copy has precedence.
export HOME="$work/desktop" XDG_DATA_HOME="$work/desktop data" PI_CODING_AGENT_DIR="$work/desktop/.pi/agent"
mkdir -p "$HOME/.local/bin" "$PI_CODING_AGENT_DIR/bin" "$work/blocked"
printf '#!/bin/sh\ntouch "$HOME/sudo-called"; exit 97\n' > "$work/blocked/sudo"
chmod +x "$work/blocked/sudo"
export PATH="$work/other-bin:$PI_CODING_AGENT_DIR/bin:$HOME/.local/bin:$work/blocked:$PATH"
export PREFIX=
export NODE_OPTIONS="--import=$work/npm-mock.mjs"
# Upgrade an existing 0.2.x bridge without replacing its recovery copy.
cp "$work/original-pi" "$PI_CODING_AGENT_DIR/bin/pi.before-flavour"
ln -s /usr/local/bin/pi "$PI_CODING_AGENT_DIR/bin/pi"
# Also cover the tracked pre-0.2.x PATH launcher.
mkdir "$PI_CODING_AGENT_DIR/flavour-bin"
ln -s "$PI_CODING_AGENT_DIR/flavour-bin/pi" "$HOME/.local/bin/pi"
printf '#!/bin/sh\nexit 99\n' > "$PI_CODING_AGENT_DIR/flavour-bin/pi"
printf '{"packages":["npm:pi-open-tui"]}\n' > "$PI_CODING_AGENT_DIR/flavour-bin/.flavour.json"
printf '{"theme":"custom"}\n' > "$PI_CODING_AGENT_DIR/settings.json"
bash install.sh > "$work/desktop.log" 2>&1 || { cat "$work/desktop.log"; exit 1; }
[[ ! -e $HOME/sudo-called ]]
[[ $(readlink "$PI_CODING_AGENT_DIR/bin/pi") == "$HOME/.local/bin/pi" ]]
[[ $("$HOME/.local/bin/pi" --version) == 9.8.7 ]]
[[ $("$HOME/.local/bin/pi-flavour-manager" --version) == 0.3.1 ]]
[[ $(cat "$PI_CODING_AGENT_DIR/settings.json") == '{"theme":"custom"}' ]]
[[ -f $PI_CODING_AGENT_DIR/flavour-bin/.flavour.json.migrated ]]
grep -Fq 'pi: PATH currently selects' "$work/desktop.log"
node --input-type=module -e "import { removeInstallation } from './system.mjs'; await removeInstallation(['pi', 'manager', 'launchers']);"
[[ ! -e $XDG_DATA_HOME/pi-arro000 && ! -L $HOME/.local/bin/pi && ! -L $HOME/.local/bin/pi-flavour-manager ]]
cmp "$work/original-pi" "$PI_CODING_AGENT_DIR/bin/pi"
# A conflicting custom launcher is rejected before creating an installation.
cp "$work/other-bin/pi" "$HOME/.local/bin/pi"
if bash install.sh > "$work/desktop.log" 2>&1; then exit 1; fi
grep -Fq "Not replacing existing $HOME/.local/bin/pi" "$work/desktop.log"
[[ ! -e $XDG_DATA_HOME/pi-arro000 && ! -e $HOME/sudo-called ]]
cmp "$work/other-bin/pi" "$HOME/.local/bin/pi"
rm "$HOME/.local/bin/pi"
if FAIL_EXTENSION=1 bash install.sh > "$work/desktop.log" 2>&1; then exit 1; fi
[[ ! -e $XDG_DATA_HOME/pi-arro000 && ! -L $HOME/.local/bin/pi && ! -L $HOME/.local/bin/pi-flavour-manager ]]
[[ $(cat "$PI_CODING_AGENT_DIR/settings.json") == '{"theme":"custom"}' ]]
printf 'Per-user desktop install, legacy migration, failure cleanup and uninstall tests passed.\n'

# fnm may expose Node through a transient directory symlink. Install the real
# runtime and repair the dangling link left by an older installation.
mkdir -p "$XDG_DATA_HOME/pi-arro000" "$work/fnm-bin"
ln -s "$work/gone-fnm-stage" "$XDG_DATA_HOME/pi-arro000/node"
export TEST_REAL_NODE
TEST_REAL_NODE=$(command -v node)
printf '#!/bin/sh\nexit 1\n' > "$work/fnm-bin/node"
cat > "$work/fnm-bin/fnm" <<'SH'
#!/bin/sh
set -eu
case "$1" in
  install)
    mkdir -p "$FNM_DIR/installed/bin"
    ln -s "$TEST_REAL_NODE" "$FNM_DIR/installed/bin/node"
    ln -s installed "$FNM_DIR/current"
    ;;
  exec) printf '%s\n' "$FNM_DIR/current/bin/node" ;;
  *) exit 93 ;;
esac
SH
chmod +x "$work/fnm-bin/"{node,fnm}
if [[ ! -x /usr/local/lib/pi-arro000/node/bin/node ]]; then
  PATH="$work/fnm-bin:$PATH" bash install.sh </dev/null > "$work/repair.log" 2>&1 || { cat "$work/repair.log"; exit 1; }
  grep -Fq 'Installing a per-user Node.js runtime via fnm.' "$work/repair.log"
else
  # Don't pick up a host runtime on machines that previously installed system-wide.
  FNM_DIR="$work/node-stage/runtime" "$work/fnm-bin/fnm" install
  PI_FLAVOUR_NODE_SOURCE="$work/node-stage/runtime/current" node installer.mjs "$work/node-stage" > "$work/repair.log" 2>&1 || { cat "$work/repair.log"; exit 1; }
  rm -rf -- "$work/node-stage"
fi
[[ ! -L $XDG_DATA_HOME/pi-arro000/node ]]
[[ ! -e $work/gone-fnm-stage ]]
# A fresh environment has no Node command on PATH, but Pi still works.
mkdir "$work/minimal-bin"
ln -s "$(command -v dirname)" "$work/minimal-bin/dirname"
[[ $(PATH="$work/minimal-bin" "$HOME/.local/bin/pi" --version) == 9.8.7 ]]
printf 'Dangling Node runtime recovery test passed.\n'
