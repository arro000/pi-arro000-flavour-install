import { existsSync } from 'node:fs';
import { copyFile, readFile, realpath, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { stripVTControlCharacters } from 'node:util';
import { loadTui, withProgress } from './progress.mjs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { migrate } from './migration.mjs';
import { applyPreset, json, removePreset, saveJson } from './presets.mjs';
import { setupRtk } from './rtk.mjs';
import { bin, checkLaunchers, exe, execute, fnmDir, installedPi, installLaunchers, npmCli, onPath, previousNodeDir, previousRoot, publish, removeInstallation, reportLaunchers, root,
  rtkDir, scratch, termux, windows } from './system.mjs';

const bundled = async file => JSON.parse(await readFile(new URL(file, import.meta.url), 'utf8'));
const metadata = await bundled('package.json');
const version = metadata.version;
const schema = 1;
const agent = resolve(process.env.PI_CODING_AGENT_DIR || join(homedir(), '.pi', 'agent'));
const stateFile = join(agent, 'flavour-manager.json');
const legacy = join(agent, 'flavour-bin', '.flavour.json');
const guardrails = 'npm:@aliou/pi-guardrails';
const packages = await bundled('packages.json');
const piPackage = '@earendil-works/pi-coding-agent';
const cli = join('node_modules', ...piPackage.split('/'), 'dist', 'bundle', 'cli.js');
const paths = [dirname(process.execPath), ...[bin, rtkDir, fnmDir].filter(path => existsSync(path))];
const env = { ...process.env, PATH: [...paths, process.env.PATH || ''].join(delimiter), PI_CODING_AGENT_DIR: agent };
delete env.PI_MANAGED_INSTALL_ROOT;
const pi = args => execute(process.execPath, [installedPi, ...args], { env });

async function ask(question) {
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  try {
    return await new Promise(resolve => {
      rl.once('close', () => resolve(''));
      rl.question(question, resolve);
    });
  } finally { rl.close(); }
}
const confirm = async question => !!(process.stdin.isTTY && process.stderr.isTTY && /^y(?:es)?$/i.test((await ask(`${question} [y/N] `)).trim()));
const parsed = value => {
  if (!/^\d+\.\d+\.\d+$/.test(value ?? '')) throw new Error('Invalid flavour version');
  return value.split('.').map(Number);
};
export function newer(a, b) {
  const left = parsed(a), right = parsed(b);
  const different = left.findIndex((n, i) => n !== right[i]);
  return different !== -1 && left[different] > right[different];
}

async function state() {
  const current = await json(stateFile, { schema, version, packages: [], presets: {} });
  if (current.schema !== schema || newer(current.version, version)) throw new Error('User state was written by an incompatible flavour version. Upgrade before continuing.');
  current.version = version;
  return [current, () => saveJson(stateFile, current)];
}

const config = {
  'pi-settings.json': 'settings.json',
  'open-tui.json': 'open-tui.json',
  'rtk-settings.json': join('extensions', 'pi-rtk-optimizer', 'config.json')
};
async function presets(tracked, save, apply) {
  const files = Object.entries(config).filter(([file]) => apply || tracked.presets[file]);
  await withProgress(apply ? 'Apply presets' : 'Remove presets', files.length, async step => {
    for (const [file, name] of files) await step(name, async () => {
      const path = join(agent, name);
      const current = await json(path);
      if (!apply && !current) {
        delete tracked.presets[file];
        await save();
        return;
      }
      if (apply) {
        const preset = await bundled(file);
        if (file === 'pi-settings.json' && Array.isArray(current?.defaultTools)) {
          preset.defaultTools = [...current.defaultTools.filter(tool => tool !== '-codemode' && tool !== '+codemode'), '+codemode'];
        }
        const settings = current ?? {};
        tracked.presets[file] = applyPreset(settings, preset, tracked.presets[file]);
        await save();
        await saveJson(path, settings);
      } else {
        removePreset(current, tracked.presets[file]);
        await saveJson(path, current);
        delete tracked.presets[file];
        await save();
      }
    });
  });
}

function run(command, args, capture = false, log) {
  return new Promise((ok, fail) => {
    const child = spawn(command, args, { stdio: log ? ['ignore', 'pipe', 'pipe'] : capture ? ['ignore', 'pipe', 'inherit'] : 'inherit', env });
    if (log) for (const stream of [child.stdout, child.stderr]) {
      createInterface({ input: stream }).on('line', line => log(stripVTControlCharacters(line)));
    }
    let output = '';
    if (capture) child.stdout.on('data', data => { output += data; });
    child.once('error', fail);
    child.once('close', (code, signal) => code === 0 ? ok(output) : fail(new Error(`${command} exited with ${signal || code}`)));
  });
}

async function tools(log) {
  const owned = join(rtkDir, exe('rtk'));
  if (!existsSync(owned)) {
    const old = join(agent, 'flavour-bin', exe('rtk'));
    if (onPath(exe('rtk'), old)) return;
  }
  await scratch(async stage => {
    if (existsSync(owned)) await copyFile(owned, join(stage, exe('rtk')));
    if (await setupRtk(stage, termux, (command, args, capture) => run(command, args, capture, log), log)) await publish(stage, 'rtk', log);
  });
}

function refreshPath() {
  env.PATH = [rtkDir, fnmDir, bin, dirname(process.execPath), process.env.PATH || ''].join(delimiter);
}

async function installPi(step) {
  await scratch(async stage => {
    await step('Download and verify Pi', async log => {
      await run(process.execPath, [npmCli(), 'install', '--prefix', stage, '--engine-strict', '--ignore-scripts', '--no-fund', '--no-audit', `${piPackage}@latest`], false, log);
      await run(process.execPath, [join(stage, cli), '--version'], false, log);
    });
    await step('Publish Pi', log => publish(stage, 'pi', log));
  });
}

async function configuredExtensions() {
  const settings = await json(join(agent, 'settings.json'), {});
  return new Set((settings.packages ?? []).flatMap(entry => {
    const source = typeof entry === 'string' ? entry : entry?.source;
    const name = /^npm:(@[^/]+\/[^@]+|[^@]+)(?:@.+)?$/.exec(source)?.[1];
    return name ? [`npm:${name}`] : [];
  }));
}

async function extensions(tracked, save, includeGuardrails, log) {
  const configured = await configuredExtensions();
  const sources = includeGuardrails ? [...packages, guardrails] : packages;
  for (const source of sources) {
    if (configured.has(source)) continue;
    log(`Installing ${source}`);
    await run(process.execPath, [installedPi, 'install', source, '--no-approve'], false, log);
    if (!tracked.packages.includes(source)) {
      tracked.packages.push(source);
      await save();
    }
  }
}

async function legacyMigration(tracked, save) {
  pi(['--version']);
  const migrated = await withProgress('Migrate', 1, step => step('Import legacy tracking and disable launchers',
    () => migrate(agent, tracked, [...packages, guardrails], save)));
  console.log(migrated ? 'Legacy launchers disabled; user data and legacy binaries kept. Open a new shell.' : 'No tracked legacy installation found.');
}

export async function bootstrap({ node, fnm } = {}) {
  const installed = await json(join(root, 'manager', 'installation.json'));
  if (installed && (installed.schema !== schema || newer(installed.version, version))) throw new Error('Refusing to overwrite an incompatible or newer installation.');
  const [tracked, save] = await state();
  await checkLaunchers(agent);
  const previous = !termux && existsSync(join(previousRoot, 'manager', 'installation.json'));
  if (previous && !node) {
    const previousNode = join(previousNodeDir, exe('node'));
    if (existsSync(previousNode) && await realpath(process.execPath) === await realpath(previousNode)) {
      node = join(previousRoot, 'node');
    }
  }
  const includeGuardrails = !(await configuredExtensions()).has(guardrails) &&
    await confirm('Install the optional Guardrails extension?');
  const fresh = !existsSync(root);
  try {
    await scratch(stage => withProgress('Install flavour', 7, async step => {
      await step('Prepare installer', async log => {
        if (fnm) await publish(fnm, 'fnm', log);
        if (node) await publish(node, 'node', log);
        for (const file of metadata.files) await copyFile(new URL(file, import.meta.url), join(stage, file));
        if (Number(process.versions.node.split('.')[0]) >= 24) {
          try {
            await run(process.execPath, [npmCli(), 'install', '--prefix', stage, '--engine-strict', '--ignore-scripts', '--no-fund', '--no-audit', '--no-save', '--no-package-lock', 'tui@0.4.1'], false, log);
            await loadTui(pathToFileURL(join(stage, 'package.json')));
          } catch {
            log('Vercel TUI is unavailable; using the basic terminal UI.');
          }
        }
      });
      await step('Check RTK', tools);
      refreshPath();
      await installPi(step);
      await step('Publish manager', async log => {
        await copyFile(new URL('package.json', import.meta.url), join(stage, 'package.json'));
        await writeFile(join(stage, 'installation.json'), JSON.stringify({ schema, version }));
        await publish(stage, 'manager', log);
      });
      await step('Set up user extensions', async log => {
        if (installed) await updateExtensions(log);
        await extensions(tracked, save, includeGuardrails, log);
      });
      await step('Set up launchers', log => installLaunchers(agent, log));
    }));
  } catch (error) {
    if (fresh && existsSync(root)) {
      await removeInstallation(['pi', 'manager', windows ? 'bin' : 'launchers', 'rtk', 'fnm', 'node'])
        .catch(cleanup => console.warn(`Could not clean the incomplete installation: ${cleanup.message}`));
    }
    throw error;
  }
  if (await confirm('Apply the optional Pi, Open TUI and RTK presets?')) await presets(tracked, save, true);
  await save();
  if (existsSync(legacy)) await legacyMigration(tracked, save);
  console.log(`Pi Flavour ${version} installed for this user in ${root}.`);
  if (previous) console.log(`The previous system installation at ${previousRoot} was left untouched.`);
  await reportLaunchers();
}

const repo = 'arro000/pi-arro000-flavour-install';
async function request(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`Update check failed: HTTP ${response.status}`);
  return response;
}

const updateExtensions = log => run(process.execPath, [installedPi, 'update', '--extensions', '--no-approve'], false, log);

export async function update(tracked, save) {
  const upgrade = await withProgress('Update', 6, async step => {
    const [head, latest] = await step('Check flavour version', async () => {
      const head = await (await request(`https://api.github.com/repos/${repo}/commits/main`)).json();
      if (!/^[a-f0-9]{40}$/.test(head.sha)) throw new Error('Invalid installer revision');
      return [head, await (await request(`https://raw.githubusercontent.com/${repo}/${head.sha}/package.json`)).json()];
    });
    if (newer(latest.version, version)) return [head, latest];
    await step('Check RTK', tools);
    refreshPath();
    await installPi(step);
    await step('Refresh launchers', log => installLaunchers(agent, log));
    await step('Update user extensions', async log => {
      await updateExtensions(log);
      await extensions(tracked, save, false, log);
    });
  });
  if (upgrade) {
    const [head, latest] = upgrade;
    if (!await confirm(`Install flavour ${latest.version} from ${head.sha.slice(0, 8)}?`)) return;
    await scratch(async stage => {
      const archive = join(stage, 'source.tar.gz');
      await withProgress('Update manager', 1, step => step('Download new flavour', async log => {
        await writeFile(archive, Buffer.from(await (await request(`https://codeload.github.com/${repo}/tar.gz/${head.sha}`)).arrayBuffer()));
        await run(windows ? 'tar.exe' : 'tar', ['-xf', archive, '-C', stage], false, log);
      }));
      const source = join(stage, `pi-arro000-flavour-install-${head.sha}`, 'installer.mjs');
      const clean = { ...env };
      delete clean.PI_FLAVOUR_FNM_SOURCE;
      delete clean.PI_FLAVOUR_NODE_SOURCE;
      execute(process.execPath, [source], { env: clean });
    });
    return true;
  }
  await reportLaunchers();
}

async function uninstall(tracked, save) {
  if (!await confirm('Remove Pi Flavour and tracked extensions for this user?')) return false;
  if (await confirm('Also remove the presets applied for this user?')) await presets(tracked, save, false);
  const names = ['pi', windows ? 'bin' : 'launchers', 'manager'];
  for (const [name, label] of [['rtk', 'RTK'], ['fnm', 'fnm'], ['node', 'the local Node.js runtime and npm']]) {
    if (existsSync(join(root, name)) && await confirm(`Also remove ${label} installed by this flavour?`)) names.push(name);
  }
  await withProgress('Uninstall', 2, async step => {
    await step('Remove tracked extensions', async log => {
      for (const source of [...tracked.packages]) {
        if (![...packages, guardrails].includes(source)) continue;
        const configured = await json(join(agent, 'settings.json'), {});
        if ((configured.packages ?? []).some(entry => {
          const value = typeof entry === 'string' ? entry : entry?.source;
          return value === source || value?.startsWith(`${source}@`);
        })) {
          await run(process.execPath, [installedPi, 'remove', source, '--no-approve'], false, log);
        }
        tracked.packages.splice(tracked.packages.indexOf(source), 1);
        await save();
      }
    });
    await step('Remove local files', log => removeInstallation(names, log));
  });
  console.log('Removed. Sessions, credentials, and untracked components were kept.');
  return true;
}

async function menu() {
  if (process.argv[2] === '--version' && process.argv.length === 3) { console.log(version); return; }
  if (process.argv.length !== 2 || !process.stdin.isTTY || !process.stderr.isTTY) throw new Error('Usage: pi-flavour-manager [--version] (menu requires a terminal)');
  const [tracked, save] = await state();
  const actions = [() => update(tracked, save), () => presets(tracked, save, true), () => presets(tracked, save, false),
    async () => { if (await confirm('Import tracked extensions and disable legacy launchers?')) await legacyMigration(tracked, save); },
    () => uninstall(tracked, save)];
  const message = `Pi Flavour ${version}`;
  const items = ['Update', 'Apply presets', 'Remove presets', 'Migrate legacy installation', 'Uninstall', 'Exit']
    .map((label, index) => ({ label, value: String((index + 1) % 6) }));
  const tui = await loadTui();
  while (true) {
    const rich = tui && process.env.TERM !== 'dumb' && process.stderr.columns >= 36 && process.stderr.rows >= 10;
    const choice = rich ? await tui.select({ message, items, output: process.stderr })
      : (await ask(`\n${message}\n${items.map(({ value, label }) => `${value}. ${label}`).join('\n')}\n> `)).trim();
    if (!choice || choice === '0') return;
    const action = /^[1-5]$/.test(choice) && actions[Number(choice) - 1];
    try { if (action && await action()) return; }
    catch (error) { console.error(error.message); }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try { await menu(); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
