// Deterministlik pseudo-juhuslikkuse generaator (mulberry32).
// Seis on üks number – lihtne serialiseerida, mis teeb kogu sim-i deterministlikuks.
export interface RngState {
  s: number
}

export function createRng(seed: number): RngState {
  return { s: seed >>> 0 }
}

export function nextRandom(state: RngState): number {
  state.s |= 0
  state.s = (state.s + 0x6d2b79f5) | 0
  let t = Math.imul(state.s ^ (state.s >>> 15), 1 | state.s)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

export function range(rng: RngState, min: number, max: number): number {
  return min + nextRandom(rng) * (max - min)
}
