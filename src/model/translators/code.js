/**
 * Code translator
 *
 * Body is passthrough. Non-empty titles emit as comments in the Head's
 * language, on every node (leaf and container). Empty titles are omitted.
 * No syntax highlighting.
 */

import { normalizeCodeLanguage } from '../documentStructure.js';

/**
 * Comment wrappers a Code Head injects around a title. Empty titles omit
 * the whole comment at assemble time; the slot editor still shows the wraps
 * so the title can be typed.
 * @param {unknown} language
 * @returns {{ prefix: string, suffix: string }}
 */
export function commentWrappers(language) {
  switch (normalizeCodeLanguage(language)) {
    case 'html':
      return { prefix: '<!-- ', suffix: ' -->' };
    case 'css':
      return { prefix: '/* ', suffix: ' */' };
    case 'python':
      return { prefix: '# ', suffix: '' };
    default:
      return { prefix: '// ', suffix: '' };
  }
}

/**
 * Wrap a title as a language comment. Empty / whitespace titles → ''.
 * @param {string} title
 * @param {unknown} language
 * @returns {string}
 */
export function commentForTitle(title, language) {
  const text = String(title ?? '').trim();
  if (!text) return '';
  const { prefix, suffix } = commentWrappers(language);
  return `${prefix}${text}${suffix}`;
}

/**
 * @typedef {object} CodeAssemblyItem
 * @property {string} id
 * @property {string} [title]
 * @property {string} [content]
 */

/**
 * @typedef {object} CodeTranslateOptions
 * @property {unknown} [language]
 * @property {'single'|'double'} [spacing]
 */

/**
 * Translate ordered assembly items to source text.
 * Items must already exclude Heads.
 *
 * @param {CodeAssemblyItem[]} items
 * @param {CodeTranslateOptions} [options]
 * @returns {string}
 */
export function translateCode(items, options = {}) {
  if (!items || items.length === 0) return '';

  const spacing = options.spacing === 'single' ? 'single' : 'double';
  const language = options.language;
  const parts = [];

  for (const item of items) {
    if (!item) continue;
    const comment = commentForTitle(item.title, language);
    const raw = item.content || '';
    if (comment && raw) parts.push(`${comment}\n${raw}`);
    else if (comment) parts.push(comment);
    else parts.push(raw);
  }

  const joiner = spacing === 'single' ? '\n' : '\n\n';
  return parts.join(joiner);
}
