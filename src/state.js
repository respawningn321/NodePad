/**
 * Session entry — re-exports thin store + domain command modules.
 *
 * Prefer importing from `session/store`, `session/graphCommands`,
 * `session/hierarchyCommands`, or `session/documentCommands` by concern.
 * This facade remains for gradual call-site migration.
 *
 * @see docs/adr/0004-session-command-modules.md
 */

export {
  getState,
  setState,
  getSelected,
  getSelectedIds,
  selectNode,
  setSelection,
  deselectAll,
  startEditing,
  stopEditing,
  getEditing,
  getEditingField,
  beginGesture,
  undo,
  redo,
  canUndo,
  canRedo,
  getHistoryAvailability,
  flushAutosave,
  markDirty,
  saveName,
  newProject,
  loadIntoState,
  tryRestoreAutosave,
  getDiskStatus,
  getDiskStatusLabel,
  markDiskSaved,
  markDiskSaveFailed,
  describeDiskStatus
} from './session/store.js';

export {
  addNode,
  addPlan,
  doDeleteSelected,
  doDeleteNode,
  doDuplicateSelected,
  doDuplicateNode,
  doDisconnectSelection,
  tryConnect,
  tryAttach,
  tryAttachSelection,
  tryLink,
  tryLinkSelection,
  doCreateAndConnectFromHandle,
  doCreateNextConnectedNode,
  tryConnectChain,
  sortIdsSpatially,
  doDeleteEdge
} from './session/graphCommands.js';

export {
  doMoveNode,
  commitMoveNode,
  doMoveNodes,
  commitMoveNodes,
  refitContainers,
  getExpandedDragIds,
  doSetAsContainer,
  doRemoveFromContainer,
  doResizeNode,
  commitResizeNode,
  doResetNodeSize,
  doSetApplyIndentation,
  doToggleApplyIndentation,
  doGroupSelection,
  doSelectionToFile,
  isNodeCanvasVisible,
  doToggleCollapse,
  finishExpandLayout,
  doSetNodeHeight
} from './session/hierarchyCommands.js';

export {
  openTab,
  closeTab,
  doSetActiveHead,
  doSetHead,
  doCreateHead,
  addHead,
  updateNodeField,
  setCodeSpacing,
  getCodeSpacing,
  setIndentSize,
  getIndentSize,
  getHeadAssemblySettings,
  setDocumentType,
  getDocumentType,
  setPlainIndentHelp,
  getPlainIndentHelp,
  setJsonLayout,
  getJsonLayout,
  ensureNodeSettings,
  toggleJsonIsArray,
  setJsonIsArray,
  getJsonIsArray,
  toggleYamlIsSequence,
  setYamlIsSequence,
  getYamlIsSequence,
  setTitleType,
  getTitleType,
  setContentType,
  getContentType,
  setContainerType,
  getContainerType,
  getCodeView,
  getReachable,
  toggleCodeView,
  setCodeViewOpen,
  toggleShowTitles,
  setContextLayerVisible,
  toggleContextLayerVisible
} from './session/documentCommands.js';
