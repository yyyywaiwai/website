import { phone } from '@/lib/phone';

const finder = document.querySelector<HTMLElement>('#project-browser')!;
const el = <T extends HTMLElement = HTMLElement>(id: string) => finder.querySelector<T>('#' + id)!;
const list = el('project-list'), files = el('finder-files'), preview = el('project-preview'), gallery = el('finder-gallery');
const search = el<HTMLInputElement>('finder-search'), searchBar = el('finder-searchbar');
const viewToggle = el<HTMLButtonElement>('finder-view-toggle'), menu = el('finder-view-menu');
const sidebarToggle = el('finder-sidebar-toggle'), searchToggle = el('finder-search-toggle');
const back = el<HTMLButtonElement>('finder-back'), forward = el<HTMLButtonElement>('finder-forward');
const readme = el<HTMLDialogElement>('finder-readme');
const folders = [...list.querySelectorAll<HTMLElement>('.project-entry')];
const byName = new Map(folders.map(row => [row.dataset.id!, row]));
const folderIcon = el('finder-folder-icon'), rootIcon = folderIcon.firstElementChild!;
const filters = [...finder.querySelectorAll<HTMLButtonElement>('[data-filter]')];
const viewButtons = [...menu.querySelectorAll<HTMLButtonElement>('[data-view]')];
const views = viewButtons.map(button => button.dataset.view!);
type Place = { filter: string; folder: string; project: string; file: string; query: string; scroll?: number };
type Tab = { id: number; locations: Place[]; cursor: number; view: string; expanded: Set<string>; searchOpen: boolean; previewOpen: boolean };
const initial: Place = { filter: 'all', folder: '', project: folders[0].dataset.id!, file: '', query: '' };
let tab: Tab = { id: 1, locations: [initial], cursor: 0, view: 'list', expanded: new Set(), searchOpen: false, previewOpen: true };
const tabs = [tab];
let nextId = 2;
const here = () => tab.locations[tab.cursor];
const inputTarget = (target: Element | null) => target?.closest('input,textarea,[contenteditable="true"]');
const template = (name: string) => byName.get(name)?.querySelector<HTMLTemplateElement>('.folder-contents')!.content;
const readFile = (project: string, file: string) =>
  [...(template(project)?.querySelectorAll<HTMLElement>('[data-child]') ?? [])].find(row => row.dataset.child === file);
const projectInfo = (name: string) => byName.get(name)?.querySelector<HTMLElement>('.project-info');
const visibleRows = () => [...finder.querySelectorAll<HTMLElement>('[data-pick],[data-child] > :is(a,button)')].filter(row => row.getClientRects().length > 0);
const closeSidebar = () => {
  finder.classList.remove('sidebar-open');
  sidebarToggle.setAttribute('aria-expanded', 'false');
};
function closeMenu(focus = false) {
  menu.hidden = true;
  viewToggle.setAttribute('aria-expanded', 'false');
  if (focus) viewToggle.focus();
}
function focusFile() {
  const s = here();
  const rows = visibleRows();
  (rows.find(r => s.file ? r.parentElement?.dataset.child === s.file && r.parentElement?.dataset.project === s.project : r.closest<HTMLElement>('[data-id]')?.dataset.id === s.project) ?? rows[0])?.focus({preventScroll: true});
}
function childrenInto(target: HTMLElement, name: string) {
  if (target.dataset.owner === name) return;
  target.dataset.owner = name;
  const contents = template(name);
  target.replaceChildren(...(contents ? [contents.cloneNode(true)] : []));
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
  el('finder-preview-toggle').setAttribute('aria-pressed', String(tab.previewOpen));
  const q = s.query.trim().toLowerCase();
  const matches = folders.filter(row => {
    const tags = row.dataset.tags!.split(' ');
    row.hidden = !(s.filter === 'all' || tags.includes(s.filter)) || (!s.folder && !row.textContent!.toLowerCase().includes(q));
    return !row.hidden;
  });
  if (!s.folder && !matches.some(r => r.dataset.id === s.project)) {
    s.project = matches[0]?.dataset.id ?? '';
    s.file = '';
  }
  const columnMode = view === 'columns';
  finder.dataset.view = view;
  finder.dataset.folder = s.folder;
  list.dataset.layout = view;
  list.hidden = Boolean(s.folder) && !columnMode;
  files.hidden = !s.folder && !columnMode;
  childrenInto(files, s.folder || (columnMode ? s.project : ''));
  const children = [...files.querySelectorAll<HTMLElement>('[data-child]')].filter(row => {
    row.hidden = Boolean(s.folder && q && !row.textContent!.toLowerCase().includes(q));
    return !row.hidden;
  });
  if (s.folder && s.file && !children.some(row => row.dataset.child === s.file)) s.file = '';
  for (const row of folders) {
    const name = row.dataset.id!, active = s.project === name;
    const marked = active && (!s.file || columnMode);
    row.classList.toggle('file-selected', marked);
    const pick = row.querySelector<HTMLElement>('[data-pick]')!;
    pick.setAttribute('role', 'button');
    pick.setAttribute('aria-pressed', String(marked));
    pick.setAttribute('aria-controls', 'project-preview');
    const open = !s.folder && view === 'list' && tab.expanded.has(name);
    const disclosure = row.querySelector<HTMLButtonElement>('[data-expand]')!;
    disclosure.setAttribute('aria-expanded', String(open));
    disclosure.setAttribute('aria-label', name + (open ? 'をたたむ' : 'を展開'));
    const tree = row.querySelector<HTMLElement>('.folder-children')!;
    tree.hidden = !open;
    if (open) childrenInto(tree, name);
  }
  for (const child of finder.querySelectorAll<HTMLElement>('[data-child]')) {
    const active = child.dataset.project === s.project && child.dataset.child === s.file;
    child.classList.toggle('file-selected', active);
    child.firstElementChild!.setAttribute(child.querySelector('a') ? 'aria-current' : 'aria-pressed', String(active));
  }
  for (const btn of filters) btn.setAttribute('aria-pressed', String(btn.dataset.filter === s.filter));
  for (const btn of viewButtons) btn.setAttribute('aria-checked', String(btn.dataset.view === view));
  viewToggle.setAttribute('aria-label', '表示方法：' + viewButtons.find(b => b.dataset.view === view)!.querySelector('span:not([aria-hidden])')!.textContent);
  for (const icon of viewToggle.querySelectorAll<HTMLElement>('[data-view-symbol]')) icon.hidden = icon.dataset.viewSymbol !== view;
  const parent = s.filter === 'all' ? 'プロジェクト' : s.filter;
  el('finder-title').textContent = s.folder || parent;
  el('finder-folder-name').textContent = s.folder || (s.filter === 'all' ? 'アプリとツール' : s.filter + 'のプロジェクト');
  if (folderIcon.dataset.owner !== s.folder) {
    folderIcon.replaceChildren(s.folder ? byName.get(s.folder)!.querySelector('.project-icon')!.cloneNode() : rootIcon);
    folderIcon.dataset.owner = s.folder;
  }
  const crumb = el('finder-current-crumb');
  crumb.hidden = !s.folder;
  crumb.lastElementChild!.textContent = s.folder;
  el('finder-path-folder').textContent = parent;
  const count = s.folder ? children.length : matches.length;
  el('finder-count').textContent = count + (count && (s.file || (!s.folder && s.project)) ? '項目中の1項目を選択' : '項目');
  el('finder-empty').hidden = count !== 0;
  back.disabled = tab.cursor === 0 && !(phone.matches && s.folder);
  forward.disabled = tab.cursor === tab.locations.length - 1;
  el('finder-phone-forward').hidden = forward.disabled;
  finder.dataset.canOpen = String(Boolean(s.file || (s.project && !s.folder)));
  const galleryAction = el<HTMLButtonElement>('finder-gallery-open');
  galleryAction.hidden = !phone.matches || view !== 'gallery' || !count || finder.dataset.canOpen !== 'true';
  galleryAction.textContent = !s.file ? 'フォルダを開く' : readFile(s.project, s.file)?.querySelector('a') ? 'Webサイトを開く' : 'プレビューを開く';
  const info = projectInfo(s.project);
  const child = s.file ? readFile(s.project, s.file) : undefined;
  gallery.hidden = view !== 'gallery';
  gallery.replaceChildren();
  preview.replaceChildren();
  if (!info || !count) return;
  if (!child || (phone.matches && s.folder && view !== 'gallery')) {
    preview.append(info.cloneNode(true));
    if (!gallery.hidden) gallery.append(info.querySelector('img')!.cloneNode(), info.querySelector('h3')!.cloneNode(true));
  } else {
    const isImage = !!child.querySelector('[data-image-file]');
    const icon = isImage ? info.querySelector('img')! : child.querySelector('.sf-symbol')!;
    const heading = document.createElement('h3');
    heading.textContent = s.file;
    const content = document.createElement('div');
    content.className = 'project-info file-info';
    const art = document.createElement('div');
    art.className = 'info-art';
    art.append(icon.cloneNode(true));
    const description = document.createElement('p');
    description.className = 'info-description';
    const link = child.querySelector<HTMLAnchorElement>('a');
    description.textContent = link ? link.href : isImage ? byName.get(s.project)!.dataset.dimensions! : info.querySelector('.info-description')!.textContent;
    content.append(art, heading, description);
    const action = link ? document.createElement('a') : document.createElement('button');
    if (link && action instanceof HTMLAnchorElement) {
      action.href = link.href; action.target = '_blank'; action.rel = 'noopener noreferrer';
      action.textContent = 'Webサイトを開く';
    } else { action.textContent = isImage ? '画像を開く' : '書類を開く'; action.addEventListener('click', openSelected); }
    const links = document.createElement('div');
    links.className = 'info-links';
    links.append(action); content.append(links); preview.append(content);
    if (!gallery.hidden) gallery.append(icon.cloneNode(true), heading.cloneNode(true));
  }
}
function select(project: string, file = '') {
  if (tab.view === 'columns' && here().folder) here().folder = project;
  if (here().project === project && here().file === file) return;
  here().project = project; here().file = file;
  render();
}
const savePhoneScroll = () => { if (phone.matches) here().scroll = el('finder-workspace').scrollTop; };
const restorePhoneScroll = () => { if (phone.matches) el('finder-workspace').scrollTop = here().scroll ?? 0; };
function visit(filter: string, folder: string, project = folder || here().project) {
  const s = here();
  if (s.folder === folder && s.filter === filter && !s.query) return;
  savePhoneScroll();
  tab.locations.splice(++tab.cursor, Infinity, { filter, folder, project, file: '', query: '' });
  search.value = '';
  render(); restorePhoneScroll(); focusFile();
}
function travel(step: number) {
  if (!tab.locations[tab.cursor + step]) return;
  savePhoneScroll();
  tab.cursor += step;
  search.value = here().query;
  tab.searchOpen = Boolean(here().query);
  render(); restorePhoneScroll(); focusFile();
}
function parentFolder() {
  const s = here();
  if (s.folder) visit(s.filter, '', s.folder);
}
function openSelected() {
  const { project, file, folder, filter } = here();
  if (!project) return;
  if (!file && !folder) { visit(filter, project); return; }
  if (!file) return;
  const link = readFile(project, file)?.querySelector<HTMLAnchorElement>('a');
  if (link) window.open(link.href, '_blank', 'noopener,noreferrer');
  else quickLook();
}
function quickLook() {
  const {project, file} = here();
  const info = projectInfo(project);
  if (!info) return;
  const child = file ? readFile(project, file) : null;
  const isImage = !!child?.querySelector('[data-image-file]');
  const art = el('readme-art');
  el('readme-title').textContent = file ? project + ' ／ ' + file : project;
  art.hidden = !!file && !isImage;
  art.replaceChildren(...(art.hidden ? [] : [info.querySelector('img')!.cloneNode()]));
  readme.querySelector('p')!.textContent = child?.querySelector('a')?.href
    ?? (isImage ? byName.get(project)!.dataset.dimensions! : info.querySelector('.info-description')!.textContent);
  if (!readme.open) readme.showModal();
}
function setView(value: string) {
  if (!views.includes(value)) return;
  tab.view = value;
  // A file selected in a column or an expanded tree stays reachable in a flat view.
  if (!here().folder && here().file && value !== 'columns' && !(value === 'list' && tab.expanded.has(here().project))) {
    here().folder = here().project;
  }
  closeMenu();
  render();
}
function setSearch(open: boolean) {
  tab.searchOpen = open;
  searchBar.hidden = !open;
  searchToggle.setAttribute('aria-expanded', String(open));
  if (open) { closeSidebar(); search.focus(); }
  else { here().query = ''; search.value = ''; render(); searchToggle.focus(); }
}
function expand(name: string, open: boolean) {
  if (open) tab.expanded.add(name); else tab.expanded.delete(name);
  if (here().project === name && here().file) here().file = '';
  render();
}
function locate(target: Element) {
  const row = target.closest<HTMLElement>('[data-child]');
  if (row) return { project: row.dataset.project!, file: row.dataset.child! };
  const pick = target.closest('[data-pick]')?.closest<HTMLElement>('.project-entry');
  return pick ? { project: pick.dataset.id!, file: '' } : null;
}
function pickKey(target: Element) { const item = locate(target); if (item) select(item.project, item.file); }
function inspectTouch(item: { project: string; file: string }) {
  held = true; select(item.project, item.file);
  if (phone.matches) quickLook();
}

// A tap opens a file; holding a row lets touch users inspect it without leaving the folder.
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
  select(item.project, item.file);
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
  viewButtons.find(b => b.dataset.view === tab.view)!.focus();
});
for (const btn of viewButtons) btn.addEventListener('click', () => { setView(btn.dataset.view!); viewToggle.focus(); });
menu.addEventListener('keydown', e => {
  const delta = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
  if (delta) {
    e.preventDefault(); e.stopPropagation();
    const actions = [...menu.querySelectorAll('button')].filter(btn => btn.getClientRects().length);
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
el('finder-preview-toggle').addEventListener('click', () => {
  tab.previewOpen = !tab.previewOpen;
  render();
});
const workspace = el('finder-workspace'), splitter = el('finder-preview-splitter');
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
readme.addEventListener('close', focusFile);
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
    if (!e.repeat) { if (item) select(item.project, item.file); quickLook(); }
    return;
  }
  if (!item) return;
  if (e.key === 'Enter') { e.preventDefault(); pickKey(target); openSelected(); return; }
  if (tab.view === 'list' && !here().folder && !item.file && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
    e.preventDefault(); expand(item.project, e.key === 'ArrowRight'); return;
  }
  if (tab.view === 'columns' && ['ArrowLeft','ArrowRight'].includes(e.key)) {
    e.preventDefault();
    if (e.key === 'ArrowRight' && !item.file) {
      select(item.project);
      const next = files.querySelector<HTMLElement>('[data-child]:not([hidden])');
      if (next) { select(item.project, next.dataset.child); focusFile(); }
    } else if (e.key === 'ArrowLeft' && item.file) {
      select(item.project); byName.get(item.project)?.querySelector<HTMLElement>('[data-pick]')?.focus();
    }
    return;
  }
  const rows = visibleRows().filter(r => tab.view !== 'columns' || Boolean(locate(r)?.file) === Boolean(item.file));
  const idx = rows.findIndex(r => r.contains(target));
  const delta = e.key === 'ArrowDown' || (e.key === 'ArrowRight' && tab.view !== 'list') ? 1 : e.key === 'ArrowUp' || (e.key === 'ArrowLeft' && tab.view !== 'list') ? -1 : 0;
  if (!delta || idx < 0) return;
  e.preventDefault();
  const next = rows[Math.max(0, Math.min(rows.length - 1, idx + delta))];
  pickKey(next); next.focus();
}, true);
el('finder-new-tab').addEventListener('click', () => {
  savePhoneScroll();
  tab = { id: nextId++, locations: [{ ...here() }], cursor: 0, view: tab.view, expanded: new Set(tab.expanded), searchOpen: tab.searchOpen, previewOpen: tab.previewOpen };
  tabs.push(tab); render(); tabList.querySelector<HTMLElement>('[aria-selected="true"]')!.focus();
});
tabList.addEventListener('click', e => {
  if (!(e.target instanceof Element)) return;
  const id = Number(e.target.closest<HTMLElement>('[data-tab-id]')?.dataset.tabId);
  const i = tabs.findIndex(t => t.id === id);
  if (i < 0) return;
  savePhoneScroll();
  if (e.target.closest('[data-close-tab]')) {
    if (tabs.length === 1) return;
    const [closed] = tabs.splice(i, 1);
    if (closed === tab) tab = tabs[Math.min(i, tabs.length - 1)];
  } else tab = tabs[i];
  render(); restorePhoneScroll();
  if (tabList.getClientRects().length) tabList.querySelector<HTMLElement>('[aria-selected="true"]')!.focus();
  else focusFile();
});
tabList.addEventListener('keydown', e => {
  if (!(e.target instanceof Element) || !e.target.closest('[role="tab"]')) return;
  const i = tabs.indexOf(tab);
  const next = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 }[e.key];
  if (next === undefined) return;
  e.preventDefault(); savePhoneScroll(); tab = tabs[next]; render(); restorePhoneScroll(); tabList.querySelector<HTMLElement>('[aria-selected="true"]')!.focus();
});
finder.classList.add('finder-ready');
render();
