import { Parser } from 'htmlparser2';
import { valid } from '../research/common';

// Stream only table cells, headings and row spans. Never interpret page scripts,
// follow embedded resources or construct a browser DOM.
export function publicTables(html: string) {
  valid(typeof html === 'string' && html.length < 12_000_000, 'Invalid public table response');
  const tables: { id: string; heading: string; rows: string[][] }[] = [];
  let title = '',
    heading = false,
    depth = 0,
    skip = 0;
  let row: string[] | undefined,
    cell: string | undefined,
    span = 1;
  const spans = new Map<number, { value: string; remaining: number }>();
  function fill() {
    if (!row) return;
    while (spans.has(row.length)) {
      const index = row.length;
      const previous = spans.get(index)!;
      row.push(previous.value);
      if (!--previous.remaining) spans.delete(index);
    }
  }
  const parser = new Parser({
    onopentag(tag, attrs) {
      if (['script', 'style', 'sup'].includes(tag)) {
        skip++;
        return;
      }
      if (skip) return;
      if (tag === 'h4') {
        heading = true;
        title = '';
      }
      if (tag === 'table') {
        depth++;
        tables.push({ id: attrs.id || '', heading: title.trim(), rows: [] });
        spans.clear();
        row = undefined;
        cell = undefined;
      }
      if (!depth) return;
      if (tag === 'tr') {
        row = [];
        fill();
      }
      if (row && (tag === 'td' || tag === 'th')) {
        cell = '';
        span = Number(attrs.rowspan) || 1;
        valid(span >= 1 && span <= 500, 'Invalid table span');
      }
    },
    ontext(s) {
      if (!skip) {
        if (heading) title += s;
        if (cell !== undefined) cell += s;
      }
    },
    onclosetag(tag) {
      if (['script', 'style', 'sup'].includes(tag)) {
        skip--;
        return;
      }
      if (skip) return;
      if (tag === 'h4') heading = false;
      if (!depth) return;
      if (tag === 'table') {
        depth--;
        row = undefined;
        cell = undefined;
      }
      if (!row) return;
      if ((tag === 'td' || tag === 'th') && cell !== undefined) {
        const value = cell.replace(/\s+/g, ' ').trim();
        if (span > 1) spans.set(row.length, { value, remaining: span - 1 });
        row.push(value);
        fill();
        cell = undefined;
      }
      if (tag === 'tr') {
        if (row.length) tables.at(-1)!.rows.push(row);
        row = undefined;
      }
    },
  });
  parser.end(html);
  return tables;
}
