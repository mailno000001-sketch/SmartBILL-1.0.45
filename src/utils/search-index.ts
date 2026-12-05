export interface SearchIndex<T> {
  search: (_query: string) => T[];
  rebuild: (_records: T[], _extractor: (_record: T) => string[]) => void;
}

function normalizeForSearch(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function createTrigramIndex<T>(records: T[], extractor: (_record: T) => string[]): SearchIndex<T> {
  let _records: T[] = records;
  let _trigramMap: Map<string, Set<number>> = new Map();
  let _extractor: (_record: T) => string[] = extractor;
  const buildTrigrams = (text: string): string[] => {
    const normalized = normalizeForSearch(text);
    if (normalized.length < 3) return normalized.length > 0 ? [normalized] : [];
    const trigrams: string[] = [];
    for (let i = 0; i <= normalized.length - 3; i++) trigrams.push(normalized.substring(i, i + 3));
    return trigrams;
  };
  const rebuild = (newRecords: T[], ext: (_record: T) => string[]) => {
    const newMap = new Map<string, Set<number>>();
    newRecords.forEach((r, idx) => {
      const allTrigrams = new Set<string>();
      ext(r).forEach(f => buildTrigrams(!f ? '' : String(f)).forEach(t => allTrigrams.add(t)));
      allTrigrams.forEach(t => { if (!newMap.has(t)) newMap.set(t, new Set()); newMap.get(t)!.add(idx); });
    });
    _records = newRecords;
    _trigramMap = newMap;
    _extractor = ext;
  };
  rebuild(records, extractor);
  const search = (query: string): T[] => {
    const q = query.trim().toLowerCase();
    if (!q) return _records;
    const qTrigrams = buildTrigrams(q);
    const qNorm = normalizeForSearch(q);
    if (qTrigrams.length === 0 || qNorm.length < 3) {
      const results: T[] = [];
      for (let idx = 0; idx < _records.length; idx++) {
        const fields = _extractor(_records[idx]!);
        let matched = false;
        for (const f of fields) {
          if (!f) continue;
          if (String(f).toLowerCase().includes(q)) { matched = true; break; }
        }
        if (matched) results.push(_records[idx]!);
      }
      return results;
    }
    const candidateSets: Set<number>[] = [];
    for (const t of qTrigrams) {
      const set = _trigramMap.get(t);
      if (set) candidateSets.push(set); else return [];
    }
    let resultIndices: Set<number>;
    if (candidateSets.length === 1) resultIndices = candidateSets[0]!;
    else {
      candidateSets.sort((a, b) => a.size - b.size);
      resultIndices = new Set(candidateSets[0]);
      for (let i = 1; i < candidateSets.length; i++) resultIndices = new Set([...resultIndices].filter(x => candidateSets[i]!.has(x)));
    }
    const results: T[] = [];
    resultIndices.forEach(idx => {
      const fields = _extractor(_records[idx]!);
      for (const f of fields) {
        if (!f) continue;
        if (normalizeForSearch(String(f)).includes(qNorm)) { results.push(_records[idx]!); break; }
      }
    });
    return results;
  };
  return { search, rebuild };
}
