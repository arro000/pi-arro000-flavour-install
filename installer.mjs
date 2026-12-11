#!/usr/bin/env node
import { bootstrap } from './manager.mjs';

try {
  if (process.argv.length === 3 && process.argv[2] === '--help') {
    process.stdout.write('Usage: pi-arro000-flavour-install\n');
  } else {
    if (process.argv.length !== 2) throw new Error('Unexpected arguments. Use --help for usage.');
    if (process.getuid?.() === 0) {
      process.stderr.write('Running as root. Pi follows the configured global npm prefix, extensions use the current account, and both can run with root privileges.\n');
    }
    await bootstrap();
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
