import { closeDockWindow, dockItem, minimizeToDock, restoreFromDock } from './dock';
import { phone } from '../lib/phone';

const space = document.querySelector<HTMLElement>('#desktop-space')!;
const windows = [...space.querySelectorAll<HTMLElement>('[data-window]')];
const menus = [...document.querySelectorAll<HTMLDetailsElement>('.menu')];
const activeApp = document.querySelector<HTMLElement>('#active-app')!;
const frameInput = matchMedia('(min-width: 721px), (any-pointer: fine)');
const canFrame = () => frameInput.matches && !phone.matches;
let layer = 1;

const front = () => windows.find(win => win.hasAttribute('data-front') && !win.hidden);
function activate(win?: HTMLElement) {
  for (const el of windows) {
    el.toggleAttribute('data-front', el === win);
    if (el === win) dockItem(el).setAttribute('aria-current', 'true');
    else dockItem(el).removeAttribute('aria-current');
  }
  if (win) {
    win.style.zIndex = String(++layer);
    dockItem(win).toggleAttribute('data-running', true);
  }
  activeApp.textContent = win?.dataset.app ?? 'Finder';
  document.querySelectorAll<HTMLButtonElement>('.menu-pop [data-menu-action]:not([data-menu-action="search"])').forEach(btn => { btn.disabled = !win; });
}
function openWindow(id: string, focus = true) {
  const win = windows.find(el => el.id === id);
  if (!win) return;
  restoreFromDock(win);
  win.hidden = false;
  activate(win);
  if (focus) win.focus({ preventScroll: true });
}
function dismiss(win: HTMLElement, close: boolean) {
  if (close) {
    closeDockWindow(win);
    win.classList.remove('is-zoomed');
    win.querySelector('[data-win-action="zoom"]')?.setAttribute('aria-pressed', 'false');
  } else minimizeToDock(win);
  const next = windows.filter(el => !el.hidden && !el.hasAttribute('data-minimized')).sort((a, b) => Number(b.style.zIndex) - Number(a.style.zIndex))[0];
  activate(next);
  (next ?? dockItem(win)).focus({ preventScroll: true });
  history.replaceState(null, '', next ? '#' + next.id : location.pathname + location.search);
}
function action(name: string, win = front()) {
  if (name === 'search') {
    openWindow('projects');
    if (location.hash !== '#projects') history.pushState(null, '', '#projects');
    document.querySelector<HTMLButtonElement>('[data-finder-search][aria-expanded="false"]')?.click();
    document.querySelector<HTMLInputElement>('#finder-search')?.focus();
  } else if (win) {
    if (name === 'zoom') {
      const zoomed = win.classList.toggle('is-zoomed');
      win.querySelector('[data-win-action="zoom"]')?.setAttribute('aria-pressed', String(zoomed));
    } else if (name === 'grow' || name === 'shrink') {
      if (!canFrame() || win.classList.contains('is-zoomed')) return;
      const bounds = space.getBoundingClientRect(), r = win.getBoundingClientRect(), step = name === 'grow' ? 1 : -1;
      const w = clamp(r.width + step * 80, Math.min(minWidth(win), r.width), bounds.width);
      const h = clamp(r.height + step * 48, Math.min(240, r.height), bounds.height);
      setFrame(win, r.left - bounds.left + (r.width - w) / 2, r.top - bounds.top + (r.height - h) / 2, w, h);
      win.focus({preventScroll:true});
    } else if (name === 'minimize' || name === 'close') dismiss(win, name === 'close');
  }
}
function closeMenus(except?: HTMLDetailsElement) {
  for (const menu of menus) if (menu !== except) menu.open = false;
}
const finderTargets: Record<string, string> = { back: '#finder-back', forward: '#finder-forward', parent: '#finder-path-folder' };
function syncFinderMenu(menu: HTMLDetailsElement) {
  const group = menu.querySelector<HTMLElement>('[data-finder-menu]');
  if (!group) return;
  group.hidden = front()?.id !== 'projects';
  if (group.hidden) return;
  for (const button of group.querySelectorAll<HTMLButtonElement>('[data-finder-command]')) {
    const cmd = button.dataset.finderCommand!;
    if (cmd === 'open') button.disabled = document.querySelector<HTMLElement>('#project-browser')!.dataset.canOpen !== 'true';
    else if (cmd === 'parent') button.disabled = !document.querySelector<HTMLElement>('#project-browser')!.dataset.folder;
    else button.disabled = document.querySelector<HTMLButtonElement>(finderTargets[cmd])!.disabled;
  }
  for (const button of group.querySelectorAll<HTMLElement>('[data-finder-mode]')) {
    button.setAttribute('aria-pressed', String(document.querySelector<HTMLElement>('#project-list')!.dataset.layout === button.dataset.finderMode));
  }
}
for (const menu of menus) {
  menu.addEventListener('toggle', () => {
    if (!menu.open) return;
    closeMenus(menu); syncFinderMenu(menu);
    const win = front();
    for (const button of menu.querySelectorAll<HTMLButtonElement>('[data-menu-action="grow"], [data-menu-action="shrink"]')) {
      button.disabled = !win || win.classList.contains('is-zoomed') || !canFrame();
    }
  });
  menu.addEventListener('pointerenter', e => {
    if (e.pointerType === 'mouse' && menus.some(other => other !== menu && other.open)) { closeMenus(menu); menu.open = true; }
  });
  menu.addEventListener('keydown', e => {
    if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    menu.open = true;
    syncFinderMenu(menu);
    const items = [...menu.querySelectorAll<HTMLElement>('a, button:not(:disabled)')].filter(item => item.getClientRects().length);
    const step = e.key === 'ArrowDown' ? 1 : -1;
    const i = items.indexOf(document.activeElement as HTMLElement);
    items[(i < 0 ? (step > 0 ? 0 : items.length - 1) : (i + step + items.length) % items.length)]?.focus();
  });
  menu.addEventListener('focusout', e => { if (!menu.contains(e.relatedTarget as Node | null)) menu.open = false; });
}
document.addEventListener('click', e => {
  if (!(e.target instanceof Element)) return;
  if (!e.target.closest('.menu summary')) closeMenus();
  const command = e.target.closest<HTMLButtonElement>('[data-finder-mode], [data-finder-command]');
  if (command && !command.disabled && front()?.id === 'projects') {
    const cmd = command.dataset.finderCommand;
    if (command.dataset.finderMode) document.dispatchEvent(new CustomEvent('finder:view', { detail: command.dataset.finderMode }));
    else if (cmd === 'open') document.dispatchEvent(new Event('finder:open'));
    else if (cmd) document.querySelector<HTMLButtonElement>(finderTargets[cmd])?.click();
    if (!document.querySelector('dialog[open]') && !front()?.contains(document.activeElement)) front()?.focus({preventScroll:true});
    return;
  }
  const opener = e.target.closest<HTMLElement>('[data-open], [data-restore]');
  if (opener && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
    e.preventDefault();
    const id = (opener.dataset.open ?? opener.dataset.restore)!;
    openWindow(id);
    if (location.hash !== '#' + id) history.pushState(null, '', '#' + id);
    return;
  }
  const control = e.target.closest<HTMLElement>('[data-win-action], [data-menu-action]');
  if (control) action((control.dataset.winAction ?? control.dataset.menuAction)!, control.closest<HTMLElement>('[data-window]') ?? front());
});
window.addEventListener('hashchange', () => openWindow(location.hash.slice(1) || 'projects'));
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.defaultPrevented) return;
  const menu = menus.find(el => el.open);
  if (menu) { closeMenus(); menu.querySelector('summary')!.focus(); }
});
for (const win of windows) {
  const raise = () => { if (!win.hidden && !win.inert && !win.hasAttribute('data-front')) activate(win); };
  win.addEventListener('focusin', raise);
  win.addEventListener('pointerdown', raise, true);
}
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
const minWidth = (win: HTMLElement) => win.id === 'about' ? 280 : 340;
function setFrame(win: HTMLElement, x: number, y: number, w: number, h: number) {
  win.style.setProperty('--frame-x', x + 'px');
  win.style.setProperty('--frame-y', y + 'px');
  win.style.setProperty('--frame-w', w + 'px');
  win.style.setProperty('--frame-h', h + 'px');
  win.dataset.framed = '';
}
type Drag = { win: HTMLElement; edge: string; id: number; x: number; y: number; rect: DOMRect; bounds: DOMRect };
let drag: Drag | undefined;
space.dataset.interactive = '';
space.addEventListener('pointerdown', e => {
  if (!e.isPrimary || e.button !== 0 || !canFrame() || !(e.target instanceof Element) || e.target.closest('button,a,input,select,summary')) return;
  const handle = e.target.closest<HTMLElement>('[data-drag],[data-resize]');
  const win = handle?.closest<HTMLElement>('[data-window]');
  if (!win || !handle || win.classList.contains('is-zoomed')) return;
  for (const animation of win.getAnimations()) animation.finish();
  drag = { win, edge: handle.dataset.resize ?? '', id: e.pointerId, x: e.clientX, y: e.clientY, rect: win.getBoundingClientRect(), bounds: space.getBoundingClientRect() };
  e.preventDefault();
  handle.setPointerCapture(e.pointerId);
});
space.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id) return;
  const { win, edge, rect, bounds } = drag, dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!edge) {
    setFrame(win, rect.left - bounds.left + dx, rect.top - bounds.top + dy, rect.width, rect.height);
    return;
  }
  const minW = Math.min(minWidth(win), rect.width), minH = Math.min(240, rect.height);
  const l = edge.includes('w') ? clamp(rect.left + dx, bounds.left, rect.right - minW) : rect.left;
  const r = edge.includes('e') ? clamp(rect.right + dx, rect.left + minW, bounds.right) : rect.right;
  const t = edge.includes('n') ? clamp(rect.top + dy, bounds.top, rect.bottom - minH) : rect.top;
  const b = edge.includes('s') ? clamp(rect.bottom + dy, rect.top + minH, bounds.bottom) : rect.bottom;
  setFrame(win, l - bounds.left, t - bounds.top, r - l, b - t);
});
space.addEventListener('lostpointercapture', e => { if (drag?.id === e.pointerId) drag = undefined; });
space.addEventListener('dblclick', e => {
  if (canFrame() && e.target instanceof Element && e.target.closest('[data-drag]') && !e.target.closest('button,a,input')) action('zoom', e.target.closest<HTMLElement>('[data-window]') ?? front());
});
phone.addEventListener('change', () => {
  if (phone.matches && !front()) openWindow('projects', false);
  closeMenus();
});
const clock = document.querySelector<HTMLTimeElement>('#menu-clock')!;
const dayFormat = new Intl.DateTimeFormat('ja-JP', { month: 'numeric', day: 'numeric', weekday: 'short' });
const timeFormat = new Intl.DateTimeFormat('ja-JP', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function tick() {
  const now = new Date();
  clock.textContent = dayFormat.format(now) + ' ' + timeFormat.format(now);
  clock.dateTime = now.toISOString();
}
tick();
window.setInterval(tick, 15000);
const network = document.querySelector<HTMLElement>('.online-icon')!;
function networkState() {
  network.classList.toggle('offline', !navigator.onLine);
  network.title = navigator.onLine ? 'オンライン' : 'オフライン';
  network.setAttribute('aria-label', network.title);
}
networkState();
window.addEventListener('online', networkState);
window.addEventListener('offline', networkState);
openWindow(windows.some(w => '#' + w.id === location.hash) ? location.hash.slice(1) : 'projects', false);
