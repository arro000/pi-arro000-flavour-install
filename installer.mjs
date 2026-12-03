import { resolve, sep } from 'node:path';
import { bootstrap } from './manager.mjs';

try {
  if (process.getuid?.() === 0) throw new Error('Run the installer as a regular user; it requests elevation only to publish system files.');
  const stage = process.argv[2] && resolve(process.argv[2]);
  const node = process.env.PI_FLAVOUR_NODE_SOURCE;
  const fnm = process.env.PI_FLAVOUR_FNM_SOURCE === 'fnm' && stage ? resolve(stage, 'fnm') : undefined;
  if (node && (!stage || !resolve(node).startsWith(`${stage}${sep}`))) throw new Error('Invalid shared Node staging directory');
  await bootstrap({ node, fnm });
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
