/**
 * Deterministic seeded RNG (mulberry32)
 * Every chunk is generated from hash(worldSeed, cx, cy, z)
 */

export function hashCoords(seed: number, cx: number, cy: number, z: number = 0): number {
  let h = seed ^ 0xdeadbeef;
  h = Math.imul(h ^ cx, 0x9e3779b9);
  h = Math.imul(h ^ cy, 0x85ebca6b);
  h = Math.imul(h ^ z, 0xc2b2ae35);
  h = (h ^ (h >>> 16)) >>> 0;
  return h;
}

export class Rng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** Returns float in [0, 1) */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns integer in [min, max] inclusive */
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /** Pick random element from array */
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)]!;
  }

  /** Shuffle array in place */
  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [arr[i], arr[j]] = [arr[j]!, arr[i]!];
    }
    return arr;
  }

  /** Returns true with probability p */
  chance(p: number): boolean {
    return this.next() < p;
  }
}
