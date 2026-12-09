import { setTimeout as delay } from 'node:timers/promises';
import { height, torus, torusShader } from './torus.mjs';

let tui;
export async function loadTui(url = import.meta.url) {
  if (Number(process.versions.node.split('.')[0]) < 24) return;
  try { return (tui = await import(new URL('tui.mjs', url))); }
  catch { /* The basic UI has no runtime dependencies. */ }
}

export function progress(title, total, output = process.stderr) {
  let done = 0;
  let frame = 0;
  const fits = () => output.columns >= 42 && output.rows >= height + 4;
  const animate = () => output.isTTY && process.env.TERM !== 'dumb' && fits();
  const label = step => `${title} [${done}/${total}] — ${step}`;
  const colors = tui?.colorDepthOf(process.env);
  const styles = ['truecolor', '256'].includes(colors) ? tui.createStyles() : undefined;
  const renderer = styles && tui.createRenderer(styles, { colors });
  const draw = (step, latest = '') => {
    const width = Math.max(1, Math.min(80, output.columns - 1));
    const fill = done / total;
    const bar = '█'.repeat(Math.floor(fill * 18)).padEnd(18, '░');
    if (renderer) {
      const tall = fits();
      const cells = tui.createCells(width, tall ? height + 4 : 1);
      const accent = styles.style({ fg: '#64e6c6', bold: true });
      const muted = styles.style({ fg: '#9daec2' });
      tui.write(cells, 1, 0, label(step), accent);
      if (tall) {
        const art = Math.min(54, width - 2);
        tui.drawShader({ cells, styles, time: 0 }, { x: 1, y: 1, columns: art, rows: height },
          torusShader(art, height * 2, frame++ / 12, fill));
        tui.write(cells, 1, height + 2, `${bar}  ${Math.round(fill * 100)}%`, accent);
        tui.write(cells, 1, height + 3, latest, muted);
      }
      output.write(renderer.render(cells));
    } else {
      const rows = fits() ? [label(step), ...torus(frame++, fill), bar, latest] : [label(step)];
      output.write(`\x1b[H\x1b[J${rows.map(row => row.slice(0, width)).join('\r\n')}`);
    }
  };
  return async (step, action, quiet = false) => {
    const animated = quiet && animate();
    let timer;
    const logs = [];
    const signals = ['SIGINT', 'SIGTERM'];
    const restore = () => {
      clearInterval(timer);
      for (const signal of signals) process.off(signal, interrupt);
      output.write(renderer ? '\x1b[0m\x1b[?25h\x1b[?1049l' : '\x1b[?1049l');
    };
    const interrupt = signal => {
      restore();
      process.kill(process.pid, signal);
    };
    if (animated) {
      renderer?.invalidate();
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
