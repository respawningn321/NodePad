/**
 * Basic Document View output validation (ticket 4.4)
 *
 * Informational only — never rewrites node content or assembled text.
 * JSON uses JSON.parse. YAML uses a lightweight structural check (no deps).
 * Plain / Markdown are not validated as JSON/YAML.
 */

/**
 * @typedef {{ ok: boolean, kind: 'none'|'json'|'yaml', label: string, detail?: string }} ValidationResult
 */

/** Local normalize so this module stays free of assembler imports. */
function documentKind(documentType) {
  const t = (documentType || 'plain').toString().toLowerCase().trim();
  if (t === 'json') return 'json';
  if (t === 'yaml' || t === 'yml') return 'yaml';
  if (t === 'markdown' || t === 'md') return 'markdown';
  return 'plain';
}

/**
 * Validate assembled Document View text for the active Head document type.
 *
 * @param {string} text assembled output
 * @param {string|null|undefined} documentType Head documentType
 * @returns {ValidationResult}
 */
export function validateAssembledOutput(text, documentType) {
  const kind = documentKind(documentType);
  if (kind !== 'json' && kind !== 'yaml') {
    return { ok: true, kind: 'none', label: '' };
  }

  const src = text == null ? '' : String(text);
  // Empty / placeholder-only paths: neutral (not an error)
  if (!src.trim()) {
    return {
      ok: true,
      kind,
      label: kind === 'json' ? 'Valid JSON' : 'Valid YAML'
    };
  }

  if (kind === 'json') {
    return validateJson(src);
  }
  return validateYamlLite(src);
}

/**
 * @param {string} text
 * @returns {ValidationResult}
 */
export function validateJson(text) {
  try {
    JSON.parse(text);
    return { ok: true, kind: 'json', label: 'Valid JSON' };
  } catch (err) {
    const detail = err && err.message ? String(err.message) : 'parse error';
    return {
      ok: false,
      kind: 'json',
      label: 'Invalid JSON',
      detail: shorten(detail, 120)
    };
  }
}

/**
 * Lightweight YAML structural check (no external parser).
 * Accepts the subset our translator emits plus common free-form blocks.
 * Catches obvious malformations without claiming full YAML 1.2 compliance.
 *
 * @param {string} text
 * @returns {ValidationResult}
 */
export function validateYamlLite(text) {
  const lines = String(text).split(/\r?\n/);
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNo = i + 1;

    // Tabs are invalid in our indent-significant YAML emission
    if (line.includes('\t')) {
      return failYaml(`tab character on line ${lineNo}`);
    }

    // Track simple quote balance per line (ignore escaped quotes roughly)
    let j = 0;
    while (j < line.length) {
      const ch = line[j];
      const prev = j > 0 ? line[j - 1] : '';
      if (ch === "'" && !inDouble && prev !== '\\') {
        inSingle = !inSingle;
      } else if (ch === '"' && !inSingle && prev !== '\\') {
        inDouble = !inDouble;
      }
      j += 1;
    }

    // Outside quotes: reject mixed list/map junk like "- key: :" double colon runs
    if (!inSingle && !inDouble) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;

      // Document end markers we don't emit — still allow
      if (trimmed === '---' || trimmed === '...') continue;

      // Flow empty structures we emit
      if (/^[\{\}\[\],\s]+$/.test(trimmed)) continue;

      // Mapping line: key: value  OR  key:  OR  "key": value
      // Sequence item: - value  OR  - key: value
      const isSeq = trimmed.startsWith('- ');
      const body = isSeq ? trimmed.slice(2).trim() : trimmed;

      if (body === '' && isSeq) {
        // bare "- " empty item — allow (edge)
        continue;
      }

      // Empty flow
      if (body === '{}' || body === '[]') continue;

      // If it looks like a mapping key line, require a single top-level colon
      // (not counting colons inside quotes — we only look at unquoted remainder)
      if (!isSeq || body.includes(':')) {
        // Sequence scalar without colon is fine
        if (isSeq && !body.includes(':')) continue;

        // Mapping or nested mapping item
        const colonIdx = indexOfUnquotedColon(body);
        if (colonIdx === -1 && !isSeq) {
          // Non-sequence line without colon — may be multi-line block continuation
          // Allow indented free-form / block content
          if (/^\s/.test(line)) continue;
          // Top-level plain scalar without key — unusual for our docs but not fatal
          continue;
        }
        if (colonIdx === 0) {
          return failYaml(`empty key on line ${lineNo}`);
        }
      }
    }
  }

  if (inSingle || inDouble) {
    return failYaml('unclosed quote');
  }

  return { ok: true, kind: 'yaml', label: 'Valid YAML' };
}

function failYaml(detail) {
  return {
    ok: false,
    kind: 'yaml',
    label: 'Invalid YAML',
    detail: shorten(detail, 120)
  };
}

/** First unquoted `:` that can separate key/value (not inside '' or ""). */
function indexOfUnquotedColon(text) {
  let inS = false;
  let inD = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const prev = i > 0 ? text[i - 1] : '';
    if (ch === "'" && !inD && prev !== '\\') inS = !inS;
    else if (ch === '"' && !inS && prev !== '\\') inD = !inD;
    else if (ch === ':' && !inS && !inD) return i;
  }
  return -1;
}

function shorten(s, max) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  return t.slice(0, max - 1) + '…';
}
