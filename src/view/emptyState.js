/**
 * Empty canvas / first-run guidance.
 *
 * Contextual (only when the project has no nodes) and session-dismissible
 * so power users can quiet it without a settings product.
 */

export const EMPTY_STATE_SELECTOR = '.canvas-empty-hint';

/** Session-only dismiss. New tab / reload shows guidance again on an empty canvas. */
let dismissed = false;

/**
 * Whether first-run guidance should be visible.
 * @param {{ nodeCount?: number, dismissed?: boolean }} [state]
 */
export function shouldShowEmptyGuidance({ nodeCount = 0, dismissed: dismissedFlag } = {}) {
  const isDismissed = dismissedFlag === undefined ? dismissed : !!dismissedFlag;
  const count = Number(nodeCount);
  const empty = !Number.isFinite(count) || count <= 0;
  return empty && !isDismissed;
}

export function dismissEmptyGuidance() {
  dismissed = true;
}

export function resetEmptyGuidanceDismiss() {
  dismissed = false;
}

export function isEmptyGuidanceDismissed() {
  return dismissed;
}

/**
 * Approachable first-run copy. Domain terms only (Head, Document View, Plan).
 * @returns {{
 *   title: string,
 *   lead: string,
 *   plansNote: string,
 *   dismissLabel: string,
 *   actions: { id: string, label: string }[]
 * }}
 */
export function getEmptyStateContent() {
  return {
    title: 'Start here',
    lead:
      'Create a Head (the file this canvas assembles into). Add nodes and connect them under the Head, then open Document View to read the result.',
    plansNote: 'Plans are optional notes — they stay off the document.',
    dismissLabel: 'Dismiss',
    actions: [
      { id: 'create-head', label: 'Create a Head' },
      { id: 'open-document-view', label: 'Open Document View' }
    ]
  };
}

/** True when the event target is inside the empty-state card. */
export function isEmptyStateTarget(target) {
  return !!target?.closest?.(EMPTY_STATE_SELECTOR);
}

/**
 * Build the dismissible guidance card (caller appends / syncs).
 * @param {{
 *   onCreateHead?: () => void,
 *   onOpenDocumentView?: () => void
 * }} [handlers]
 * @returns {{ el: HTMLElement, sync: (nodeCount: number) => void }}
 */
export function createEmptyStateCard(handlers = {}) {
  const content = getEmptyStateContent();
  const el = document.createElement('div');
  el.className = 'canvas-empty-hint';
  el.setAttribute('role', 'region');
  el.setAttribute('aria-label', content.title);

  const title = document.createElement('h2');
  title.textContent = content.title;

  const lead = document.createElement('p');
  lead.className = 'canvas-empty-lead';
  lead.textContent = content.lead;

  const plans = document.createElement('p');
  plans.className = 'canvas-empty-plans';
  plans.textContent = content.plansNote;

  const actions = document.createElement('div');
  actions.className = 'canvas-empty-actions';

  const actionHandlers = {
    'create-head': handlers.onCreateHead,
    'open-document-view': handlers.onOpenDocumentView
  };

  for (const action of content.actions) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ui-btn';
    btn.textContent = action.label;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const fn = actionHandlers[action.id];
      if (typeof fn === 'function') fn();
    });
    actions.appendChild(btn);
  }

  const dismissBtn = document.createElement('button');
  dismissBtn.type = 'button';
  dismissBtn.className = 'canvas-empty-dismiss';
  dismissBtn.textContent = content.dismissLabel;
  dismissBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    dismissEmptyGuidance();
    el.hidden = true;
  });

  el.appendChild(title);
  el.appendChild(lead);
  el.appendChild(plans);
  el.appendChild(actions);
  el.appendChild(dismissBtn);

  function sync(nodeCount) {
    el.hidden = !shouldShowEmptyGuidance({ nodeCount });
  }

  el.hidden = true;
  return { el, sync };
}
