/**
 * App-level settings (not the project file).
 *
 * Thin storage for defaults that apply when creating a New project,
 * plus recent project names/paths. Project flags like contextLayerVisible
 * stay on the project.
 */

export const APP_SETTINGS_KEY = 'nodecode_app_settings_v1';

/** Cap for the recent-projects list (newest first). */
export const RECENT_PROJECTS_CAP = 10;

/**
 * @typedef {{ name: string, path: string }} RecentProject
 * @typedef {{
 *   newProjectShowPlans: boolean,
 *   alwaysShowFlowPorts: boolean,
 *   showAssemblyIndex: boolean,
 *   pcbRouting: boolean,
 *   recentProjects: RecentProject[],
 *   frontierApiKey: string
 * }} AppSettings
 */

/** @returns {AppSettings} */
export function defaultAppSettings() {
  return {
    newProjectShowPlans: false,
    alwaysShowFlowPorts: false,
    showAssemblyIndex: false,
    pcbRouting: false,
    recentProjects: [],
    frontierApiKey: ''
  };
}

/**
 * Keep valid recents only: display name + path, unique by path, cap.
 * @param {unknown} raw
 * @returns {RecentProject[]}
 */
export function normalizeRecentProjects(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const path = String(item.path || '').trim();
    if (!path || seen.has(path)) continue;
    seen.add(path);
    const name = String(item.name || '').trim() || path;
    out.push({ name, path });
    if (out.length >= RECENT_PROJECTS_CAP) break;
  }
  return out;
}

/**
 * Coerce unknown input to a complete app-settings object.
 * @param {unknown} raw
 * @returns {AppSettings}
 */
export function normalizeAppSettings(raw) {
  const next = defaultAppSettings();
  if (!raw || typeof raw !== 'object') return next;
  next.newProjectShowPlans = raw.newProjectShowPlans === true;
  next.alwaysShowFlowPorts = raw.alwaysShowFlowPorts === true;
  next.showAssemblyIndex = raw.showAssemblyIndex === true;
  next.pcbRouting = raw.pcbRouting === true;
  next.recentProjects = normalizeRecentProjects(raw.recentProjects);
  next.frontierApiKey = typeof raw.frontierApiKey === 'string' ? raw.frontierApiKey : '';
  return next;
}

/**
 * Put a project at the front of recents (unique by path, capped).
 * @param {unknown} settings
 * @param {{ name?: string, path?: string }} entry
 * @returns {AppSettings}
 */
export function rememberRecentProject(settings, entry) {
  const next = normalizeAppSettings(settings);
  const path = String(entry && entry.path != null ? entry.path : '').trim();
  if (!path) return next;
  const name = String(entry && entry.name != null ? entry.name : '').trim() || path;
  const rest = next.recentProjects.filter((r) => r.path !== path);
  next.recentProjects = [{ name, path }, ...rest].slice(0, RECENT_PROJECTS_CAP);
  return next;
}

/**
 * Parse a JSON string from storage. Bad input → defaults.
 * @param {string|null|undefined} text
 */
export function parseAppSettingsJson(text) {
  if (text == null || text === '') return defaultAppSettings();
  try {
    return normalizeAppSettings(JSON.parse(text));
  } catch {
    return defaultAppSettings();
  }
}

function defaultStorage() {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    /* private mode / Node */
  }
  return null;
}

/**
 * @param {{ getItem: (k: string) => string|null }} [storage]
 */
export function readAppSettings(storage) {
  const store = storage === undefined ? defaultStorage() : storage;
  if (!store || typeof store.getItem !== 'function') return defaultAppSettings();
  try {
    return parseAppSettingsJson(store.getItem(APP_SETTINGS_KEY));
  } catch {
    return defaultAppSettings();
  }
}

/**
 * @param {unknown} settings
 * @param {{ setItem: (k: string, v: string) => void }} [storage]
 */
export function writeAppSettings(settings, storage) {
  const next = normalizeAppSettings(settings);
  const store = storage === undefined ? defaultStorage() : storage;
  if (store && typeof store.setItem === 'function') {
    try {
      store.setItem(APP_SETTINGS_KEY, JSON.stringify(next));
    } catch {
      /* quota / private mode */
    }
  }
  return next;
}

/**
 * Apply app defaults onto a freshly created project (mutates).
 * @param {object} project
 * @param {unknown} [settings]
 */
export function applyNewProjectAppSettings(project, settings) {
  const prefs = settings === undefined ? readAppSettings() : normalizeAppSettings(settings);
  if (!project || typeof project !== 'object') return project;
  project.contextLayerVisible = prefs.newProjectShowPlans === true;
  return project;
}
