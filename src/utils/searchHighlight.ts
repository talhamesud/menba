export interface MatchRange {
  start: number;
  end: number;
}

interface NormalizedMapResult {
  normalized: string;
  /** Maps each UTF-16 index in `normalized` to its original start UTF-16 index in `input` */
  origStart: number[];
  /** Maps each UTF-16 index in `normalized` to its original exclusive end UTF-16 index in `input` */
  origEnd: number[];
}

function normalizeTurkishChar(ch: string): string {
  // Handle Turkish dotted/dotless I explicitly before locale lowercasing
  if (ch === 'İ') return 'i';
  if (ch === 'I') return 'ı';
  // Normalize combining dot above if present (e.g. "I\u0307")
  return ch.toLocaleLowerCase('tr-TR');
}

export function normalizeTurkishString(input: string): string {
  if (!input) return '';
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === 'I' && input[i + 1] === '\u0307') {
      out += 'i';
      i += 1;
      continue;
    }
    const lower = normalizeTurkishChar(ch);
    // Strip stray combining dot above produced by some keyboards on decomposed "i\u0307"
    if (lower === '\u0307' && out.endsWith('i')) {
      continue;
    }
    out += lower;
  }
  return out;
}

export function normalizeTurkishWithMap(input: string): NormalizedMapResult {
  let normalized = '';
  const origStart: number[] = [];
  const origEnd: number[] = [];

  for (let i = 0; i < input.length; ) {
    const codePoint = input.codePointAt(i);
    if (codePoint === undefined) break;
    const chLen = codePoint > 0xffff ? 2 : 1;
    const ch = input.slice(i, i + chLen);

    // Handle decomposed uppercase I + combining dot above ("I\u0307") as Turkish "i"
    if (ch === 'I' && input[i + 1] === '\u0307') {
      normalized += 'i';
      origStart.push(i);
      origEnd.push(i + 2);
      i += 2;
      continue;
    }

    const lower = normalizeTurkishChar(ch);
    if (lower === '\u0307' && normalized.endsWith('i')) {
      if (origEnd.length > 0) {
        origEnd[origEnd.length - 1] = i + chLen;
      }
      i += chLen;
      continue;
    }

    for (let j = 0; j < lower.length; j++) {
      normalized += lower[j];
      origStart.push(i);
      origEnd.push(i + chLen);
    }
    i += chLen;
  }

  return { normalized, origStart, origEnd };
}

export function findTurkishMatchRanges(
  text: string,
  query: string,
  maxMatches = 200,
): MatchRange[] {
  const trimmed = query.trim();
  if (!text || !trimmed) return [];

  const normQuery = normalizeTurkishString(trimmed);
  if (!normQuery) return [];

  const { normalized, origStart, origEnd } = normalizeTurkishWithMap(text);
  if (!normalized || normalized.length < normQuery.length) return [];

  const ranges: MatchRange[] = [];
  let cursor = 0;
  while (cursor <= normalized.length - normQuery.length && ranges.length < maxMatches) {
    const idx = normalized.indexOf(normQuery, cursor);
    if (idx === -1) break;
    const lastNormIdx = idx + normQuery.length - 1;
    const start = origStart[idx];
    const end = origEnd[lastNormIdx];
    if (start !== undefined && end !== undefined && end > start) {
      ranges.push({ start, end });
    }
    cursor = idx + normQuery.length;
  }

  return ranges;
}

export function matchesTurkishQuery(text: string, query: string): boolean {
  const trimmed = query.trim();
  if (!trimmed) return true;
  if (!text) return false;
  return normalizeTurkishString(text).includes(normalizeTurkishString(trimmed));
}
