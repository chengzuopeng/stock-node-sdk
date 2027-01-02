import { valid } from '../research/common';

// Preserve quoted commas, escaped quotes, empty cells and leading zeros. Never
// skip unmatched text between fields, as it can shift or corrupt identifiers.
export function csvCells(line: string): string[] {
  const record = ',' + line;
  const cell = /,(?:"((?:[^"]|"")*)"|([^",]*))(?=,|$)/y;
  const cells: string[] = [];
  while (cell.lastIndex < record.length) {
    const match = cell.exec(record);
    valid(match, 'Malformed CSV field');
    cells.push(match[1] === undefined ? match[2] : match[1].replaceAll('""', '"'));
  }
  return cells;
}
