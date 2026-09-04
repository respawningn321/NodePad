/**
 * Node-context menu catalog — visibility and labels for Group / To File /
 * Attach / Link / Connect. Eligibility lives on the command modules; this
 * file only composes them for ui.js to place.
 */

import {
  groupMenuEligibility,
  toFileMenuEligibility
} from './hierarchyCommands.js';
import {
  attachMenuEligibility,
  linkMenuEligibility,
  connectMenuEligibility
} from './graphCommands.js';

function hidden() {
  return { show: false };
}

function shown(label, title) {
  return title ? { show: true, label, title } : { show: true, label };
}

function presentGroup(elig) {
  if (!elig.show) return hidden();
  if (elig.kind === 'plan-container') {
    return shown(
      elig.count > 1 ? `Group (${elig.count})` : 'Group',
      'Wrap Plan Nodes in a Plan container'
    );
  }
  return shown(
    elig.count > 1 ? `Group (${elig.count})` : 'Group',
    'Wrap document nodes in a Group container (Plans ignored)'
  );
}

function presentToFile(elig) {
  if (!elig.show) return hidden();
  return shown(
    elig.count > 1 ? `To File (${elig.count})` : 'To File',
    elig.headCount === 1
      ? 'Make this Head a File and nest the selection inside it'
      : 'Wrap selection in a new File (Head container) and activate it'
  );
}

function presentAttach(elig) {
  if (!elig.show) return hidden();
  return shown(
    elig.count === 2 ? 'Attach Plan' : `Attach Plans (${elig.count})`,
    'Attach selected Plans to selected document nodes'
  );
}

function presentLink(elig) {
  if (!elig.show) return hidden();
  return shown(
    elig.count === 2 ? 'Link Plans' : `Link Plans (${elig.count})`,
    'Link selected Plans to each other (does not affect Document View)'
  );
}

function presentConnectPair(elig) {
  if (!elig.showPair) return hidden();
  return shown('Connect', 'Connect first selected → second selected');
}

function presentConnectOrder(elig) {
  if (!elig.showChain) return hidden();
  return shown(
    elig.count === 2
      ? 'Connect in selection order'
      : `Connect in selection order (${elig.count})`
  );
}

function presentConnectSpatial(elig) {
  if (!elig.showChain) return hidden();
  return shown(
    elig.count === 2
      ? 'Connect by position'
      : `Connect by position (${elig.count})`
  );
}

function emptyCatalog() {
  return {
    group: hidden(),
    toFile: hidden(),
    attach: hidden(),
    link: hidden(),
    connect: hidden(),
    connectOrder: hidden(),
    connectSpatial: hidden()
  };
}

/**
 * Catalog of node-menu actions for a selection.
 * `ui.js` places and labels from this object; it does not re-count Plans,
 * Heads, or Structure controls.
 *
 * @param {object} project
 * @param {string[]} ids
 * @returns {{
 *   group: { show: boolean, label?: string, title?: string },
 *   toFile: { show: boolean, label?: string, title?: string },
 *   attach: { show: boolean, label?: string, title?: string },
 *   link: { show: boolean, label?: string, title?: string },
 *   connect: { show: boolean, label?: string, title?: string },
 *   connectOrder: { show: boolean, label?: string },
 *   connectSpatial: { show: boolean, label?: string }
 * }}
 */
export function menuActionsForSelection(project, ids) {
  if (!project || !Array.isArray(project.nodes)) return emptyCatalog();
  const connect = connectMenuEligibility(project, ids);
  return {
    group: presentGroup(groupMenuEligibility(project, ids)),
    toFile: presentToFile(toFileMenuEligibility(project, ids)),
    attach: presentAttach(attachMenuEligibility(project, ids)),
    link: presentLink(linkMenuEligibility(project, ids)),
    connect: presentConnectPair(connect),
    connectOrder: presentConnectOrder(connect),
    connectSpatial: presentConnectSpatial(connect)
  };
}
