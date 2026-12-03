import { setTimeout as delay } from 'node:timers/promises';
import { height, torus } from './torus.mjs';

export function progress(title, total, output = process.stderr) {
  let done = 0;
  let frame = 0;
  const fits = () => output.columns >= 42 && output.rows >= height + 4;
  const animate = () => output.isTTY && process.env.TERM !== 'dumb' && fits();
  const label = step => `${title} [${done}/${total}] — ${step}`;
  const draw = (step, latest = '') => {
    const width = Math.max(0, output.columns - 1);
    const rows = fits() ? [label(step), ...torus(frame++, done / total), latest] : [label(step)];
    output.write(`\x1b[H\x1b[J${rows.map(row => row.slice(0, width)).join('\r\n')}`);
  };
  return async (step, action, quiet = false) => {
    const animated = quiet && animate();
    let timer;
    const logs = [];
    const signals = ['SIGINT', 'SIGTERM'];
    const restore = () => {
      clearInterval(timer);
      for (const signal of signals) process.off(signal, interrupt);
      output.write('\x1b[?1049l');
    };
    const interrupt = signal => {
      restore();
      process.kill(process.pid, signal);
    };
    if (animated) {
      output.write('\x1b[?1049h');
      for (const signal of signals) process.once(signal, interrupt);
      draw(step);
      timer = setInterval(() => draw(step, logs.at(-1)), 100);
    } else output.write(`${label(step)}\n`);
    try {
      const value = await action(line => {
        if (animated) {
          logs.push(line);
          if (logs.length > 30) logs.shift();
        } else output.write(`${line}\n`);
      });
      done++;
      if (animated && done === total) {
        clearInterval(timer);
        draw('Done');
        await delay(200);
      }
      return value;
    } finally {
      if (animated) {
        restore();
        for (const line of logs) output.write(`${line}\n`);
      }
      if (done === total) output.write(`${label('Done')}\n`);
    }
  };
}
