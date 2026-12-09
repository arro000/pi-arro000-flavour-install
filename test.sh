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
-e)
  if [ ! -f "$HOME/libatomic-installed" ]; then
    echo 'node: error while loading shared libraries: libatomic.so.1: cannot open shared object file: No such file or directory' >&2
    exit 127
  fi ;;
*/installer.mjs) echo 'installer started' ;;
*) exit 95 ;;
esac
MOCK
  cat > "$work/libatomic-bin/sudo" <<'MOCK'
#!/bin/sh
printf '%s\n' "$*" >> "$HOME/sudo-actions"
[ "${FAIL_SUDO:-}" != 1 ] || exit 1
case "$*" in
'apt-get update') ;;
'apt-get install -y libatomic1') touch "$HOME/libatomic-installed" ;;
*) exit 96 ;;
esac
MOCK
  ln -s sudo "$work/libatomic-bin/apt-get"
  chmod +x "$work/libatomic-bin/node" "$work/libatomic-bin/sudo"
  if FAIL_SUDO=1 PREFIX= PATH="$work/libatomic-bin:$PATH" bash install.sh > "$work/log" 2>&1; then exit 1; fi
  grep -Fq 'Install libatomic1 (Debian/Ubuntu)' "$work/log"
  ! grep -Fq 'installer started' "$work/log"
  : > "$HOME/sudo-actions"
  PREFIX= PATH="$work/libatomic-bin:$PATH" bash install.sh > "$work/log" 2>&1
  grep -Fxq 'installer started' "$work/log"
  [[ $(cat "$HOME/sudo-actions") == $'apt-get update\napt-get install -y libatomic1' ]]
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
grep -Fq "Pi on PATH is $work/other-bin/pi. Left it untouched" "$work/log"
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
import { execute, removeSystem, scratch } from './system.mjs';
import { setupRtk } from './rtk.mjs';
import { progress } from './progress.mjs';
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
const step = progress('Test', 2, output);
await step('First', async () => {}, true);
await assert.rejects(() => step('Second', async log => { log('child output'); throw new Error('test failure'); }, true), /test failure/);
assert.match(output.text, /Test \[0\/2\] — First/);
assert.match(output.text, /Test \[1\/2\] — Second/);
assert(output.text.endsWith('\x1b[?1049lchild output\n'));
assert(!output.text.includes('Done'));
output.text = '';
output.columns = 20;
await progress('Small terminal', 1, output)('Apply', async () => {}, true);
assert(!output.text.includes('\x1b'));
assert.match(output.text, /Small terminal \[1\/1\] — Done/);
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
await removeSystem(['pi', 'launchers', 'manager']);
assert(!existsSync(join(process.env.PREFIX, 'bin/pi')));
assert(existsSync(join(process.env.PREFIX, 'bin/rtk')));
assert(existsSync(join(process.env.PREFIX, 'bin/node')));
JS
cmp "$work/original-pi" "$user_bin/pi"
[[ ! -L $user_bin/pi && ! -e $user_bin/pi.before-flavour ]]
printf 'Installer, presets and migration tests passed.\n'
