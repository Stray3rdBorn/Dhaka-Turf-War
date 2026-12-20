// small repeatable random number maker, the same seed always gives the same numbers on every device

// gives back a function, every call returns the next number between 0 and 1
export function makeRng(seed: number): () => number {
  // the running state, forced into a 32 bit whole number
  let a = seed >>> 0;
  // the function itself
  return () => {
    // move the state forward
    a = (a + 0x6d2b79f5) >>> 0;
    // scramble it three times so the output looks random
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    // shrink into the 0 to 1 range
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
