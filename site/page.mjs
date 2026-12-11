import { torusShader } from './torus.mjs';

// Keep existing links to either guide working when its panel is hidden.
function selectLinkedGuide() {
  const match = /^#(manual|managed)-installation$/.exec(location.hash);
  if (!match) return;
  document.getElementById(`${match[1]}-option`).checked = true;
  document.getElementById(`${match[1]}-installation`).scrollIntoView();
}
selectLinkedGuide();
window.addEventListener('hashchange', selectLinkedGuide);

const screen = document.querySelector('#torus');
const button = document.querySelector('#motion');
const context = screen.getContext('2d');
if (context) {
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const { width, height } = screen;
  const frame = context.createImageData(width, height);
  let timer, time = 0;
  const draw = () => {
    const shade = torusShader(width, height, time);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const color = shade(x, y);
      const i = (y * width + x) * 4;
      frame.data[i] = color >>> 16;
      frame.data[i + 1] = (color >>> 8) & 255;
      frame.data[i + 2] = color & 255;
      frame.data[i + 3] = 255;
    }
    context.putImageData(frame, 0, 0);
  };
  function animate(enabled) {
    clearInterval(timer);
    timer = enabled ? setInterval(() => { if (!document.hidden) { time += 0.06; draw(); } }, 60) : undefined;
    button.textContent = enabled ? 'Pause' : 'Play';
    button.setAttribute('aria-label', `${button.textContent} torus animation`);
  }
  button.hidden = false;
  button.addEventListener('click', () => animate(!timer));
  preference.addEventListener('change', () => animate(!preference.matches));
  draw();
  animate(!preference.matches);
}

for (const code of document.querySelectorAll('.guide pre > code')) {
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'copy-command';
  copy.textContent = 'Copy';
  copy.setAttribute('aria-label', 'Copy commands');
  const status = document.createElement('span');
  status.className = 'copy-status';
  status.setAttribute('role', 'status');
  code.parentElement.after(copy, status);

  copy.addEventListener('click', async () => {
    status.textContent = '';
    try {
      await navigator.clipboard.writeText(code.textContent);
      status.textContent = 'Copied!';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(code);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      status.textContent = 'Copy unavailable. Commands selected for manual copy.';
    }
  });
}

const list = document.querySelector('#packages');
try {
  const response = await fetch('./packages.json');
  if (!response.ok) throw new Error('Package list unavailable');
  for (const source of await response.json()) {
    const name = source.slice(4);
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = `https://www.npmjs.com/package/${name}`;
    link.textContent = name;
    item.append(link);
    list.append(item);
  }
} catch {
  const item = document.createElement('li');
  item.textContent = 'Extension list unavailable.';
  list.append(item);
}
