import { setTimeout as delay } from 'node:timers/promises';
import { stripVTControlCharacters } from 'node:util';
import { height, torus, torusShader } from './torus.mjs';

let tui;
export async function loadTui(url = import.meta.url) {
  if (Number(process.versions.node.split('.')[0]) < 24) return;
  try { return (tui = await import(new URL('tui.mjs', url))); }
  catch { /* The basic UI has no runtime dependencies. */ }
}

export async function withProgress(title, total, work, output = process.stderr) {
  if (!total) return;
  let done = 0, frame = 0, step = '';
  const fits = () => output.columns >= 42 && output.rows >= height + 8;
  const animated = output.isTTY && process.env.TERM !== 'dumb' && fits();
  const label = () => `${title} [${done}/${total}] — ${step}`;
  const logs = [];
  const log = line => {
    if (!animated) return output.write(`${line}\n`);
    for (const row of stripVTControlCharacters(String(line)).split(/\r?\n/)) {
      logs.push(row.replace(/[\x00-\x1f\x7f]/g, ' '));
      if (logs.length > 80) logs.shift();
    }
  };
  let renderer, styles;
  const draw = () => {
    const width = Math.max(1, Math.min(100, output.columns - 1));
    const tall = fits();
    const fill = done / total;
    const bar = `${'█'.repeat(Math.floor(fill * 18)).padEnd(18, '░')}  ${Math.round(fill * 100)}%`;
    const tail = logs.slice(-Math.max(1, Math.min(80, output.rows - (tall ? height + 6 : 3))));
    const heading = '─ Live log ';
    const logRows = [heading.padEnd(width, '─'), ...(tail.length ? tail : ['Waiting for output…'])];
    const rows = tall ? [label(), ...Array(height).fill(''), bar, '', ...logRows] : [label(), ...logRows];
    const colors = tui?.colorDepthOf(process.env);
    if (!renderer && ['truecolor', '256'].includes(colors)) {
      styles = tui.createStyles();
      renderer = tui.createRenderer(styles, { colors });
    }
    if (!renderer) {
      if (tall) rows.splice(1, height, ...torus(frame++, fill));
      output.write(`\x1b[H\x1b[J${rows.slice(0, output.rows - 1).map(row => row.slice(0, width)).join('\r\n')}`);
      return;
    }
    const cells = tui.createCells(width, Math.max(1, Math.min(output.rows - 1, height + 84)));
    const accent = styles.style({ fg: '#64e6c6', bold: true });
    const muted = styles.style({ fg: '#9daec2' });
    rows.forEach((row, i) => { if (i < cells.rows && row) tui.write(cells, 0, i, row, i <= (tall ? height + 3 : 1) ? accent : muted); });
    if (tall) {
      const art = Math.min(54, width);
      tui.drawShader({ cells, styles, time: 0 }, { x: 0, y: 1, columns: art, rows: height }, torusShader(art, height * 2, frame++ / 12, fill));
    }
    output.write(renderer.render(cells));
  };
  let timer;
  const signals = ['SIGINT', 'SIGTERM'];
  const restore = () => {
    clearInterval(timer);
    for (const signal of signals) process.off(signal, interrupt);
    if (animated) output.write('\x1b[0m\x1b[?25h\x1b[?1049l');
  };
  const interrupt = signal => {
    restore();
    process.kill(process.pid, signal);
  };
  try {
    if (animated) {
      output.write('\x1b[?1049h\x1b[?25l');
      for (const signal of signals) process.once(signal, interrupt);
      timer = setInterval(draw, 100);
    }
    const value = await work(async (name, action) => {
      step = name;
      if (animated) draw();
      else output.write(`${label()}\n`);
      const result = await action(log);
      done++;
      return result;
    });
    if (done === total) {
      step = 'Done';
      if (animated) { draw(); await delay(250); }
    }
    restore();
    if (done === total) output.write(`${label()}\n`);
    return value;
  } catch (error) {
    restore();
    if (animated && logs.length) output.write(`${logs.join('\n')}\n`);
    throw error;
  }
}
