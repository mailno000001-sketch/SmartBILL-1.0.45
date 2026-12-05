
export const escapeHtml = (val: unknown): string => {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/`/g, '&#96;');
};

export const csvSanitize = (val: unknown): string => {
  let s = String(val ?? '');
  s = s.replace(/[\r\n\t]+/g, ' ').trim();
  const firstChar = s.charAt(0);
  if (['=', '+', '-', '@', ':', '!'].includes(firstChar)) s = `\t${s}`;
  if (/\|=/.test(s) || /;;/.test(s)) s = `\t${s}`;
  return s.replace(/"/g, '""');
};

export const csvCell = (val: unknown): string => `"${csvSanitize(val)}"`;

export const csvBlob = (rows: string[]): Blob => {
  const csv = '\uFEFF' + rows.join('\n');
  return new Blob([csv], { type: 'text/csv;charset=utf-8' });
};

export const downloadCsv = (filename: string, rows: string[]): void => {
  const blob = csvBlob(rows);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};
