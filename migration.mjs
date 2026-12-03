import { existsSync } from 'node:fs';
import { readFile, readlink, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { json } from './presets.mjs';
import { execute, windows } from './system.mjs';

export async function migrate(agent, tracked, known, save) {
  const old = join(agent, 'flavour-bin');
  const file = join(old, '.flavour.json');
  const legacy = await json(file);
  if (!legacy) return false;
  const commands = ['pi', 'pi-flavour-uninstall'];
  for (const source of legacy.packages ?? []) {
    if (known.includes(source) && !tracked.packages.includes(source)) tracked.packages.push(source);
  }
  await save();
  if (windows && legacy.windowsPath) {
    execute(join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-Command', `$dir=$env:PI_OLD_BIN; $path=[Environment]::GetEnvironmentVariable('Path','User');
        $parts=@($path -split ';' | Where-Object { $_ -and $_ -ne $dir });
        [Environment]::SetEnvironmentVariable('Path',($parts -join ';'),'User')`], { env: { ...process.env, PI_OLD_BIN: old } });
  }
  const home = homedir();
  const profiles = ['.bashrc', '.bash_profile', '.bash_login', '.profile', '.zshrc'].map(name => join(home, name));
  if (process.env.ZDOTDIR) profiles.push(join(process.env.ZDOTDIR, '.zshrc'));
  const quoted = "'" + old.replaceAll("'", "'\"'\"'") + "'";
  const line = `case ":$PATH:" in *:${quoted}:*) ;; *) export PATH=${quoted}:"$PATH" ;; esac # pi-arro000-flavour`;
  for (const { path, line: recorded } of legacy.profiles ?? []) {
    if (!profiles.includes(path) || recorded !== line) continue;
    const before = await readFile(path, 'utf8').catch(error => { if (error.code !== 'ENOENT') throw error; });
    if (before === undefined) continue;
    const after = before.split('\n').filter(value => value !== line).join('\n');
    if (after !== before) await writeFile(path, after);
  }
  if (!windows) for (const name of commands) {
    const path = join(home, '.local', 'bin', name);
    if (await readlink(path).catch(error => { if (!['ENOENT', 'EINVAL'].includes(error.code)) throw error; }) === join(old, name)) await rm(path);
  }
  // Keep the old binaries and manifest for manual recovery; disable only their launchers.
  for (const name of commands) {
    const path = join(old, windows ? `${name}.cmd` : name);
    if (existsSync(path) && !existsSync(`${path}.legacy`)) await rename(path, `${path}.legacy`);
  }
  await rename(file, `${file}.migrated`);
  return true;
}
