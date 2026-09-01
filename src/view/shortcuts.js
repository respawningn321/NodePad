/**
 * Keyboard shortcuts discoverability — minimal list (not a command palette).
 */

/**
 * @param {string} [mod] 'Ctrl' or '⌘'
 * @returns {{ action: string, keys: string }[]}
 */
export function getShortcutCatalog(mod = 'Ctrl') {
  const redoKeys =
    mod === '⌘' ? `${mod}+Shift+Z` : `${mod}+Y or ${mod}+Shift+Z`;
  return [
    { action: 'Undo', keys: `${mod}+Z` },
    { action: 'Redo', keys: redoKeys },
    { action: 'Save project', keys: `${mod}+S` },
    { action: 'Open project', keys: `${mod}+O` },
    { action: 'Duplicate selection', keys: `Shift+${mod}+D` },
    { action: 'Delete selection', keys: 'Delete / Backspace' },
    { action: 'Toggle Document View', keys: `${mod}+E` },
    { action: 'Toggle Package View', keys: `Shift+${mod}+E` },
    { action: 'Show shortcuts', keys: `${mod}+/` },
    { action: 'Cancel / leave edit / close menus', keys: 'Escape' }
  ];
}

/**
 * Platform modifier label for catalog and tooltips.
 * @returns {'Ctrl'|'⌘'}
 */
export function shortcutModKey() {
  if (typeof navigator === 'undefined') return 'Ctrl';
  const plat = navigator.platform || '';
  const ua = navigator.userAgent || '';
  if (/Mac|iPhone|iPad|iPod/i.test(plat) || /Mac OS X/i.test(ua)) return '⌘';
  return 'Ctrl';
}

/**
 * Build a simple dismissible shortcuts panel (caller appends / shows).
 * @returns {{ el: HTMLElement, open: () => void, close: () => void, toggle: () => void, isOpen: () => boolean }}
 */
export function createShortcutsPanel() {
  const overlay = document.createElement('div');
  overlay.className = 'nc-shortcuts-overlay';
  overlay.hidden = true;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', 'Keyboard shortcuts');

  const panel = document.createElement('div');
  panel.className = 'nc-shortcuts-panel';

  const title = document.createElement('div');
  title.className = 'nc-shortcuts-title';
  title.textContent = 'Keyboard shortcuts';

  const hint = document.createElement('div');
  hint.className = 'nc-shortcuts-hint';
  hint.textContent =
    'Shortcuts are ignored while typing in a title or body field.';

  const list = document.createElement('div');
  list.className = 'nc-shortcuts-list';

  const mod = shortcutModKey();
  for (const row of getShortcutCatalog(mod)) {
    const item = document.createElement('div');
    item.className = 'nc-shortcuts-row';
    const action = document.createElement('span');
    action.className = 'nc-shortcuts-action';
    action.textContent = row.action;
    const keys = document.createElement('span');
    keys.className = 'nc-shortcuts-keys';
    keys.textContent = row.keys;
    item.appendChild(action);
    item.appendChild(keys);
    list.appendChild(item);
  }

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'ui-btn nc-shortcuts-close';
  closeBtn.textContent = 'Close';

  panel.appendChild(title);
  panel.appendChild(hint);
  panel.appendChild(list);
  panel.appendChild(closeBtn);
  overlay.appendChild(panel);

  function open() {
    overlay.hidden = false;
  }

  function close() {
    overlay.hidden = true;
  }

  function toggle() {
    if (overlay.hidden) open();
    else close();
  }

  function isOpen() {
    return !overlay.hidden;
  }

  closeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    close();
  });

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });

  panel.addEventListener('click', (e) => e.stopPropagation());

  return { el: overlay, open, close, toggle, isOpen };
}
