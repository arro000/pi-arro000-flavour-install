#!/usr/bin/env node
import { readFile, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { loadTui, withProgress } from './progress.mjs';
import { applyPreset, json, removePreset, saveJson } from './presets.mjs';
import { agent as defaultAgent, checkNpmTarget, checkRootOwner, nativePi, onPath, run } from './system.mjs';

const bundled = async file => JSON.parse(await readFile(new URL(file, import.meta.url), 'utf8'));
const { version } = await bundled('package.json');
const agent = resolve(process.env.PI_CODING_AGENT_DIR || defaultAgent);
const stateFile = join(agent, 'flavour-manager.json');
const settingsFile = join(agent, 'settings.json');
const packages = await bundled('packages.json');
const guardrails = 'npm:@aliou/pi-guardrails';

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
async function state() {
  for (const path of [homedir(), agent, stateFile, settingsFile]) await checkRootOwner(path);
  const tracked = await json(stateFile, { schema: 1, presets: {} });
  if (tracked.schema !== 1 || !tracked.presets || typeof tracked.presets !== 'object' || Array.isArray(tracked.presets)) {
    throw new Error(`Unsupported flavour state in ${stateFile}. It was left unchanged.`);
  }
  tracked.version = version;
  return [tracked, () => saveJson(stateFile, tracked)];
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
      await checkRootOwner(path);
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

async function configuredExtensions() {
  const { packages: entries = [] } = await json(settingsFile, {});
  if (!Array.isArray(entries)) throw new Error(`Expected a packages array in ${settingsFile}. It was left unchanged.`);
  return new Set(entries.flatMap(entry => {
    const source = typeof entry === 'string' ? entry : entry?.source;
    const name = /^npm:(@[^/]+\/[^@]+|[^@]+)(?:@.+)?$/.exec(source)?.[1];
    return name ? [`npm:${name}`] : [];
  }));
}

async function extensions(pi, sources, configured, log) {
  for (const source of sources) {
    if (configured.has(source)) continue;
    log(`Installing ${source}`);
    try { await run(pi, ['install', source, '--no-approve'], { log }); }
    catch (error) { throw new Error(`Could not install ${source}: ${error.message}. Rerun setup after fixing the error.`); }
  }
}

async function requirePi() {
  const pi = await nativePi(agent);
  if (!pi) throw new Error('Pi is not on PATH. Check the global npm prefix (npm prefix -g) or install Pi with https://docs.pi.dev/latest/quickstart.');
  return pi;
}

export async function bootstrap() {
  await loadTui();
  const [tracked, save] = await state();
  const configured = await configuredExtensions();
  const sources = [...packages];
  if (!configured.has(guardrails) && await confirm('Install the optional Guardrails extension?')) sources.push(guardrails);
  await withProgress('Set up flavour', 2, async step => {
    const pi = await step('Check Pi', async log => {
      let pi = await nativePi(agent);
      if (!pi) {
        const npm = onPath('npm');
        if (!npm) throw new Error('npm is required to install Pi. Install Node.js with npm and retry.');
        await checkNpmTarget(npm, log);
        await run(npm, ['install', '-g', '--ignore-scripts', '--engine-strict', '@earendil-works/pi-coding-agent'], { log });
        pi = await requirePi();
      }
      log(`Using ${pi}`);
      await run(pi, ['--version'], { log });
      return pi;
    });
    await step('Install missing extensions', log => extensions(pi, sources, configured, log));
  });
  if (await confirm('Apply the optional Pi, Open TUI and RTK presets?')) await presets(tracked, save, true);
  process.stdout.write('Pi Flavour configured. Start Pi with pi; open the menu with pi-flavour-manager.\n');
}

async function menu() {
  if (process.argv[2] === '--version' && process.argv.length === 3) {
    process.stdout.write(`${version}\n`);
    return;
  }
  if (process.argv.length !== 2 || !process.stdin.isTTY || !process.stderr.isTTY) throw new Error('Usage: pi-flavour-manager [--version] (menu requires a terminal)');
  const [tracked, save] = await state();
  const actions = [
    async () => {
      const pi = await requirePi();
      await withProgress('Update extensions', 1, step => step('Run pi update --extensions',
        log => run(pi, ['update', '--extensions', '--no-approve'], { log })));
    },
    () => presets(tracked, save, true), () => presets(tracked, save, false)
  ];
  const message = `Pi Flavour ${version}`;
  const items = ['Update Pi extensions', 'Apply presets', 'Remove presets', 'Exit']
    .map((label, index) => ({ label, value: String((index + 1) % 4) }));
  const tui = await loadTui();
  while (true) {
    const rich = tui && process.env.TERM !== 'dumb' && process.stderr.columns >= 36 && process.stderr.rows >= 10;
    const choice = rich ? await tui.select({ message, items, output: process.stderr })
      : (await ask(`\n${message}\n${items.map(({ value, label }) => `${value}. ${label}`).join('\n')}\n> `)).trim();
    if (!choice || choice === '0') return;
    const action = /^[1-3]$/.test(choice) && actions[Number(choice) - 1];
    try { if (action) await action(); }
    catch (error) { console.error(error.message); }
  }
}

if (process.argv[1] && await realpath(process.argv[1]).catch(() => undefined) === fileURLToPath(import.meta.url)) {
  try { await menu(); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
