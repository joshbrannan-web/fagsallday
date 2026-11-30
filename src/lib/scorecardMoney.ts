/** Sum the displayed holes only; never substitute the whole-round settlement. */
export const sumScorecardHoleMoney = (
  holePnL: Record<number, Record<string, number>>,
  playerId: string,
  holes: readonly { number: number }[],
): number => {
  const total = holes.reduce((sum, hole) => sum + (holePnL[hole.number]?.[playerId] || 0), 0);
  return Math.round(total * 100) / 100;
};