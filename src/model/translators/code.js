/**
 * Code translator
 *
 * Body is passthrough. Non-empty titles emit as comments in the Head's
 * language, on every node (leaf and container). Empty titles are omitted.
 * No syntax highlighting.
 */

import { normalizeCodeLanguage } from '../documentStructure.js';

/**
 * Comment wrappers a Code Head injects around a title.
 *
 * Languages with a block comment (JavaScript, HTML, CSS) use that wrap when
 * the title has a newline. Python has no block comment — each line gets `# `.
 *
 * @param {unknown} language
 * @param {string} [text] title text; newline selects block wrap when available
 * @returns {{ prefix: string, suffix: string, linePrefix: string|null }}
 */
export function commentWrappers(language, text = '') {
  const multiline = String(text ?? '').includes('\n');
  switch (normalizeCodeLanguage(language)) {
    case 'html':
      return { prefix: '<!-- ', suffix: ' -->', linePrefix: null };
    case 'css':
      return { prefix: '/* ', suffix: ' */', linePrefix: null };
    case 'python':
      return { prefix: '# ', suffix: '', linePrefix: '# ' };
    default:
      if (multiline) {
        return { prefix: '/* ', suffix: ' */', linePrefix: null };
      }
      return { prefix: '// ', suffix: '', linePrefix: null };
  }
}

/**
 * `# ` (or other line prefix) once per line of `text`, for Document View gutters.
 * @param {string} linePrefix
 * @param {string} [text]
 * @returns {string}
 */
export function commentGutter(linePrefix, text) {
  const prefix = String(linePrefix ?? '');
  const n = Math.max(1, String(text ?? '').split('\n').length);
  return Array.from({ length: n }, () => prefix).join('\n');
}

/**
 * Wrap a title as a language comment. Empty / whitespace titles → ''.
 * @param {string} title
 * @param {unknown} language
 * @returns {string}
 */
export function commentForTitle(title, language) {
  const raw = String(title ?? '');
  if (!raw.trim()) return '';
  const wrap = commentWrappers(language, raw);
  const text = raw.includes('\n') ? raw : raw.trim();
  if (wrap.linePrefix && text.includes('\n')) {
    return text.split('\n').map(line => wrap.linePrefix + line).join('\n');
  }
  return `${wrap.prefix}${text}${wrap.suffix}`;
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
