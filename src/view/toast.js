/**
 * Lightweight transient toast messages (connect errors, guidance, etc.)
 * No notification framework — one status element.
 */

let toastEl = null;
let hideTimer = null;

export function showToast(message, durationMs = 2800) {
  if (!message) return;
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.className = 'nc-toast';
    toastEl.setAttribute('role', 'status');
    document.body.appendChild(toastEl);
  }

  toastEl.textContent = message;
  toastEl.classList.add('visible');

  if (hideTimer) clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    toastEl.classList.remove('visible');
  }, durationMs);
}

// ── Pure message helpers (testable; keep call sites honest) ──

/**
 * @param {object|object[]|null|undefined} copies
 * @returns {string}
 */
export function messageForDuplicate(copies) {
  if (!copies) return 'Select a node to duplicate';
  const n = Array.isArray(copies) ? copies.length : 1;
  return n === 1 ? 'Duplicated' : `Duplicated ${n}`;
}

/**
 * @param {boolean} ok
 * @param {number} [count]
 * @param {{ detachedPlans?: number }} [opts]
 * @returns {string}
 */
export function messageForDelete(ok, count = 0, opts = {}) {
  if (!ok) return 'Select a node to delete';
  const n = count > 0 ? count : 1;
  const base = n === 1 ? 'Deleted' : `Deleted ${n}`;
  const detached = opts.detachedPlans || 0;
  if (detached === 1) return `${base}. Plan detached`;
  if (detached > 1) return `${base}. ${detached} Plans detached`;
  return base;
}

/**
 * @param {boolean} ok
 * @param {{ empty?: boolean }} [opts]
 * @returns {string}
 */
export function messageForGroup(ok, opts = {}) {
  if (opts.multiHead) return 'Cannot group more than one Head';
  if (opts.nestedPlanContainer) return 'Cannot nest Plan containers';
  if (ok && opts.promoted) {
    return 'Grouped. Attach and Link moved onto the Plan container';
  }
  if (ok) return 'Grouped into container';
  if (opts.empty) return 'Select at least one node to group';
  return 'Could not group selection';
}

/**
 * @param {boolean} ok
 * @param {{ count?: number, promoted?: boolean, reason?: string }} [opts]
 * @returns {string}
 */
export function messageForNest(ok, opts = {}) {
  if (!ok) return opts.reason || 'Could not nest';
  if (opts.promoted) {
    return 'Nested. Attach and Link moved onto the Plan container';
  }
  const n = opts.count || 0;
  if (n > 1) return `Nested ${n} into container`;
  return 'Nested into container';
}

/**
 * @param {boolean} ok
 * @param {{ empty?: boolean }} [opts]
 * @returns {string}
 */
export function messageForSelectionToFile(ok, opts = {}) {
  if (opts.multiHead) return 'Cannot wrap more than one Head in a File';
  if (ok) {
    return opts.promoted ? 'Head is now a File' : 'Wrapped as new File Head';
  }
  if (opts.empty) return 'Select at least one node to wrap as a file';
  return 'Could not create file from selection';
}

/**
 * @param {boolean} ok
 * @param {{ empty?: boolean, bridged?: number }} [opts]
 * @returns {string}
 */
export function messageForDisconnect(ok, opts = {}) {
  if (opts.empty) return 'Select nodes to disconnect';
  if (!ok) return 'No external edges on this selection';
  const bridged = opts.bridged || 0;
  if (bridged > 0) {
    return `Disconnected outside; rejoined ${bridged} link${bridged > 1 ? 's' : ''}`;
  }
  return 'Removed edges leaving the selection';
}

/**
 * @param {boolean} ok
 * @param {{ alreadyActive?: boolean, notHead?: boolean }} [opts]
 * @returns {string}
 */
export function messageForSetActiveHead(ok, opts = {}) {
  if (opts.notHead) return 'Only Head nodes can be set as active';
  if (opts.alreadyActive) return 'Already the active Head';
  if (ok) return 'Active Head updated';
  return 'Could not set active Head';
}

/**
 * @param {boolean} ok
 * @param {{ empty?: boolean, reason?: string }} [opts]
 * @returns {string}
 */
export function messageForConnect(ok, opts = {}) {
  if (opts.empty) return 'Select two nodes to connect';
  if (ok) return 'Connected';
  return opts.reason || 'Could not connect';
}

/**
 * @param {boolean} ok
 * @param {{ empty?: boolean, reason?: string, created?: number }} [opts]
 * @returns {string}
 */
export function messageForAttach(ok, opts = {}) {
  if (opts.empty) return 'Select a Plan and a document node to attach';
  if (ok) {
    const created = opts.created || 0;
    if (created > 1) return `Attached ${created}`;
    return 'Plan attached';
  }
  return opts.reason || 'Could not attach';
}

/**
 * @param {boolean} ok
 * @param {{ empty?: boolean, reason?: string, created?: number }} [opts]
 * @returns {string}
 */
export function messageForLink(ok, opts = {}) {
  if (opts.empty) return 'Select two Plans to link';
  if (ok) {
    const created = opts.created || 0;
    if (created > 1) return `Linked ${created}`;
    return 'Plans linked';
  }
  return opts.reason || 'Could not link';
}

/**
 * Export assembled Document View (not Save project).
 * @param {boolean} ok
 * @param {{ reason?: string, fileName?: string }} [opts]
 * @returns {string}
 */
export function messageForExportDocument(ok, opts = {}) {
  if (!ok) {
    if (opts.reason === 'no-active-head') {
      return 'Set an Active Head before exporting the document';
    }
    return 'Could not export document';
  }
  if (opts.fileName) return `Exported ${opts.fileName}`;
  return 'Document exported';
}

/**
 * Paste a model reply onto the selected document node.
 * @param {boolean} ok
 * @param {{ reason?: string }} [opts]
 * @returns {string}
 */
export function messageForPasteReply(ok, opts = {}) {
  if (opts.reason === 'no-selection') {
    return 'Select a document node to paste a reply';
  }
  if (opts.reason === 'parse-failed') {
    return 'Could not parse reply — showing raw';
  }
  if (opts.reason === 'node-mismatch') {
    return 'Reply is for a different node — showing raw';
  }
  if (opts.reason === 'copy-unavailable' || opts.reason === 'copy-failed') {
    return 'Could not read clipboard';
  }
  if (!ok) return 'Could not paste reply';
  return 'Reply pasted';
}

/**
 * Send the Package via a live transport.
 * @param {boolean} ok
 * @param {{ reason?: string }} [opts]
 * @returns {string}
 */
export function messageForSendPackage(ok, opts = {}) {
  if (opts.reason === 'no-selection') {
    return 'Select a document node to send';
  }
  if (opts.reason === 'not-configured') {
    return 'Configure a live transport in Settings to send';
  }
  if (opts.reason === 'parse-failed') {
    return 'Could not parse reply — showing raw';
  }
  if (opts.reason === 'node-mismatch') {
    return 'Reply is for a different node — showing raw';
  }
  if (!ok) return 'Could not send';
  return 'Sent to model';
}

/**
 * Accept a pending review onto the node.
 * @param {boolean} ok
 * @param {{ reason?: string }} [opts]
 * @returns {string}
 */
export function messageForAcceptReply(ok, opts = {}) {
  if (opts.reason === 'no-selection') {
    return 'Select a document node to accept a reply';
  }
  if (opts.reason === 'no-pending') {
    return 'No pending review to accept';
  }
  if (!ok) return 'Could not accept reply';
  return 'Reply accepted';
}

/**
 * Reject a pending review.
 * @param {boolean} ok
 * @param {{ reason?: string }} [opts]
 * @returns {string}
 */
export function messageForRejectReply(ok, opts = {}) {
  if (opts.reason === 'no-selection') {
    return 'Select a document node to reject a reply';
  }
  if (opts.reason === 'no-pending') {
    return 'No pending review to reject';
  }
  if (!ok) return 'Could not reject reply';
  return 'Reply rejected';
}

/**
 * Resend a pending review with a steering note.
 * @param {boolean} ok
 * @param {{ reason?: string }} [opts]
 * @returns {string}
 */
export function messageForResendPackage(ok, opts = {}) {
  if (opts.reason === 'no-selection') {
    return 'Select a document node to resend';
  }
  if (opts.reason === 'not-configured') {
    return 'Configure a live transport in Settings to resend';
  }
  if (opts.reason === 'parse-failed') {
    return 'Could not parse reply — showing raw';
  }
  if (opts.reason === 'node-mismatch') {
    return 'Reply is for a different node — showing raw';
  }
  if (!ok) return 'Could not resend';
  return 'Resent to model';
}

/**
 * Test Ollama / frontier connection from Settings.
 * @param {boolean} ok
 * @returns {string}
 */
export function messageForTestTransport(ok) {
  return ok ? 'Connection ok' : 'Could not connect';
}

/**
 * Copy / download a selection-scoped package (not the whole Document View).
 * @param {boolean} ok
 * @param {{
 *   empty?: boolean,
 *   action?: 'copy'|'download',
 *   fileName?: string,
 *   reason?: string,
 *   ambiguous?: boolean
 * }} [opts]
 * @returns {string}
 */
export function messageForPackage(ok, opts = {}) {
  if (opts.empty || opts.reason === 'no-selection') {
    return 'Select a node or container to package';
  }
  if (!ok) {
    if (opts.reason === 'copy-failed' || opts.reason === 'copy-unavailable') {
      return 'Could not copy package';
    }
    return opts.reason || 'Could not package selection';
  }
  const base =
    opts.action === 'download'
      ? opts.fileName
        ? `Downloaded ${opts.fileName}`
        : 'Package downloaded'
      : 'Package copied';
  if (opts.ambiguous) return `${base}. Used the Active Head as the goal`;
  return base;
}

/**
 * Copy assembled Document View as plain text.
 * @param {boolean} ok
 * @param {{ reason?: string }} [opts]
 * @returns {string}
 */
export function messageForCopyDocument(ok, opts = {}) {
  if (!ok) {
    if (opts.reason === 'no-active-head') {
      return 'Set an Active Head before copying the document';
    }
    if (opts.reason === 'copy-unavailable' || opts.reason === 'copy-failed') {
      return 'Could not copy to clipboard';
    }
    return 'Could not copy document';
  }
  return 'Document copied';
}

/**
 * Frame selection / Active path / visible nodes.
 * @param {boolean} ok
 * @param {{ empty?: boolean }} [opts]
 * @returns {string}
 */
export function messageForFrame(ok, opts = {}) {
  if (!ok || opts.empty) return 'Nothing to frame';
  return 'Framed';
}

/**
 * Auto-organize (Tidy) document-layer layout.
 * @param {boolean} ok
 * @param {{ empty?: boolean, moved?: number }} [opts]
 * @returns {string}
 */
export function messageForAutoOrganize(ok, opts = {}) {
  if (!ok || opts.empty) return 'Nothing to tidy';
  if (!opts.moved) return 'Already tidy';
  return 'Tidied';
}

/**
 * Feedback for Duplicate (keyboard or context menu).
 * @param {object|object[]|null|undefined} copies
 */
export function toastDuplicateResult(copies) {
  showToast(messageForDuplicate(copies));
}

/**
 * @param {{ ok?: boolean, count?: number, detachedPlans?: number }} result
 */
export function toastDeleteResult(result) {
  const ok = !!(result && result.ok);
  const count = result && result.count ? result.count : 0;
  showToast(messageForDelete(ok, count, result || {}));
}
