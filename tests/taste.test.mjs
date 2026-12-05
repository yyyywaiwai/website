import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

// Browser regressions run against the built site, without a server or requests to music providers.
const { chromium } = await import(process.env.PLAYWRIGHT_PATH || 'playwright-core').catch(error => {
  if (process.env.PLAYWRIGHT_PATH || error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
  return {};
});
const output = new URL('../dist/', import.meta.url);
const home = 'http://desktop.test/';
test('Desktop interactions in Chromium', { skip: !chromium && 'Set PLAYWRIGHT_PATH to the playwright-core entry point and install Chrome' }, async t => {
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  async function load(options) {
    const page = await browser.newPage(options);
    page.setDefaultTimeout(5_000);
    await page.route('**/*', route => {
      if (!route.request().url().startsWith(home)) return route.abort();
      const pathname = new URL(route.request().url()).pathname;
      return route.fulfill({ path: fileURLToPath(new URL('.' + (pathname === '/' ? '/index.html' : pathname), output)) });
    });
    await page.goto(home);
    return page;
  }

  await t.test('Switch windows, zoom, minimize, restore from Dock, and quit', async () => {
    const page = await load();
    const dock = id => page.locator(`#dock [data-open="${id}"]`);
    const action = (id, name) => page.locator(`#${id} [data-win-action="${name}"]`).click();
    const front = () => page.locator('[data-window][data-front]').getAttribute('id');
    assert.equal(await front(), 'projects');
    for (const surface of ['.menu-bar', '.finder-sidebar', '.settings-sidebar', '#dock']) {
      assert.match(await page.locator(surface).evaluate(el => globalThis.getComputedStyle(el).backdropFilter), /blur\(/, 'Built CSS preserves glass on ' + surface);
    }
    await action('projects', 'zoom');
    assert.ok((await page.locator('#projects').boundingBox()).x < 16, 'Zoomed Finder fills the desktop');
    await action('projects', 'zoom');
    await dock('about').click();
    assert.equal(await front(), 'about');
    const title = await page.locator('#about [data-drag]').boundingBox();
    const x = title.x + title.width / 2, y = title.y + title.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 60, y + 24);
    await page.mouse.up();
    assert.ok((await page.locator('#about [data-drag]').boundingBox()).x > title.x + 55, 'Title bar moves the window');
    await action('about', 'zoom');
    assert.equal(await page.locator('#about.is-zoomed').count(), 1);
    await action('about', 'zoom');
    assert.equal(await page.locator('#about.is-zoomed').count(), 0);
    await action('about', 'minimize');
    await page.locator('#about').waitFor({ state: 'hidden' });
    assert.notEqual(await page.locator('#about').getAttribute('data-minimized'), null);
    assert.equal(await front(), 'projects');
    assert.ok(await dock('about').getAttribute('data-running') !== null);
    const thumbnail = page.locator('#dock [data-restore="about"]');
    await thumbnail.click();
    await thumbnail.waitFor({ state: 'detached' });
    assert.equal(await front(), 'about');
    await dock('about').click();
    assert.equal(await front(), 'about', 'Clicking the active Dock icon leaves its window open');
    await action('about', 'close');
    await page.locator('#about').waitFor({ state: 'hidden' });
    assert.equal(await dock('about').getAttribute('data-running'), null);
    assert.equal(await front(), 'projects');
    await page.locator('.apple-mark').focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    assert.equal(await front(), 'about', 'Apple menu can open a window using the keyboard');
    await dock('music').click();
    assert.equal(await front(), 'music');
    assert.equal(await page.getByRole('link', { name: 'Apple Music', exact: true }).isVisible(), true);
    await action('music', 'close');
    await page.locator('#music').waitFor({ state: 'hidden' });
    assert.notEqual(await dock('music').getAttribute('data-running'), null, 'Closing the Music window keeps its app running');
    await page.close();
  });

  await t.test('Desktop windows resize from all eight edges and keep their manual frame when restored', async () => {
    const page = await load({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const finder = page.locator('#projects');
    const assertFrame = (actual, expected) => {
      for (const key of ['x', 'y', 'width', 'height']) {
        assert.ok(Math.abs(actual[key] - expected[key]) <= 2, `${key}: expected ${expected[key]}, got ${actual[key]}`);
      }
    };
    const resize = async (win, edge, dx, dy) => {
      const start = await win.boundingBox();
      const handle = await win.locator(`[data-resize="${edge}"]`).boundingBox();
      const x = handle.x + handle.width / 2, y = handle.y + handle.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + dx, y + dy, { steps: 3 });
      await page.mouse.up();
      const west = edge.includes('w'), north = edge.includes('n');
      assertFrame(await win.boundingBox(), {
        x: start.x + (west ? dx : 0), y: start.y + (north ? dy : 0),
        width: start.width + (west ? -dx : dx), height: start.height + (north ? -dy : dy),
      });
    };
    const preview = page.locator('#project-preview');
    const standardWidth = (await preview.boundingBox()).width;
    assert.ok(standardWidth >= 300 && standardWidth <= 325, 'Default Finder devotes roughly 320px to the project preview');
    assert.ok(await preview.locator('.info-description').evaluate(el => parseFloat(globalThis.getComputedStyle(el).fontSize) >= 14));
    for (const [id, moves] of [
      ['about', [['ne', 24, -24], ['s', 0, 20]]],
      ['settings', [['sw', -24, 24], ['n', 0, -20]]],
      ['music', [['e', 24, 0], ['w', -24, 0]]],
      ['projects', [['se', 44, 36], ['nw', 20, 16]]],
    ]) {
      await page.locator(`#dock [data-open="${id}"]`).click();
      const win = page.locator('#' + id);
      assert.equal(await win.locator('[data-resize]').count(), 8);
      for (const [edge, dx, dy] of moves) await resize(win, edge, dx, dy);
    }
    const manual = await finder.boundingBox();
    await finder.locator('[data-win-action="zoom"]').click();
    assert.ok((await finder.boundingBox()).width > manual.width);
    await finder.locator('[data-win-action="zoom"]').click();
    assertFrame(await finder.boundingBox(), manual);
    await finder.locator('[data-win-action="minimize"]').click();
    await finder.waitFor({ state: 'hidden' });
    await page.locator('#dock [data-restore="projects"]').click();
    assertFrame(await finder.boundingBox(), manual);

    const viaMenu = async action => {
      const menu = page.locator('.app-menus .menu').filter({ has: page.locator('[data-menu-action="grow"]') });
      await menu.locator('summary').press('Enter');
      await menu.locator(`[data-menu-action="${action}"]`).press('Enter');
      return (await finder.boundingBox()).width;
    };
    const grown = await viaMenu('grow');
    assert.ok(grown > manual.width && await viaMenu('shrink') < grown);
    await resize(finder, 'e', 620 - (await finder.boundingBox()).width, 0);
    const list = await page.locator('.finder-directory').boundingBox();
    const below = await preview.boundingBox();
    assert.ok(below.y >= list.y + list.height - 2 && below.width >= list.width - 2, 'Narrow Finder reflows its preview beneath the list');
    assert.ok(await preview.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await page.setViewportSize({ width: 690, height: 800 });
    await resize(finder, 'e', -24, 0);
    await page.close();
  });

  await t.test('The initial list exposes every complete project description without opening a folder', async () => {
    for (const options of [
      { viewport: { width: 1440, height: 900 } },
      { viewport: { width: 1024, height: 768 } },
      { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true },
    ]) {
      const page = await load(options);
      const rows = page.locator('#project-list [data-id]');
      assert.equal(await rows.count(), 6);
      if (!options.isMobile) {
        const last = await rows.last().boundingBox(), directory = await page.locator('.finder-directory').boundingBox();
        assert.ok(last.y + last.height <= directory.y + directory.height + 1, 'Desktop list fits all six summaries before scrolling');
      }
      for (const row of await rows.all()) {
        const comment = row.locator('summary .file-comment');
        await comment.scrollIntoViewIfNeeded();
        const description = (await row.locator('.project-info .info-description').textContent()).trim();
        assert.ok(description && (await comment.textContent()).trim() === description);
        assert.ok(await comment.evaluate(el => {
          const range = el.ownerDocument.createRange();
          range.selectNodeContents(el);
          const box = el.getBoundingClientRect();
          return box.height > 0 && [...range.getClientRects()].every(line => line.bottom <= box.bottom + 2 && line.right <= box.right + 2);
        }), 'All lines fit inside the comment, including at mobile width');
      }
      const last = rows.last().locator('summary .file-comment');
      assert.ok(await last.evaluate(el => {
        const b = el.getBoundingClientRect();
        return el.contains(el.ownerDocument.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
      }), 'Scrolling reveals the final description without changing the selection');
      assert.equal(await page.locator('#project-preview h3').textContent(), 'iMons');
      await page.close();
    }
  });

  await t.test('Finder selects files, filters and clears search', async () => {
    const page = await load();
    await page.locator('[data-id="AirQuickApp"] [data-pick]').click();
    assert.equal(await page.locator('#project-preview h3').textContent(), 'AirQuickApp');
    assert.equal(await page.locator('#project-preview a').count(), 3);
    await page.locator('[data-filter="macOS"]').click();
    assert.equal(await page.locator('.project-entry:visible').count(), 1);
    assert.equal(await page.locator('#project-preview h3').textContent(), 'Airlift Browser');
    await page.locator('[data-filter="all"]').click();
    await page.locator('#finder-view-toggle').click();
    await page.locator('[data-view="grid"]').click();
    assert.equal(await page.locator('#project-list').getAttribute('data-layout'), 'grid');
    await page.locator('#finder-search-toggle').click();
    await page.locator('#finder-search').fill('not-in-the-portfolio');
    assert.equal(await page.locator('#finder-empty').isVisible(), true);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.project-entry:visible').count(), 6);
    await page.close();
  });

  await t.test('Dragging the preview divider preserves the selection and keeps artwork clear of its text', async () => {
    const page = await load({ viewport: { width: 1440, height: 900 } });
    const pane = page.locator('#project-preview');
    const divider = page.getByRole('separator').and(page.locator('#finder-preview-splitter'));
    const paneWidth = async () => (await pane.boundingBox()).width;
    const defaultWidth = await paneWidth();
    assert.equal(await divider.getAttribute('aria-orientation'), 'vertical');
    async function drag(delta) {
      const rect = await divider.boundingBox();
      const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(Math.max(1, Math.min(1439, x + delta)), y, { steps: 4 });
      await page.mouse.up();
      return paneWidth();
    }
    async function assertLimit(bound, actualWidth) {
      const limit = await divider.getAttribute('aria-value' + bound);
      assert.equal(await divider.getAttribute('aria-valuenow'), limit);
      assert.ok(limit !== null && Math.abs(Number(limit) - actualWidth) <= 1, 'Announced limit matches the actual pane width');
    }
    async function assertPreview(title) {
      assert.equal(await pane.locator('h3').textContent(), title);
      await pane.locator('.info-art img').scrollIntoViewIfNeeded();
      const { spill, overlap, width } = await pane.evaluate(async el => {
        const art = el.querySelector('.info-art'), img = art.querySelector('img');
        await img.decode();
        const box = art.getBoundingClientRect(), pic = img.getBoundingClientRect();
        const spill = Math.max(box.left - pic.left, pic.right - box.right, box.top - pic.top, pic.bottom - box.bottom);
        const overlap = [...el.querySelectorAll('h3, .project-tags, .info-description')].some(text => {
          const range = el.ownerDocument.createRange();
          range.selectNodeContents(text);
          return [...range.getClientRects()].some(r => pic.left < r.right && pic.right > r.left && pic.top < r.bottom && pic.bottom > r.top);
        });
        return { spill, overlap, width: pic.height > 0 ? pic.width : 0 };
      });
      assert.ok(width > 0 && spill <= 0.5 && !overlap, `${title}: image overflow ${spill}px, text overlap ${overlap}`);
      return width;
    }
    let middle;
    for (const title of ['DeviceHubEnabler', 'アイコン.png']) {
      await page.setViewportSize({ width: 1440, height: 900 });
      if (title === 'DeviceHubEnabler') await page.locator('[data-id="DeviceHubEnabler"] [data-pick]').click();
      else {
        await page.locator('[data-id="iMons"] [data-pick]').dblclick();
        await page.locator('#finder-files [data-child="アイコン.png"] [data-image-file]').click();
        assert.ok(Math.abs(await paneWidth() - middle) <= 1, 'Changing the selected item retains the chosen width');
      }
      await assertPreview(title);
      const min = await drag(1440);
      await assertLimit('min', min);
      const smallImage = await assertPreview(title);
      const max = await drag(-1440);
      await assertLimit('max', max);
      assert.ok(await assertPreview(title) > smallImage, 'Enlarging the pane also enlarges its preview image');
      assert.ok(min < defaultWidth && max > defaultWidth, 'Horizontal dragging reaches both sides of the automatic width');
      const target = (min + defaultWidth) / 2;
      middle = await drag(max - target);
      assert.ok(Math.abs(middle - target) <= 2);
      await assertPreview(title);
      for (const width of [1000, 640]) {
        await page.setViewportSize({ width, height: 900 });
        await assertPreview(title);
        if (width === 640) assert.equal(await divider.isVisible(), false, 'No vertical divider when the preview moves below the list');
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await divider.press('ArrowLeft');
    assert.ok(await paneWidth() > middle);
    await divider.press('ArrowRight');
    assert.ok(Math.abs(await paneWidth() - middle) <= 1);
    await page.locator('#finder-preview-toggle').click();
    assert.equal(await divider.isVisible(), false);
    await page.locator('#finder-preview-toggle').click();
    assert.ok(Math.abs(await paneWidth() - middle) <= 1);
    await divider.dblclick();
    assert.ok(Math.abs(await paneWidth() - defaultWidth) <= 1, 'Double-click restores the automatic width');
    await divider.press('ArrowRight');
    await divider.press('Enter');
    assert.ok(Math.abs(await paneWidth() - defaultWidth) <= 1, 'Enter also restores the automatic width');
    await assertPreview('アイコン.png');
    await page.close();
  });

  await t.test('Each Finder view navigates into a folder and back without losing the selected layout', async () => {
    const page = await load();
    const folder = page.locator('[data-id="AirQuickApp"] [data-pick]');
    const currentFolder = () => page.locator('#project-browser').getAttribute('data-folder');
    const expanded = page.locator('[data-id="AirQuickApp"]');
    await expanded.locator('[data-expand]').click();
    assert.ok(!await currentFolder(), 'Disclosure alone does not navigate');
    assert.equal(await expanded.locator('[data-child]:visible').count(), 5, 'Description, artwork, and the three project links are exposed');
    await expanded.locator('[data-expand]').click();
    for (const view of ['grid', 'gallery', 'columns', 'gallery', 'list']) {
      await page.locator('#finder-view-toggle').click();
      await page.locator(`[data-view="${view}"]`).click();
      const sources = await page.locator('#project-list .file-name').evaluateAll(names => Promise.all(names.map(async name => {
        const [img, duplicate] = name.querySelectorAll('img');
        if (!img?.matches('.project-icon') || duplicate) return null;
        await img.decode();
        const { width, height } = img.getBoundingClientRect();
        return width > 0 && Math.abs(width - height) < 1 && parseFloat(globalThis.getComputedStyle(img).borderRadius) > 0 ? img.currentSrc : null;
      })));
      assert.equal(sources.length, 6);
      assert.ok(sources.every(Boolean) && new Set(sources).size === 6, `Each ${view} item has exactly one distinct, decoded, square, rounded project icon`);
      await folder.dblclick();
      assert.equal(await currentFolder(), 'AirQuickApp');
      assert.equal(await page.locator('#finder-title').textContent(), 'AirQuickApp');
      if (view === 'columns') {
        const row = page.locator('#finder-files [data-child]:has([data-image-file])');
        await row.scrollIntoViewIfNeeded();
        await row.locator('img').evaluate(image => image.decode());
        assert.ok((await row.boundingBox()).height <= 40, 'Loaded artwork stays in a compact file row');
      }
      const links = page.locator('#finder-files a[data-file-link]');
      assert.deepEqual((await links.evaluateAll(items => items.map(el => el.href))).sort(), [
        'https://airquick.yyyywaiwai.com/support/#app', 'https://apps.apple.com/us/app/airquickapp/id6831516280', 'https://github.com/yyyywaiwai/AirQuickApp',
      ]);
      await page.locator('#finder-back').click();
      assert.ok(!await currentFolder());
      assert.equal(await page.locator('#project-list').getAttribute('data-layout'), view);
    }
    await page.locator('#finder-forward').click();
    assert.equal(await currentFolder(), 'AirQuickApp');
    await page.locator('#finder-files [data-readme]').dblclick();
    assert.equal(await page.locator('#finder-readme').isVisible(), true);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#finder-readme').isVisible(), false);
    await page.locator('#finder-files [data-image-file]').dblclick();
    assert.equal(await page.locator('dialog[open] img').isVisible(), true);
    await page.keyboard.press('Escape');
    await page.locator('#finder-path-folder').click();
    assert.ok(!await currentFolder());
    await page.close();
  });

  await t.test('Space previews a folder or a web link without navigating, and restores the selection', async () => {
    const page = await load();
    const url = page.url();
    const folder = page.locator('[data-id="AirQuickApp"] [data-pick]');
    const dialog = page.locator('#finder-readme');
    await folder.click();
    await folder.press('Space');
    await dialog.waitFor({ state: 'visible' });
    await dialog.locator('#readme-art img').waitFor({ state: 'visible' });
    await page.keyboard.press('Space');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await folder.evaluate(el => el.matches(':focus') && !!el.closest('.file-selected')), true);

    await folder.dblclick();
    const link = page.locator('#finder-files [data-file-link]').first();
    await link.click();
    await link.press('Space');
    await dialog.waitFor({ state: 'visible' });
    assert.ok((await dialog.textContent()).includes(await link.getAttribute('href')));
    assert.equal(await dialog.getByRole('link').count(), 0, 'Quick Look shows the URL without activating it');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await link.evaluate(el => el.matches(':focus') && !!el.closest('.file-selected')), true);
    assert.equal(page.url(), url);
    assert.equal(page.context().pages().length, 1);
    await page.close();
  });

  await t.test('Finder tabs keep separate folders, view modes, and history', async () => {
    const page = await load();
    const tabs = page.locator('#finder-tabs [role="tab"]');
    const menu = async (label, selector) => {
      await page.locator('.app-menus summary').filter({ hasText: new RegExp('^' + label + '$') }).click();
      await page.locator('.app-menus ' + selector).click();
    };
    await page.locator('[data-id="AirQuickApp"] [data-pick]').click();
    await menu('ファイル', '[data-finder-command="open"]');
    await page.locator('#finder-new-tab').click();
    assert.equal(await tabs.count(), 2);
    assert.equal(await page.locator('#finder-title').textContent(), 'AirQuickApp', 'New tab starts in the same folder');
    await menu('移動', '[data-finder-command="parent"]');
    await menu('表示', '[data-finder-mode="gallery"]');
    await tabs.first().click();
    assert.equal(await page.locator('#finder-title').textContent(), 'AirQuickApp');
    assert.equal(await page.locator('#project-list').getAttribute('data-layout'), 'list');
    await tabs.first().press('ArrowRight');
    assert.equal(await page.locator('#project-list').getAttribute('data-layout'), 'gallery');
    await menu('移動', '[data-finder-command="back"]');
    assert.equal(await page.locator('#finder-title').textContent(), 'AirQuickApp');
    await menu('移動', '[data-finder-command="forward"]');
    assert.equal(await page.locator('#finder-title').textContent(), 'プロジェクト');
    await page.locator('#finder-tabs [data-close-tab]:visible').last().click();
    assert.equal(await tabs.count(), 1);
    assert.equal(await page.locator('#project-list').getAttribute('data-layout'), 'list');
    await page.close();
  });

  await t.test('Settings change real materials and Dock behavior and survive reload', async () => {
    const page = await load();
    const dockIcon = page.locator('#dock [data-open="settings"] img');
    await page.mouse.move(10, 50);
    const base = (await dockIcon.boundingBox()).width;
    await dockIcon.hover();
    await page.waitForFunction(base => globalThis.document.querySelector('#dock [data-open="settings"] img').getBoundingClientRect().width > base + 2, base);
    await page.locator('#dock [data-open="settings"]').click();
    const settings = page.locator('#desktop-settings');
    for (const [name, value] of [['theme', 'dark'], ['accent', 'purple']]) {
      await settings.locator(`label:has(input[name="${name}"][value="${value}"])`).click();
    }
    const menuPaint = () => page.locator('.menu-bar').evaluate(el => globalThis.getComputedStyle(el).backgroundColor);
    const beforeGlass = await menuPaint();
    await settings.locator('[name="glass"]').press('End');
    assert.notEqual(await menuPaint(), beforeGlass, 'Glass setting changes the menu bar material');
    await page.locator('[data-settings-page="wallpaper"]').click();
    await settings.locator('label:has(input[name="wallpaper"][value="dusk"])').click();
    await page.locator('[data-settings-page="dock"]').click();
    await settings.locator('[name="dockSize"]').press('Home');
    await settings.locator('[name="dockMagnification"]').press('Home');
    await settings.locator('[name="minimizeEffect"]').selectOption('scale');
    await settings.locator('[name="minimizeToApp"]').press('Space');
    await settings.locator('[name="indicators"]').press('Space');
    const dockItem = page.locator('#dock [data-open="settings"]');
    await page.mouse.move(10, 50);
    const off = (await dockIcon.boundingBox()).width;
    assert.equal((await dockItem.boundingBox()).width, 36);
    await dockIcon.hover();
    await page.evaluate(() => new Promise(resolve => globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(resolve))));
    assert.equal((await dockIcon.boundingBox()).width, off, 'At zero magnification the icon keeps its base size on hover');
    assert.equal(await dockItem.evaluate(el => globalThis.getComputedStyle(el, '::after').display), 'none');
    await page.locator('#settings [data-win-action="minimize"]').click();
    await page.locator('#settings').waitFor({ state: 'hidden' });
    assert.equal(await page.locator('#dock [data-restore="settings"]').isVisible(), false, 'When minimizing into an app icon, no second Dock target is shown');
    await dockItem.click();
    assert.equal(await page.locator('#settings[data-front]').isVisible(), true);
    await page.reload();
    const root = page.locator('html');
    for (const [name, value] of [['theme', 'dark'], ['accent', 'purple'], ['wallpaper', 'dusk'], ['indicators', 'false'], ['minimize-effect', 'scale'], ['minimize-to-app', 'true']]) {
      assert.equal(await root.getAttribute('data-' + name), value);
    }
    assert.deepEqual(await root.evaluate(el => ['--glass-tint', '--dock-size', '--dock-mag'].map(key => el.style.getPropertyValue(key))), ['1', '36px', '0']);
    await page.close();
  });

  await t.test('Phone Finder supports one-tap navigation, readable summaries, and Dock switching in both orientations', async () => {
    for (const viewport of [{ width: 320, height: 640 }, { width: 390, height: 844 }, { width: 844, height: 390 }, { width: 956, height: 440 }]) {
      const page = await load({ viewport, isMobile: true, hasTouch: true });
      const dock = id => page.locator(`#dock [data-open="${id}"]`);
      const touchTarget = async el => {
        const box = await el.boundingBox();
        assert.ok(box && box.width >= 44 && box.height >= 44, `${el} at ${viewport.width}px: expected 44px touch target, got ${box?.width} × ${box?.height}`);
      };
      const front = async id => {
        await page.locator(`#${id}[data-front]`).waitFor({ state: 'visible' });
        assert.equal(await page.locator('[data-window]:visible').count(), 1, 'The phone shows one app at a time');
        assert.equal(await dock(id).getAttribute('aria-current'), 'true');
        assert.ok(await page.locator(`#${id} .window-content`).evaluate((el, width) =>
          el.scrollWidth <= el.clientWidth + 1 && el.ownerDocument.documentElement.scrollWidth <= width, viewport.width));
      };
      await front('projects');
      assert.equal(await page.locator('#project-preview').isVisible(), false, 'Root list does not repeat the selected project on a phone');
      assert.equal(await page.locator('#dock .dock-label:visible').count(), 5, 'All apps and GitHub keep visible names');
      for (const link of await page.locator('#dock > a').all()) await touchTarget(link);
      const bar = await page.locator('#dock').boundingBox();
      assert.ok(bar.x >= 0 && bar.x + bar.width <= viewport.width + 1 && bar.y + bar.height <= viewport.height + 1, 'App switching stays within the viewport');
      assert.equal(await page.locator('#projects [data-resize]:visible, #projects .traffic-lights:visible').count(), 0);
      if (viewport.width === 320) {
        const win = page.locator('#projects'), box = await win.boundingBox();
        const cdp = await page.context().newCDPSession(page);
        const x = box.x + box.width - 2, y = box.y + box.height / 2;
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - 40, y }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        assert.deepEqual(await win.boundingBox(), box, 'An edge swipe never resizes a phone app');
        await page.locator('#finder-sidebar-toggle').tap();
        await page.locator('[data-filter="Tweak"]').tap();
        assert.equal(await page.locator('.project-entry:visible').count(), 2);
        await page.locator('#finder-sidebar-toggle').tap();
        await page.locator('[data-filter="all"]').tap();
      }
      const last = page.locator('[data-id="AirQuickTweak"] [data-pick]');
      await last.scrollIntoViewIfNeeded();
      await touchTarget(last);
      const summary = (await last.locator('.file-comment').textContent()).trim();
      assert.ok(summary);
      await last.tap();
      assert.equal(await page.locator('#project-browser').getAttribute('data-folder'), 'AirQuickTweak');
      const description = page.locator('#project-preview .info-description');
      assert.equal(await description.isVisible(), true);
      assert.equal((await description.textContent()).trim(), summary);
      assert.ok((await description.boundingBox()).y < (await page.locator('#finder-files').boundingBox()).y, 'Project context comes before its files');
      const back = page.locator('#finder-back');
      await touchTarget(back);
      await back.tap();
      assert.ok(!await page.locator('#project-browser').getAttribute('data-folder'));
      assert.ok(await last.evaluate(el => {
        const r = el.getBoundingClientRect();
        return el.contains(el.ownerDocument.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }), 'Back returns to the row that was opened, without scrolling to the top');

      if (viewport.width === 390) {
        await page.locator('#finder-view-toggle').tap();
        await page.locator('#finder-phone-forward').tap();
        assert.equal(await page.locator('#project-browser').getAttribute('data-folder'), 'AirQuickTweak');
        await back.tap();
        await page.locator('#finder-view-toggle').tap();
        await page.locator('[data-view="gallery"]').tap();
        await page.locator('[data-id="MioWidget"] [data-pick]').tap();
        assert.ok(!await page.locator('#project-browser').getAttribute('data-folder'), 'A gallery tap selects a project for preview');
        await page.locator('#finder-gallery-open').tap();
        assert.equal(await page.locator('#project-browser').getAttribute('data-folder'), 'MioWidget');
        await back.tap();
      }
      for (const id of ['settings', 'about', 'music', 'projects']) {
        await dock(id).tap();
        await front(id);
        if (id === 'settings') {
          assert.ok(!await page.locator('#settings-search').evaluate(el => el.matches(':focus')));
          await page.locator('[data-settings-page="dock"]').tap();
          assert.equal(await page.locator('[name="minimizeEffect"]').isVisible(), true);
          await page.locator('#settings-mobile-menu').tap();
          assert.equal(await page.locator('[data-settings-page="dock"]').isVisible(), true);
        }
      }
      await page.goBack();
      await front('music');
      await page.close();
    }
    const desktop = await load({ viewport: { width: 844, height: 390 } });
    assert.equal(await desktop.locator('#projects .traffic-lights').isVisible(), true, 'A short mouse viewport keeps desktop controls');
    assert.equal(await desktop.locator('#dock .dock-label:visible').count(), 0, 'Desktop Dock retains its icon-only layout');
    await desktop.locator('[data-id="AirQuickApp"] [data-pick]').click();
    assert.ok(!await desktop.locator('#project-browser').getAttribute('data-folder'), 'Mouse single-click selects without opening');
    await desktop.close();
  });

  await t.test('Reduced transparency and motion keep navigation functional without optical effects', async () => {
    const page = await load({ reducedMotion: 'reduce' });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setEmulatedMedia', { features: [
      { name: 'prefers-reduced-transparency', value: 'reduce' }, { name: 'prefers-reduced-motion', value: 'reduce' },
    ] });
    const dock = page.locator('#dock');
    for (const side of ['::before', '::after']) assert.equal(await dock.evaluate((el, pseudo) => globalThis.getComputedStyle(el, pseudo).content, side), 'none');
    for (const selector of ['#dock', '.menu-bar', '.finder-sidebar', '.settings-sidebar']) {
      const blur = await page.locator(selector).evaluate(el => globalThis.getComputedStyle(el).backdropFilter);
      assert.equal(blur, 'none', selector + ' is opaque in reduced transparency');
    }
    await page.locator('#projects [data-win-action="minimize"]').click();
    await page.locator('#projects').waitFor({ state: 'hidden' });
    await page.locator('#dock [data-restore="projects"]').click();
    assert.equal(await page.locator('#projects[data-front]').isVisible(), true);
    const moving = await page.evaluate(() => globalThis.document.getAnimations().some(a => a.playState === 'running'));
    assert.equal(moving, false, 'Reduce motion skips the minimize/restore animation');
    await page.close();
  });

  await t.test('Narrow screen and native file details work without JavaScript', async () => {
    const page = await load({ javaScriptEnabled: false, isMobile: true, hasTouch: true, viewport: { width: 320, height: 640 } });
    assert.equal(await page.locator('.menu-bar:visible, #dock:visible, .finder-toolbar button:visible').count(), 0, 'The static page has neither fixed phone navigation nor inert Finder controls');
    const file = page.locator('[data-id="AirQuickApp"]');
    await file.locator('summary').tap();
    const guide = file.getByRole('link', { name: '使い方を見る' });
    await guide.scrollIntoViewIfNeeded();
    assert.equal(await guide.evaluate(el => {
      const r = el.getBoundingClientRect();
      return el.contains(el.ownerDocument.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }), true, 'Native details expose a tappable guide without JavaScript');
    assert.equal(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= 320), true);
    await page.close();
  });
});
