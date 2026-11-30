Keep round creation awaitable and return success before navigating to scoring, so failed starts stay in setup and duplicate starts are blocked.- Mutual gross birdie (each side has one) voids the birdie multiplier in Banker, Bloody Banker, Team Banker and Hammer unless `_META_MUTUAL_BIRDIE_MULT` is true on that hole (shared helper `src/lib/mutualBirdie.ts`). Why: house rule; default is No.

- Nine-hole team segments use `nines` for Sixes/Team Banker metadata and numeric `9` for Team Hammer; preserve first-played-hole ordering and existing tournament fixed-team restrictions. Why: keep setup, rotations, and settlement consistent.

- Scorecard F9/B9 money subtotals sum the displayed holes through `sumScorecardHoleMoney`; full-round settlement stays in the total column. Why: nine-hole results must not display whole-round payouts.
