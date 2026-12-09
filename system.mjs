import { spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync } from 'node:fs';
import { link, lstat, mkdir, mkdtemp, readFile, readlink, realpath, rename, rm, rmdir, symlink, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';

export const windows = process.platform === 'win32';
export const termux = !windows && !!process.env.PREFIX && ['pkg', 'termux-info'].every(name =>
  existsSync(join(process.env.PREFIX, 'bin', name)));
const dataHome = process.env.XDG_DATA_HOME;
export const previousRoot = windows ? join(process.env.ProgramFiles || 'C:\\Program Files', 'PiArro000') : '/usr/local/lib/pi-arro000';
export const root = windows ? join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'PiArro000') : termux
  ? join(process.env.PREFIX, 'lib', 'pi-arro000') : join(dataHome?.startsWith('/') ? dataHome : join(homedir(), '.local', 'share'), 'pi-arro000');
export const bin = windows ? join(root, 'bin') : termux ? join(process.env.PREFIX, 'bin') : join(homedir(), '.local', 'bin');
export const previousNodeDir = windows ? join(previousRoot, 'node') : join(previousRoot, 'node', 'bin');
export const nodeDir = windows ? join(root, 'node') : join(root, 'node', 'bin');
export const exe = name => windows ? `${name}.exe` : name;
export const rtkDir = join(root, 'rtk');
export const fnmDir = join(root, 'fnm');
export const installedPi = join(root, 'pi', 'node_modules', '@earendil-works', 'pi-coding-agent', 'dist', 'bundle', 'cli.js');
const powershell = windows && join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const quote = value => "'" + value.replaceAll("'", "'\"'\"'") + "'";
const ps = value => "'" + value.replaceAll("'", "''") + "'";
const compatible = "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||a===22&&b>=19?0:1)";

export function execute(command, args, { log, ...options } = {}) {
  const result = spawnSync(command, args, { stdio: log ? 'pipe' : 'inherit', ...options });
  if (log) for (const stream of [result.stdout, result.stderr]) {
    if (stream?.length) log(stream.toString().trimEnd());
  }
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
function localShell(script, args, log) {
  execute(shell, ['-eu', '-c', script, 'pi-flavour-manager', ...args], { log });
}

function runPowerShell(script, log) {
  execute(powershell, ['-NoProfile', '-NonInteractive', '-Command', `$ErrorActionPreference='Stop'; ${script}`], { log });
}

export async function scratch(action) {
  const stage = await mkdtemp(join(tmpdir(), 'pi-flavour-'));
  try { return await action(stage); }
  finally { await rm(stage, { recursive: true, force: true }); }
}

export async function publish(source, name, log) {
  const target = join(root, name);
  if (name === 'node') source = await realpath(source);
  if (windows) {
    const next = join(root, `.new-${name}`), old = join(root, `.old-${name}`);
    runPowerShell(`$target=${ps(target)}; $next=${ps(next)}; $old=${ps(old)};
      New-Item -ItemType Directory -Force -Path ${ps(root)} | Out-Null;
      if ((Test-Path -LiteralPath $old) -or (Test-Path -LiteralPath $next)) { throw 'Previous publication needs recovery' };
      try {
        Copy-Item -LiteralPath ${ps(source)} -Destination $next -Recurse;
        if (Test-Path -LiteralPath $target) { Move-Item -LiteralPath $target -Destination $old };
        try { Move-Item -LiteralPath $next -Destination $target }
        catch { if (Test-Path -LiteralPath $old) { Move-Item -LiteralPath $old -Destination $target }; throw };
        if (Test-Path -LiteralPath $old) { Remove-Item -LiteralPath $old -Recurse -Force }
      } finally { if (Test-Path -LiteralPath $next) { Remove-Item -LiteralPath $next -Recurse -Force } }`, log);
    return;
  }
  localShell(`umask 022; mkdir -p "$1"; next=$(mktemp -d "$1/.new.XXXXXXXX");
    trap 'rm -rf -- "$next"' EXIT;
    cp -R -- "$2" "$next/files"; chmod -R a+rX,go-w,u-s,g-s "$next/files";
    if [ "$4" = node ]; then "$next/files/bin/node" -e "$5"; fi;
    if [ -L "$3" ] && { [ "$4" != node ] || [ -e "$3" ]; }; then
      echo "Not replacing symlink: $3" >&2; exit 1;
    fi;
    if [ -e "$3" ] || [ -L "$3" ]; then mv -- "$3" "$next/previous"; fi;
    if ! mv -- "$next/files" "$3"; then
      if [ -e "$next/previous" ] || [ -L "$next/previous" ]; then mv -- "$next/previous" "$3" || trap - EXIT; fi; exit 1;
    fi`, [root, source, target, name, compatible], log);
}

function userPath(paths, remove = false, log) {
  if (!paths.length) return;
  runPowerShell(`$dirs=@(${paths.map(ps).join(',')});
    $before=[Environment]::GetEnvironmentVariable('Path','User');
    $parts=@($before -split ';' | Where-Object { $_ -and $_ -notin $dirs });
    $after=(${remove ? '$parts' : '$dirs + $parts'}) -join ';';
    if ($after -ne $before) { [Environment]::SetEnvironmentVariable('Path',$after,'User') }`, log);
}

const commands = ['pi', 'pi-flavour-manager'];
const commandLinks = () => Object.fromEntries(commands.map(name => [name, join(root, 'launchers', name)]));

export async function checkLaunchers(agent) {
  if (!windows) for (const [name, target] of Object.entries(commandLinks())) {
    const path = join(bin, name);
    if (!await infoAt(path)) continue;
    const link = await linkTarget(path);
    if (link === target) continue;
    if (name === 'pi' && agent && link === join(agent, 'flavour-bin', 'pi') &&
        existsSync(join(agent, 'flavour-bin', '.flavour.json'))) continue;
    throw new Error(`Not replacing existing ${path}`);
  }
}

const userPi = join(homedir(), '.pi', 'agent', 'bin', 'pi');
const infoAt = path => lstat(path).catch(error => { if (error.code !== 'ENOENT') throw error; });
const originalPi = `${userPi}.before-flavour`;
const sharedPi = join(bin, 'pi');
const linkTarget = path => readlink(path).catch(error => {
  if (!['ENOENT', 'EINVAL'].includes(error.code)) throw error;
});

export async function reconcileUserPi(log = console.log) {
  if (windows) return;
  try {
    if (!termux && await linkTarget(userPi) === '/usr/local/bin/pi' && (await infoAt(originalPi))?.isFile()) {
      await replaceLink(sharedPi, userPi);
    }
    const info = await infoAt(userPi);
    if (info?.isFile() && info.uid === process.getuid() && info.size < 8192) {
      const script = await readFile(userPi, 'utf8');
      if (script.includes('pi_current_file=$pi_agent_dir/install/current-version\n') &&
          script.includes('exec "$pi_release_bin" "$@"\n')) {
        const stage = await mkdtemp(join(dirname(userPi), '.flavour-'));
        try {
          await symlink(sharedPi, join(stage, 'pi'));
          await link(userPi, originalPi);
          await rename(join(stage, 'pi'), userPi);
          log(`Redirected ${userPi} to ${sharedPi}; original kept at ${originalPi}.`);
        } finally { await rm(stage, { recursive: true, force: true }); }
      }
    }
  } catch (error) {
    log(`Could not redirect ${userPi}: ${error.message}`);
  }
}

async function replaceLink(target, path) {
  const stage = await mkdtemp(join(dirname(path), '.flavour-'));
  try {
    await symlink(target, join(stage, 'link'));
    await rename(join(stage, 'link'), path);
  } finally { await rm(stage, { recursive: true, force: true }); }
}

export async function reportLaunchers() {
  for (const name of commands) {
    const launcher = join(bin, windows ? `${name}.cmd` : name);
    const first = windows ? spawnSync(join(process.env.SystemRoot, 'System32', 'where.exe'), [name],
      { encoding: 'utf8' }).stdout?.trim().split(/\r?\n/)[0] : onPath(name);
    if (first === launcher || (!windows && first && await linkTarget(first) === launcher)) continue;
    console.warn(`${name}: ${first ? `PATH currently selects ${first}` : 'not found on the current PATH'}. Run ${launcher} directly${windows ? ' or check precedence in a new shell' : ` or put ${bin} first on PATH`}.`);
  }
}

export async function installLaunchers(agent, log) {
  await checkLaunchers(agent);
  const links = commandLinks();
  await scratch(async stage => {
    for (const [name, script] of [['pi', installedPi], ['pi-flavour-manager', join(root, 'manager', 'manager.mjs')]]) {
      const fallback = join(nodeDir, exe('node'));
      const body = windows ? `@echo off\r\nsetlocal\r\nset "PI_MANAGED_INSTALL_ROOT="\r\nset "NoDefaultCurrentDirectoryInExePath=1"\r\nset "runtime=node.exe"\r\nif exist "%~dp0..\\node\\node.exe" (\r\n  set "runtime=%~dp0..\\node\\node.exe"\r\n  set "PATH=%~dp0..\\node;%PATH%"\r\n)\r\nset "PATH=%~dp0;${rtkDir};${fnmDir};%PATH%"\r\n"%runtime%" "${script}" %*\r\n`
        : `#!${shell}\nnode=${quote(fallback)}\nif [ ! -x "$node" ]; then node=$(command -v node || true); fi\nif ! "$node" -e ${quote(compatible)} 2>/dev/null; then echo 'Node.js >=22.19.0 is required.' >&2; exit 1; fi\n`
          + `unset PI_MANAGED_INSTALL_ROOT\nexport PATH="$(dirname -- "$node")":${quote(bin)}:${quote(rtkDir)}:${quote(fnmDir)}:"$PATH"\nexec "$node" ${quote(script)} "$@"\n`;
      await writeFile(join(stage, windows ? `${name}.cmd` : name), body, { mode: 0o755 });
    }
    if (!windows) for (const name of commands) {
      execute(join(stage, name), ['--version'], { stdio: 'pipe', log });
    }
    await publish(stage, windows ? 'bin' : 'launchers', log);
  });
  if (windows) userPath([bin], false, log);
  else {
    await mkdir(bin, { recursive: true });
    for (const [name, target] of Object.entries(links)) {
      const path = join(bin, name);
      if (!await infoAt(path)) await symlink(target, path);
      else if (agent && name === 'pi' && await linkTarget(path) === join(agent, 'flavour-bin', name) &&
          existsSync(join(agent, 'flavour-bin', '.flavour.json'))) await replaceLink(target, path);
    }
  }
  await reconcileUserPi(log);
}

export async function removeInstallation(names, log) {
  if (windows) {
    if (names.includes('bin')) userPath([bin], true, log);
    // Windows locks the Node executable until the menu process exits.
    const deferred = names.includes('node') && dirname(process.execPath).toLowerCase() === nodeDir.toLowerCase();
    const immediate = names.filter(name => !deferred || name !== 'node');
    const emptyRoot = `$root=${ps(root)}; if ((Test-Path -LiteralPath $root) -and
      !(Get-ChildItem -LiteralPath $root -Force | Select-Object -First 1)) { Remove-Item -LiteralPath $root }`;
    const cleanup = `$ErrorActionPreference='Stop'; Wait-Process -Id ${process.pid} -ErrorAction SilentlyContinue;
      try { Remove-Item -LiteralPath ${ps(nodeDir)} -Recurse -Force; ${emptyRoot} }
      catch { $_ | Out-File -LiteralPath ${ps(join(root, 'cleanup-error.txt'))} }`;
    const encoded = Buffer.from(cleanup, 'utf16le').toString('base64');
    runPowerShell(`foreach ($path in @(${immediate.map(name => ps(join(root, name))).join(',')})) {
      if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Recurse -Force }
    }; ${deferred ? `Start-Process -FilePath ${ps(powershell)} -WindowStyle Hidden -ArgumentList '-NoProfile','-NonInteractive','-EncodedCommand','${encoded}'` : emptyRoot}`, log);
  } else {
    if (names.includes('launchers') && await linkTarget(userPi) === sharedPi && existsSync(originalPi)) {
      await rename(originalPi, userPi);
    }
    for (const [name, target] of Object.entries(commandLinks())) {
      if (!names.includes(target.slice(root.length + 1).split('/')[0])) continue;
      localShell('if [ -L "$1" ] && [ "$(readlink "$1")" = "$2" ]; then rm -- "$1"; fi', [join(bin, name), target], log);
    }
    if (termux) for (const [command, dir] of [['rtk', rtkDir], ['fnm', fnmDir], ...['node', 'npm', 'npx'].map(name => [name, nodeDir])]) {
      const path = join(bin, command);
      if (names.includes(dir === nodeDir ? 'node' : command) && await linkTarget(path) === join(dir, command)) await rm(path);
    }
    localShell('rm -rf -- "$@"', names.map(name => join(root, name)), log);
    await rmdir(root).catch(error => { if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(error.code)) throw error; });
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
