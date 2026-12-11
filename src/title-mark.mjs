// Brand A geometry and projection from the approved Workshop settings preview.
const phi = (1 + Math.sqrt(5)) / 2;
const raw = [
  [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
  [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
  [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1],
].map(vertex => vertex.map(value => value / Math.hypot(1, phi)));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const normalize = vertex => vertex.map(value => value / Math.hypot(...vertex));
const face = [raw[0], raw[11], raw[5]];
const z = normalize(face[0].map((value, index) => value + face[1][index] + face[2][index]));
const y = normalize(face[0].map((value, index) => value - z[index] * dot(face[0], z)));
const x = [z[1] * y[2] - z[2] * y[1], z[2] * y[0] - z[0] * y[2], z[0] * y[1] - z[1] * y[0]];
const aligned = raw.map(vertex => [dot(vertex, x), dot(vertex, y), dot(vertex, z)]);
const radius = Math.max(...aligned.map(([a, b]) => Math.hypot(a, b)));
const vertices = aligned.map(vertex => vertex.map(value => value / radius));
const edges = [];
for (let i = 0; i < raw.length; i++) {
  for (let j = i + 1; j < raw.length; j++) {
    if (Math.hypot(...raw[i].map((value, index) => value - raw[j][index])) < 1.15) edges.push([i, j]);
  }
}
// Exact paths and drawing order of the preview's static (reduced-motion) mark.
export const settingsMarkPaths = [
  'M50 2L91.57 26', 'M91.57 26L91.57 74', 'M91.57 74L50 98',
  'M50 98L8.43 74', 'M8.43 74L8.43 26', 'M8.43 26L50 2',
  'M50 2L26 37', 'M50 2L74 37', 'M50 2L50 21',
  'M91.57 26L74 37', 'M91.57 26L50 21', 'M91.57 26L74 63',
  'M91.57 74L74 37', 'M91.57 74L50 79', 'M91.57 74L74 63',
  'M50 98L50 79', 'M50 98L26 63', 'M50 98L74 63',
  'M8.43 74L26 37', 'M8.43 74L50 79', 'M8.43 74L26 63',
  'M8.43 26L26 37', 'M8.43 26L50 21', 'M8.43 26L26 63',
  'M26 37L74 37', 'M74 37L50 79', 'M50 79L26 37',
  'M50 21L26 63', 'M26 63L74 63', 'M74 63L50 21',
];

export function animateSettingsMark(svg) {
  const staticMark = svg?.querySelector('g');
  const doc = svg?.ownerDocument;
  const win = doc?.defaultView;
  if (!staticMark || !win) return;
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)');
  const ns = 'http://www.w3.org/2000/svg';
  const live = doc.createElementNS(ns, 'g');
  live.setAttribute('data-spinning-mark', '');
  for (const [key, value] of [['fill','none'], ['stroke','currentColor'], ['stroke-width','2.8'], ['stroke-linecap','round'], ['stroke-linejoin','round']]) live.setAttribute(key, value);
  const lines = edges.map(() => live.appendChild(doc.createElementNS(ns, 'line')));
  const period = 5200;
  let elapsed = 0, previous, raf;
  function draw() {
    const ry = Math.PI * 2 * elapsed / period;
    const rx = .25 + .12 * Math.sin(ry);
    const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx);
    const projected = vertices.map(([a, b, c]) => [50 + 43 * (a * cy + c * sy), 50 + 43 * (b * cx - (-a * sy + c * cy) * sx)]);
    lines.forEach((line, index) => {
      const [a, b] = edges[index];
      for (const [attribute, value] of Object.entries({x1:projected[a][0], y1:projected[a][1], x2:projected[b][0], y2:projected[b][1]})) line.setAttribute(attribute, value.toFixed(2));
    });
  }
  function frame(now) {
    if (previous !== undefined) elapsed = (elapsed + now - previous) % period;
    previous = now;
    draw();
    raf = win.requestAnimationFrame(frame);
  }
  function pause() {
    if (raf !== undefined) win.cancelAnimationFrame(raf);
    raf = previous = undefined;
    live.remove();
    staticMark.removeAttribute('visibility');
  }
  function sync() {
    if (doc.hidden || reduced.matches) { pause(); return; }
    if (raf !== undefined) return;
    draw();
    svg.append(live);
    staticMark.setAttribute('visibility', 'hidden');
    raf = win.requestAnimationFrame(frame);
  }
  doc.addEventListener('visibilitychange', sync);
  reduced.addEventListener('change', sync);
  sync();
  return () => {
    pause();
    doc.removeEventListener('visibilitychange', sync);
    reduced.removeEventListener('change', sync);
  };
}
