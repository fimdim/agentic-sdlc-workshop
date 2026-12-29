// A small, safe Markdown renderer for the lesson subset: headings, paragraphs, lists, fenced code, inline code,
// bold, italic, links, blockquotes (with Note/Warning callouts), tables and rules. Everything is escaped first, so
// lesson text can never inject HTML. It runs in the canvas page and in Node (the tests import this same file).

const escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const INLINE = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*(.+?)\*\*|\*([^*\s](?:[^*]*[^*\s])?)\*/g;
const CODE_SPAN = /`([^`]+)`/g;
const LOCAL_HTTP = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i;

// Resolves a relative link against the lesson's folder. Returns null when it leaves the repository.
export function resolveDocPath(href, baseDir = '') {
  const [pathPart] = href.split('#');
  if (!pathPart) return null;
  const parts = baseDir ? baseDir.split('/').filter(Boolean) : [];
  for (const segment of pathPart.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (parts.length === 0) return null;
      parts.pop();
    } else {
      parts.push(segment);
    }
  }
  return parts.join('/');
}

function link(label, href, options) {
  const text = formatText(label, options);
  if (/^https:\/\//i.test(href) || LOCAL_HTTP.test(href)) {
    return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${text}</a>`;
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('#') || href.startsWith('//')) return text;
  const doc = resolveDocPath(href, options.baseDir);
  return doc ? `<a href="#" data-doc="${escapeHtml(doc)}">${text}</a>` : text;
}

function formatText(raw, options) {
  let out = '';
  let last = 0;
  for (const match of raw.matchAll(INLINE)) {
    out += escapeHtml(raw.slice(last, match.index));
    last = match.index + match[0].length;
    if (match[1] !== undefined) out += link(match[1], match[2], options);
    else if (match[3] !== undefined) out += `<strong>${formatText(match[3], options)}</strong>`;
    else out += `<em>${formatText(match[4], options)}</em>`;
  }
  return out + escapeHtml(raw.slice(last));
}

export function renderInline(text, options = {}) {
  let out = '';
  let last = 0;
  for (const match of text.matchAll(CODE_SPAN)) {
    out += formatText(text.slice(last, match.index), options);
    out += `<code>${escapeHtml(match[1])}</code>`;
    last = match.index + match[0].length;
  }
  return out + formatText(text.slice(last), options);
}

const FENCE = /^(\s*)(```+|~~~+)\s*([\w+-]*)\s*$/;
const HEADING = /^(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const LIST_ITEM = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/;
const TABLE_SEPARATOR = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const CALLOUT = /^\s*(?:\*\*(Note|Warning|Important|Tip|Caution)\*\*:?|\[!(NOTE|WARNING|IMPORTANT|TIP|CAUTION)\])\s*(.*)$/i;
const isBlank = (line) => line.trim() === '';
const indentOf = (line) => /^ */.exec(line.replace(/\t/g, '    '))[0].length;

function splitRow(line) {
  let row = line.trim();
  if (row.startsWith('|')) row = row.slice(1);
  if (row.endsWith('|') && !row.endsWith('\\|')) row = row.slice(0, -1);
  return row.split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, '|'));
}

function renderTable(lines, options) {
  const [head, , ...body] = lines;
  const cells = (tag, row) => `<tr>${splitRow(row).map((cell) => `<${tag}>${renderInline(cell, options)}</${tag}>`).join('')}</tr>`;
  return `<div class="table-wrap"><table><thead>${cells('th', head)}</thead><tbody>${body.map((row) => cells('td', row)).join('')}</tbody></table></div>`;
}

function renderList(lines, start, options) {
  const first = LIST_ITEM.exec(lines[start]);
  const markerIndent = first[1].replace(/\t/g, '    ').length;
  const ordered = /\d/.test(first[2]);
  const items = [];
  let i = start;
  while (i < lines.length) {
    const match = LIST_ITEM.exec(lines[i]);
    if (!match || match[1].replace(/\t/g, '    ').length !== markerIndent || /\d/.test(match[2]) !== ordered) break;
    const body = [match[3]];
    const rest = [];
    i += 1;
    while (i < lines.length) {
      const line = lines[i];
      if (isBlank(line)) {
        const next = lines.slice(i + 1).find((candidate) => !isBlank(candidate));
        if (next !== undefined && indentOf(next) > markerIndent) {
          rest.push('');
          i += 1;
          continue;
        }
        break;
      }
      if (indentOf(line) <= markerIndent) break;
      rest.push(line);
      i += 1;
    }
    const strip = Math.min(...rest.filter((line) => !isBlank(line)).map(indentOf), Infinity);
    for (const line of rest) body.push(isBlank(line) ? '' : line.replace(/\t/g, '    ').slice(Number.isFinite(strip) ? strip : 0));
    items.push(`<li>${renderBlocks(body, options).replace(/^<p>([\s\S]*?)<\/p>/, '$1')}</li>`);
  }
  const tag = ordered ? 'ol' : 'ul';
  return { html: `<${tag}>${items.join('')}</${tag}>`, next: i };
}

function renderQuote(lines, options) {
  const inner = lines.map((line) => line.replace(/^\s{0,3}>\s?/, ''));
  const call = CALLOUT.exec(inner[0]);
  if (call) {
    const kind = (call[1] ?? call[2]).toLowerCase();
    const rest = [call[3], ...inner.slice(1)].filter((line, index) => index > 0 || line.trim() !== '');
    return `<aside class="callout callout-${kind}"><p class="callout-title">${kind[0].toUpperCase()}${kind.slice(1)}</p>${renderBlocks(rest, options)}</aside>`;
  }
  return `<blockquote>${renderBlocks(inner, options)}</blockquote>`;
}

function renderBlocks(lines, options) {
  const html = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (isBlank(line)) {
      i += 1;
      continue;
    }
    const fence = FENCE.exec(line);
    if (fence) {
      const [, indent, marker, lang] = fence;
      const code = [];
      i += 1;
      while (i < lines.length && !(lines[i].trim().startsWith(marker) && lines[i].trim().replace(new RegExp(`^${marker[0]}+`), '') === '')) {
        code.push(lines[i].startsWith(indent) ? lines[i].slice(indent.length) : lines[i]);
        i += 1;
      }
      i += 1;
      const language = lang ? ` data-lang="${escapeHtml(lang)}"` : '';
      html.push(`<pre class="code"${language}><code>${escapeHtml(code.join('\n'))}</code></pre>`);
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      const level = Math.min(6, heading[1].length + 2);
      html.push(`<h${level}>${renderInline(heading[2], options)}</h${level}>`);
      i += 1;
      continue;
    }
    if (RULE.test(line)) {
      html.push('<hr>');
      i += 1;
      continue;
    }
    if (/^\s{0,3}>/.test(line)) {
      const quote = [];
      while (i < lines.length && /^\s{0,3}>/.test(lines[i])) quote.push(lines[i++]);
      html.push(renderQuote(quote, options));
      continue;
    }
    if (line.includes('|') && i + 1 < lines.length && TABLE_SEPARATOR.test(lines[i + 1]) && lines[i + 1].includes('-')) {
      const table = [lines[i], lines[i + 1]];
      i += 2;
      while (i < lines.length && !isBlank(lines[i]) && lines[i].includes('|')) table.push(lines[i++]);
      html.push(renderTable(table, options));
      continue;
    }
    if (LIST_ITEM.test(line)) {
      const list = renderList(lines, i, options);
      html.push(list.html);
      i = list.next;
      continue;
    }
    const paragraph = [];
    while (i < lines.length && !isBlank(lines[i]) && !FENCE.test(lines[i]) && !HEADING.test(lines[i]) && !/^\s{0,3}>/.test(lines[i]) && !(paragraph.length > 0 && LIST_ITEM.test(lines[i]))) {
      paragraph.push(lines[i].trim());
      i += 1;
    }
    html.push(`<p>${renderInline(paragraph.join(' '), options)}</p>`);
  }
  return html.join('');
}

// baseDir: the folder of the lesson file, so relative links can be resolved to repository paths.
export function renderMarkdown(markdown, options = {}) {
  return renderBlocks(String(markdown ?? '').replace(/\r\n/g, '\n').replace(/\t/g, '    ').split('\n'), options);
}
