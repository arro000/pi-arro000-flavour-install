import { spawn } from 'node:child_process';
import { accessSync, constants, statSync } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, dirname, isAbsolute, join, relative, sep } from 'node:path';
import { createInterface } from 'node:readline';

const windows = process.platform === 'win32';
export const agent = join(homedir(), '.pi', 'agent');
const pathDirs = () => (process.env.PATH || '').split(delimiter).filter(isAbsolute);
const canonical = path => realpath(path).catch(error => {
  if (error.code !== 'ENOENT') throw error;
  return path;
});

export function onPath(name) {
  for (const dir of pathDirs()) {
    for (const suffix of windows ? ['.exe', '.cmd'] : ['']) {
      const path = join(dir, name + suffix);
      try {
        if (!statSync(path).isFile()) continue;
        accessSync(path, constants.X_OK);
        return path;
      } catch { /* Continue the PATH search. */ }
    }
  }
}

export async function nativePi(configDir) {
  const path = onPath('pi');
  if (!path) return;
  const home = homedir();
  const data = process.env.XDG_DATA_HOME || '';
  const legacy = windows ? [join(process.env.LOCALAPPDATA || join(home, 'AppData', 'Local'), 'PiArro000', 'bin'),
    join(process.env.ProgramFiles || 'C:\\Program Files', 'PiArro000', 'bin')] : [
    join(home, '.local', 'share', 'pi-arro000'), '/usr/local/lib/pi-arro000',
    join(agent, 'flavour-bin'), join(configDir, 'flavour-bin')];
  if (!windows && isAbsolute(data)) legacy.push(join(data, 'pi-arro000'));
  if (!windows && process.env.PREFIX) legacy.push(join(process.env.PREFIX, 'lib', 'pi-arro000'));
  const actual = await realpath(path);
  for (const dir of legacy) {
    const base = await canonical(dir);
    if ([path, actual].some(candidate => {
      const rel = relative(base, candidate);
      return rel && !isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`);
    })) throw new Error(`PATH selects an old Pi Flavour launcher (${path}). See “Switch from an older Pi Flavour” in the README before continuing.`);
  }
  return path;
}

export async function checkRootOwner(path) {
  if (process.geteuid?.() !== 0) return;
  const info = await stat(path).catch(error => {
    if (error.code !== 'ENOENT' || path === dirname(path)) throw error;
  });
  if (!info) return checkRootOwner(dirname(path));
  if (info.uid !== 0) throw new Error(`Refusing to use ${path} as root: it belongs to another user. Use a root login shell without inheriting their environment.`);
}

export async function checkNpmTarget(npm, log) {
  const output = await run(npm, ['prefix', '-g'], { log, capture: true });
  const prefix = output.replace(/\r?\n$/, '');
  if (!isAbsolute(prefix) || /[\r\n]/.test(prefix)) throw new Error('npm prefix -g did not return an absolute path.');
  const bin = windows ? prefix : join(prefix, 'bin');
  const actual = await canonical(bin);
  for (const dir of pathDirs()) {
    if (relative(bin, dir) === '' || relative(actual, await canonical(dir).catch(() => dir)) === '') {
      await checkRootOwner(prefix);
      await checkRootOwner(bin);
      return;
    }
  }
  throw new Error(`npm's global command directory (${bin}) is not on PATH. Add it and rerun setup; Pi was not installed.`);
}

export function run(command, args, { log, capture } = {}) {
  const options = { stdio: ['ignore', capture || log ? 'pipe' : 'inherit', log ? 'pipe' : 'inherit'] };
  if (windows && /\.cmd$/i.test(command)) {
    // cmd expands the path once as a quoted value; never interpolate arbitrary arguments.
    if (args.some(arg => !/^[\w@./:-]+$/.test(arg))) throw new Error('Unsupported argument for a Windows command shim');
    options.env = { ...process.env, PI_FLAVOUR_COMMAND: command };
    options.windowsVerbatimArguments = true;
    args = ['/d', '/v:off', '/s', '/c', `""%PI_FLAVOUR_COMMAND%" ${args.join(' ')}"`];
    command = join(process.env.SystemRoot, 'System32', 'cmd.exe');
  }
  return new Promise((ok, fail) => {
    const child = spawn(command, args, options);
    let output = '';
    if (capture) child.stdout.setEncoding('utf8').on('data', chunk => { output += chunk; });
    if (log) for (const stream of [capture ? null : child.stdout, child.stderr]) {
      if (stream) createInterface({ input: stream }).on('line', log);
    }
    child.once('error', fail);
    child.once('close', (code, signal) => code === 0 ? ok(output) : fail(new Error(`${command} exited with ${signal || code}`)));
  });
}
