/**
 * Minimal markdown → HTML for assistant replies: paragraphs, headings, bold/italic/inline code,
 * bullet and numbered lists, fenced code, tables and horizontal rules. All input is HTML-escaped first,
 * and the result is additionally sanitised by Angular when bound with [innerHTML].
 */
export function renderMarkdown(raw: string): string {
  if (!raw) return '';

  const lines = stripMath(raw.replace(/\r\n/g, '\n')).split('\n');
  const out: string[] = [];
  let i = 0;

  const isRule = (l: string) => /^\s*([-*_])(\s*\1){2,}\s*$/.test(l);
  const isTableSep = (l: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
  const isTableRow = (l: string) => l.includes('|') && l.trim().length > 1;
  const cells = (l: string) =>
    l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (/^\s*```/.test(line)) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i++]);
      i++;
      out.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
      continue;
    }

    // Table: header row followed by a separator row
    if (isTableRow(line) && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const head = cells(line);
      i += 2;
      const body: string[][] = [];
      while (i < lines.length && isTableRow(lines[i]) && lines[i].trim() !== '') body.push(cells(lines[i++]));
      out.push(
        '<div class="md-table-wrap"><table><thead><tr>' +
          head.map(h => `<th>${inline(h)}</th>`).join('') +
          '</tr></thead><tbody>' +
          body.map(r => '<tr>' + r.map(c => `<td>${inline(c)}</td>`).join('') + '</tr>').join('') +
          '</tbody></table></div>'
      );
      continue;
    }

    // Horizontal rule (checked before bullets so "---" / "***" are not read as list markers)
    if (isRule(line)) {
      out.push('<hr/>');
      i++;
      continue;
    }

    // Heading
    const h = /^\s{0,3}(#{1,4})\s+(.*)$/.exec(line);
    if (h) {
      out.push(`<div class="md-h md-h${h[1].length}">${inline(h[2])}</div>`);
      i++;
      continue;
    }

    // Bullet list
    if (/^\s*[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i]) && !isRule(lines[i])) {
        items.push(lines[i++].replace(/^\s*[-*•]\s+/, ''));
      }
      out.push('<ul>' + items.map(t => `<li>${inline(t)}</li>`).join('') + '</ul>');
      continue;
    }

    // Numbered list
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*\d+[.)]\s+/, ''));
      out.push('<ol>' + items.map(t => `<li>${inline(t)}</li>`).join('') + '</ol>');
      continue;
    }

    // Blank line
    if (line.trim() === '') {
      i++;
      continue;
    }

    // Paragraph: consecutive non-special lines
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^\s*```/.test(lines[i]) &&
      !isRule(lines[i]) &&
      !/^\s{0,3}#{1,4}\s+/.test(lines[i]) &&
      !/^\s*[-*•]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i]) &&
      !(isTableRow(lines[i]) && i + 1 < lines.length && isTableSep(lines[i + 1]))
    ) {
      para.push(lines[i++]);
    }
    out.push(`<p>${para.map(inline).join('<br/>')}</p>`);
  }

  return out.join('');
}

/**
 * The model occasionally writes LaTeX ($\frac{a}{b}$, \text{...}). The panel cannot render it, so turn the
 * common forms into plain text rather than showing raw markup.
 */
function stripMath(text: string): string {
  const unwrap = (s: string) => s.replace(/\\(?:text|mathrm|mathbf|textbf)\{([^{}]*)\}/g, '$1');
  const simplify = (body: string) =>
    unwrap(body)
      .replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1) / ($2)')
      .replace(/\\times/g, '×')
      .replace(/\\cdot/g, '·')
      .replace(/\\%/g, '%')
      .replace(/\\[,;! ]/g, ' ')
      .replace(/[{}]/g, '')
      .trim();
  // $...$ and $$...$$ spans on one line, then any stray \text{...} outside them
  return unwrap(text.replace(/\$+([^$\n]+)\$+/g, (_m, body: string) => simplify(body)));
}

function inline(text: string): string {
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*(?!\*)/g, '$1<em>$2</em>');
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
