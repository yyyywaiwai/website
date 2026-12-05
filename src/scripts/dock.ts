import '../dock.css';
import { phone } from '@/lib/phone';

const dock = document.querySelector<HTMLElement>('#dock')!;
const root = document.documentElement;
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const fine = matchMedia('(any-hover: hover) and (any-pointer: fine)');
const noThumbnails = matchMedia('(max-width: 576px)');
export const dockItem = (win: HTMLElement) => dock.querySelector<HTMLAnchorElement>(`a[data-open="${win.id}"]`)!;

let pointer = 0, active = false, strength = 0, frame = 0, room = 0;
function drawLens() {
  frame = 0;
  const target = active && fine.matches && !phone.matches && !reduce.matches ? 1 : 0;
  strength += (target - strength) * .3;
  if (Math.abs(target - strength) < .01 || reduce.matches || phone.matches) strength = target;
  const rect = dock.getBoundingClientRect();
  const cells = [...dock.children].filter((el): el is HTMLElement => el instanceof HTMLElement && !!el.offsetWidth)
    .map(el => ({ el, left: rect.left + el.offsetLeft, width: el.offsetWidth }));
  if (!cells.length) return;
  const radius = cells[0].width * 2.15;
  const limit = Math.max(0, (innerWidth - rect.width) / 2 + room - 7);
  const magnitude = Math.min(limit * 2 / radius, Number(root.style.getPropertyValue('--dock-mag') || .45) * 1.45 * strength);
  // Integrate a cosine lens around the pointer: the point under it stays put while both neighbours slide away.
  const shift = (x: number) => {
    const u = Math.max(-1, Math.min(1, (x - pointer) / radius));
    return magnitude * radius * .5 * (u + Math.sin(Math.PI * u) / Math.PI);
  };
  for (const { el, left, width } of cells) {
    const a = shift(left), b = shift(left + width);
    el.style.setProperty('--lens-x', ((a + b) / 2).toFixed(2) + 'px');
    el.style.setProperty('--lens-scale', (1 + (b - a) / width).toFixed(3));
  }
  room = Math.max(Math.abs(shift(cells[0].left)), Math.abs(shift(cells.at(-1)!.left + cells.at(-1)!.width)));
  dock.style.setProperty('--lens-room', room.toFixed(2) + 'px');
  if (strength !== target) scheduleLens();
}
function scheduleLens() { if (!frame) frame = requestAnimationFrame(drawLens); }
function leave() { active = false; scheduleLens(); }
dock.addEventListener('pointermove', e => {
  if (e.pointerType === 'touch' || phone.matches) return;
  pointer = e.clientX;
  active = true;
  scheduleLens();
});
dock.addEventListener('pointerleave', leave);
dock.addEventListener('pointercancel', leave);
window.addEventListener('blur', leave);
window.addEventListener('resize', leave);
reduce.addEventListener('change', leave);
phone.addEventListener('change', leave);

// A shadow tree keeps copied window IDs outside the document's ID namespace. Never load remote embeds for a thumbnail.
function thumbnail(win: HTMLElement) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.restore = win.id;
  const label = win.dataset.app!;
  button.setAttribute('aria-label', label + 'を戻す');
  const tip = document.createElement('span');
  tip.className = 'dock-tip';
  tip.textContent = label;
  const tile = document.createElement('span');
  tile.className = 'dock-tile';
  tile.setAttribute('aria-hidden', 'true');
  const preview = document.createElement('span');
  preview.className = 'dock-snapshot';
  const shadow = preview.attachShadow({ mode: 'closed' });
  document.head.querySelectorAll('link[rel="stylesheet"],style').forEach(css => shadow.append(css.cloneNode(true)));
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${win.offsetWidth} ${win.offsetHeight}`);
  svg.setAttribute('preserveAspectRatio', 'xMidYMax meet');
  svg.style.cssText = 'display:block;width:100%;height:100%';
  const object = document.createElementNS(svg.namespaceURI!, 'foreignObject');
  object.setAttribute('width', '100%');
  object.setAttribute('height', '100%');
  // Template content is inert while URLs and live media are removed.
  const template = document.createElement('template');
  template.innerHTML = win.outerHTML;
  const copy = template.content.firstElementChild as HTMLElement;
  copy.querySelectorAll('iframe,video,audio,script,link,source,img[src^="http"],[hidden]').forEach(el => el.remove());
  copy.inert = true;
  copy.setAttribute('aria-hidden', 'true');
  copy.style.cssText = 'position:relative;inset:auto;transform:none;box-shadow:none;max-width:none;max-height:none;width:100%;height:100%;pointer-events:none';
  object.append(copy);
  svg.append(object);
  shadow.append(svg);
  const badge = document.createElement('span');
  badge.className = 'dock-app-badge';
  badge.append(dockItem(win).querySelector('img')!.cloneNode());
  tile.append(preview, badge);
  button.append(tip, tile);
  dock.append(button);
  return button;
}
const sinkRect = (target: HTMLElement) => ((phone.matches && target.querySelector('img')) || target).getBoundingClientRect();
const previewFor = (win: HTMLElement) => dock.querySelector<HTMLButtonElement>(`[data-restore="${win.id}"]`);
const effects = new Map<HTMLElement, { animation: Animation; restoring: boolean; done: () => void }>();
function stopEffect(win: HTMLElement) {
  effects.get(win)?.animation.cancel();
  effects.delete(win);
}

function animateFold(win: HTMLElement, end: DOMRect, restore: boolean, done: () => void) {
  const current = effects.get(win);
  if (current && current.restoring !== restore && !reduce.matches) {
    current.restoring = restore;
    current.done = done;
    current.animation.reverse();
    return;
  }
  stopEffect(win);
  if (reduce.matches || !win.animate || end.width === 0) { done(); return; }
  const start = win.getBoundingClientRect(), base = new DOMMatrix(getComputedStyle(win).transform);
  const w = start.width, h = start.height, y = start.top - base.f;
  if (!w || !h) { done(); return; }
  const scale = Math.min(end.width / w, end.height / h);
  const destX = end.left + (end.width - w * scale) / 2, destY = end.bottom - h * scale;
  const genie = root.dataset.minimizeEffect !== 'scale';
  const frames = [0, .15, .3, .5, .7, .85, 1].map(t => {
    // Project the live window onto a tapered quadrilateral: its lower edge enters the Dock first.
    const top = genie ? t ** 1.65 : t, bottom = genie ? 1 - (1 - t) ** 1.7 : t;
    const topScale = 1 + (scale - 1) * top, bottomScale = 1 + (scale - 1) * bottom;
    const k = topScale / bottomScale;
    const a = base.e + (destX - start.left) * top, b = base.e + (destX - start.left) * bottom;
    const c = base.f + (destY - start.top) * top, d = start.bottom - y + (end.bottom - start.bottom) * bottom;
    const shape = [0, .125, .25, .375, .5, .625, .75, .875, 1].map(y => ({
      y: y * 100, inset: genie ? 16 * Math.sin(t * Math.PI) * Math.sin(y * Math.PI) ** 1.8 : 0,
    }));
    const sides = [...shape.map(p => `${p.inset}% ${p.y}%`), ...shape.reverse().map(p => `${100 - p.inset}% ${p.y}%`)];
    return { offset: t, transformOrigin: '0 0', clipPath: `polygon(${sides.join(',')})`,
      transform: `matrix3d(${[topScale,0,0,0,(k*b-a)/h,(k*d-c)/h,0,(k-1)/h,0,0,1,0,a,c,0,1].join(',')})`, zIndex: '10000' };
  });
  const effect = win.animate(frames, { duration: genie ? 390 : 240, easing: 'cubic-bezier(.33,.08,.49,1)', direction: restore ? 'reverse' : 'normal' });
  const state = { animation: effect, restoring: restore, done };
  effects.set(win, state);
  effect.onfinish = () => {
    if (effects.get(win) !== state) return;
    effects.delete(win);
    state.done();
  };
}

export function minimizeToDock(win: HTMLElement) {
  if (win.hasAttribute('data-minimized')) return;
  const target = root.dataset.minimizeToApp === 'true' || noThumbnails.matches || phone.matches ? dockItem(win) : thumbnail(win);
  win.dataset.minimized = '';
  win.inert = true;
  animateFold(win, sinkRect(target), false, () => { win.hidden = true; });
  scheduleLens();
}

export function restoreFromDock(win: HTMLElement) {
  if (!win.hasAttribute('data-minimized')) return;
  const preview = previewFor(win);
  const target = preview?.offsetWidth ? preview : dockItem(win);
  const rect = sinkRect(target);
  preview?.remove();
  delete win.dataset.minimized;
  win.inert = false;
  win.hidden = false;
  animateFold(win, rect, true, () => {});
  scheduleLens();
}

export function closeDockWindow(win: HTMLElement) {
  stopEffect(win);
  previewFor(win)?.remove();
  delete win.dataset.minimized;
  win.inert = false;
  win.hidden = true;
  // Finder and Music, unlike the single-window About and Settings apps, keep running with no open window.
  if (win.id !== 'projects' && win.id !== 'music') dockItem(win).removeAttribute('data-running');
  scheduleLens();
}
reduce.addEventListener('change', () => { if (reduce.matches) for (const { animation } of effects.values()) animation.finish(); });
