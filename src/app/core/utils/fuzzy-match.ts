export function normalizeName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(mr|mrs|ms|dr|ltd|llc|inc|plc|gmbh|sa|co|the|al|el|bin|ibn)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function jaroWinkler(a: string, b: string): number {
  if (a === b) return 1;
  if (!a.length || !b.length) return 0;

  const matchWindow = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const aMatches = new Array<boolean>(a.length).fill(false);
  const bMatches = new Array<boolean>(b.length).fill(false);
  let matches = 0;

  for (let i = 0; i < a.length; i++) {
    const start = Math.max(0, i - matchWindow);
    const end = Math.min(i + matchWindow + 1, b.length);
    for (let j = start; j < end; j++) {
      if (bMatches[j] || a[i] !== b[j]) continue;
      aMatches[i] = bMatches[j] = true;
      matches++;
      break;
    }
  }
  if (!matches) return 0;

  let transpositions = 0;
  let k = 0;
  for (let i = 0; i < a.length; i++) {
    if (!aMatches[i]) continue;
    while (!bMatches[k]) k++;
    if (a[i] !== b[k]) transpositions++;
    k++;
  }

  const jaro = (matches / a.length + matches / b.length + (matches - transpositions / 2) / matches) / 3;
  let prefix = 0;
  for (let i = 0; i < Math.min(4, a.length, b.length) && a[i] === b[i]; i++) prefix++;
  return jaro + prefix * 0.1 * (1 - jaro);
}

/** Token-sorted Jaro-Winkler, robust to name order ("Smith John" vs "John Smith"). */
export function nameSimilarity(query: string, candidate: string): number {
  const q = normalizeName(query);
  const c = normalizeName(candidate);
  if (!q || !c) return 0;
  const sortTokens = (s: string) => s.split(' ').sort().join(' ');
  const direct = jaroWinkler(q, c);
  const sorted = jaroWinkler(sortTokens(q), sortTokens(c));

  const qTokens = q.split(' ');
  const cTokens = c.split(' ');
  const tokenScore =
    qTokens.reduce((sum, t) => sum + Math.max(...cTokens.map(ct => jaroWinkler(t, ct))), 0) / qTokens.length;

  return Math.round(Math.max(direct, sorted, tokenScore * 0.97) * 100);
}
