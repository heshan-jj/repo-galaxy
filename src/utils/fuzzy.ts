/**
 * Simple subsequence fuzzy matcher returning higher scores for prefix,
 * boundary, and consecutive matches. Returns null if no match.
 */
export function fuzzyScore(query: string, target: string): number | null {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const t = target.toLowerCase();

  if (t === q) return 1000;
  if (t.startsWith(q)) return 600 - t.length * 0.1;

  const subIdx = t.indexOf(q);
  if (subIdx !== -1) {
    const atBoundary = subIdx === 0 || '/-_ .'.includes(t[subIdx - 1]);
    return (atBoundary ? 420 : 280) - subIdx * 0.5 - t.length * 0.1;
  }

  let qi = 0;
  let score = 0;
  let streak = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      const atBoundary = ti === 0 || '/-_ .'.includes(t[ti - 1]);
      score += 10 + (atBoundary ? 18 : 0) + streak * 8;
      streak++;
      qi++;
    } else {
      streak = 0;
    }
  }
  return qi === q.length ? score - t.length * 0.08 : null;
}
