import { spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync } from 'node:fs';
import { link, lstat, mkdtemp, readFile, readlink, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';

export const windows = process.platform === 'win32';
export const termux = !windows && !!process.env.PREFIX && ['pkg', 'termux-info'].every(name =>
  existsSync(join(process.env.PREFIX, 'bin', name)));
export const root = windows ? join(process.env.ProgramFiles, 'PiArro000') : termux
  ? join(process.env.PREFIX, 'lib', 'pi-arro000') : '/usr/local/lib/pi-arro000';
export const bin = windows ? join(root, 'bin') : termux ? join(process.env.PREFIX, 'bin') : '/usr/local/bin';
export const nodeDir = windows ? join(root, 'node') : join(root, 'node', 'bin');
export const exe = name => windows ? `${name}.exe` : name;
export const rtkDir = join(root, 'rtk');
export const fnmDir = join(root, 'fnm');
export const installedPi = join(root, 'pi', 'node_modules', '@earendil-works', 'pi-coding-agent', 'dist', 'bundle', 'cli.js');
const powershell = windows && join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const quote = value => "'" + value.replaceAll("'", "'\"'\"'") + "'";
const ps = value => "'" + value.replaceAll("'", "''") + "'";
const compatible = "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||a===22&&b>=19?0:1)";

export function execute(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} exited with ${result.status ?? result.signal}`);
  return result.stdout;
}

export function onPath(name, exclude) {
  return (process.env.PATH || '').split(delimiter).filter(Boolean).map(dir => resolve(dir, name))
    .find(path => {
      if (path === exclude) return false;
      try { accessSync(path, constants.X_OK); return true; } catch { return false; }
    });
}

const shell = termux ? join(process.env.PREFIX, 'bin', 'sh') : '/bin/sh';
function privileged(script, args) {
  if (termux) execute(shell, ['-eu', '-c', script, 'pi-flavour-manager', ...args]);
  else execute('/usr/bin/sudo', ['--', '/usr/bin/env', 'PATH=/usr/bin:/bin:/usr/sbin:/sbin', shell,
    '-eu', '-c', `
      for path in /usr/local /usr/local/lib /usr/local/lib/pi-arro000 /usr/local/bin; do
        if [ -L "$path" ] || { [ -e "$path" ] && { [ ! -d "$path" ] ||
            [ -n "$(find "$path" -prune \\( ! -user root -o -perm -020 -o -perm -002 \\) -print)" ]; }; }; then
          echo "Refusing to modify untrusted system directory: $path" >&2; exit 1
        fi
      done
      ${script}`, 'pi-flavour-manager', ...args]);
}

function elevated(script) {
  const encoded = Buffer.from(`$ErrorActionPreference='Stop'; ${script}`, 'utf16le').toString('base64');
  execute(powershell, ['-NoProfile', '-NonInteractive', '-Command',
    `$ErrorActionPreference='Stop'; $p=Start-Process -FilePath ${ps(powershell)} -Verb RunAs -Wait -PassThru ` +
    `-ArgumentList '-NoProfile','-NonInteractive','-EncodedCommand','${encoded}'; exit $p.ExitCode`]);
}

export async function scratch(action) {
  const stage = await mkdtemp(join(tmpdir(), 'pi-flavour-'));
  try { return await action(stage); }
  finally { await rm(stage, { recursive: true, force: true }); }
}

export async function publish(source, name) {
  const target = join(root, name);
  if (windows) {
    const next = join(root, `.new-${name}`), old = join(root, `.old-${name}`);
    elevated(`$target=${ps(target)}; $next=${ps(next)}; $old=${ps(old)};
      New-Item -ItemType Directory -Force -Path ${ps(root)} | Out-Null;
      if ((Test-Path -LiteralPath $old) -or (Test-Path -LiteralPath $next)) { throw 'Previous publication needs recovery' };
      try {
        Copy-Item -LiteralPath ${ps(source)} -Destination $next -Recurse;
        if (Test-Path -LiteralPath $target) { Move-Item -LiteralPath $target -Destination $old };
        try { Move-Item -LiteralPath $next -Destination $target }
        catch { if (Test-Path -LiteralPath $old) { Move-Item -LiteralPath $old -Destination $target }; throw };
        if (Test-Path -LiteralPath $old) { Remove-Item -LiteralPath $old -Recurse -Force }
      } finally { if (Test-Path -LiteralPath $next) { Remove-Item -LiteralPath $next -Recurse -Force } }`);
    return;
  }
  privileged(`umask 022; mkdir -p "$1"; next=$(mktemp -d "$1/.new.XXXXXXXX");
    trap 'rm -rf -- "$next"' EXIT;
    cp -R -- "$2" "$next/files"; chmod -R a+rX,go-w,u-s,g-s "$next/files";
    if [ -e "$3" ]; then mv -- "$3" "$next/previous"; fi;
    if ! mv -- "$next/files" "$3"; then
      if [ -e "$next/previous" ]; then mv -- "$next/previous" "$3" || trap - EXIT; fi; exit 1;
    fi`, [root, source, target]);
}

function machinePath(paths, remove = false) {
  if (!paths.length) return;
  elevated(`$dirs=@(${paths.map(ps).join(',')});
    $before=[Environment]::GetEnvironmentVariable('Path','Machine');
    $parts=@($before -split ';' | Where-Object { $_ -and $_ -notin $dirs });
    $after=(${remove ? '$parts' : '$parts + $dirs'}) -join ';';
    if ($after -ne $before) { [Environment]::SetEnvironmentVariable('Path',$after,'Machine') }`);
}

const commandLinks = () => Object.fromEntries([
  ['pi', join(root, 'launchers', 'pi')], ['pi-flavour-manager', join(root, 'launchers', 'pi-flavour-manager')],
  ['rtk', join(rtkDir, exe('rtk'))], ['fnm', join(fnmDir, exe('fnm'))],
  ...['node', 'npm', 'npx'].map(name => [name, join(nodeDir, name)])
]);

export async function checkLaunchers() {
  const links = commandLinks();
  if (!windows) for (const name of ['pi', 'pi-flavour-manager']) {
    const path = join(bin, name);
    if (await lstat(path).catch(error => { if (error.code !== 'ENOENT') throw error; }) &&
      await readlink(path).catch(() => undefined) !== links[name]) throw new Error(`Not replacing existing ${path}`);
  }
}

const userPi = join(homedir(), '.pi', 'agent', 'bin', 'pi');
const originalPi = `${userPi}.before-flavour`;
const sharedPi = join(bin, 'pi');
const linkTarget = path => readlink(path).catch(error => {
  if (!['ENOENT', 'EINVAL'].includes(error.code)) throw error;
});

export async function reconcileUserPi() {
  if (windows) return;
  try {
    const info = await lstat(userPi).catch(error => { if (error.code !== 'ENOENT') throw error; });
    if (info?.isFile() && info.uid === process.getuid() && info.size < 8192) {
      const script = await readFile(userPi, 'utf8');
      if (script.includes('pi_current_file=$pi_agent_dir/install/current-version\n') &&
          script.includes('exec "$pi_release_bin" "$@"\n')) {
        const stage = await mkdtemp(join(dirname(userPi), '.flavour-'));
        try {
          await symlink(sharedPi, join(stage, 'pi'));
          await link(userPi, originalPi);
          await rename(join(stage, 'pi'), userPi);
          console.log(`Redirected ${userPi} to ${sharedPi}; original kept at ${originalPi}.`);
        } finally { await rm(stage, { recursive: true, force: true }); }
      }
    }
  } catch (error) {
    console.warn(`Could not redirect ${userPi}: ${error.message}`);
  }
  const first = onPath('pi');
  if (first && first !== sharedPi && await linkTarget(first) !== sharedPi) {
    console.warn(`Pi on PATH is ${first}. Left it untouched; run ${sharedPi} or put ${bin} ahead of it in your shell PATH.`);
  }
}

export async function installLaunchers() {
  await checkLaunchers();
  const links = commandLinks();
  await scratch(async stage => {
    for (const [name, script] of [['pi', installedPi], ['pi-flavour-manager', join(root, 'manager', 'manager.mjs')]]) {
      const fallback = join(nodeDir, exe('node'));
      const body = windows ? `@echo off\r\nsetlocal\r\nset "PI_MANAGED_INSTALL_ROOT="\r\nset "NoDefaultCurrentDirectoryInExePath=1"\r\nset "runtime=node.exe"\r\nnode.exe -e "${compatible.replaceAll('"', '\\"')}" >nul 2>nul\r\nif errorlevel 1 (\r\n  set "runtime=%~dp0..\\node\\node.exe"\r\n  set "PATH=%~dp0..\\node;%PATH%"\r\n)\r\nset "PATH=${rtkDir};${fnmDir};%PATH%"\r\n"%runtime%" "${script}" %*\r\n`
        : `#!${shell}\nnode=$(command -v node || true)\nif ! "$node" -e ${quote(compatible)} 2>/dev/null; then node=${quote(fallback)}; fi\n`
          + `unset PI_MANAGED_INSTALL_ROOT\nexport PATH="$(dirname -- "$node")":${quote(bin)}:"$PATH"\nif [ ! -x "$node" ]; then echo 'Node.js >=22.19.0 is required.' >&2; exit 1; fi\nexec "$node" ${quote(script)} "$@"\n`;
      await writeFile(join(stage, windows ? `${name}.cmd` : name), body, { mode: 0o755 });
    }
    await publish(stage, windows ? 'bin' : 'launchers');
  });
  if (windows) machinePath([bin, ...[rtkDir, fnmDir, nodeDir].filter(path => existsSync(path))]);
  else for (const [name, target] of Object.entries(links)) {
    if (!existsSync(target)) continue;
    privileged('mkdir -p "$3"; if [ ! -e "$2" ] && [ ! -L "$2" ]; then ln -s -- "$1" "$2"; fi', [target, join(bin, name), bin]);
  }
  await reconcileUserPi();
}

export async function removeSystem(names) {
  if (windows) {
    machinePath(names.map(name => name === 'node' ? nodeDir : join(root, name))
      .filter(path => [bin, rtkDir, fnmDir, nodeDir].includes(path)), true);
    // Windows locks the Node executable until the menu process exits.
    const deferred = names.includes('node') && dirname(process.execPath).toLowerCase() === nodeDir.toLowerCase();
    const immediate = names.filter(name => !deferred || name !== 'node');
    const cleanup = `$ErrorActionPreference='Stop'; Wait-Process -Id ${process.pid} -ErrorAction SilentlyContinue;
      try { Remove-Item -LiteralPath ${ps(nodeDir)} -Recurse -Force }
      catch { $_ | Out-File -LiteralPath ${ps(join(root, 'cleanup-error.txt'))} }`;
    const encoded = Buffer.from(cleanup, 'utf16le').toString('base64');
    elevated(`foreach ($path in @(${immediate.map(name => ps(join(root, name))).join(',')})) {
      if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Recurse -Force }
    }; ${deferred ? `Start-Process -FilePath ${ps(powershell)} -WindowStyle Hidden -ArgumentList '-NoProfile','-NonInteractive','-EncodedCommand','${encoded}'` : ''}`);
  } else {
    if (names.includes('launchers') && await linkTarget(userPi) === sharedPi && existsSync(originalPi)) {
      await rename(originalPi, userPi);
    }
    for (const [name, target] of Object.entries(commandLinks())) {
      if (!names.includes(target.slice(root.length + 1).split('/')[0])) continue;
      privileged('if [ -L "$1" ] && [ "$(readlink "$1")" = "$2" ]; then rm -- "$1"; fi', [join(bin, name), target]);
    }
    privileged('rm -rf -- "$@"', names.map(name => join(root, name)));
  }
}

export function npmCli() {
  const basedir = dirname(process.execPath);
  const options = [join(basedir, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    join(basedir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js')];
  if (!windows) options.push(onPath('npm'));
  else {
    const launcher = onPath('npm.cmd');
    if (launcher) options.push(join(dirname(launcher), 'node_modules', 'npm', 'bin', 'npm-cli.js'));
  }
  const cli = options.find(path => path && existsSync(path));
  if (!cli) throw new Error('npm is required alongside compatible Node.js. Install npm and retry.');
  return cli;
}
