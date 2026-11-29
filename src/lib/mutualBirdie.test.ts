import { describe, it, expect } from 'vitest';
import { calculateTeamBanker } from '@/services/teamBankerEngine';
import { MUTUAL_BIRDIE_KEY, isMutualBirdie } from './mutualBirdie';

const meta = { _META_TEAM_A: ['1','2'], _META_TEAM_B: ['3','4'], _META_UNIT_VALUE: 3, _META_USE_HANDICAPS: false,
  _META_USE_SECOND_BALL: true, _META_MODE: 'eighteen', _META_BIRDIE_MULT: 3, _META_EAGLE_MULT: 5 };
const mkRound = (hole1: any) => ({
  players: ['1','2','3','4'].map(id => ({ id, name: id, courseHandicap: 0 })),
  course: { holes: [{ number: 1, par: 5, handicapIndex: 1 }] },
  scores: { 1: { '1': 4, '2': 5, '3': 4, '4': 7 } },
  gameData: { G: { 1: { ...meta, ...hole1 } } },
  games: [],
}) as any;
const game = { id: 'G', type: 'TEAM_BANKER', unitStake: 3, config: {} } as any;

describe('mutual birdie multiplier', () => {
  it('detects a birdie on each side (gross only)', () => {
    expect(isMutualBirdie([4, 5], [4, 7], 5)).toBe(true);
    expect(isMutualBirdie([4, 5], [5, 7], 5)).toBe(false);
  });
  it('voids the birdie multiplier by default when both teams birdie', () => {
    expect(calculateTeamBanker(mkRound({}), game).playerResults['1']).toBe(3);
  });
  it('applies the birdie multiplier when the group says Yes', () => {
    expect(calculateTeamBanker(mkRound({ [MUTUAL_BIRDIE_KEY]: true }), game).playerResults['1']).toBe(9);
  });
});
