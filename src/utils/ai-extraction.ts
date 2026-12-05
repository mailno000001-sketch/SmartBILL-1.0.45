
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- typing-debt documented above
export const getV = (obj: Record<string, unknown> | null | undefined, targetKeys: string[]): any => {
  if (!obj || typeof obj !== 'object') return undefined;
  const foundKey = Object.keys(obj).find(k => targetKeys.map(t => t.toLowerCase()).includes(k.toLowerCase()));
  const val = foundKey ? obj[foundKey] : undefined;
  return val !== null && val !== '' ? val : undefined;
};

export const extractNum = (val: unknown, defaultVal = 0, minValue = 0): number => {
  if (val === null || val === undefined || val === '') return defaultVal;
  if (typeof val === 'number') return val < minValue ? minValue : val;
  const cleaned = String(val).replace(/[^0-9.-]/g, '');
  const dotCount = (cleaned.match(/\./g) || []).length;
  const minusOk = cleaned.indexOf('-') <= 0; 
  if (dotCount > 1 || !minusOk) return defaultVal;
  const parsed = parseFloat(cleaned);
  if (isNaN(parsed)) return defaultVal;
  return parsed < minValue ? minValue : parsed;
};

export const sanitizeAIString = (str: string, maxLen = 5000): string =>
  !str || typeof str !== 'string'
    ? ''
    : str
        .replace(/<[^>]*>/g, '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .substring(0, maxLen);

export const extractJSON = (text: string): string => {
  return extractFirstJSON(text);
};

function extractFirstJSON(text: string): string {
  const stripped = text.replace(/```json\n?/g, '').replace(/```\n?/g, '');
  let start = -1, end = -1, inString = false, escape = false; const stack: string[] = [];
  for (let i = 0; i < stripped.length; i++) {
    const char = stripped[i];
    if (escape) { escape = false; continue; }
    if (char === '\\') { escape = true; continue; }
    if (char === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (char === '{' || char === '[') { if (stack.length === 0) start = i; stack.push(char); }
    else if (char === '}' || char === ']') { if (stack.length > 0) { stack.pop(); if (stack.length === 0) { end = i; break; } } }
  }
  return start !== -1 && end !== -1 ? stripped.substring(start, end + 1) : stripped;
}
