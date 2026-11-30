import { describe, expect, it } from 'vitest';
import { sumScorecardHoleMoney } from './scorecardMoney';

describe('scorecard nine-hole money totals', () => {
  const holePnL = Object.fromEntries(
    [-12, -9, 3, 81, 3, 18, 0, -3, 48, 3, -3, 0, -12, -36, -18, -9, -9, 0]
      .map((amount, index) => [index + 1, { josh: amount, opponent: -amount }]),
  );
  const front = Array.from({ length: 9 }, (_, index) => ({ number: index + 1 }));
  const back = Array.from({ length: 9 }, (_, index) => ({ number: index + 10 }));

  it('shows Josh positive $129 for the front nine, not his full-round $45', () => {
    expect(sumScorecardHoleMoney(holePnL, 'josh', front)).toBe(129);
  });

  it('sums back-nine losses independently of the front nine', () => {
    expect(sumScorecardHoleMoney(holePnL, 'josh', back)).toBe(-84);
  });
});