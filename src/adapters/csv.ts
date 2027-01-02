// Preserve codes and quoted company names. These feeds contain one record per line.
export function csvCells(line: string): string[] {
  return Array.from(`,${line}`.matchAll(/,(?:"((?:[^"]|"")*)"|([^,]*))/g), ([, quoted, plain]) =>
    quoted === undefined ? plain : quoted.replace(/""/g, '"')
  );
}
