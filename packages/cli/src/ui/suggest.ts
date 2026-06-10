/** Compute Levenshtein edit distance between two case-insensitive values. */
export function levenshteinDistance(left: string, right: string): number {
  const source = left.toLowerCase();
  const target = right.toLowerCase();

  if (source === target) {
    return 0;
  }
  if (source.length === 0) {
    return target.length;
  }
  if (target.length === 0) {
    return source.length;
  }

  const matrix = Array.from({ length: source.length + 1 }, () =>
    new Array<number>(target.length + 1).fill(0),
  );

  for (let row = 0; row <= source.length; row += 1) {
    matrix[row]![0] = row;
  }
  for (let col = 0; col <= target.length; col += 1) {
    matrix[0]![col] = col;
  }

  for (let row = 1; row <= source.length; row += 1) {
    for (let col = 1; col <= target.length; col += 1) {
      const substitutionCost = source[row - 1] === target[col - 1] ? 0 : 1;
      matrix[row]![col] = Math.min(
        matrix[row - 1]![col]! + 1,
        matrix[row]![col - 1]! + 1,
        matrix[row - 1]![col - 1]! + substitutionCost,
      );
    }
  }

  return matrix[source.length]![target.length]!;
}

/** Suggest the closest candidate when the distance is within a bounded threshold. */
export function suggestClosest(input: string, candidates: string[]): string | null {
  if (input.trim().length === 0 || candidates.length === 0) {
    return null;
  }

  const normalizedInput = input.trim();
  const maxDistance = Math.max(2, Math.floor(normalizedInput.length * 0.4));

  let bestCandidate: string | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const candidate of candidates) {
    const distance = levenshteinDistance(normalizedInput, candidate);
    if (distance < bestDistance) {
      bestCandidate = candidate;
      bestDistance = distance;
    }
  }

  if (bestCandidate === null || bestDistance > maxDistance) {
    return null;
  }

  return bestCandidate;
}
