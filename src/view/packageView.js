/**
 * Package View — mail room: preview, last reply, review, steering, mail actions.
 *
 * Shared side-panel chrome (tabs, resizer, exclusive mode) lives in
 * `codeView.js`. This module does not own Document View slots.
 */

import { packageViewBody } from '../model/packageReply.js';
import { isLiveTransportConfigured, readProjectTransport } from '../model/mailTransport.js';

/** @type {HTMLElement|null} */
let panelEl = null;
/** @type {HTMLElement|null} */
let previewEl = null;
/** @type {HTMLElement|null} */
let lastReplyWrapEl = null;
/** @type {HTMLElement|null} */
let lastReplyBodyEl = null;
/** @type {HTMLElement|null} */
let reviewWrapEl = null;
/** @type {HTMLInputElement|null} */
let reviewBeforeTitleEl = null;
/** @type {HTMLTextAreaElement|null} */
let reviewBeforeContentEl = null;
/** @type {HTMLInputElement|null} */
let reviewAfterTitleEl = null;
/** @type {HTMLTextAreaElement|null} */
let reviewAfterContentEl = null;
/** @type {HTMLElement|null} */
let reviewNotesEl = null;
/** @type {HTMLElement|null} */
let steeringWrapEl = null;
/** @type {HTMLTextAreaElement|null} */
let steeringEl = null;
/** @type {Record<string, HTMLElement>} */
let mailButtonEls = {};

/**
 * Package View header actions. Send/Resend only when a live transport is set.
 * Pending review swaps Send/Paste for Accept / Reject / Resend.
 * @param {{ liveConfigured?: boolean, pendingReview?: boolean }} [state]
 * @returns {{ id: string, label: string, short: string }[]}
 */
export function getPackageViewMailActions(state = {}) {
  if (state.pendingReview) {
    const actions = [
      { id: 'accept-reply', label: 'Accept', short: 'Accept' },
      { id: 'reject-reply', label: 'Reject', short: 'Reject' }
    ];
    if (state.liveConfigured) {
      actions.push({
        id: 'resend-package',
        label: 'Resend',
        short: 'Resend'
      });
    }
    return actions;
  }
  const actions = [
    { id: 'copy-package', label: 'Copy package', short: 'Copy' },
    { id: 'paste-reply', label: 'Paste reply', short: 'Paste' }
  ];
  if (state.liveConfigured) {
    actions.splice(1, 0, {
      id: 'send-package',
      label: 'Send to model',
      short: 'Send'
    });
  }
  return actions;
}

function makeReviewField(label, tag) {
  const wrap = document.createElement('label');
  wrap.className = 'package-review-field';
  const name = document.createElement('span');
  name.className = 'package-review-label';
  name.textContent = label;
  const input = document.createElement(tag);
  input.className =
    tag === 'textarea' ? 'package-review-textarea' : 'package-review-input';
  wrap.appendChild(name);
  wrap.appendChild(input);
  return { wrap, input };
}

function readSteeringNote() {
  return steeringEl ? steeringEl.value : '';
}

function readReviewDraft() {
  return {
    title: reviewAfterTitleEl ? reviewAfterTitleEl.value : '',
    content: reviewAfterContentEl ? reviewAfterContentEl.value : ''
  };
}

/**
 * Mount Package View actions + body into the shared panel.
 * @param {{ panel: HTMLElement, actionsHost: HTMLElement }} hosts
 * @param {{
 *   onCopyPackage?: Function,
 *   onPasteReply?: Function,
 *   onSendPackage?: Function,
 *   onAcceptReply?: Function,
 *   onRejectReply?: Function,
 *   onResendPackage?: Function
 * }} [actions]
 */
export function mountPackageView(hosts, actions = {}) {
  panelEl = hosts.panel;

  const copyPackageBtn = document.createElement('button');
  copyPackageBtn.type = 'button';
  copyPackageBtn.className = 'ui-btn code-view-export-btn code-view-outgoing-btn';
  copyPackageBtn.id = 'btn-copy-package';
  copyPackageBtn.innerHTML =
    '<span class="code-view-btn-full">Copy package</span>' +
    '<span class="code-view-btn-short">Copy</span>';
  copyPackageBtn.title =
    'Copy the full Package preview as plain text (same string as Copy package on the canvas)';
  copyPackageBtn.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    if (actions.onCopyPackage) actions.onCopyPackage();
  });
  hosts.actionsHost.appendChild(copyPackageBtn);

  const sendPackageBtn = document.createElement('button');
  sendPackageBtn.type = 'button';
  sendPackageBtn.className =
    'ui-btn code-view-export-btn code-view-send-btn code-view-outgoing-btn';
  sendPackageBtn.id = 'btn-send-package';
  sendPackageBtn.innerHTML =
    '<span class="code-view-btn-full">Send to model</span>' +
    '<span class="code-view-btn-short">Send</span>';
  sendPackageBtn.title = 'Send the computed Package via the live transport in Settings';
  sendPackageBtn.hidden = true;
  sendPackageBtn.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    if (actions.onSendPackage) {
      actions.onSendPackage({ steeringNote: readSteeringNote() });
    }
  });
  hosts.actionsHost.appendChild(sendPackageBtn);

  const pasteReplyBtn = document.createElement('button');
  pasteReplyBtn.type = 'button';
  pasteReplyBtn.className = 'ui-btn code-view-export-btn code-view-outgoing-btn';
  pasteReplyBtn.id = 'btn-paste-reply';
  pasteReplyBtn.innerHTML =
    '<span class="code-view-btn-full">Paste reply</span>' +
    '<span class="code-view-btn-short">Paste</span>';
  pasteReplyBtn.title =
    'Paste a JSON reply for this node (version, nodeId, title, content, notes)';
  pasteReplyBtn.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    if (actions.onPasteReply) actions.onPasteReply();
  });
  hosts.actionsHost.appendChild(pasteReplyBtn);

  const acceptBtn = document.createElement('button');
  acceptBtn.type = 'button';
  acceptBtn.className = 'ui-btn code-view-export-btn code-view-review-btn';
  acceptBtn.id = 'btn-accept-reply';
  acceptBtn.innerHTML =
    '<span class="code-view-btn-full">Accept</span>' +
    '<span class="code-view-btn-short">Accept</span>';
  acceptBtn.title = 'Write the proposed title and content onto this node';
  acceptBtn.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    if (actions.onAcceptReply) actions.onAcceptReply(readReviewDraft());
  });
  hosts.actionsHost.appendChild(acceptBtn);

  const rejectBtn = document.createElement('button');
  rejectBtn.type = 'button';
  rejectBtn.className = 'ui-btn code-view-export-btn code-view-review-btn';
  rejectBtn.id = 'btn-reject-reply';
  rejectBtn.innerHTML =
    '<span class="code-view-btn-full">Reject</span>' +
    '<span class="code-view-btn-short">Reject</span>';
  rejectBtn.title = 'Dismiss this reply without changing the node';
  rejectBtn.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    if (actions.onRejectReply) actions.onRejectReply();
  });
  hosts.actionsHost.appendChild(rejectBtn);

  const resendBtn = document.createElement('button');
  resendBtn.type = 'button';
  resendBtn.className =
    'ui-btn code-view-export-btn code-view-review-btn code-view-resend-btn';
  resendBtn.id = 'btn-resend-package';
  resendBtn.innerHTML =
    '<span class="code-view-btn-full">Resend</span>' +
    '<span class="code-view-btn-short">Resend</span>';
  resendBtn.title = 'Send again with the previous attempt and a steering note';
  resendBtn.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    if (actions.onResendPackage) {
      actions.onResendPackage({ steeringNote: readSteeringNote() });
    }
  });
  hosts.actionsHost.appendChild(resendBtn);

  mailButtonEls = {
    'copy-package': copyPackageBtn,
    'send-package': sendPackageBtn,
    'paste-reply': pasteReplyBtn,
    'accept-reply': acceptBtn,
    'reject-reply': rejectBtn,
    'resend-package': resendBtn
  };

  const body = document.createElement('div');
  body.className = 'code-view-package-body';

  previewEl = document.createElement('pre');
  previewEl.className = 'code-view-content';
  body.appendChild(previewEl);

  lastReplyWrapEl = document.createElement('section');
  lastReplyWrapEl.className = 'code-view-last-reply';
  lastReplyWrapEl.hidden = true;
  const lastReplyLabel = document.createElement('div');
  lastReplyLabel.className = 'code-view-last-reply-label';
  lastReplyLabel.textContent = 'Last reply';
  lastReplyBodyEl = document.createElement('pre');
  lastReplyBodyEl.className = 'code-view-last-reply-body';
  lastReplyWrapEl.appendChild(lastReplyLabel);
  lastReplyWrapEl.appendChild(lastReplyBodyEl);
  body.appendChild(lastReplyWrapEl);

  reviewWrapEl = document.createElement('section');
  reviewWrapEl.className = 'package-review';
  reviewWrapEl.hidden = true;

  const beforeBlock = document.createElement('div');
  beforeBlock.className = 'package-review-col';
  const beforeLabel = document.createElement('div');
  beforeLabel.className = 'package-review-heading';
  beforeLabel.textContent = 'Before';
  beforeBlock.appendChild(beforeLabel);
  const beforeTitle = makeReviewField('Title', 'input');
  reviewBeforeTitleEl = beforeTitle.input;
  reviewBeforeTitleEl.readOnly = true;
  beforeBlock.appendChild(beforeTitle.wrap);
  const beforeContent = makeReviewField('Content', 'textarea');
  reviewBeforeContentEl = beforeContent.input;
  reviewBeforeContentEl.readOnly = true;
  beforeBlock.appendChild(beforeContent.wrap);
  reviewWrapEl.appendChild(beforeBlock);

  const afterBlock = document.createElement('div');
  afterBlock.className = 'package-review-col';
  const afterLabel = document.createElement('div');
  afterLabel.className = 'package-review-heading';
  afterLabel.textContent = 'After';
  afterBlock.appendChild(afterLabel);
  const afterTitle = makeReviewField('Title', 'input');
  reviewAfterTitleEl = afterTitle.input;
  afterBlock.appendChild(afterTitle.wrap);
  const afterContent = makeReviewField('Content', 'textarea');
  reviewAfterContentEl = afterContent.input;
  afterBlock.appendChild(afterContent.wrap);
  reviewWrapEl.appendChild(afterBlock);

  const notesBlock = document.createElement('div');
  notesBlock.className = 'package-review-notes';
  const notesLabel = document.createElement('div');
  notesLabel.className = 'package-review-heading';
  notesLabel.textContent = 'Notes';
  reviewNotesEl = document.createElement('pre');
  reviewNotesEl.className = 'package-review-notes-body';
  notesBlock.appendChild(notesLabel);
  notesBlock.appendChild(reviewNotesEl);
  reviewWrapEl.appendChild(notesBlock);
  body.appendChild(reviewWrapEl);

  steeringWrapEl = document.createElement('label');
  steeringWrapEl.className = 'package-steering';
  steeringWrapEl.hidden = true;
  const steeringLabel = document.createElement('span');
  steeringLabel.className = 'package-steering-label';
  steeringLabel.textContent = 'Steering note';
  steeringEl = document.createElement('textarea');
  steeringEl.className = 'package-steering-input';
  steeringEl.rows = 2;
  steeringEl.placeholder = 'Optional note for Send / Resend';
  steeringWrapEl.appendChild(steeringLabel);
  steeringWrapEl.appendChild(steeringEl);
  body.appendChild(steeringWrapEl);

  panelEl.appendChild(body);
}

/** Clear Package-only panel classes when Document View is open or hidden. */
export function deactivatePackageView() {
  if (panelEl) {
    panelEl.classList.remove('code-view-panel--live');
    panelEl.classList.remove('code-view-panel--review');
  }
}

/**
 * Paint preview, last reply, review, steering, and mail actions.
 * @param {object} project
 * @param {{ selectedId?: string|null, liveConfigured?: boolean }} [opts]
 */
export function updatePackageView(project, opts = {}) {
  if (!previewEl) return;

  const body = packageViewBody(project, opts.selectedId);
  const live =
    opts.liveConfigured === true ||
    isLiveTransportConfigured(readProjectTransport(project));
  const pending = body.pendingReview === true;
  if (panelEl) {
    panelEl.classList.toggle('code-view-panel--live', live);
    panelEl.classList.toggle('code-view-panel--review', pending);
  }
  const actionIds = new Set(
    getPackageViewMailActions({
      liveConfigured: live,
      pendingReview: pending
    }).map(a => a.id)
  );
  for (const [actionId, el] of Object.entries(mailButtonEls)) {
    el.hidden = !actionIds.has(actionId);
  }

  if (pending) {
    if (body.review) {
      previewEl.hidden = true;
      if (reviewWrapEl) reviewWrapEl.hidden = false;
      if (reviewBeforeTitleEl) {
        reviewBeforeTitleEl.value = body.review.currentTitle;
      }
      if (reviewBeforeContentEl) {
        reviewBeforeContentEl.value = body.review.currentContent;
      }
      if (reviewAfterTitleEl && document.activeElement !== reviewAfterTitleEl) {
        reviewAfterTitleEl.value = body.review.proposedTitle;
      }
      if (
        reviewAfterContentEl &&
        document.activeElement !== reviewAfterContentEl
      ) {
        reviewAfterContentEl.value = body.review.proposedContent;
      }
      if (reviewNotesEl) {
        reviewNotesEl.textContent = body.review.notes || '—';
      }
      if (lastReplyWrapEl) lastReplyWrapEl.hidden = true;
    } else {
      previewEl.hidden = true;
      if (reviewWrapEl) reviewWrapEl.hidden = true;
      if (lastReplyWrapEl && lastReplyBodyEl) {
        lastReplyWrapEl.hidden = false;
        lastReplyBodyEl.textContent = body.lastReply || '';
      }
    }
  } else {
    previewEl.hidden = false;
    previewEl.classList.remove('code-view-slots');
    previewEl.textContent = body.preview;
    if (reviewWrapEl) reviewWrapEl.hidden = true;
    if (lastReplyWrapEl && lastReplyBodyEl) {
      const raw = body.lastReply || '';
      lastReplyWrapEl.hidden = !raw;
      lastReplyBodyEl.textContent = raw;
    }
  }
  if (steeringWrapEl) steeringWrapEl.hidden = !live;
}
