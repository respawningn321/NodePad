/**
 * Code translator
 *
 * Body is passthrough. Non-empty titles emit as comments in the Head's
 * language, on every node (leaf and container). Empty titles are omitted.
 * No syntax highlighting.
 */

import { normalizeCodeLanguage } from '../documentStructure.js';
import {
  joinDocumentSegments,
  pushChrome,
  pushTitle,
  pushBody
} from '../documentSlots.js';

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
 * Live Document View chrome for a Code title. View paints this; it does not
 * choose language comment wrappers.
 * @param {unknown} language
 * @param {string} [text]
 * @returns {{
 *   prefix: string,
 *   suffix: string,
 *   linePrefix: string|null,
 *   gutter: string
 * }}
 */
export function codeTitleCommentChrome(language, text = '') {
  const wrap = commentWrappers(language, text);
  return {
    prefix: wrap.prefix,
    suffix: wrap.suffix,
    linePrefix: wrap.linePrefix,
    gutter: wrap.linePrefix ? commentGutter(wrap.linePrefix, text) : wrap.prefix
  };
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
 * Annotated emit for ordered Code items. Items must already exclude Heads.
 *
 * @param {CodeAssemblyItem[]} items
 * @param {CodeTranslateOptions} [options]
 * @returns {import('../documentSlots.js').DocumentSegment[]}
 */
export function emitCode(items, options = {}) {
  if (!items || items.length === 0) return [];

  const spacing = options.spacing === 'single' ? 'single' : 'double';
  const language = options.language;
  const commentLang = normalizeCodeLanguage(language);
  const joiner = spacing === 'single' ? '\n' : '\n\n';
  const out = [];
  let first = true;

  for (const item of items) {
    if (!item) continue;
    if (!first) pushChrome(out, joiner);
    first = false;

    const rawTitle = String(item.title ?? '');
    const comment = commentForTitle(rawTitle, language);
    const raw = item.content || '';

    if (comment) {
      emitCommentTitle(out, item, language, commentLang, rawTitle);
      if (raw) pushChrome(out, '\n');
      pushBody(out, item);
    } else {
      pushBody(out, item);
    }
  }

  return out;
}

/**
 * @param {import('../documentSlots.js').DocumentSegment[]} out
 * @param {CodeAssemblyItem} item
 * @param {unknown} language
 * @param {string} commentLang
 * @param {string} rawTitle
 */
function emitCommentTitle(out, item, language, commentLang, rawTitle) {
  const wrap = commentWrappers(language, rawTitle);
  const text = rawTitle.includes('\n') ? rawTitle : rawTitle.trim();
  if (wrap.linePrefix && text.includes('\n')) {
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (i > 0) pushChrome(out, '\n');
      pushChrome(out, wrap.linePrefix, { role: 'comment-prefix' });
      pushTitle(out, item, { text: lines[i], commentLang });
    }
    return;
  }
  pushChrome(out, wrap.prefix, { role: 'comment-prefix' });
  pushTitle(out, item, { text, commentLang });
  pushChrome(out, wrap.suffix, { role: 'comment-suffix' });
}

/**
 * Translate ordered assembly items to source text.
 * Items must already exclude Heads.
 *
 * @param {CodeAssemblyItem[]} items
 * @param {CodeTranslateOptions} [options]
 * @returns {string}
 */
export function translateCode(items, options = {}) {
  return joinDocumentSegments(emitCode(items, options));
}
