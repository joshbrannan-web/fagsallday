// Mutual-birdie rule: when both sides make a natural (gross) birdie on a hole,
// the birdie multiplier is void unless the group chose "Yes" for that hole.
export const MUTUAL_BIRDIE_KEY = '_META_MUTUAL_BIRDIE_MULT';

export const isGrossBirdie = (gross: unknown, par: number): boolean =>
  typeof gross === 'number' && gross > 0 && gross - par === -1;

/** True when each side has at least one gross birdie. */
export const isMutualBirdie = (sideA: unknown[], sideB: unknown[], par: number): boolean =>
  sideA.some(g => isGrossBirdie(g, par)) && sideB.some(g => isGrossBirdie(g, par));

/** Default is NO: the multiplier applies only when explicitly set to true. */
export const isMutualBirdieMultiplierOn = (holeGameData: any): boolean =>
  holeGameData?.[MUTUAL_BIRDIE_KEY] === true;
