/**
 * Node helpers
 */

let _nextId = 1;

export function resetIdCounter(maxId = 0) {
  _nextId = maxId + 1;
}

export function nextId() {
  return 'n' + (_nextId++);
}

/** Sync id counter after loading a project so new ids never collide */
export function syncIdCounterFromProject(project) {
  let max = 0;
  for (const node of project.nodes) {
    const m = /^n(\d+)$/.exec(node.id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  resetIdCounter(max);
}

/** Create a new node at position */
export function createNode(project, x, y, title = '', content = '') {
  const node = {
    id: nextId(),
    title,
    content,
    position: { x, y },
    width: 320,
    height: 160,
    collapsed: false,
    expandPushes: null
  };

  // First node becomes HEAD
  if (project.headId === null && project.nodes.length === 0) {
    project.headId = node.id;
  }

  project.nodes.push(node);
  return node;
}

/** Move a node */
export function moveNode(project, nodeId, x, y) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (node) {
    node.position.x = x;
    node.position.y = y;
  }
}

/** Set node collapsed state */
export function toggleCollapse(project, nodeId) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (node) {
    node.collapsed = !node.collapsed;
  }
}

/** Find a node with zero incoming edges to use as HEAD */
export function findEligibleHead(project) {
  for (const node of project.nodes) {
    const hasIncoming = project.edges.some(e => e.target === node.id);
    if (!hasIncoming) return node.id;
  }
  return null;
}

/** Delete a node and its edges */
export function deleteNode(project, nodeId) {
  project.nodes = project.nodes.filter(n => n.id !== nodeId);
  project.edges = project.edges.filter(e => e.source !== nodeId && e.target !== nodeId);
  if (project.headId === nodeId) {
    project.headId = findEligibleHead(project);
  }
}

/** Duplicate a node (offset position, no edges copied) */
export function duplicateNode(project, nodeId) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return null;
  const newNode = {
    id: nextId(),
    title: node.title,
    content: node.content,
    position: { x: node.position.x + 40, y: node.position.y + 40 },
    width: node.width,
    height: node.height,
    collapsed: false,
    expandPushes: null
  };
  project.nodes.push(newNode);
  return newNode;
}

/** Update measured rendered height (for edge routing) */
export function setNodeHeight(project, nodeId, height) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (node) node.height = height;
}
