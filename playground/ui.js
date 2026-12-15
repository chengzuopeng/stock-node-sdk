export const $ = (id) => document.getElementById(id);
export const t = (zh, en) => (document.documentElement.lang === 'en' ? en : zh);
export const pretty = (value) => JSON.stringify(value, null, 2);
export function el(tag, cls = '', text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}
export function attr(node, values) {
  for (const [name, value] of Object.entries(values)) node.setAttribute(name, String(value));
  return node;
}
const icons = {
  toolbox: 'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm2 4 3 3-3 3m6 0h4',
  code: 'M7 7 2 12l5 5m10-10 5 5-5 5M14 4l-4 16',
  package: 'm12 2 9 5v10l-9 5-9-5V7l9-5Zm0 10v10m-9-15 9 5 9-5M7.5 4.5l9 5',
  rise: 'm6 17 12-12M7 5h11v11',
  fall: 'm6 6 12 12M7 18h11V7',
  success: 'M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0m5 0 3 3 5-6',
  spark: 'm13.5 2-10 12h7L10 22l10-13h-7z',
  sliders: 'M4 7h4m4 0h8M4 17h8m4 0h4M8 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M12 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  layers: 'm3 7 9-5 9 5-9 5-9-5Zm0 5 9 5 9-5M3 17l9 5 9-5',
  globe: 'M3 12h18M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18Zm0 0C7 8 7 16 12 21c5-5 5-13 0-18Z',
  moon: 'M20.5 14a9 9 0 0 1-10.6-11A9.1 9.1 0 1 0 20.5 14Z',
  sun: 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0',
  terminal: 'm4 5 7 7-7 7m9 0h7',
  search: 'M18 10.5A7.5 7.5 0 1 1 3 10.5a7.5 7.5 0 1 1 15 0Zm-2 5.5 5 5',
  star: 'm12 3 2.8 5.7 6.3.9-4.6 4.5 1.1 6.2-5.6-3-5.6 3 1.1-6.2-4.6-4.5 6.3-.9L12 3Z',
  chevron: 'm6 9 6 6 6-6',
  right: 'm9 5 7 7-7 7',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  reset: 'M3 4v6h6M4 10a8.5 8.5 0 1 1 .3 5',
  plot: 'M3 3v17h18M6 14l4-5 4 3 6-8',
  line: 'm2 16 6-7 5 5 8-10',
  table: 'M3 4h18v16H3zM3 9h18M3 14h18M10 9v11',
  braces:
    'M9 3H7a2 2 0 0 0-2 2v5l-2 2 2 2v5a2 2 0 0 0 2 2h2m6-18h2a2 2 0 0 1 2 2v5l2 2-2 2v5a2 2 0 0 1-2 2h-2',
  pulse: 'M2 12h5l3-9 4 18 3-9h5',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  expand: 'M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5',
  shrink: 'M4 9h5V4m6 0v5h5m0 6h-5v5m-6 0v-5H4',
  copy: 'M9 9h11v12H9zM5 16H3V3h12v2',
  network:
    'M3 9.5 10 2.5a3.54 3.54 0 0 1 5 5l-6 6m-3-1 9-9m-4 12 7-7a3.54 3.54 0 0 1 5 5l-6 6 3 3M3 10l-1 1a2.8 2.8 0 0 0 4 4l8-8',
  x: 'M6 6l12 12M18 6 6 18',
  menu: 'M3 5h18M3 12h18M3 19h18',
  play: 'M6 4v16l13-8z',
  info: 'M12 11v5m0-9v.5M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0',
  check: 'm5 12 4 4 10-10',
  clock: 'M12 7v5l4 2m5-2a9 9 0 1 1-18 0 9 9 0 1 1 18 0',
  database: 'M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0Zm0 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0',
  candles: 'M6 4v4m0 8v4M4 8h4v8H4zM17 2v3m0 7v6M15 5h4v7h-4z',
  bar: 'M5 19v-6M12 19V4m7 15V8',
  building: 'M4 20V4h10v16m0-12h6v12M2 20h20M8 8h2m-2 4h2m-2 4h2',
  compass: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0Zm6 3 2-5 5-2-2 5z',
  pie: 'M10 4a8.5 8.5 0 1 0 10 10H10V4Zm4-2v8h8a9 9 0 0 0-8-8Z',
  news: 'M5 5h16v13a2 2 0 0 1-2 2H4a2 2 0 0 0 1-2zm0 4H2v9q0 2 2 2m5-11h8m-8 4h8m-8 3h4',
  calendar: 'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4M8 14h2m4 0h2',
  coins: 'M4 8a5 5 0 1 0 10 0 5 5 0 1 0-10 0ZM11 16a5 5 0 1 0 6-6',
  filter: 'M3 5h18l-7 8v6l-4 2v-8Z',
  compare: 'M3 7h17m-4-4 4 4-4 4m5 6H4m4-4-4 4 4 4',
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  book: 'M12 6Q8 3 3 4v15q5-1 9 2 4-3 9-2V4q-5-1-9 2zm0 0v14',
  alert: 'M12 8v5m0 3v.1M12 3 2 21h20L12 3Z',
};
export function icon(name, size = 17) {
  const svg = attr(document.createElementNS('http://www.w3.org/2000/svg', 'svg'), {
    viewBox: '0 0 24 24',
    width: size,
    height: size,
    fill: name === 'play' ? 'currentColor' : 'none',
    stroke: 'currentColor',
    'stroke-width': 1.8,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': true,
  });
  svg.append(attr(document.createElementNS(svg.namespaceURI, 'path'), { d: icons[name] }));
  return svg;
}
export function button(label, cls, fn, glyph) {
  const b = el('button', cls);
  b.type = 'button';
  if (glyph) b.append(icon(glyph));
  if (label) b.append(el('span', '', label));
  b.onclick = fn;
  return b;
}
export function title(node, text) {
  node.title = text;
  node.setAttribute('aria-label', text);
  return node;
}
export function number(value, digits = 2) {
  return typeof value === 'number' && Number.isFinite(value)
    ? value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
    : '—';
}
export function compact(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '—';
  const [base, suffix] = (t(1, 0)
    ? [
        [1e12, '万亿'],
        [1e8, '亿'],
        [1e4, '万'],
      ]
    : [
        [1e12, 'T'],
        [1e9, 'B'],
        [1e6, 'M'],
        [1e3, 'K'],
      ]
  ).find(([unit]) => Math.abs(n) >= unit) ?? [1, ''];
  return number(n / base, base === 1 && Number.isInteger(n) ? 0 : 2) + suffix;
}
let timer;
export function toast(text) {
  const n = $('toast');
  clearTimeout(timer);
  n.textContent = text;
  n.hidden = false;
  timer = setTimeout(() => (n.hidden = true), 2300);
}
export async function copy(value) {
  try {
    await navigator.clipboard.writeText(value);
    toast(t('已复制', 'Copied'));
  } catch {
    const a = el('textarea');
    a.value = value;
    const parent = document.querySelector('dialog[open]') || document.body;
    parent.append(a);
    a.select();
    const done = document.execCommand('copy');
    a.remove();
    toast(done ? t('已复制', 'Copied') : t('请手动复制', 'Copy the text manually'));
  }
}
export function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem('stock-pg-' + key)) ?? fallback;
  } catch {
    return fallback;
  }
}
export function save(key, value) {
  try {
    localStorage.setItem('stock-pg-' + key, JSON.stringify(value));
  } catch {}
}
