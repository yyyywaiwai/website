import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const output = new URL('../dist/', import.meta.url);
assert.ok(existsSync(new URL('index.html', output)), 'Run npm run build before npm test');
const html = readFileSync(new URL('index.html', output), 'utf8');
// ponytail: this checks our generated HTML; use an HTML parser for arbitrary input.
const attributes = (tag) => Object.fromEntries(
  [...tag.matchAll(/\s([\w:-]+)(?:="([^"]*)")?/g)].map((match) => [match[1], match[2] ?? '']),
);
const tags = (name) => [...html.matchAll(new RegExp(`<${name}\\b(?:"[^"]*"|'[^']*'|[^'">])*>`, 'g'))].map((match) => attributes(match[0]));

test('Static desktop preserves metadata, accessible project files, and external links', () => {
  assert.match(html, /<html lang="ja">/);
  assert.match(html, /<title>yyyywaiwai \| Personal Lab<\/title>/);
  assert.equal([...html.matchAll(/<h1\b/g)].length, 1);
  const metadata = Object.fromEntries(tags('meta').map((tag) => [tag.name ?? tag.property, tag.content]));
  assert.match(metadata.generator, /^Astro v/);
  assert.match(metadata.description, /yyyywaiwaiのポートフォリオ/);
  assert.equal(metadata['og:description'], metadata.description);
  assert.equal(metadata['og:url'], 'https://yyyywaiwai.com/');
  assert.equal(metadata['og:locale'], 'ja_JP');
  assert.equal(metadata['og:image'], 'https://yyyywaiwai.com/icon.jpg');
  assert.equal(metadata['twitter:card'], 'summary');
  assert.equal(tags('link').find((tag) => tag.rel === 'canonical')?.href, 'https://yyyywaiwai.com/');

  const projects = [
    ['iMons', 'https://imons.yyyywaiwai.com/'],
    ['MioWidget', 'https://apps.apple.com/jp/app/miowidget/id6758489056'],
    ['Airlift Browser', 'https://github.com/yyyywaiwai/airliftbrowser'],
    ['DeviceHubEnabler', 'https://github.com/yyyywaiwai/DeviceHubEnabler'],
    ['AirQuickApp', 'https://apps.apple.com/us/app/airquickapp/id6831516280'],
    ['AirQuickTweak', 'https://airquick.yyyywaiwai.com/support/#tweak'],
  ];
  const articles = [...html.matchAll(/<article\b[\s\S]*?<\/article>/g)].map((match) => match[0]);
  assert.equal(articles.length, projects.length);
  for (const [index, [title, url]] of projects.entries()) {
    assert.ok(articles[index].replaceAll('<wbr>', '').includes(`<h3>${title}</h3>`), `Project title: ${title}`);
    assert.ok(articles[index].includes(`href="${url}"`), `Project link: ${title}`);
    if (title === 'AirQuickApp') assert.ok(articles[index].includes('href="https://airquick.yyyywaiwai.com/support/#app"'), 'AirQuickApp guide link');
    assert.match(articles[index], /<details\b[\s\S]*?<summary\b/, 'Each file can be opened without JavaScript');
    assert.match(articles[index], /<img\b[^>]*alt="[^"]+"/, 'Each file has a labeled preview');
  }
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(new Set(ids).size, ids.length, 'IDs are unique');
  for (const link of tags('a')) {
    if (link.href?.startsWith('#')) assert.ok(ids.includes(link.href.slice(1)), `Anchor target: ${link.href}`);
    if (link.target === '_blank') {
      const rel = link.rel?.split(/\s+/) ?? [];
      assert.ok(rel.includes('noopener') && rel.includes('noreferrer'), `External link rel: ${link.href}`);
    }
  }
  for (const repository of ['IIJWidget', 'AirQuickApp', 'AirQuickTweak']) {
    assert.ok(tags('a').some((link) => link.href === `https://github.com/yyyywaiwai/${repository}`), `Source link: ${repository}`);
  }
  assert.doesNotMatch(html, /<astro-island\b|id="root"|Mui[A-Z]|data-emotion=|hydrateRoot|createRoot\(/);
});

test('Referenced local styles, scripts, and responsive images exist', () => {
  const references = new Set([...html.matchAll(/\/sf-symbols\/[\w.]+\.png/g)].map(match => match[0]));
  for (const tag of [...tags('script'), ...tags('link'), ...tags('img'), ...tags('source'), ...tags('button')]) {
    for (const key of ['src', 'href']) if (tag[key]) references.add(tag[key]);
    for (const item of tag.srcset?.split(',') ?? []) references.add(item.trim().split(/\s+/)[0]);
  }
  let localCount = 0;
  for (const reference of references) {
    if (!reference.startsWith('/') || reference.startsWith('//')) continue;
    const file = new URL(`.${new URL(reference, 'https://yyyywaiwai.com').pathname}`, output);
    assert.ok(existsSync(file), `Built asset: ${reference}`);
    localCount++;
  }
  assert.ok(localCount >= 7, 'Checks the stylesheet and project images');
});


test('Dock and menu launch named windows; only Finder starts open', () => {
  const windows = tags('section').filter(tag => 'data-window' in tag);
  const ids = ['about', 'music', 'projects', 'settings'];
  assert.deepEqual(windows.map(tag => tag.id).sort(), ids);
  assert.deepEqual(windows.filter(tag => !('hidden' in tag)).map(tag => tag.id), ['projects']);
  const dock = html.match(/<nav\b[^>]*\bid="dock"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
  assert.ok(dock, 'Dock is a navigation landmark');
  assert.deepEqual([...dock.matchAll(/\bdata-open="([^"]+)"/g)].map(match => match[1]).sort(), ids);
  for (const anchor of tags('a').filter(tag => 'data-open' in tag)) {
    assert.ok(ids.includes(anchor['data-open']));
    assert.equal(anchor.href, '#' + anchor['data-open']);
  }
  for (const window of windows) assert.ok(window['aria-label'], 'Every window has an accessible name');
  const buttons = tags('button').filter(tag => 'data-win-action' in tag);
  for (const action of ['close', 'minimize', 'zoom']) {
    const named = buttons.filter(tag => tag['data-win-action'] === action && tag['aria-label']);
    assert.equal(named.length, windows.length, `Each window provides an accessible ${action} action`);
  }
  for (const url of ['https://x.com/yyyyyy_public', 'https://discord.com/invite/DfRhN8uFjX']) {
    assert.ok(tags('a').some(tag => tag.href === url), `Profile link remains reachable: ${url}`);
  }
});
