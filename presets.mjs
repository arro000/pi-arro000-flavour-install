import { isDeepStrictEqual } from 'node:util';
import { lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (value, key) => Object.hasOwn(value, key);
const set = (object, key, value) => Object.defineProperty(object, key, { value, enumerable: true, configurable: true, writable: true });

export async function json(path, fallback) {
  try {
    const value = JSON.parse(await readFile(path, 'utf8'));
    if (!object(value)) throw new Error(`Expected a JSON object in ${path}`);
    return value;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    if (await lstat(path).catch(missing => { if (missing.code !== 'ENOENT') throw missing; })) throw error;
    return fallback;
  }
}

export async function saveJson(path, value) {
  const target = await realpath(path).catch(error => { if (error.code !== 'ENOENT') throw error; return path; });
  await mkdir(dirname(target), { recursive: true });
  const temp = await mkdtemp(join(dirname(target), '.flavour-'));
  try {
    const file = join(temp, 'settings.json');
    await writeFile(file, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
    await rename(file, target);
  } finally { await rm(temp, { recursive: true, force: true }); }
}

export function applyPreset(current, preset, changes = {}) {
  for (const [key, value] of Object.entries(preset)) {
    if (object(value) && (!own(current, key) || object(current[key])) && (!own(changes, key) || changes[key].children)) {
      const created = !own(current, key);
      if (created) set(current, key, {});
      if (!own(changes, key)) set(changes, key, { children: {}, created });
      applyPreset(current[key], value, changes[key].children);
      continue;
    }
    const original = own(current, key) ? { before: current[key] } : {};
    if (own(changes, key) && isDeepStrictEqual(current[key], changes[key].after)) {
      delete original.before;
      if (own(changes[key], 'before')) original.before = changes[key].before;
    }
    if (isDeepStrictEqual(current[key], value) && !own(changes, key)) continue;
    set(changes, key, { ...original, after: value });
    set(current, key, structuredClone(value));
  }
  return changes;
}

export function removePreset(current, changes) {
  for (const [key, change] of Object.entries(changes)) {
    if (!own(current, key)) continue;
    if (change.children && object(current[key])) {
      removePreset(current[key], change.children);
      if (change.created && Object.keys(current[key]).length === 0) delete current[key];
    } else if (isDeepStrictEqual(current[key], change.after)) {
      if (own(change, 'before')) current[key] = change.before;
      else delete current[key];
    }
  }
}
