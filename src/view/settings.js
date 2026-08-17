/**
 * Settings panel — project file actions, live flags, and shortcuts.
 * Not a command palette. No dead controls.
 */

import { shortcutModKey } from './shortcuts.js';

/**
 * @param {{ contextLayerVisible?: boolean, newProjectShowPlans?: boolean }} [state]
 * @returns {{ id: string, label: string, hint: string, checked: boolean }[]}
 */
export function getSettingsCatalog(state = {}) {
  return [
    {
      id: 'show-plans',
      label: 'Show plans',
      hint: 'Plans on this project (same as Show plans in the top bar)',
      checked: state.contextLayerVisible === true
    },
    {
      id: 'new-project-show-plans',
      label: 'Show plans on new projects',
      hint: 'Default when you click New',
      checked: state.newProjectShowPlans === true
    }
  ];
}

/**
 * File and discoverability actions packed into Settings (keeps the top bar thin).
 * @param {string} [mod] 'Ctrl' or '⌘'
 * @returns {{ id: string, label: string, hint: string }[]}
 */
export function getSettingsActions(mod = 'Ctrl') {
  return [
    { id: 'new-project', label: 'New', hint: 'Empty project' },
    { id: 'open-project', label: 'Open', hint: `${mod}+O` },
    { id: 'save-project', label: 'Save', hint: `${mod}+S` },
    { id: 'show-shortcuts', label: 'Keyboard shortcuts', hint: `${mod}+/` }
  ];
}

/**
 * Build a dismissible settings panel. Caller appends / opens.
 * @param {{
 *   getState?: () => { contextLayerVisible?: boolean, newProjectShowPlans?: boolean },
 *   onChange?: (id: string, checked: boolean) => void,
 *   onAction?: (id: string) => void
 * }} [handlers]
 */
export function createSettingsPanel(handlers = {}) {
  const overlay = document.createElement('div');
  overlay.className = 'nc-settings-overlay';
  overlay.hidden = true;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', 'Settings');

  const panel = document.createElement('div');
  panel.className = 'nc-settings-panel';

  const title = document.createElement('div');
  title.className = 'nc-settings-title';
  title.textContent = 'Settings';

  const hint = document.createElement('div');
  hint.className = 'nc-settings-hint';
  hint.textContent = 'Project file, Plans, and keyboard shortcuts.';

  const actionList = document.createElement('div');
  actionList.className = 'nc-settings-actions';

  const list = document.createElement('div');
  list.className = 'nc-settings-list';

  /** @type {Map<string, HTMLInputElement>} */
  const checks = new Map();

  function currentState() {
    if (typeof handlers.getState === 'function') return handlers.getState() || {};
    return {};
  }

  function renderRows() {
    list.textContent = '';
    checks.clear();
    for (const row of getSettingsCatalog(currentState())) {
      const item = document.createElement('label');
      item.className = 'nc-settings-row';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.className = 'nc-settings-check';
      input.checked = row.checked;
      input.setAttribute('data-setting', row.id);
      const text = document.createElement('span');
      text.className = 'nc-settings-text';
      const label = document.createElement('span');
      label.className = 'nc-settings-label';
      label.textContent = row.label;
      const rowHint = document.createElement('span');
      rowHint.className = 'nc-settings-row-hint';
      rowHint.textContent = row.hint;
      text.appendChild(label);
      text.appendChild(rowHint);
      item.appendChild(input);
      item.appendChild(text);
      list.appendChild(item);
      checks.set(row.id, input);
      input.addEventListener('change', () => {
        if (typeof handlers.onChange === 'function') {
          handlers.onChange(row.id, input.checked);
        }
      });
    }
  }

  for (const action of getSettingsActions(shortcutModKey())) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ui-btn nc-settings-action';
    btn.setAttribute('data-setting-action', action.id);
    const label = document.createElement('span');
    label.textContent = action.label;
    const chord = document.createElement('span');
    chord.className = 'nc-settings-action-hint';
    chord.textContent = action.hint;
    btn.appendChild(label);
    btn.appendChild(chord);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (typeof handlers.onAction === 'function') handlers.onAction(action.id);
    });
    actionList.appendChild(btn);
  }

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'ui-btn nc-settings-close';
  closeBtn.textContent = 'Close';

  panel.appendChild(title);
  panel.appendChild(hint);
  panel.appendChild(actionList);
  panel.appendChild(list);
  panel.appendChild(closeBtn);
  overlay.appendChild(panel);

  function sync() {
    const state = currentState();
    if (checks.size === 0) {
      renderRows();
      return;
    }
    for (const row of getSettingsCatalog(state)) {
      const input = checks.get(row.id);
      if (input) input.checked = row.checked;
    }
  }

  function open() {
    sync();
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

  renderRows();

  return { el: overlay, open, close, toggle, isOpen, sync };
}
