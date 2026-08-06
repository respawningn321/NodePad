/**
 * App shell — composition-root session for chrome orchestration.
 *
 * Thin ports object: render/create/menu callbacks + context-menu payload.
 * No business rules (Structural actions, Dual-path, hierarchy stay in model).
 * Created at bootstrap and injected into pointer, keyboard, UI, and views.
 *
 * @typedef {object} AppShellPorts
 * @property {() => void} [onRender]
 * @property {(x: number, y: number) => void} [onCreateNode]
 * @property {() => void} [onToggleCodeView]
 * @property {() => void} [onToggleTitles]
 * @property {(edgeId: string) => void} [onEdgeClick]
 *
 * @typedef {object} MenuApi
 * @property {(x: number, y: number, nodeId: string, options?: object) => void} [showContextMenu]
 * @property {(clientX: number, clientY: number, opts?: object|string) => void} [showHeadSettings]
 * @property {(clientX: number, clientY: number, canvasX: number, canvasY: number) => void} [showCanvasContextMenu]
 * @property {() => void} [hideContextMenus]
 */

/**
 * Create a mockable app-shell session.
 * Ports may be supplied up front or assigned later by the composition root.
 *
 * @param {AppShellPorts} [ports]
 */
export function createAppShell(ports = {}) {
  const shell = {
    /** @type {(() => void)|null} */
    onRender: ports.onRender ?? null,
    /** @type {((x: number, y: number) => void)|null} */
    onCreateNode: ports.onCreateNode ?? null,
    /** @type {(() => void)|null} */
    onToggleCodeView: ports.onToggleCodeView ?? null,
    /** @type {(() => void)|null} */
    onToggleTitles: ports.onToggleTitles ?? null,
    /** @type {((edgeId: string) => void)|null} */
    onEdgeClick: ports.onEdgeClick ?? null,

    /** @type {MenuApi['showContextMenu']|null} */
    showContextMenu: null,
    /** @type {MenuApi['showHeadSettings']|null} */
    showHeadSettings: null,
    /** @type {MenuApi['showCanvasContextMenu']|null} */
    showCanvasContextMenu: null,
    /** @type {MenuApi['hideContextMenus']|null} */
    hideContextMenus: null,

    /** Primary node id when a node context menu is open */
    contextNodeId: null,
    /** Selection snapshot captured when the context menu opened */
    contextSelectedIds: null,

    render() {
      if (typeof shell.onRender === 'function') shell.onRender();
    },

    createNode(x, y) {
      if (typeof shell.onCreateNode === 'function') shell.onCreateNode(x, y);
    },

    toggleCodeView() {
      if (typeof shell.onToggleCodeView === 'function') shell.onToggleCodeView();
    },

    toggleTitles() {
      if (typeof shell.onToggleTitles === 'function') shell.onToggleTitles();
    },

    edgeClick(edgeId) {
      if (typeof shell.onEdgeClick === 'function') shell.onEdgeClick(edgeId);
    },

    /**
     * Capture context-menu selection payload (replaces ambient window._context*).
     * @param {string|null} nodeId
     * @param {string[]|null|undefined} selectedIds
     */
    setContext(nodeId, selectedIds) {
      shell.contextNodeId = nodeId ?? null;
      shell.contextSelectedIds =
        selectedIds && selectedIds.length
          ? selectedIds.slice()
          : nodeId
            ? [nodeId]
            : null;
    },

    clearContext() {
      shell.contextNodeId = null;
      shell.contextSelectedIds = null;
    },

    /**
     * Bind menu adapters from UI init (or a test fake).
     * @param {MenuApi} api
     */
    bindMenus(api = {}) {
      shell.showContextMenu = api.showContextMenu ?? null;
      shell.showHeadSettings = api.showHeadSettings ?? null;
      shell.showCanvasContextMenu = api.showCanvasContextMenu ?? null;
      shell.hideContextMenus = api.hideContextMenus ?? null;
    },

    hideMenus() {
      if (typeof shell.hideContextMenus === 'function') shell.hideContextMenus();
    }
  };

  return shell;
}
