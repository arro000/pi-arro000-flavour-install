import { realpath } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { bootstrap } from './manager.mjs';

try {
  if (process.getuid?.() === 0) throw new Error('Run the installer as a regular user.');
  const stage = process.argv[2] && await realpath(process.argv[2]);
  const source = process.env.PI_FLAVOUR_NODE_SOURCE;
  const node = source && await realpath(source);
  const fnm = stage && ['fnm', 'fnm.exe'].includes(process.env.PI_FLAVOUR_FNM_SOURCE) ? resolve(stage, 'fnm') : undefined;
  if (node && (!stage || !node.startsWith(`${stage}${sep}`))) throw new Error('Invalid Node staging directory');
  await bootstrap({ node, fnm });
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
