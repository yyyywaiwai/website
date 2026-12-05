import { phone } from '@/lib/phone';

const finder = document.querySelector<HTMLElement>('#project-browser')!;
const el = <T extends HTMLElement = HTMLElement>(id: string) => finder.querySelector<T>('#' + id)!;
const list = el('project-list'), detail = el('finder-detail'), preview = el('project-preview'), gallery = el('finder-gallery');
const directory = list.closest<HTMLElement>('.finder-directory')!;
const workspace = el('finder-workspace'), splitter = el('finder-preview-splitter');
const search = el<HTMLInputElement>('finder-search'), searchBar = el('finder-searchbar');
const viewToggle = el<HTMLButtonElement>('finder-view-toggle'), menu = el('finder-view-menu');
const previewToggle = el<HTMLButtonElement>('finder-preview-toggle');
const sidebarToggle = el('finder-sidebar-toggle'), searchToggle = el('finder-search-toggle');
const back = el<HTMLButtonElement>('finder-back'), forward = el<HTMLButtonElement>('finder-forward');
const readme = el<HTMLDialogElement>('finder-readme');
const folders = [...list.querySelectorAll<HTMLElement>('.project-entry')];
const byName = new Map(folders.map(row => [row.dataset.id!, row]));
const filters = [...finder.querySelectorAll<HTMLButtonElement>('[data-filter]')];
const viewButtons = [...menu.querySelectorAll<HTMLButtonElement>('[data-view]')];
const views = viewButtons.map(button => button.dataset.view!);
type Place = { filter: string; folder: string; project: string; query: string; scroll?: number; stripScroll?: number };
type Tab = { id: number; locations: Place[]; cursor: number; view: string; expanded: Set<string>; searchOpen: boolean; previewOpen: boolean };
const initial: Place = { filter: 'all', folder: '', project: folders[0].dataset.id!, query: '' };
let tab: Tab = { id: 1, locations: [initial], cursor: 0, view: 'list', expanded: new Set(), searchOpen: false, previewOpen: true };
const tabs = [tab];
let nextId = 2;
const here = () => tab.locations[tab.cursor];
const inputTarget = (target: Element | null) => target?.closest('input,textarea,[contenteditable="true"]');
const projectInfo = (name: string) => byName.get(name)?.querySelector<HTMLElement>('details > .project-info');
const visibleRows = () => [...list.querySelectorAll<HTMLElement>('[data-pick]')].filter(row => row.getClientRects().length > 0);
const closeSidebar = () => {
  finder.classList.remove('sidebar-open');
  sidebarToggle.setAttribute('aria-expanded', 'false');
};
function closeMenu(focus = false) {
  menu.hidden = true;
  viewToggle.setAttribute('aria-expanded', 'false');
  if (focus) viewToggle.focus();
}
function focusSelection() {
  if (here().folder) { detail.focus({preventScroll: true}); return; }
  const rows = visibleRows();
  (rows.find(r => r.closest<HTMLElement>('[data-id]')?.dataset.id === here().project) ?? rows[0] ?? searchToggle).focus({preventScroll: true});
}
function showInfo(target: HTMLElement, name: string) {
  if (target.dataset.owner === name) return;
  target.dataset.owner = name;
  const info = projectInfo(name);
  target.replaceChildren();
  if (!info) return;
  const copy = info.cloneNode(true) as HTMLElement;
  if (target === detail || target === preview) {
    const links = byName.get(name)!.querySelector('.row-links')!.cloneNode(true) as HTMLElement;
    links.className = 'info-links';
    copy.querySelector('.info-art')!.before(links);
  }
  target.append(copy);
}
const tabList = el('finder-tabs');
function syncTabs() {
  el('finder-tabbar').hidden = false;
  for (const old of [...tabList.children] as HTMLElement[]) if (!tabs.some(t => t.id === Number(old.dataset.tabId))) old.remove();
  el('finder-workspace').setAttribute('role', 'tabpanel');
  el('finder-workspace').setAttribute('aria-labelledby', 'finder-tab-' + tab.id);
  for (const t of tabs) {
    let slot = tabList.querySelector<HTMLElement>('[data-tab-id="' + t.id + '"]');
    if (!slot) {
      slot = (el<HTMLTemplateElement>('finder-tab-template').content.firstElementChild!.cloneNode(true)) as HTMLElement;
      slot.dataset.tabId = String(t.id); tabList.append(slot);
    }
    const place = t.locations[t.cursor], button = slot.querySelector<HTMLButtonElement>('[role="tab"]')!;
    const label = place.folder || (place.filter === 'all' ? 'プロジェクト' : place.filter);
    button.id = 'finder-tab-' + t.id;
    button.textContent = label; button.title = label; button.tabIndex = t === tab ? 0 : -1;
    button.setAttribute('aria-selected', String(t === tab));
    const close = slot.querySelector<HTMLButtonElement>('[data-close-tab]')!;
    close.hidden = tabs.length === 1; close.setAttribute('aria-label', label + 'のタブを閉じる');
  }
}
function render() {
  const s = here(), view = tab.view;
  syncTabs();
  searchBar.hidden = !tab.searchOpen;
  searchToggle.setAttribute('aria-expanded', String(tab.searchOpen));
  if (search.value !== s.query) search.value = s.query;
  finder.classList.toggle('preview-off', !tab.previewOpen);
  previewToggle.setAttribute('aria-pressed', String(tab.previewOpen));
  const q = s.query.trim().toLowerCase();
  const matches = folders.filter(row => {
    const tags = row.dataset.tags!.split(' ');
    row.hidden = !(s.filter === 'all' || tags.includes(s.filter)) || (!s.folder && !row.textContent!.toLowerCase().includes(q));
    return !row.hidden;
  });
  if (!s.folder && !matches.some(r => r.dataset.id === s.project)) {
    s.project = matches[0]?.dataset.id ?? '';
  }
  const inDetail = Boolean(s.folder);
  finder.dataset.view = view;
  finder.dataset.folder = s.folder;
  list.dataset.layout = view;
  directory.hidden = inDetail;
  detail.hidden = !inDetail;
  const hasPreview = !inDetail && view !== 'list';
  preview.hidden = splitter.hidden = previewToggle.hidden = !hasPreview;
  viewToggle.disabled = inDetail && !phone.matches;
  if (inDetail) detail.setAttribute('aria-label', s.folder + 'の詳細');
  showInfo(detail, s.folder);
  for (const row of folders) {
    const name = row.dataset.id!, active = s.project === name;
    row.classList.toggle('file-selected', active);
    const pick = row.querySelector<HTMLElement>('[data-pick]')!;
    pick.setAttribute('role', 'button');
    pick.setAttribute('aria-pressed', String(active));
    pick.setAttribute('aria-controls', hasPreview ? 'project-preview finder-detail' : 'finder-detail');
    const open = !s.folder && view === 'list' && tab.expanded.has(name);
    const disclosure = row.querySelector<HTMLButtonElement>('[data-expand]')!;
    disclosure.setAttribute('aria-expanded', String(open));
    disclosure.setAttribute('aria-label', name + (open ? 'をたたむ' : 'を展開'));
    const tree = row.querySelector<HTMLElement>('.folder-children')!;
    tree.hidden = !open;
    showInfo(tree, open ? name : '');
  }
  for (const btn of filters) btn.setAttribute('aria-pressed', String(btn.dataset.filter === s.filter));
  for (const btn of viewButtons) {
    btn.disabled = inDetail;
    btn.setAttribute('aria-checked', String(btn.dataset.view === view));
  }
  viewToggle.setAttribute('aria-label', '表示方法：' + viewButtons.find(b => b.dataset.view === view)!.querySelector('span:not([aria-hidden])')!.textContent);
  for (const icon of viewToggle.querySelectorAll<HTMLElement>('[data-view-symbol]')) icon.hidden = icon.dataset.viewSymbol !== view;
  const parent = s.filter === 'all' ? 'プロジェクト' : s.filter;
  el('finder-title').textContent = s.folder || parent;
  el('finder-folder-name').textContent = s.folder || (s.filter === 'all' ? 'アプリとツール' : s.filter + 'のプロジェクト');
  const crumb = el('finder-current-crumb');
  crumb.hidden = !s.folder;
  crumb.lastElementChild!.textContent = s.folder;
  el('finder-path-folder').textContent = parent;
  const count = matches.length;
  el('finder-count').hidden = inDetail;
  el('finder-count').textContent = count + (s.project && count ? '項目中の1項目を選択' : '項目');
  el('finder-empty').hidden = count !== 0;
  back.disabled = tab.cursor === 0 && !(phone.matches && inDetail);
  forward.disabled = tab.cursor === tab.locations.length - 1;
  el('finder-phone-forward').hidden = forward.disabled;
  finder.dataset.canOpen = String(Boolean(s.project && !inDetail));
  const visibleGallery = !inDetail && view === 'gallery' && Boolean(s.project);
  el('finder-gallery-open').hidden = !phone.matches || !visibleGallery;
  gallery.hidden = !visibleGallery;
  const galleryName = visibleGallery ? s.project : '';
  if (gallery.dataset.owner !== galleryName) {
    gallery.dataset.owner = galleryName;
    const info = projectInfo(galleryName);
    gallery.replaceChildren(...(info ? [info.querySelector('img')!.cloneNode(), info.querySelector('h3')!.cloneNode(true)] : []));
  }
  showInfo(preview, hasPreview ? s.project : '');
}
function select(project: string) {
  if (here().project === project) return;
  here().project = project;
  render();
}
function scroller() {
  const pane = here().folder ? detail : directory;
  return ['auto', 'scroll'].includes(getComputedStyle(pane).overflowY) ? pane : workspace;
}
function saveScroll() {
  here().scroll = scroller().scrollTop;
  here().stripScroll = list.scrollLeft;
}
function restoreScroll() {
  scroller().scrollTop = here().scroll ?? 0;
  list.scrollLeft = here().stripScroll ?? 0;
}
function visit(filter: string, folder: string, project = folder || here().project) {
  const s = here();
  if (s.folder === folder && s.filter === filter && !s.query) return;
  saveScroll();
  tab.locations.splice(++tab.cursor, Infinity, { filter, folder, project, query: '' });
  tab.searchOpen = false;
  search.value = '';
  render(); restoreScroll(); focusSelection();
}
function travel(step: number) {
  if (!tab.locations[tab.cursor + step]) return;
  saveScroll();
  tab.cursor += step;
  search.value = here().query;
  tab.searchOpen = Boolean(here().query);
  render(); restoreScroll(); focusSelection();
}
function parentFolder() {
  const s = here(), previous = tab.locations[tab.cursor - 1];
  if (!s.folder) return;
  if (previous && !previous.folder && previous.filter === s.filter) travel(-1);
  else visit(s.filter, '', s.folder);
}
function openSelected() {
  const { project, folder, filter } = here();
  if (project && !folder) visit(filter, project);
}
function quickLook() {
  const info = projectInfo(here().project);
  if (!info) return;
  el('readme-title').textContent = here().project;
  const art = el('readme-art');
  art.hidden = false;
  art.replaceChildren(info.querySelector('img')!.cloneNode());
  readme.querySelector('p')!.textContent = info.querySelector('.info-description')!.textContent;
  if (!readme.open) readme.showModal();
}
function setView(value: string) {
  if (here().folder || !views.includes(value)) return;
  tab.view = value;
  closeMenu();
  render();
}
function setSearch(open: boolean) {
  if (open && here().folder) visit(here().filter, '', here().project);
  tab.searchOpen = open;
  searchBar.hidden = !open;
  searchToggle.setAttribute('aria-expanded', String(open));
  if (open) { closeSidebar(); search.focus(); }
  else { here().query = ''; search.value = ''; render(); searchToggle.focus(); }
}
function expand(name: string, open: boolean) {
  if (open) tab.expanded.add(name); else tab.expanded.delete(name);
  render();
}
function locate(target: Element) {
  return target.closest('[data-pick]')?.closest<HTMLElement>('.project-entry')?.dataset.id;
}
function inspectTouch(project: string) {
  held = true; select(project);
  if (phone.matches) quickLook();
}

// A tap opens a project; holding a row lets touch users inspect it from the list.
let holdTimer = 0, held = false;
finder.addEventListener('pointerdown', e => {
  clearTimeout(holdTimer); held = false;
  if (e.pointerType !== 'touch' || !(e.target instanceof Element)) return;
  const item = locate(e.target);
  if (item) holdTimer = window.setTimeout(() => inspectTouch(item), 480);
});
for (const type of ['pointerup', 'pointercancel', 'pointermove']) finder.addEventListener(type, () => clearTimeout(holdTimer));
finder.addEventListener('contextmenu', e => {
  const item = e.target instanceof Element ? locate(e.target) : null;
  if (window.matchMedia('(pointer: coarse)').matches && item) { e.preventDefault(); clearTimeout(holdTimer); inspectTouch(item); }
});
finder.addEventListener('click', event => {
  const t = event.target;
  if (!(t instanceof Element)) return;
  if (!t.closest('#finder-sidebar, #finder-sidebar-toggle') || t.closest('#finder-sidebar a')) closeSidebar();
  const toggle = t.closest<HTMLButtonElement>('[data-expand]');
  if (toggle) {
    const name = toggle.closest<HTMLElement>('[data-id]')!.dataset.id!;
    expand(name, !tab.expanded.has(name)); return;
  }
  const item = locate(t);
  if (!item) return;
  if (held) { held = false; event.preventDefault(); return; }
  if (t.closest('a') && (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey)) return;
  event.preventDefault();
  select(item);
  if (event.detail === 0 || (window.matchMedia('(pointer: coarse)').matches && !(phone.matches && tab.view === 'gallery'))) openSelected();
});
finder.addEventListener('dblclick', event => {
  if (!(event.target instanceof Element) || window.matchMedia('(pointer: coarse)').matches || !locate(event.target)) return;
  event.preventDefault();
  openSelected();
});
back.addEventListener('click', () => tab.cursor === 0 && phone.matches ? parentFolder() : travel(-1));
forward.addEventListener('click', () => travel(1));
el('finder-phone-forward').addEventListener('click', () => { closeMenu(); travel(1); });
el('finder-path-folder').addEventListener('click', parentFolder);
for (const btn of filters) btn.addEventListener('click', () => {
  visit(btn.dataset.filter!, '');
  closeSidebar();
});
el('finder-dismiss-sidebar').addEventListener('click', () => { closeSidebar(); sidebarToggle.focus(); });
el('finder-gallery-open').addEventListener('click', openSelected);
el('finder-phone-new-tab').addEventListener('click', () => { closeMenu(); el('finder-new-tab').click(); });
phone.addEventListener('change', () => { closeSidebar(); render(); });
sidebarToggle.addEventListener('click', () => {
  const open = finder.classList.toggle('sidebar-open');
  sidebarToggle.setAttribute('aria-expanded', String(open));
  if (open) filters.find(b => b.getAttribute('aria-pressed') === 'true')?.focus();
});
viewToggle.addEventListener('click', () => {
  if (!menu.hidden) { closeMenu(true); return; }
  menu.hidden = false; viewToggle.setAttribute('aria-expanded', 'true');
  const current = viewButtons.find(button => !button.disabled && button.dataset.view === tab.view);
  (current ?? menu.querySelector<HTMLButtonElement>('button:not(:disabled):not([hidden])'))?.focus();
});
for (const btn of viewButtons) btn.addEventListener('click', () => { setView(btn.dataset.view!); viewToggle.focus(); });
menu.addEventListener('keydown', e => {
  const delta = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
  if (delta) {
    e.preventDefault(); e.stopPropagation();
    const actions = [...menu.querySelectorAll('button')].filter(btn => !btn.disabled && btn.getClientRects().length);
    actions[(actions.indexOf(document.activeElement as HTMLButtonElement) + delta + actions.length) % actions.length].focus();
  }
});
document.addEventListener('pointerdown', e => { if (e.target instanceof Element && !e.target.closest('.finder-view-control')) closeMenu(); });
document.addEventListener('focusin', e => { if (!menu.hidden && e.target instanceof Element && !e.target.closest('.finder-view-control')) closeMenu(); });
document.addEventListener('finder:open', openSelected);
document.addEventListener('finder:view', e => { if (e instanceof CustomEvent && typeof e.detail === 'string') setView(e.detail); });
searchToggle.addEventListener('click', () => setSearch(searchBar.hidden));
el('finder-end-search').addEventListener('click', () => setSearch(false));
search.addEventListener('input', () => { here().query = search.value; render(); });
previewToggle.addEventListener('click', () => {
  tab.previewOpen = !tab.previewOpen;
  render();
});
const splitStyle = getComputedStyle(workspace);
const minPreview = parseFloat(splitStyle.getPropertyValue('--preview-min'));
const minDirectory = parseFloat(splitStyle.getPropertyValue('--directory-min'));
const maxPreview = () => workspace.clientWidth - minDirectory;
function setPreviewWidth(width: number) {
  workspace.style.setProperty('--preview-width', Math.max(minPreview, Math.min(width, maxPreview())) + 'px');
}
const resetPreviewWidth = () => workspace.style.removeProperty('--preview-width');
let splitDrag: { id: number; x: number; width: number } | undefined;
splitter.addEventListener('pointerdown', e => {
  if (!e.isPrimary || e.button !== 0) return;
  e.preventDefault();
  splitter.focus({ preventScroll: true });
  splitDrag = { id: e.pointerId, x: e.clientX, width: preview.offsetWidth };
  splitter.setPointerCapture(e.pointerId);
});
splitter.addEventListener('pointermove', e => {
  if (splitDrag?.id === e.pointerId) setPreviewWidth(splitDrag.width + splitDrag.x - e.clientX);
});
splitter.addEventListener('lostpointercapture', e => { if (splitDrag?.id === e.pointerId) splitDrag = undefined; });
splitter.addEventListener('dblclick', resetPreviewWidth);
splitter.addEventListener('keydown', e => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') setPreviewWidth(preview.offsetWidth + (e.key === 'ArrowLeft' ? 16 : -16));
  else if (e.key === 'Home') setPreviewWidth(minPreview);
  else if (e.key === 'End') setPreviewWidth(maxPreview());
  else if (e.key === 'Enter') resetPreviewWidth();
  else return;
  e.preventDefault();
});
const splitObserver = new ResizeObserver(() => {
  if (!splitter.offsetWidth) return;
  splitter.setAttribute('aria-valuemin', String(minPreview));
  splitter.setAttribute('aria-valuemax', String(maxPreview()));
  splitter.setAttribute('aria-valuenow', String(preview.offsetWidth));
  splitter.setAttribute('aria-valuetext', preview.offsetWidth + 'ピクセル');
});
splitObserver.observe(workspace);
splitObserver.observe(preview);
readme.querySelector('button')!.addEventListener('click', () => readme.close());
readme.addEventListener('close', focusSelection);
readme.addEventListener('keydown', e => {
  if (e.key !== ' ' || e.metaKey || e.ctrlKey || e.altKey) return;
  e.preventDefault();
  if (!e.repeat) readme.close();
});
document.addEventListener('keydown', e => {
  const target = e.target;
  if (!(target instanceof Element) || !finder.closest('[data-front]') || readme.open) return;
  if (e.key === 'Escape') {
    if (!menu.hidden) closeMenu(true);
    else if (finder.classList.contains('sidebar-open')) { closeSidebar(); sidebarToggle.focus(); }
    else if (!searchBar.hidden && finder.contains(target)) setSearch(false);
    else return;
    e.preventDefault(); e.stopImmediatePropagation(); return;
  }
  if (inputTarget(target) || e.altKey || target.closest('.menu-pop')) return;
  if (e.metaKey || e.ctrlKey) {
    if (/[1-4]/.test(e.key) && e.key.length === 1) setView(views[Number(e.key) - 1]);
    else if (e.key === 'ArrowUp') parentFolder();
    else if (e.key === 'ArrowDown' || e.key.toLowerCase() === 'o') openSelected();
    else if (e.key === '[' || e.key === ']') travel(e.key === '[' ? -1 : 1);
    else return;
    e.preventDefault(); return;
  }
  const item = locate(target);
  if (e.key === ' ' && (item || (finder.dataset.canOpen === 'true' && (target === document.body || target === finder.closest('[data-window]'))))) {
    e.preventDefault();
    if (!e.repeat) { if (item) select(item); quickLook(); }
    return;
  }
  if (!item && target === detail && tab.view === 'columns' && e.key === 'ArrowLeft') { e.preventDefault(); parentFolder(); return; }
  if (!item) return;
  if (e.key === 'Enter') { e.preventDefault(); select(item); openSelected(); return; }
  if (tab.view === 'list' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
    e.preventDefault(); expand(item, e.key === 'ArrowRight'); return;
  }
  if (tab.view === 'columns' && e.key === 'ArrowRight') {
    e.preventDefault(); select(item); openSelected(); return;
  }
  const rows = visibleRows();
  const idx = rows.findIndex(r => r.contains(target));
  const delta = e.key === 'ArrowDown' || (e.key === 'ArrowRight' && tab.view !== 'list') ? 1 : e.key === 'ArrowUp' || (e.key === 'ArrowLeft' && tab.view !== 'list') ? -1 : 0;
  if (!delta || idx < 0) return;
  e.preventDefault();
  const next = rows[Math.max(0, Math.min(rows.length - 1, idx + delta))];
  select(locate(next)!); next.focus();
}, true);
el('finder-new-tab').addEventListener('click', () => {
  saveScroll();
  tab = { id: nextId++, locations: [{ ...here() }], cursor: 0, view: tab.view, expanded: new Set(tab.expanded), searchOpen: tab.searchOpen, previewOpen: tab.previewOpen };
  tabs.push(tab); render(); tabList.querySelector<HTMLElement>('[aria-selected="true"]')!.focus();
});
tabList.addEventListener('click', e => {
  if (!(e.target instanceof Element)) return;
  const id = Number(e.target.closest<HTMLElement>('[data-tab-id]')?.dataset.tabId);
  const i = tabs.findIndex(t => t.id === id);
  if (i < 0) return;
  saveScroll();
  if (e.target.closest('[data-close-tab]')) {
    if (tabs.length === 1) return;
    const [closed] = tabs.splice(i, 1);
    if (closed === tab) tab = tabs[Math.min(i, tabs.length - 1)];
  } else tab = tabs[i];
  render(); restoreScroll();
  if (tabList.getClientRects().length) tabList.querySelector<HTMLElement>('[aria-selected="true"]')!.focus();
  else focusSelection();
});
tabList.addEventListener('keydown', e => {
  if (!(e.target instanceof Element) || !e.target.closest('[role="tab"]')) return;
  const i = tabs.indexOf(tab);
  const next = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 }[e.key];
  if (next === undefined) return;
  e.preventDefault(); saveScroll(); tab = tabs[next]; render(); restoreScroll(); tabList.querySelector<HTMLElement>('[aria-selected="true"]')!.focus();
});
finder.classList.add('finder-ready');
render();
