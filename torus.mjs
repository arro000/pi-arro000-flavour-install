const width = 38;
export const height = 13;
const tau = 2 * Math.PI;
const points = [];
for (let u = 0; u < tau; u += 0.09) {
  for (let v = 0; v < tau; v += 0.16) {
    const r = 1.8 + 0.7 * Math.cos(v);
    points.push([u / tau, r * Math.cos(u), r * Math.sin(u), 0.7 * Math.sin(v),
      Math.cos(v) * Math.sin(u), Math.sin(v)]);
  }
}

export function torus(frame, fill) {
  const cells = Array(width * height).fill(' ');
  const depth = new Float64Array(cells.length).fill(-Infinity);
  const ca = Math.cos(frame * 0.10), sa = Math.sin(frame * 0.10);
  const cb = Math.cos(frame * 0.06), sb = Math.sin(frame * 0.06);
  for (const [fraction, x, y, z, ny, nz] of points) {
    const yy = y * ca - z * sa, zz = y * sa + z * ca;
    const col = Math.floor(19 + (x * cb - yy * sb) * 7);
    const row = Math.floor(6 + (x * sb + yy * cb) * 2.4);
    if (col < 0 || col >= width || row < 0 || row >= height) continue;
    const index = row * width + col;
    if (zz <= depth[index]) continue;
    depth[index] = zz;
    const light = Math.max(0, Math.min(5, Math.floor((ny * sa + nz * ca + 1) * 2.5)));
    cells[index] = fraction < fill ? 'oO0%@#'[light] : '.';
  }
  return Array.from({ length: height }, (_, row) => cells.slice(row * width, (row + 1) * width).join(''));
}

// One shader for Vercel TUI's half-block pixels and the site's canvas.
export function torusShader(width, height, time, fill = 1) {
  const a = 0.85 + 0.38 * Math.sin(time * 0.8);
  const b = time * 0.48;
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
  const size = Math.min(width, height * 1.28);
  const originX = 4 * sb, originY = -4 * cb * sa, originZ = -4 * cb * ca;
  const depthLight = -0.45 * sb - 0.62 * cb;
  const lx = -0.45 * cb + 0.62 * sb, ly = depthLight * sa + 0.65 * ca, lz = depthLight * ca - 0.65 * sa;
  const pack = (r, g, b) => (Math.min(255, r) << 16) | (Math.min(255, g) << 8) | Math.min(255, b);
  return (col, row) => {
    const u = (col + 0.5 - width / 2) / size;
    const v = (height / 2 - row - 0.5) / size;
    const dx = u * cb - sb;
    const dy = (u * sb + cb) * sa + v * ca;
    const dz = (u * sb + cb) * ca - v * sa;
    const scale = 1 / Math.hypot(u, v, 1);
    let t = 2;
    for (let step = 0; step < 36 && t < 6; step++) {
      const x = originX + dx * t * scale, y = originY + dy * t * scale, z = originZ + dz * t * scale;
      const ring = Math.hypot(x, z);
      const near = Math.hypot(ring - 1, y) - 0.33;
      if (near < 0.003) {
        const nx = x * (1 - 1 / ring) / 0.33, ny = y / 0.33, nz = z * (1 - 1 / ring) / 0.33;
        const light = Math.max(0, nx * lx + ny * ly + nz * lz);
        const shine = 105 * light ** 9;
        const angle = (Math.atan2(z, x) + Math.PI) / tau;
        if (angle > fill) return pack(24 + light * 42, 34 + light * 54, 53 + light * 68);
        const mix = (1 + Math.sin(angle * tau + time * 0.8)) / 2;
        return pack(18 + light * (24 + mix * 88) + shine, 58 + light * 155 + shine, 60 + light * (146 - mix * 54) + shine);
      }
      t += near;
    }
    const glow = Math.max(0, 1 - 2.2 * Math.hypot(u, v));
    const grid = col % 8 === 0 && row % 8 === 0 ? 9 : 0;
    return pack(9 + glow * 9 + grid, 14 + glow * 18 + grid, 23 + glow * 26 + grid);
  };
}
