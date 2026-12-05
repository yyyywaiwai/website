import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../src/components/PreferencesBoot.astro', import.meta.url), 'utf8');
const script = source.match(/<script is:inline>([\s\S]*?)<\/script>/)[1];
class Input {
  constructor(name, value, type = 'radio') { Object.assign(this, { name, value, type }); }
}
class Select { constructor(name, value) { Object.assign(this, { name, value, type: 'select-one' }); } }
const load = (saved) => {
  const os = Object.assign(new EventTarget(), { matches: false });
  const properties = new Map();
  const root = { dataset: {}, style: { setProperty: (name, value) => properties.set(name, value) } };
  const inputs = [
    new Input('theme', 'dark'), new Input('theme', 'system'), new Input('accent', 'pink'), new Input('wallpaper', 'dusk'),
    new Input('glass', '35', 'range'), new Input('dockSize', '54', 'range'), new Input('indicators', 'on', 'checkbox'), new Input('dockMagnification', '45', 'range'),
    new Select('minimizeEffect', 'genie'), new Input('minimizeToApp', 'on', 'checkbox'),
  ];
  const listeners = new Map();
  const form = { addEventListener: (type, fn) => listeners.set(type, fn), querySelectorAll: () => inputs };
  const document = Object.assign(new EventTarget(), { documentElement: root, getElementById: () => form });
  const localStorage = saved && { getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value) };
  runInNewContext(script, { document, Event, HTMLInputElement: Input, HTMLSelectElement: Select, localStorage, matchMedia: () => os });
  return { root, os, inputs, properties, start: () => document.dispatchEvent(new Event('DOMContentLoaded')),
    update: (target, type = 'change') => listeners.get(type)({ target, type }) };
};

test('Settings apply before paint, follow the system only in auto mode, and survive reload', () => {
  const saved = new Map([['desktop.theme', 'invalid']]);
  const first = load(saved);
  assert.deepEqual(first.root.dataset, { theme: 'light', accent: 'blue', wallpaper: 'coast', glass: '35', dockSize: '54', indicators: 'true', dockMagnification: '45', minimizeEffect: 'genie', minimizeToApp: 'false' });
  assert.equal(first.properties.get('--glass-tint'), '0.35');
  assert.equal(first.properties.get('--dock-size'), '54px');
  assert.equal(first.properties.get('--dock-mag'), '0.45');
  first.os.matches = true;
  first.os.dispatchEvent(new Event('change'));
  assert.equal(first.root.dataset.theme, 'dark');
  first.start();
  const [dark, auto, accent, wallpaper, glass, dock, indicators, magnify, effect, toApp] = first.inputs;
  assert.ok(auto.checked && indicators.checked);
  first.update(dark);
  first.update(accent);
  first.update(wallpaper);
  first.os.matches = false;
  first.os.dispatchEvent(new Event('change'));
  assert.equal(first.root.dataset.theme, 'dark');
  glass.value = '0';
  first.update(glass, 'input');
  assert.equal(first.properties.get('--glass-tint'), '0', 'Dragging updates the page immediately');
  assert.equal(saved.has('desktop.glass'), false, 'Dragging does not write to storage until committed');
  first.update(glass);
  dock.value = '64';
  first.update(dock);
  indicators.checked = false;
  first.update(indicators);
  magnify.value = '0';
  first.update(magnify);
  effect.value = 'scale';
  toApp.checked = true;
  first.update(effect);
  first.update(toApp);
  const second = load(saved);
  assert.deepEqual(second.root.dataset, { theme: 'dark', accent: 'pink', wallpaper: 'dusk', glass: '0', dockSize: '64', indicators: 'false', dockMagnification: '0', minimizeEffect: 'scale', minimizeToApp: 'true' });
  assert.equal(second.properties.get('--dock-size'), '64px');
  assert.equal(second.properties.get('--dock-mag'), '0');
  second.start();
  assert.deepEqual(second.inputs.map(input => ['radio', 'checkbox'].includes(input.type) ? input.checked : input.value), [true, false, true, true, '0', '64', false, '0', 'scale', true]);
});

test('Invalid persisted values fall back to defaults; unavailable storage still allows changes', () => {
  for (const [glass, dock] of [['101', '35'], ['-1', '65'], ['2.5', '48px'], ['', 'Infinity']]) {
    const next = load(new Map([['desktop.glass', glass], ['desktop.dockSize', dock], ['desktop.dockMagnification', glass], ['desktop.indicators', 'corrupt'], ['desktop.minimizeEffect', 'off'], ['desktop.minimizeToApp', 'on'], ['desktop.accent', 'unknown']]));
    assert.equal(next.properties.get('--glass-tint'), '0.35');
    assert.equal(next.properties.get('--dock-size'), '54px');
    assert.equal(next.properties.get('--dock-mag'), '0.45');
    assert.equal(next.root.dataset.indicators, 'true');
    assert.equal(next.root.dataset.minimizeEffect, 'genie');
    assert.equal(next.root.dataset.minimizeToApp, 'false');
    assert.equal(next.root.dataset.accent, 'blue');
  }
  const blocked = load(null);
  blocked.start();
  const [dark, , , , glass, dock, indicators, magnify] = blocked.inputs;
  glass.value = '100';
  dock.value = '36';
  indicators.checked = false;
  magnify.value = '100';
  for (const input of [dark, glass, dock, indicators, magnify]) blocked.update(input);
  assert.equal(blocked.root.dataset.theme, 'dark');
  assert.equal(blocked.properties.get('--glass-tint'), '1');
  assert.equal(blocked.properties.get('--dock-size'), '36px');
  assert.equal(blocked.properties.get('--dock-mag'), '1');
  assert.equal(blocked.root.dataset.indicators, 'false');
});
