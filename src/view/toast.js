/**
 * Lightweight transient toast messages (connect errors, etc.)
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

/**
 * Feedback for Duplicate (keyboard or context menu).
 * @param {object|object[]|null|undefined} copies result of doDuplicateSelected / doDuplicateNode
 */
export function toastDuplicateResult(copies) {
  if (!copies) {
    showToast('Select a node to duplicate');
    return;
  }
  const n = Array.isArray(copies) ? copies.length : 1;
  showToast(n === 1 ? 'Duplicated' : `Duplicated ${n}`);
}
