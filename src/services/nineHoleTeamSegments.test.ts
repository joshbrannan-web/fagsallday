import { describe, expect, it } from 'vitest';
import { GameType, type GameSettings, type Round } from '../types';
import { calculateSixes, getAllStretches, getSixesMode, getSixesStretchForHole, getStretchHolesForMode, isSixesStretchEndHole } from './sixesEngine';
import { calculateTeamBanker, getTeamBankerAllStretches, getTeamBankerMode, getTeamBankerStretchForHole, getTeamBankerStretchStartHole } from './teamBankerEngine';
import { calculateHammer, getHammerAllSegments, getHammerSegmentForHole, getHammerSegmentHoles, getHammerSegmentLength } from './hammerEngine';

const assignment = (teamA: string[], teamB: string[]) => ({
  _META_TEAM_A: teamA, _META_TEAM_B: teamB, _META_MODE: 'nines',
  _META_UNIT_VALUE: 5, _META_USE_HANDICAPS: false,
  _META_BIRDIE_MULT: 1, _META_EAGLE_MULT: 1,
});
const game = (type: GameType): GameSettings => ({
  id: 'game', type, name: type, unitStake: 5,
  config: { useHandicaps: false, birdieMultiplier: 1, eagleMultiplier: 1,
    sixes: { mode: 'nines', useSecondBallTiebreaker: false },
    teamBanker: { mode: 'nines', useSecondBallTiebreaker: false },
    hammer: { variant: 'team', segmentLength: 9 } },
});
const round = (): Round => ({
  id: 'test', startTime: 1795996800000, status: 'ACTIVE', startHole: 1,
  course: { id: 'course', name: 'Test', location: 'Test', holes: Array.from({ length: 18 }, (_, i) => ({ number: i + 1, par: 4, yardage: 400, handicapIndex: i + 1 })) },
  players: ['a', 'b', 'c', 'd'].map(id => ({ id, name: id, courseHandicap: 0, handicapIndex: 0, tee: 'Test' })),
  games: [], scores: Object.fromEntries(Array.from({ length: 18 }, (_, i) => [i + 1, { a: 4, b: 5, c: 6, d: 7 }])),
  gameData: { game: { 1: assignment(['a', 'b'], ['c', 'd']), 10: assignment(['a', 'c'], ['b', 'd']) } },
});

describe('nine-hole team segments', () => {
  it('Sixes settles two nine-hole stretches and uses the changed partners on hole 10', () => {
    const r = round();
    expect(getSixesMode(r.gameData, 'game')).toBe('nines');
    expect(getAllStretches('nines')).toEqual([1, 2]);
    expect(getSixesStretchForHole(9, 'nines')).toBe(1);
    expect(getSixesStretchForHole(10, 'nines')).toBe(2);
    expect(isSixesStretchEndHole(9, 'nines')).toBe(true);
    expect(getStretchHolesForMode(2, 'nines')).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18]);
    const result = calculateSixes(r, game(GameType.SIXES));
    expect(result.holeResults?.[9]).toEqual({ a: 5, b: 5, c: -5, d: -5 });
    expect(result.holeResults?.[18]).toEqual({ a: 5, c: 5, b: -5, d: -5 });
    expect(result.playerResults).toEqual({ a: 10, b: 0, c: 0, d: -10 });
    delete r.scores[9];
    expect(calculateSixes(r, game(GameType.SIXES)).holeResults?.[9]).toBeUndefined();
  });
  it('Team Banker uses two nine-hole partner assignments for per-hole payouts', () => {
    const r = round();
    expect(getTeamBankerMode(r.gameData, 'game')).toBe('nines');
    expect(getTeamBankerAllStretches('nines')).toEqual([1, 2]);
    expect(getTeamBankerStretchForHole(9, 'nines')).toBe(1);
    expect(getTeamBankerStretchForHole(10, 'nines')).toBe(2);
    const result = calculateTeamBanker(r, game(GameType.TEAM_BANKER));
    expect(result.holeResults?.[9]).toEqual({ a: 5, b: 5, c: -5, d: -5 });
    expect(result.holeResults?.[10]).toEqual({ a: 5, c: 5, b: -5, d: -5 });
    expect(result.playerResults).toEqual({ a: 90, b: 0, c: 0, d: -90 });
  });
  it('Team Hammer reads the saved nine-hole length and switches partners after nine holes', () => {
    const g = game(GameType.HAMMER);
    expect(getHammerSegmentLength(g)).toBe(9);
    expect(getHammerAllSegments(9)).toEqual([1, 2]);
    expect(getHammerSegmentForHole(9, 9)).toBe(1);
    expect(getHammerSegmentForHole(10, 9)).toBe(2);
    expect(getHammerSegmentHoles(1, 9)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const result = calculateHammer(round(), g);
    expect(result.holeResults?.[9]).toEqual({ a: 5, b: 5, c: -5, d: -5 });
    expect(result.holeResults?.[10]).toEqual({ a: 5, c: 5, b: -5, d: -5 });
  });
  it('counts nine played holes from a nonstandard starting hole across all three games', () => {
    expect(getStretchHolesForMode(1, 'nines', 14)).toEqual([14, 15, 16, 17, 18, 1, 2, 3, 4]);
    expect(getSixesStretchForHole(5, 'nines', 14)).toBe(2);
    expect(getTeamBankerStretchStartHole(2, 'nines', 14)).toBe(5);
    expect(getHammerSegmentHoles(2, 9, 14)).toEqual([5, 6, 7, 8, 9, 10, 11, 12, 13]);
  });
});