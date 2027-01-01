/** One row of cells, with quotes read the way Excel writes them. */
export function table(text: string): { line: number; cells: string[] }[] {
  const src = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').replace(/^(\s*)"?#TYPE .*/, '$1');
  const first = src.trimStart().split('\n', 1)[0];
  const split = first.includes('\t') ? '\t' : first.includes(';') && !first.includes(',') ? ';' : ',';
  const rows: { line: number; cells: string[] }[] = [];
  let cells: string[] = [], cell = '', quoted = false, line = 1, start = 1;
  const push = () => { cells.push(cell.trim()); cell = ''; };
  const end = () => { push(); if (cells.some(Boolean)) rows.push({ line: start, cells }); cells = []; };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '\n') line++;
    if (quoted) { if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === split) push();
    else if (c === '\n') { end(); start = line; }
    else cell += c;
  }
  end();
  return rows;
}
