/**
 * App-level settings (not the project file).
 *
 * Thin storage for defaults that apply when creating a New project.
 * Project flags like contextLayerVisible stay on the project.
 */

export const APP_SETTINGS_KEY = 'nodecode_app_settings_v1';

/** @returns {{ newProjectShowPlans: boolean }} */
export function defaultAppSettings() {
  return { newProjectShowPlans: false };
}

/**
 * Coerce unknown input to a complete app-settings object.
 * @param {unknown} raw
 * @returns {{ newProjectShowPlans: boolean }}
 */
export function normalizeAppSettings(raw) {
  const next = defaultAppSettings();
  if (!raw || typeof raw !== 'object') return next;
  next.newProjectShowPlans = raw.newProjectShowPlans === true;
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
