// Shows index.json. Plugin texts come from contributors, so they are only ever
// inserted as text, never as HTML.
const PERMISSIONS = {
  stats: ['Stats', 'Read mining statistics', ''],
  blocks: ['Block event', 'Get notified when a block is found', ''],
  led: ['LED', 'Control the status LED', ''],
  card: ['Dashboard card', 'Show a card on the dashboard', ''],
  storage: ['Storage', 'Remember data between restarts', ''],
  fan: ['Fan', 'Change fan speed', 'high'],
  tuning: ['Tuning', 'Change frequency and voltage', 'high'],
  mining: ['Mining control', 'Pause and resume mining', 'high'],
};
const GUIDE = 'https://github.com/WantClue/bitplug/blob/main/CONTRIBUTING.md';
const SVG = 'http://www.w3.org/2000/svg';
const ICON_SIZE = 7;
const MATRIX_SIZE = 9;

const byId = id => document.getElementById(id);
const dialog = byId('details');
const matrix = byId('matrix');
let plugins = [];
let category = '';
let downloads = [];

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function permission(id) {
  if (id.startsWith('net:')) return [id.slice(4), `Exchange data with ${id.slice(4)}`, 'network'];
  return PERMISSIONS[id] ?? [id, id, 'high'];
}

// ---------- Icons: a mirrored dot pattern and a colour made from the id ----------

function look(id) {
  let hash = 2166136261;
  const next = value => {
    hash = Math.imul(hash ^ value, 16777619);
    hash ^= hash >>> 13;
    return hash >>> 0;
  };
  for (const char of id) next(char.charCodeAt(0));
  const hue = next(1) % 360;
  const dots = [];
  for (let y = 0; y < ICON_SIZE; y++) {
    for (let x = 0; x <= ICON_SIZE >> 1; x++) {
      if (next(y * ICON_SIZE + x) % 100 >= 52) continue;
      dots.push([x, y]);
      if (x !== ICON_SIZE - 1 - x) dots.push([ICON_SIZE - 1 - x, y]);
    }
  }
  return { hue, dots };
}

function icon(id) {
  const { hue, dots } = look(id);
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', `0 0 ${ICON_SIZE} ${ICON_SIZE}`);
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.setProperty('--hue', hue);
  for (const [x, y] of dots) {
    const dot = document.createElementNS(SVG, 'circle');
    dot.setAttribute('cx', x + 0.5);
    dot.setAttribute('cy', y + 0.5);
    dot.setAttribute('r', 0.44);
    svg.append(dot);
  }
  return svg;
}

function showOnMatrix(id) {
  if (!matrix.children.length) {
    matrix.append(...Array.from({ length: MATRIX_SIZE ** 2 }, () => document.createElement('i')));
  }
  const { hue, dots } = look(id);
  const edge = (MATRIX_SIZE - ICON_SIZE) / 2;
  const lit = new Set(dots.map(([x, y]) => (y + edge) * MATRIX_SIZE + x + edge));
  matrix.style.setProperty('--hue', hue);
  [...matrix.children].forEach((led, i) => led.classList.toggle('on', lit.has(i)));
}

// ---------- List ----------

function heading(plugin, title) {
  return el('div', { className: 'head' }, icon(plugin.id),
    el('div', {}, title, el('span', { className: 'meta' }, `by ${plugin.author}, version ${plugin.version}`)));
}

function card(plugin) {
  const node = el('article', { className: 'card' },
    heading(plugin, el('h2', {}, el('a', { href: `#${plugin.id}` }, plugin.name))),
    el('p', {}, plugin.description),
    el('div', { className: 'tags' }, ...plugin.permissions.map(id =>
      el('span', { className: `tag ${permission(id)[2]}` }, permission(id)[0]))));
  node.addEventListener('pointerenter', () => showOnMatrix(plugin.id));
  node.addEventListener('focusin', () => showOnMatrix(plugin.id));
  return node;
}

function createCard() {
  return el('article', { className: 'card create' },
    el('h2', {}, el('a', { href: GUIDE }, 'Create your own')),
    el('p', {}, 'A plugin is one short Lua script and a description. The guide shows how to write it and get it listed here.'));
}

function showList() {
  const query = byId('search').value.trim().toLowerCase();
  const shown = plugins.filter(plugin =>
    (!category || plugin.categories.includes(category)) &&
    `${plugin.name} ${plugin.description} ${plugin.author}`.toLowerCase().includes(query));
  byId('plugins').replaceChildren(...shown.map(card), createCard());
  byId('message').textContent = shown.length ? '' : 'No plugins match. Try another search or category.';
}

function showFilters() {
  const used = [...new Set(plugins.flatMap(plugin => plugin.categories))].sort();
  byId('filters').replaceChildren(...['', ...used].map(id => {
    const button = el('button', { type: 'button' }, id ? id[0].toUpperCase() + id.slice(1) : 'All plugins');
    button.setAttribute('aria-pressed', String(id === category));
    button.addEventListener('click', () => {
      category = id;
      for (const other of byId('filters').children) other.setAttribute('aria-pressed', String(other === button));
      showList();
    });
    return button;
  }));
}

// ---------- Plugin panel ----------

function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  downloads.push(url);
  return el('a', { className: 'button', href: url, download: name }, `Download ${name}`);
}

function closeButton() {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', 'M2 2l12 12M14 2 2 14');
  svg.append(path);
  const button = el('button', { type: 'button', className: 'close', onclick: () => dialog.close() }, svg);
  button.setAttribute('aria-label', 'Close');
  return button;
}

// The address ends in #<id> while a plugin is open, so it can be shared.
function showDetails() {
  downloads.forEach(url => URL.revokeObjectURL(url));
  downloads = [];
  const plugin = plugins.find(p => p.id === location.hash.slice(1));
  if (!plugin) {
    if (dialog.open) dialog.close();
    return;
  }
  const { source, signature, ...manifest } = plugin;
  dialog.style.setProperty('--hue', look(plugin.id).hue);
  dialog.replaceChildren(el('div', { className: 'sheet' },
    closeButton(),
    heading(plugin, el('h2', { id: 'details-title' }, plugin.name)),
    el('p', { className: 'lead' }, plugin.description),
    el('div', { className: 'actions' },
      download('plugin.json', JSON.stringify(manifest, null, 2) + '\n', 'application/json'),
      download('main.lua', source, 'text/plain')),
    el('h3', {}, 'What you get'),
    el('ul', { className: 'features' }, ...plugin.features.map(text => el('li', {}, text))),
    el('h3', {}, 'What it may do'),
    el('ul', { className: 'permissions' }, ...(plugin.permissions.length
      ? plugin.permissions.map(id => el('li', { className: permission(id)[2] }, permission(id)[1]))
      : [el('li', {}, 'Only write to its own log')])),
    el('details', {}, el('summary', {}, 'Read the source code'), el('pre', {}, el('code', {}, source)))));
  showOnMatrix(plugin.id);
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}

dialog.addEventListener('close', () => {
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
});
dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
window.addEventListener('hashchange', showDetails);
byId('search').addEventListener('input', showList);
showOnMatrix('bitplug');

try {
  const response = await fetch('index.json', { cache: 'no-cache' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  plugins = (await response.json()).plugins;
  showFilters();
  showList();
  showDetails();
} catch (error) {
  console.error(error);
  byId('message').textContent = 'The plugin list could not be loaded. Please try again later.';
}
