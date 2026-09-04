/**
 * Settings panel — project file actions, live flags, and shortcuts.
 * Not a command palette. No dead controls.
 */

import { shortcutModKey } from './shortcuts.js';
import { normalizeRecentProjects } from '../model/appSettings.js';

/**
 * @param {{ contextLayerVisible?: boolean, newProjectShowPlans?: boolean, pcbRouting?: boolean }} [state]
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
    },
    {
      id: 'always-show-flow-ports',
      label: 'Always show flow connection points',
      hint: 'Left/right Flow ports on Groups (still appear while dragging or when connected)',
      checked: state.alwaysShowFlowPorts === true
    },
    {
      id: 'show-assembly-index',
      label: 'Show assembly order',
      hint: 'Number chips on canvas nodes in Document View order',
      checked: state.showAssemblyIndex === true
    },
    {
      id: 'pcb-routing',
      label: 'PCB routing',
      hint: 'Orthogonal fewest-turn connections. Off keeps the usual curves.',
      checked: state.pcbRouting === true
    }
  ];
}

/**
 * Project transport fields (kind / URL / model). API keys stay in secret slots.
 * @param {{
 *   transportKind?: string,
 *   transportModel?: string,
 *   transportBaseUrl?: string
 * }} [state]
 * @returns {{
 *   id: string,
 *   label: string,
 *   hint: string,
 *   value: string,
 *   placeholder?: string,
 *   options?: { value: string, label: string }[]
 * }[]}
 */
export function getSettingsTransportFields(state = {}) {
  const kind =
    state.transportKind === 'ollama' || state.transportKind === 'frontier'
      ? state.transportKind
      : 'none';
  return [
    {
      id: 'transport-kind',
      label: 'Send transport',
      hint: 'Copy-paste always works. Live send needs a URL and model.',
      value: kind,
      options: [
        { value: 'none', label: 'Copy-paste only' },
        { value: 'ollama', label: 'Ollama-compatible' },
        { value: 'frontier', label: 'Frontier API' }
      ]
    },
    {
      id: 'transport-base-url',
      label: kind === 'frontier' ? 'Frontier endpoint' : 'Base URL',
      hint:
        kind === 'frontier'
          ? 'Chat-completions URL. The API key is stored on this device, never in the project file.'
          : 'Ollama-compatible host. Empty uses http://127.0.0.1:11434.',
      value: typeof state.transportBaseUrl === 'string' ? state.transportBaseUrl : '',
      placeholder:
        kind === 'frontier'
          ? 'https://api.example.com/v1/chat/completions'
          : 'http://127.0.0.1:11434'
    },
    {
      id: 'transport-model',
      label: 'Model',
      hint: 'Name the live model. Required for Ollama send.',
      value: typeof state.transportModel === 'string' ? state.transportModel : '',
      placeholder: kind === 'ollama' ? 'llama3' : 'Optional'
    }
  ];
}

/**
 * App-settings secret slots (never serialized into the project file).
 * @param {{ frontierApiKey?: string }} [state]
 * @returns {{ id: string, label: string, hint: string, value: string, placeholder: string }[]}
 */
export function getSettingsSecretFields(state = {}) {
  return [
    {
      id: 'frontier-api-key',
      label: 'Frontier API key',
      hint: 'Stored on this device, never in the project file.',
      value: typeof state.frontierApiKey === 'string' ? state.frontierApiKey : '',
      placeholder: 'Optional'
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
    { id: 'save-project-as', label: 'Save As', hint: 'New file' },
    { id: 'show-shortcuts', label: 'Keyboard shortcuts', hint: `${mod}+/` }
  ];
}

/**
 * Recent-project rows for Settings (app-level, not the project graph).
 * @param {unknown} recents
 * @returns {{ path: string, label: string, hint: string }[]}
 */
export function getRecentProjectRows(recents) {
  return normalizeRecentProjects(recents).map((r) => ({
    path: r.path,
    label: r.name || r.path,
    hint: r.name && r.name !== r.path ? r.path : ''
  }));
}

/**
 * Build a dismissible settings panel. Caller appends / opens.
 * @param {{
 *   getState?: () => {
 *     contextLayerVisible?: boolean,
 *     newProjectShowPlans?: boolean,
 *     pcbRouting?: boolean,
 *     recentProjects?: { name?: string, path?: string }[],
 *     frontierApiKey?: string,
 *     transportKind?: string,
 *     transportModel?: string,
 *     transportBaseUrl?: string,
 *     liveConfigured?: boolean
 *   },
 *   onChange?: (id: string, checked: boolean) => void,
 *   onSecretChange?: (id: string, value: string) => void,
 *   onTransportChange?: (id: string, value: string) => void,
 *   onTestTransport?: () => void,
 *   onAction?: (id: string) => void,
 *   onOpenRecent?: (entry: { name: string, path: string }) => void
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
  hint.textContent =
    'Project file, recent projects, Plans, send transport, API key, and keyboard shortcuts.';

  const actionList = document.createElement('div');
  actionList.className = 'nc-settings-actions';

  const list = document.createElement('div');
  list.className = 'nc-settings-list';

  const transportWrap = document.createElement('div');
  transportWrap.className = 'nc-settings-transport';

  const secretsWrap = document.createElement('div');
  secretsWrap.className = 'nc-settings-secrets';

  const recentsWrap = document.createElement('div');
  recentsWrap.className = 'nc-settings-recents';

  /** @type {Map<string, HTMLInputElement>} */
  const checks = new Map();
  /** @type {Map<string, HTMLInputElement | HTMLSelectElement>} */
  const transportInputs = new Map();
  /** @type {Map<string, HTMLInputElement>} */
  const secretInputs = new Map();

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

  function emitTransportChange(id, value) {
    if (typeof handlers.onTransportChange === 'function') {
      handlers.onTransportChange(id, value);
    }
  }

  function renderTransport() {
    const state = currentState();
    const fields = getSettingsTransportFields(state);
    const active = typeof document !== 'undefined' ? document.activeElement : null;
    const focusedId =
      active && transportWrap.contains(active)
        ? active.getAttribute('data-setting')
        : null;
    const focusedValue =
      focusedId && active && 'value' in active ? active.value : null;

    transportWrap.textContent = '';
    transportInputs.clear();
    const heading = document.createElement('div');
    heading.className = 'nc-settings-recents-title';
    heading.textContent = 'Send transport';
    transportWrap.appendChild(heading);
    for (const field of fields) {
      const item = document.createElement('label');
      item.className = 'nc-settings-secret';
      const text = document.createElement('span');
      text.className = 'nc-settings-text';
      const label = document.createElement('span');
      label.className = 'nc-settings-label';
      label.textContent = field.label;
      const rowHint = document.createElement('span');
      rowHint.className = 'nc-settings-row-hint';
      rowHint.textContent = field.hint;
      text.appendChild(label);
      text.appendChild(rowHint);
      item.appendChild(text);
      /** @type {HTMLInputElement|HTMLSelectElement} */
      let input;
      if (field.options) {
        input = document.createElement('select');
        input.className = 'nc-settings-secret-input';
        for (const opt of field.options) {
          const option = document.createElement('option');
          option.value = opt.value;
          option.textContent = opt.label;
          input.appendChild(option);
        }
      } else {
        input = document.createElement('input');
        input.type = 'text';
        input.className = 'nc-settings-secret-input';
        input.setAttribute('autocomplete', 'off');
        input.setAttribute('spellcheck', 'false');
        input.placeholder = field.placeholder || '';
      }
      input.setAttribute('data-setting', field.id);
      input.value = field.value;
      input.addEventListener('change', () => {
        emitTransportChange(field.id, input.value);
      });
      item.appendChild(input);
      transportWrap.appendChild(item);
      transportInputs.set(field.id, input);
    }
    if (state.transportKind === 'ollama' || state.transportKind === 'frontier') {
      const testBtn = document.createElement('button');
      testBtn.type = 'button';
      testBtn.className = 'ui-btn nc-settings-action';
      testBtn.setAttribute('data-setting-action', 'test-transport');
      testBtn.textContent = 'Test connection';
      testBtn.addEventListener('click', e => {
        e.stopPropagation();
        if (typeof handlers.onTestTransport === 'function') handlers.onTestTransport();
      });
      transportWrap.appendChild(testBtn);
    }
    if (focusedId) {
      const next = transportInputs.get(focusedId);
      if (next) {
        if (focusedValue != null) next.value = focusedValue;
        next.focus();
      }
    }
  }

  function renderSecrets() {
    const fields = getSettingsSecretFields(currentState());
    if (secretInputs.size > 0) {
      for (const field of fields) {
        const input = secretInputs.get(field.id);
        if (input && document.activeElement !== input) input.value = field.value;
      }
      return;
    }
    secretsWrap.textContent = '';
    secretInputs.clear();
    for (const field of fields) {
      const item = document.createElement('label');
      item.className = 'nc-settings-secret';
      const text = document.createElement('span');
      text.className = 'nc-settings-text';
      const label = document.createElement('span');
      label.className = 'nc-settings-label';
      label.textContent = field.label;
      const rowHint = document.createElement('span');
      rowHint.className = 'nc-settings-row-hint';
      rowHint.textContent = field.hint;
      text.appendChild(label);
      text.appendChild(rowHint);
      const input = document.createElement('input');
      input.type = 'password';
      input.className = 'nc-settings-secret-input';
      input.setAttribute('data-setting', field.id);
      input.setAttribute('autocomplete', 'off');
      input.setAttribute('spellcheck', 'false');
      input.placeholder = field.placeholder;
      input.value = field.value;
      input.addEventListener('change', () => {
        if (typeof handlers.onSecretChange === 'function') {
          handlers.onSecretChange(field.id, input.value);
        }
      });
      item.appendChild(text);
      item.appendChild(input);
      secretsWrap.appendChild(item);
      secretInputs.set(field.id, input);
    }
  }

  panel.appendChild(title);
  panel.appendChild(hint);
  panel.appendChild(actionList);
  panel.appendChild(list);
  panel.appendChild(transportWrap);
  panel.appendChild(secretsWrap);
  panel.appendChild(recentsWrap);
  panel.appendChild(closeBtn);
  overlay.appendChild(panel);

  function renderRecents() {
    recentsWrap.textContent = '';
    const heading = document.createElement('div');
    heading.className = 'nc-settings-recents-title';
    heading.textContent = 'Recent projects';
    recentsWrap.appendChild(heading);
    const rows = getRecentProjectRows(currentState().recentProjects);
    if (rows.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'nc-settings-recent-empty';
      empty.textContent = 'No recent projects yet';
      recentsWrap.appendChild(empty);
      return;
    }
    for (const row of rows) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ui-btn nc-settings-recent';
      btn.setAttribute('data-recent-path', row.path);
      const label = document.createElement('span');
      label.textContent = row.label;
      btn.appendChild(label);
      if (row.hint) {
        const rowHint = document.createElement('span');
        rowHint.className = 'nc-settings-action-hint';
        rowHint.textContent = row.hint;
        btn.appendChild(rowHint);
      }
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (typeof handlers.onOpenRecent === 'function') {
          handlers.onOpenRecent({ name: row.label, path: row.path });
        }
      });
      recentsWrap.appendChild(btn);
    }
  }

  function sync() {
    const state = currentState();
    if (checks.size === 0) {
      renderRows();
    } else {
      for (const row of getSettingsCatalog(state)) {
        const input = checks.get(row.id);
        if (input) input.checked = row.checked;
      }
    }
    renderTransport();
    renderSecrets();
    renderRecents();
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
  renderTransport();
  renderSecrets();
  renderRecents();

  return { el: overlay, open, close, toggle, isOpen, sync };
}
