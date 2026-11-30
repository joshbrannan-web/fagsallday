import { Round, GameSettings, GameResult, Player } from "../types";
import { calculateStrokesReceived } from "./gameEngine";
import { isMutualBirdie, isMutualBirdieMultiplierOn } from "../lib/mutualBirdie";
import { getPlayedHoles, getPlayOrder, getHoleByPlayOrder } from "../lib/holeOrder";

// Types
export type TeamBankerMode = 'eighteen' | 'nines' | 'sixes' | 'threes';
export type TeamBankerStretch = 1 | 2 | 3 | 4 | 5 | 6;

// Team assignment metadata interface
export interface TeamBankerTeamAssignment {
  teamA: string[];
  teamB: string[];
  unitValue: number;
  useHandicaps: boolean;
  handicapMode: 'absolute' | 'relative';
  useSecondBallTiebreaker: boolean;
  mode: TeamBankerMode;
  birdieMultiplier: number;
  eagleMultiplier: number;
  locked: boolean;
}

const roundStart = (round: Round): number => (round as any).startHole || 1;

const stretchSize = (mode: TeamBankerMode): number => {
  if (mode === 'eighteen') return 18;
  if (mode === 'nines') return 9;
  if (mode === 'threes') return 3;
  return 6;
};

// Play-ordered physical holes for a stretch.
const stretchHolesFor = (stretch: TeamBankerStretch, mode: TeamBankerMode, startHole: number): number[] => {
  const size = stretchSize(mode);
  const played = getPlayedHoles(startHole);
  const startIdx = (stretch - 1) * size;
  return played.slice(startIdx, startIdx + size);
};

export const getTeamBankerStretchForHole = (hole: number, mode: TeamBankerMode, startHole: number = 1): TeamBankerStretch => {
  if (mode === 'eighteen') return 1;
  const pos = getPlayOrder(hole, startHole);
  const size = stretchSize(mode);
  return (Math.floor((pos - 1) / size) + 1) as TeamBankerStretch;
};

export const isTeamBankerStretchStartHole = (hole: number, mode: TeamBankerMode, startHole: number = 1): boolean => {
  const pos = getPlayOrder(hole, startHole);
  if (mode === 'eighteen') return pos === 1;
  const size = stretchSize(mode);
  return ((pos - 1) % size) === 0;
};

export const getTeamBankerStretchStartHole = (stretch: TeamBankerStretch, mode: TeamBankerMode, startHole: number = 1): number => {
  const size = stretchSize(mode);
  const pos = (stretch - 1) * size + 1;
  return getHoleByPlayOrder(pos, startHole);
};

export const getTeamBankerTotalStretches = (mode: TeamBankerMode): number => {
  if (mode === 'eighteen') return 1;
  if (mode === 'nines') return 2;
  if (mode === 'threes') return 6;
  return 3;
};

export const getTeamBankerAllStretches = (mode: TeamBankerMode): TeamBankerStretch[] => {
  if (mode === 'eighteen') return [1];
  if (mode === 'nines') return [1, 2];
  if (mode === 'threes') return [1, 2, 3, 4, 5, 6];
  return [1, 2, 3];
};

export const getTeamBankerMode = (gameData: any, gameId: string, startHole: number = 1): TeamBankerMode => {
  // Mode stored at the first-played hole (=startHole). Fall back to physical hole 1 for legacy rounds.
  const data = gameData?.[gameId]?.[startHole] ?? gameData?.[gameId]?.[1];
  return data?._META_MODE ?? 'sixes';
};

export const getTeamBankerTeamAssignment = (
  gameData: any,
  gameId: string,
  stretch: TeamBankerStretch,
  mode: TeamBankerMode,
  startHole: number = 1,
): TeamBankerTeamAssignment | null => {
  const stretchStartHole = getTeamBankerStretchStartHole(stretch, mode, startHole);
  const data = gameData?.[gameId]?.[stretchStartHole];

  if (!data?._META_TEAM_A || !data?._META_TEAM_B) return null;

  // Normalize potentially swapped legacy metadata
  let rawHandicapMode = data._META_HANDICAP_MODE;
  let rawUseSecondBall = data._META_USE_SECOND_BALL;

  // Detect swap: handicapMode should be string, useSecondBall should be boolean
  if (typeof rawHandicapMode === 'boolean' && typeof rawUseSecondBall === 'string') {
    const temp = rawHandicapMode;
    rawHandicapMode = rawUseSecondBall;
    rawUseSecondBall = temp;
  }

  const handicapMode: 'absolute' | 'relative' =
    rawHandicapMode === 'absolute' ? 'absolute' : 'relative';
  const useSecondBallTiebreaker = rawUseSecondBall === true || rawUseSecondBall === 'true';

  return {
    teamA: data._META_TEAM_A,
    teamB: data._META_TEAM_B,
    unitValue: data._META_UNIT_VALUE ?? 3,
    useHandicaps: data._META_USE_HANDICAPS ?? true,
    handicapMode,
    useSecondBallTiebreaker,
    mode: data._META_MODE ?? mode,
    birdieMultiplier: data._META_BIRDIE_MULT ?? 3,
    eagleMultiplier: data._META_EAGLE_MULT ?? 5,
    locked: data._META_LOCKED ?? false,
  };
};

// Calculate Team Banker for an entire round
export const calculateTeamBanker = (round: Round, game: GameSettings): GameResult => {
  const results: { [playerId: string]: number } = {};
  const details: string[] = [];
  const holeResults: { [holeNumber: number]: { [playerId: string]: number } } = {};

  round.players.forEach(p => results[p.id] = 0);

  const mode = getTeamBankerMode(round.gameData, game.id, roundStart(round));
  const stretches = getTeamBankerAllStretches(mode);

  for (const stretch of stretches) {
    const sh = roundStart(round);
    const assignment = getTeamBankerTeamAssignment(round.gameData, game.id, stretch, mode, sh);
    if (!assignment) continue;

    const { teamA, teamB, unitValue, useHandicaps, handicapMode, useSecondBallTiebreaker, birdieMultiplier, eagleMultiplier } = assignment;
    const allPlayerIds = [...teamA, ...teamB];
    const allPlayers = round.players.filter(p => allPlayerIds.includes(p.id));

    // Determine holes for this stretch (in play order, based on round's start hole)
    const stretchStartHole = getTeamBankerStretchStartHole(stretch, mode, sh);
    const stretchHoles: number[] = stretchHolesFor(stretch, mode, sh);

    for (const holeNumber of stretchHoles) {
      const hole = round.course.holes.find(h => h.number === holeNumber);
      const holeScores = round.scores[holeNumber];
      if (!hole || !holeScores) continue;

      // Check all 4 players have scores
      const allHaveScores = allPlayerIds.every(pid => typeof holeScores[pid] === 'number');
      if (!allHaveScores) continue;

      holeResults[holeNumber] = {};
      allPlayerIds.forEach(pid => holeResults[holeNumber][pid] = 0);

      // Read multipliers for each player
      const holeMultData = round.gameData?.[game.id]?.[holeNumber] || {};
      const playerMultipliers: { [pid: string]: number } = {};
      allPlayerIds.forEach(pid => {
        const mult = holeMultData[pid];
        playerMultipliers[pid] = (typeof mult === 'number' && mult >= 1) ? mult : 1;
      });

      // Compound all multipliers
      const compoundMultiplier = allPlayerIds.reduce((acc, pid) => acc * playerMultipliers[pid], 1);

      // Calculate strokes per player using the same algorithm as the Scorecard
      const strokes: { [pid: string]: number } = {};
      if (useHandicaps) {
        const courseHandicaps = allPlayers.reduce((acc, p) => {
          acc[p.id] = typeof p.courseHandicap === 'number' ? p.courseHandicap : 0;
          return acc;
        }, {} as { [pid: string]: number });

        if (handicapMode === 'relative') {
          // "Low man = 0": subtract lowest course handicap so the best player gets 0
          const minHcp = Math.min(...allPlayerIds.map(pid => courseHandicaps[pid] ?? 0));
          allPlayerIds.forEach(pid => {
            const relativeHcp = (courseHandicaps[pid] ?? 0) - minHcp;
            strokes[pid] = calculateStrokesReceived(relativeHcp, hole.handicapIndex);
          });
        } else {
          // "Everyone gets a Stroke" (absolute): use full course handicap
          allPlayerIds.forEach(pid => {
            strokes[pid] = calculateStrokesReceived(courseHandicaps[pid] ?? 0, hole.handicapIndex);
          });
          // Cancel strokes if everyone gets one on this hole
          const allGet = allPlayerIds.every(pid => strokes[pid] > 0);
          if (allGet) {
            const minStroke = Math.min(...allPlayerIds.map(pid => strokes[pid]));
            allPlayerIds.forEach(pid => { strokes[pid] -= minStroke; });
          }
        }
      } else {
        allPlayerIds.forEach(pid => { strokes[pid] = 0; });
      }

      const getNet = (pid: string) => holeScores[pid]! - (strokes[pid] || 0);

      const teamANets = teamA.map(getNet);
      const teamBNets = teamB.map(getNet);

      // 1st ball comparison (lowest net)
      const teamA1st = Math.min(...teamANets);
      const teamB1st = Math.min(...teamBNets);

      let winner: 'A' | 'B' | null = null;

      if (teamA1st < teamB1st) {
        winner = 'A';
      } else if (teamB1st < teamA1st) {
        winner = 'B';
      } else if (useSecondBallTiebreaker) {
        // 2nd ball comparison (higher net)
        const teamA2nd = Math.max(...teamANets);
        const teamB2nd = Math.max(...teamBNets);
        if (teamA2nd < teamB2nd) winner = 'A';
        else if (teamB2nd < teamA2nd) winner = 'B';
      }

      if (winner === null) {
        // Push
        continue;
      }

      // Apply birdie/eagle multiplier based on winning team's best gross score
      const winningTeam = winner === 'A' ? teamA : teamB;
      const bestGross = Math.min(...winningTeam.map(pid => holeScores[pid]!));
      const bestToPar = bestGross - hole.par;

      let scoreMultiplier = 1;
      if (eagleMultiplier > 1 && bestToPar <= -2) {
        scoreMultiplier = eagleMultiplier;
      } else if (
        birdieMultiplier > 1 && bestToPar === -1 &&
        (!isMutualBirdie(teamA.map(pid => holeScores[pid]), teamB.map(pid => holeScores[pid]), hole.par) ||
          isMutualBirdieMultiplierOn(holeMultData))
      ) {
        scoreMultiplier = birdieMultiplier;
      }

      const payout = unitValue * compoundMultiplier * scoreMultiplier;

      const winTeam = winner === 'A' ? teamA : teamB;
      const loseTeam = winner === 'A' ? teamB : teamA;

      winTeam.forEach(pid => {
        results[pid] += payout;
        holeResults[holeNumber][pid] = payout;
      });
      loseTeam.forEach(pid => {
        results[pid] -= payout;
        holeResults[holeNumber][pid] = -payout;
      });
    }
  }

  return {
    gameId: game.id,
    playerResults: results,
    details,
    holeResults,
  };
};
