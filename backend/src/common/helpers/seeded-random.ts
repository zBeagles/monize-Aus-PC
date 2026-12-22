/**
 * Standard normal samples from a fixed seed (Mulberry32 through Box-Muller),
 * so the same question gets the same answer each time it is asked.
 */
export function seededNormal(seed: number): () => number {
  let state = seed >>> 0 || 1;
  const uniform = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    // Never 0, whose logarithm Box-Muller could not take.
    return (((t ^ (t >>> 14)) >>> 0) + 1) / 4294967297;
  };
  return () =>
    Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
}
