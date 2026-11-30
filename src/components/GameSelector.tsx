import { useEffect, type FC } from "react";
import { Player, GameSettings, GameType, GameLibraryItem } from "../types";
import { GAME_LIBRARY, GAME_DETAILS } from "@/lib/gameLibrary";
import { Info, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "sonner";

// Games whose scoring uses only the chosen participants, so a larger group
// can pick a subset of players (e.g. 3 of 4 play Nine Points).
const SUBSET_GAMES = new Set<GameType>([GameType.NINE_POINTS, GameType.NASSAU]);
const canSelectGame = (game: GameLibraryItem, count: number) =>
  count >= game.minPlayers && (count <= game.maxPlayers || SUBSET_GAMES.has(game.type));

interface GameSelectorProps {
  players: Player[];
  selectedGames: GameSettings[];
  onGamesChange: (games: GameSettings[]) => void;
  isTournamentMode?: boolean;
  /** Scramble rounds: only team-compatible side games can be picked. */
  isScramble?: boolean;
  /** Scramble rounds: the fixed tournament teams (player IDs). */
  scrambleTeams?: { teamA: string[]; teamB: string[] };
}

export const SCRAMBLE_SIDE_GAMES: GameType[] = [
  GameType.FBO, GameType.HAMMER, GameType.SKINS, GameType.NASSAU, GameType.TEAM_BANKER, GameType.OPEN_BETTING,
];

const GameSelector = ({ players, selectedGames, onGamesChange, isTournamentMode = false, isScramble = false, scrambleTeams }: GameSelectorProps) => {
  const scrambleBlocked = (t: GameType) => isScramble && !SCRAMBLE_SIDE_GAMES.includes(t);
  // Scramble: one shared ball per team, so force fixed-team modes and drop 2nd-ball tiebreakers.
  const applyScrambleRules = (g: GameSettings): GameSettings => {
    if (!isScramble) return g;
    if (g.type === GameType.FBO) {
      return { ...g, config: { ...g.config, fbo: { ...(g.config.fbo ?? { allowPresses: false }), gameMode: 'teams', headToHeadMatchups: undefined,
        teams: { teamA: scrambleTeams?.teamA ?? g.config.fbo?.teams?.teamA ?? [], teamB: scrambleTeams?.teamB ?? g.config.fbo?.teams?.teamB ?? [], useSecondBallTiebreaker: false } } } };
    }
    if (g.type === GameType.HAMMER) {
      return { ...g, config: { ...g.config, hammer: { ...(g.config.hammer ?? { segmentLength: 18 }), variant: 'team', segmentLength: g.config.hammer?.segmentLength ?? 18, useSecondBallTiebreaker: false } } };
    }
    if (g.type === GameType.TEAM_BANKER) {
      return { ...g, config: { ...g.config, teamBanker: { mode: g.config.teamBanker?.mode ?? 'eighteen', useSecondBallTiebreaker: false } } };
    }
    return g;
  };
  useEffect(() => {
    if (!isScramble) return;
    const next = selectedGames.filter(g => !scrambleBlocked(g.type)).map(applyScrambleRules);
    if (JSON.stringify(next) !== JSON.stringify(selectedGames)) onGamesChange(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isScramble, selectedGames]);
  const availableGames = isTournamentMode
    ? GAME_LIBRARY.filter(g => g.type !== GameType.SIXES && g.type !== GameType.STOCKTON_6 && g.type !== GameType.SIXES_HI_LO)
    : GAME_LIBRARY;

  const handleGamesChange = (rawGames: GameSettings[]) => {
    const games = rawGames.map(applyScrambleRules);
    if (isTournamentMode) {
      const sanitized = games.map(g =>
        g.type === GameType.TEAM_BANKER
          ? { ...g, config: { ...g.config, teamBanker: { ...g.config.teamBanker, mode: 'eighteen' as const } } }
          : g
      );
      onGamesChange(sanitized);
    } else {
      onGamesChange(games);
    }
  };

  const handleToggleGame = (game: GameLibraryItem) => {
    const exists = selectedGames.find((g) => g.type === game.type);
    if (exists) {
      handleGamesChange(selectedGames.filter((g) => g.type !== game.type));
    } else {
      if (!canSelectGame(game, players.length)) {
        toast.error(`${game.name} requires ${game.minPlayers}-${game.maxPlayers} players`);
        return;
      }
      const gameConfig = { ...game.config };
      if (game.type === GameType.FBO) {
        gameConfig.fboPlayers = players.map((p) => p.id);
      }
      // Default all players as selected for every game
      gameConfig.gamePlayers = players.slice(0, game.maxPlayers).map((p) => p.id);
      handleGamesChange([
        ...selectedGames,
        {
          id: `${game.type}-${Date.now()}`,
          type: game.type,
          name: game.name,
          unitStake: game.defaultUnitStake,
          config: gameConfig,
        },
      ]);
    }
  };

  const handleToggleGamePlayer = (gameId: string, playerId: string, gameType: GameType) => {
    const game = selectedGames.find(g => g.id === gameId);
    if (!game) return;
    const currentPlayers = game.config.gamePlayers || players.map(p => p.id);
    const isIn = currentPlayers.includes(playerId);
    const libraryItem = GAME_LIBRARY.find(g => g.type === gameType);
    const minPlayers = libraryItem?.minPlayers || 2;
    const maxPlayers = libraryItem?.maxPlayers || 99;

    if (isIn && currentPlayers.length <= minPlayers) {
      toast.error(`${game.name} requires at least ${minPlayers} players`);
      return;
    }
    if (!isIn && currentPlayers.length >= maxPlayers) {
      toast.error(`${game.name} allows only ${maxPlayers} players — tap someone off first`);
      return;
    }
    const newPlayers = isIn
      ? currentPlayers.filter((id: string) => id !== playerId)
      : [...currentPlayers, playerId];

    updateGameConfigDeep(gameId, (g) => ({
      ...g, config: {
        ...g.config,
        gamePlayers: newPlayers,
        // Keep fboPlayers in sync for FBO
        ...(gameType === GameType.FBO ? { fboPlayers: newPlayers } : {})
      }
    }));
  };

  const handleUpdateGameStake = (gameId: string, stake: number) => {
    handleGamesChange(selectedGames.map((g) => (g.id === gameId ? { ...g, unitStake: stake } : g)));
  };

  const handleUpdateGameConfig = (gameId: string, configKey: string, value: boolean) => {
    handleGamesChange(
      selectedGames.map((g) => (g.id === gameId ? { ...g, config: { ...g.config, [configKey]: value } } : g)),
    );
  };

  const updateGameConfigDeep = (gameId: string, updater: (g: GameSettings) => GameSettings) => {
    handleGamesChange(selectedGames.map((g) => (g.id === gameId ? updater(g) : g)));
  };

  return (
    <div className="space-y-4">
      {availableGames.map((game) => {
        const isSelected = selectedGames.find((g) => g.type === game.type);
        const blockedByScramble = scrambleBlocked(game.type);
        const isDisabled = blockedByScramble || !canSelectGame(game, players.length);
        const selectedGame = selectedGames.find((g) => g.type === game.type);

        return (
          <div key={game.type} className="space-y-3">
            <button
              onClick={() => !isDisabled && handleToggleGame(game)}
              disabled={isDisabled}
              className={`w-full p-4 rounded-xl border-2 text-left transition-all ${
                isSelected
                  ? "border-primary bg-primary/5"
                  : isDisabled
                    ? "border-border bg-muted opacity-50 cursor-not-allowed"
                    : "border-border bg-card hover:border-primary/50"
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="text-2xl">{game.icon}</span>
                  <div>
                    <div className="font-semibold flex items-center gap-1.5">
                      {game.name}
                      {blockedByScramble && (
                        <span className="text-[10px] font-medium text-muted-foreground">Not available in Scramble</span>
                      )}
                      <Popover>
                        <PopoverTrigger asChild>
                          <button
                            type="button"
                            onClick={(e) => e.stopPropagation()}
                            className="text-muted-foreground hover:text-primary transition-colors"
                          >
                            <Info className="w-3.5 h-3.5" />
                          </button>
                        </PopoverTrigger>
                        <PopoverContent className="w-72 text-sm space-y-2" side="top">
                          <p className="font-semibold">{game.name}</p>
                          <p className="text-muted-foreground text-xs">{GAME_DETAILS[game.type]?.howItWorks}</p>
                          <div className="flex gap-4 text-xs">
                            <div><span className="font-medium">Players:</span> {GAME_DETAILS[game.type]?.idealPlayers}</div>
                          </div>
                          <div className="text-xs"><span className="font-medium">Example:</span> {GAME_DETAILS[game.type]?.examplePayout}</div>
                        </PopoverContent>
                      </Popover>
                    </div>
                    <div className="text-sm text-muted-foreground">{game.description}</div>
                    {isDisabled && (
                      <div className="text-xs text-destructive mt-1">
                        Requires {game.minPlayers}-{game.maxPlayers} players
                      </div>
                    )}
                  </div>
                </div>
                <div
                  className={`w-6 h-6 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${
                    isSelected ? "bg-primary border-primary" : "border-border"
                  }`}
                >
                  {isSelected && <Check className="w-4 h-4 text-primary-foreground" />}
                </div>
              </div>
            </button>

            {selectedGame && (
              <div className="ml-4 p-4 bg-muted rounded-xl space-y-3 animate-fade-in">
                {/* Stake controls */}
                {(game.type === GameType.FBO || game.type === GameType.SIXES) ? (
                  <div className="flex items-center justify-between">
                    <Label>Bet Amount (per segment)</Label>
                    <div className="flex items-center gap-2">
                      <Button type="button" variant="outline" size="sm"
                        onClick={() => handleUpdateGameStake(selectedGame.id, Math.max(5, selectedGame.unitStake - 5))}
                        disabled={selectedGame.unitStake <= 5} className="h-8 px-2">-$5</Button>
                      <span className="w-14 text-center font-medium">${selectedGame.unitStake}</span>
                      <Button type="button" variant="outline" size="sm"
                        onClick={() => handleUpdateGameStake(selectedGame.id, selectedGame.unitStake + 5)}
                        className="h-8 px-2">+$5</Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between">
                    <Label>Unit Stake</Label>
                    <div className="flex items-center gap-2">
                      <Button type="button" variant="outline" size="sm"
                        onClick={() => handleUpdateGameStake(selectedGame.id, Math.max(1, selectedGame.unitStake - 1))}
                        disabled={selectedGame.unitStake <= 1} className="h-8 w-8 p-0">-$1</Button>
                      <span className="w-12 text-center font-medium">${selectedGame.unitStake}</span>
                      <Button type="button" variant="outline" size="sm"
                        onClick={() => handleUpdateGameStake(selectedGame.id, selectedGame.unitStake + 1)}
                        className="h-8 w-8 p-0">+$1</Button>
                    </div>
                  </div>
                )}

                {/* Universal Player Selection */}
                <div className="space-y-2">
                  <Label className="text-sm font-medium">Players in {game.name}</Label>
                  <div className="flex flex-wrap gap-2">
                    {players.map((player) => {
                      const gamePlayers = selectedGame.config.gamePlayers || players.map(p => p.id);
                      const isInGame = gamePlayers.includes(player.id);
                      return (
                        <button key={player.id} type="button"
                          onClick={() => handleToggleGamePlayer(selectedGame.id, player.id, game.type)}
                          className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
                            isInGame
                              ? "bg-primary text-primary-foreground"
                              : "bg-background border border-border text-muted-foreground hover:border-primary"
                          }`}
                        >
                          {player.name}
                        </button>
                      );
                    })}
                  </div>
                  {(() => {
                    const libraryItem = GAME_LIBRARY.find(g => g.type === game.type);
                    const minP = libraryItem?.minPlayers || 2;
                    const maxP = libraryItem?.maxPlayers || 99;
                    const count = (selectedGame.config.gamePlayers || players.map(p => p.id)).length;
                    if (count < minP) return <p className="text-xs text-destructive">Select at least {minP} players</p>;
                    if (maxP < players.length) return <p className="text-xs text-muted-foreground">{count} of {players.length} players in this game</p>;
                    return null;
                  })()}
                </div>

                {/* FBO-specific settings */}
                {game.type === GameType.FBO && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between pt-2 border-t border-border/50">
                      <div>
                        <Label className="text-sm font-medium">Allow Presses</Label>
                        <p className="text-xs text-muted-foreground">Double-or-nothing when dormie</p>
                      </div>
                      <Switch
                        checked={selectedGame.config.fbo?.allowPresses ?? false}
                        onCheckedChange={(checked) => {
                          updateGameConfigDeep(selectedGame.id, (g) => ({
                            ...g, config: { ...g.config, fbo: { ...g.config.fbo, allowPresses: checked } }
                          }));
                        }}
                      />
                    </div>

                    {/* FBO Game Mode Selection */}
                    <div className="space-y-2 pt-2 border-t border-border/50">
                      <Label className="text-sm font-medium">Game Mode</Label>
                      <RadioGroup
                        value={selectedGame.config.fbo?.gameMode || 'together'}
                        onValueChange={(value: 'together' | 'headToHead' | 'teams') => {
                          updateGameConfigDeep(selectedGame.id, (g) => ({
                            ...g, config: {
                              ...g.config, fbo: {
                                ...g.config.fbo, gameMode: value,
                                headToHeadMatchups: value === 'headToHead'
                                  ? (g.config.fbo?.headToHeadMatchups || []) : undefined,
                                teams: value === 'teams'
                                  ? (g.config.fbo?.teams || { teamA: [], teamB: [], useSecondBallTiebreaker: false })
                                  : undefined,
                              }
                            }
                          }));
                        }}
                        className="space-y-2"
                      >
                        <div className={`flex items-start space-x-2 p-2 rounded-lg bg-background/50 ${isScramble ? 'opacity-40' : ''}`}>
                          <RadioGroupItem value="together" disabled={isScramble} id={`fbo-mode-together-${selectedGame.id}`} className="mt-1" />
                          <div className="flex-1">
                            <Label htmlFor={`fbo-mode-together-${selectedGame.id}`} className="font-medium cursor-pointer">All Together</Label>
                            <p className="text-xs text-muted-foreground">{isScramble ? 'Not available in Scramble' : 'Everyone competes in one pool. Most dots wins each segment.'}</p>
                          </div>
                        </div>
                        <div className={`flex items-start space-x-2 p-2 rounded-lg bg-background/50 ${isScramble ? 'opacity-40' : ''}`}>
                          <RadioGroupItem value="headToHead" disabled={isScramble} id={`fbo-mode-h2h-${selectedGame.id}`} className="mt-1" />
                          <div className="flex-1">
                            <Label htmlFor={`fbo-mode-h2h-${selectedGame.id}`} className="font-medium cursor-pointer">Head to Head</Label>
                            <p className="text-xs text-muted-foreground">{isScramble ? 'Not available in Scramble' : 'Create 1v1 matchups with separate stakes.'}</p>
                          </div>
                        </div>
                        <div className="flex items-start space-x-2 p-2 rounded-lg bg-background/50">
                          <RadioGroupItem value="teams" id={`fbo-mode-teams-${selectedGame.id}`} className="mt-1" />
                          <div className="flex-1">
                            <Label htmlFor={`fbo-mode-teams-${selectedGame.id}`} className="font-medium cursor-pointer">Teams (2v2)</Label>
                            <p className="text-xs text-muted-foreground">{isScramble ? 'Uses your scramble teams.' : "Two teams of 2. Low net ball wins the hole's dot for the team."}</p>
                          </div>
                        </div>
                      </RadioGroup>
                    </div>

                    {/* Teams (2v2) Setup */}
                    {selectedGame.config.fbo?.gameMode === 'teams' && (() => {
                      const fboPlayerIds = (selectedGame.config.fboPlayers || players.map(p => p.id));
                      const fboPlayers = fboPlayerIds.map(id => players.find(p => p.id === id)).filter(Boolean) as Player[];
                      const teams = selectedGame.config.fbo?.teams || { teamA: [], teamB: [], useSecondBallTiebreaker: false };
                      const updateTeams = (next: { teamA: string[]; teamB: string[]; useSecondBallTiebreaker: boolean }) => {
                        updateGameConfigDeep(selectedGame.id, (g) => ({
                          ...g, config: { ...g.config, fbo: { ...g.config.fbo, teams: next } }
                        }));
                      };
                      const togglePlayer = (team: 'A' | 'B', pid: string) => {
                        const inA = teams.teamA.includes(pid);
                        const inB = teams.teamB.includes(pid);
                        let teamA = teams.teamA.filter(id => id !== pid);
                        let teamB = teams.teamB.filter(id => id !== pid);
                        if (team === 'A' && !inA) {
                          if (teamA.length >= 2) { toast.error('Team A is full (2 players)'); return; }
                          teamA = [...teamA, pid];
                        } else if (team === 'B' && !inB) {
                          if (teamB.length >= 2) { toast.error('Team B is full (2 players)'); return; }
                          teamB = [...teamB, pid];
                        }
                        updateTeams({ ...teams, teamA, teamB });
                      };
                      const PlayerChips = ({ team }: { team: 'A' | 'B' }) => (
                        <div className="flex flex-wrap gap-2">
                          {fboPlayers.map(p => {
                            const inThis = team === 'A' ? teams.teamA.includes(p.id) : teams.teamB.includes(p.id);
                            const inOther = team === 'A' ? teams.teamB.includes(p.id) : teams.teamA.includes(p.id);
                            return (
                              <button key={p.id} type="button"
                                disabled={inOther}
                                onClick={() => togglePlayer(team, p.id)}
                                className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
                                  inThis
                                    ? 'bg-primary text-primary-foreground'
                                    : inOther
                                      ? 'bg-muted text-muted-foreground/50 cursor-not-allowed'
                                      : 'bg-background border border-border text-muted-foreground hover:border-primary'
                                }`}>
                                {p.name}
                              </button>
                            );
                          })}
                        </div>
                      );
                      const validTeams = teams.teamA.length === 2 && teams.teamB.length === 2;
                      if (isScramble) {
                        const names = (ids: string[]) => ids.map(id => players.find(p => p.id === id)?.name).filter(Boolean).join(' & ') || '—';
                        return (
                          <div className="space-y-1 pt-2 border-t border-border/50 text-sm">
                            <p><span className="font-medium">Team A:</span> {names(teams.teamA)}</p>
                            <p><span className="font-medium">Team B:</span> {names(teams.teamB)}</p>
                            <p className="text-xs text-muted-foreground">Teams are set by your scramble pairing.</p>
                          </div>
                        );
                      }
                      return (
                        <div className="space-y-3 animate-fade-in pt-2 border-t border-border/50">
                          <div className="space-y-2">
                            <Label className="text-sm font-medium">Team A (pick 2)</Label>
                            <PlayerChips team="A" />
                          </div>
                          <div className="space-y-2">
                            <Label className="text-sm font-medium">Team B (pick 2)</Label>
                            <PlayerChips team="B" />
                          </div>
                          {!validTeams && (
                            <p className="text-xs text-destructive">Each team needs exactly 2 players</p>
                          )}
                          <div className="flex items-center justify-between pt-2 border-t border-border/50">
                            <div>
                              <Label className="text-sm font-medium">Use 2nd Ball as Tiebreaker</Label>
                              <p className="text-xs text-muted-foreground">If team low balls tie, compare 2nd-low balls</p>
                            </div>
                            <Switch
                              checked={teams.useSecondBallTiebreaker}
                              onCheckedChange={(checked) => updateTeams({ ...teams, useSecondBallTiebreaker: checked })}
                            />
                          </div>
                        </div>
                      );
                    })()}

                    {/* Head-to-Head Matchup Builder */}
                    {selectedGame.config.fbo?.gameMode === 'headToHead' && (
                      <div className="space-y-2 animate-fade-in">
                        <Label className="text-sm font-medium">Matchups</Label>
                        <div className="space-y-2">
                          {(() => {
                            const fboPlayers = (selectedGame.config.fboPlayers || [])
                              .map((id: string) => players.find(p => p.id === id))
                              .filter(Boolean);
                            const matchups: Array<{ p1: Player; p2: Player }> = [];
                            for (let i = 0; i < fboPlayers.length; i++) {
                              for (let j = i + 1; j < fboPlayers.length; j++) {
                                matchups.push({ p1: fboPlayers[i]!, p2: fboPlayers[j]! });
                              }
                            }
                            if (matchups.length === 0) {
                              return <p className="text-xs text-muted-foreground">Select at least 2 players above to create matchups</p>;
                            }
                            const currentMatchups = selectedGame.config.fbo?.headToHeadMatchups || [];
                            return matchups.map(({ p1, p2 }) => {
                              const existingMatchup = currentMatchups.find(
                                (m: { player1Id: string; player2Id: string }) =>
                                  (m.player1Id === p1.id && m.player2Id === p2.id) ||
                                  (m.player1Id === p2.id && m.player2Id === p1.id)
                              );
                              const isEnabled = !!existingMatchup;
                              const unitValue = existingMatchup?.unitValue || selectedGame.unitStake;
                              return (
                                <div key={`${p1.id}-${p2.id}`}
                                  className={`flex items-center gap-2 p-2 rounded-lg transition-colors ${
                                    isEnabled ? 'bg-primary/10 border border-primary/30' : 'bg-background/50 border border-border'
                                  }`}>
                                  <button type="button"
                                    onClick={() => {
                                      const newMatchups = isEnabled
                                        ? currentMatchups.filter(
                                            (m: { player1Id: string; player2Id: string }) =>
                                              !(m.player1Id === p1.id && m.player2Id === p2.id) &&
                                              !(m.player1Id === p2.id && m.player2Id === p1.id))
                                        : [...currentMatchups, { player1Id: p1.id, player2Id: p2.id, unitValue: selectedGame.unitStake }];
                                      updateGameConfigDeep(selectedGame.id, (g) => ({
                                        ...g, config: { ...g.config, fbo: { ...g.config.fbo, headToHeadMatchups: newMatchups } }
                                      }));
                                    }}
                                    className={`w-5 h-5 rounded border flex items-center justify-center ${
                                      isEnabled ? 'bg-primary border-primary' : 'border-muted-foreground'
                                    }`}>
                                    {isEnabled && <Check className="w-3 h-3 text-primary-foreground" />}
                                  </button>
                                  <span className="flex-1 text-sm font-medium">{p1.name} vs {p2.name}</span>
                                  {isEnabled && (
                                    <div className="flex items-center gap-1">
                                      <Button type="button" variant="outline" size="sm"
                                        onClick={() => {
                                          const newMatchups = currentMatchups.map(
                                            (m: { player1Id: string; player2Id: string; unitValue: number }) =>
                                              (m.player1Id === p1.id && m.player2Id === p2.id) ||
                                              (m.player1Id === p2.id && m.player2Id === p1.id)
                                                ? { ...m, unitValue: Math.max(1, m.unitValue - 1) } : m
                                          );
                                          updateGameConfigDeep(selectedGame.id, (g) => ({
                                            ...g, config: { ...g.config, fbo: { ...g.config.fbo, headToHeadMatchups: newMatchups } }
                                          }));
                                        }}
                                        className="h-6 w-6 p-0 text-xs">-</Button>
                                      <span className="w-10 text-center text-sm font-bold">${unitValue}</span>
                                      <Button type="button" variant="outline" size="sm"
                                        onClick={() => {
                                          const newMatchups = currentMatchups.map(
                                            (m: { player1Id: string; player2Id: string; unitValue: number }) =>
                                              (m.player1Id === p1.id && m.player2Id === p2.id) ||
                                              (m.player1Id === p2.id && m.player2Id === p1.id)
                                                ? { ...m, unitValue: m.unitValue + 1 } : m
                                          );
                                          updateGameConfigDeep(selectedGame.id, (g) => ({
                                            ...g, config: { ...g.config, fbo: { ...g.config.fbo, headToHeadMatchups: newMatchups } }
                                          }));
                                        }}
                                        className="h-6 w-6 p-0 text-xs">+</Button>
                                    </div>
                                  )}
                                </div>
                              );
                            });
                          })()}
                        </div>
                        {selectedGame.config.fbo?.gameMode === 'headToHead' &&
                         (selectedGame.config.fbo?.headToHeadMatchups?.length || 0) === 0 && (
                          <p className="text-xs text-destructive">Select at least one matchup</p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {game.type === GameType.SIXES && (
                  <div className="space-y-2 pt-2 border-t border-border/50">
                    <Label className="text-sm font-medium">Team Rotation</Label>
                    <RadioGroup
                      value={selectedGame.config.sixes?.mode ?? 'sixes'}
                      onValueChange={(value: 'sixes' | 'threes' | 'nines') => updateGameConfigDeep(selectedGame.id, (g) => ({
                        ...g, config: { ...g.config, sixes: { ...g.config.sixes, useSecondBallTiebreaker: g.config.sixes?.useSecondBallTiebreaker ?? false, mode: value } },
                      }))}
                      className="flex flex-wrap gap-3"
                    >
                      <div className="flex items-center space-x-2">
                        <RadioGroupItem value="threes" id={`sixes-mode-3-${selectedGame.id}`} />
                        <Label htmlFor={`sixes-mode-3-${selectedGame.id}`} className="font-normal cursor-pointer">3 holes</Label>
                      </div>
                      <div className="flex items-center space-x-2">
                        <RadioGroupItem value="sixes" id={`sixes-mode-6-${selectedGame.id}`} />
                        <Label htmlFor={`sixes-mode-6-${selectedGame.id}`} className="font-normal cursor-pointer">6 holes</Label>
                      </div>
                      <div className="flex items-center space-x-2">
                        <RadioGroupItem value="nines" id={`sixes-mode-9-${selectedGame.id}`} />
                        <Label htmlFor={`sixes-mode-9-${selectedGame.id}`} className="font-normal cursor-pointer">9 holes</Label>
                      </div>
                    </RadioGroup>
                  </div>
                )}

                {/* Low Ball / High Ball */}
                {game.type === GameType.SIXES_HI_LO && (
                  <div className="space-y-4 pt-2 border-t border-border/50">
                    <div className="space-y-2">
                      <Label className="text-sm font-medium">Team Rotation</Label>
                      <RadioGroup
                        value={selectedGame.config.sixesHiLo?.segmentMode ?? 'sixes'}
                        onValueChange={(v) => updateGameConfigDeep(selectedGame.id, (g) => ({
                          ...g, config: { ...g.config, sixesHiLo: { payoutMode: 'cumulative', resetCarriesOnRotation: true, ...(g.config.sixesHiLo ?? {}), segmentMode: v as 'sixes' | 'nines' | 'eighteen' } },
                        }))}
                      >
                        <div className="flex items-center gap-2"><RadioGroupItem value="sixes" id={`hl-6-${selectedGame.id}`} /><Label htmlFor={`hl-6-${selectedGame.id}`} className="text-sm">6's — partners change every 6 holes</Label></div>
                        <div className="flex items-center gap-2"><RadioGroupItem value="nines" id={`hl-9-${selectedGame.id}`} /><Label htmlFor={`hl-9-${selectedGame.id}`} className="text-sm">9's — partners change at the turn</Label></div>
                        <div className="flex items-center gap-2"><RadioGroupItem value="eighteen" id={`hl-18-${selectedGame.id}`} /><Label htmlFor={`hl-18-${selectedGame.id}`} className="text-sm">18 holes — same teams all round</Label></div>
                      </RadioGroup>
                      <p className="text-xs text-muted-foreground">
                        {(selectedGame.config.sixesHiLo?.segmentMode ?? 'sixes') === 'sixes' && 'Player order: A+B vs C+D (1-6), A+C vs B+D (7-12), A+D vs B+C (13-18).'}
                        {selectedGame.config.sixesHiLo?.segmentMode === 'nines' && 'Player order: A+B vs C+D (front 9), A+C vs B+D (back 9).'}
                        {selectedGame.config.sixesHiLo?.segmentMode === 'eighteen' && 'Player order: A+B vs C+D for all 18 holes.'}
                      </p>
                    </div>
                    <div className="space-y-2">
                      <Label className="text-sm font-medium">Settle up</Label>
                      <RadioGroup
                        value={selectedGame.config.sixesHiLo?.payoutMode ?? 'cumulative'}
                        onValueChange={(v) => updateGameConfigDeep(selectedGame.id, (g) => ({
                          ...g, config: { ...g.config, sixesHiLo: { resetCarriesOnRotation: true, ...(g.config.sixesHiLo ?? {}), payoutMode: v as 'cumulative' | 'flat_stretch' } },
                        }))}
                      >
                        <div className="flex items-center gap-2"><RadioGroupItem value="cumulative" id={`hl-cum-${selectedGame.id}`} /><Label htmlFor={`hl-cum-${selectedGame.id}`} className="text-sm">Cumulative points (stake per point)</Label></div>
                        <div className="flex items-center gap-2"><RadioGroupItem value="flat_stretch" id={`hl-flat-${selectedGame.id}`} /><Label htmlFor={`hl-flat-${selectedGame.id}`} className="text-sm">Flat bet per stretch</Label></div>
                      </RadioGroup>
                    </div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <Label className="text-sm font-medium">Reset carries when partners rotate</Label>
                        <p className="text-xs text-muted-foreground">Off = pushed points roll into the next stretch with the new teams.</p>
                      </div>
                      <Switch
                        checked={selectedGame.config.sixesHiLo?.resetCarriesOnRotation ?? true}
                        onCheckedChange={(checked) => updateGameConfigDeep(selectedGame.id, (g) => ({
                          ...g, config: { ...g.config, sixesHiLo: { payoutMode: 'cumulative', ...(g.config.sixesHiLo ?? {}), resetCarriesOnRotation: checked } },
                        }))}
                      />
                    </div>
                  </div>
                )}

                {/* Skins carryovers */}
                {game.type === GameType.SKINS && (
                  <div className="flex items-center justify-between">
                    <Label>Carryovers</Label>
                    <Switch
                      checked={selectedGame.config.carryovers ?? true}
                      onCheckedChange={(checked) => handleUpdateGameConfig(selectedGame.id, "carryovers", checked)}
                    />
                  </div>
                )}

                {/* Nine Points — Home Run rule */}
                {game.type === GameType.NINE_POINTS && (
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <Label className="text-sm font-medium">Home Run (win by 2+)</Label>
                      <p className="text-xs text-muted-foreground">If a player wins a hole outright by 2 or more net strokes, they sweep all 9 points.</p>
                    </div>
                    <Switch
                      checked={selectedGame.config.ninePoints?.homeRunEnabled ?? false}
                      onCheckedChange={(checked) => {
                        updateGameConfigDeep(selectedGame.id, (g) => ({
                          ...g,
                          config: { ...g.config, ninePoints: { ...(g.config.ninePoints ?? {}), homeRunEnabled: checked } },
                        }));
                      }}
                    />
                  </div>
                )}

                {/* Handicap Configuration - for all games except Stockton 6's */}
                {game.type !== GameType.STOCKTON_6 && (
                  <div className="space-y-4 pt-3 border-t border-border/50">
                    <div className="flex items-center justify-between">
                      <div>
                        <Label className="text-sm font-medium">Use Handicaps</Label>
                        <p className="text-xs text-muted-foreground">Apply strokes based on player handicaps</p>
                      </div>
                      <Switch
                        checked={selectedGame.config.useHandicaps ?? false}
                        onCheckedChange={(checked) => {
                          updateGameConfigDeep(selectedGame.id, (g) => ({
                            ...g, config: { ...g.config, useHandicaps: checked }
                          }));
                        }}
                      />
                    </div>

                    {selectedGame.config.useHandicaps && (
                      game.type === GameType.FBO ? (
                        <div className="space-y-2 animate-fade-in">
                          <Label className="text-sm font-medium">Handicap Mode</Label>
                          <RadioGroup
                            value={selectedGame.config.fbo?.handicapMode || 'absolute'}
                            onValueChange={(value: 'absolute' | 'relative') => {
                              updateGameConfigDeep(selectedGame.id, (g) => ({
                                ...g, config: { ...g.config, fbo: { ...g.config.fbo, handicapMode: value } }
                              }));
                            }}
                            className="space-y-2"
                          >
                            <div className="flex items-start space-x-2 p-2 rounded-lg bg-background/50">
                              <RadioGroupItem value="absolute" id={`fbo-handicap-absolute-${selectedGame.id}`} className="mt-1" />
                              <div className="flex-1">
                                <Label htmlFor={`fbo-handicap-absolute-${selectedGame.id}`} className="font-medium cursor-pointer">All Players Get Strokes</Label>
                                <p className="text-xs text-muted-foreground">Each player's strokes calculated independently. If all get a stroke, none do.</p>
                              </div>
                            </div>
                            <div className="flex items-start space-x-2 p-2 rounded-lg bg-background/50">
                              <RadioGroupItem value="relative" id={`fbo-handicap-relative-${selectedGame.id}`} className="mt-1" />
                              <div className="flex-1">
                                <Label htmlFor={`fbo-handicap-relative-${selectedGame.id}`} className="font-medium cursor-pointer">Lowest Handicap = 0</Label>
                                <p className="text-xs text-muted-foreground">Strokes based on differential from the lowest handicap player.</p>
                              </div>
                            </div>
                          </RadioGroup>
                        </div>
                      ) : (
                        <div className="space-y-2 animate-fade-in">
                          <Label className="text-sm font-medium">Handicap Mode</Label>
                          <RadioGroup
                            value={selectedGame.config.handicapMode || 'absolute'}
                            onValueChange={(value: 'absolute' | 'relative') => {
                              updateGameConfigDeep(selectedGame.id, (g) => ({
                                ...g, config: { ...g.config, handicapMode: value }
                              }));
                            }}
                            className="space-y-2"
                          >
                            <div className="flex items-start space-x-2 p-2 rounded-lg bg-background/50">
                              <RadioGroupItem value="absolute" id={`handicap-absolute-${selectedGame.id}`} className="mt-1" />
                              <div className="flex-1">
                                <Label htmlFor={`handicap-absolute-${selectedGame.id}`} className="font-medium cursor-pointer">All Players Get Strokes</Label>
                                <p className="text-xs text-muted-foreground">Each player's strokes calculated independently based on course handicap. If all players would get a stroke on a hole, no one does.</p>
                              </div>
                            </div>
                            <div className="flex items-start space-x-2 p-2 rounded-lg bg-background/50">
                              <RadioGroupItem value="relative" id={`handicap-relative-${selectedGame.id}`} className="mt-1" />
                              <div className="flex-1">
                                <Label htmlFor={`handicap-relative-${selectedGame.id}`} className="font-medium cursor-pointer">Lowest Handicap = 0</Label>
                                <p className="text-xs text-muted-foreground">Strokes based on handicap differential from the lowest handicap player (or banker in Banker games).</p>
                              </div>
                            </div>
                          </RadioGroup>
                        </div>
                      )
                    )}
                  </div>
                )}

                {/* Wolf Tee Order Configuration */}
                {game.type === GameType.WOLF && (
                  <div className="space-y-2 pt-3 border-t border-border/50">
                    <Label className="text-sm font-medium">Wolf Tees Off</Label>
                    <p className="text-xs text-muted-foreground mb-2">
                      {selectedGame.config.wolf?.teesFirst
                        ? "Wolf tees first, then picks partner after seeing opponent shots"
                        : "Others tee first, Wolf tees last after making partner decision"}
                    </p>
                    <div className="flex gap-2">
                      <button type="button"
                        onClick={() => updateGameConfigDeep(selectedGame.id, (g) => ({
                          ...g, config: { ...g.config, wolf: { teesFirst: true } }
                        }))}
                        className={`flex-1 py-2 rounded-lg text-sm font-bold border transition-colors ${
                          selectedGame.config.wolf?.teesFirst
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-background text-muted-foreground border-border hover:border-primary"
                        }`}>First</button>
                      <button type="button"
                        onClick={() => updateGameConfigDeep(selectedGame.id, (g) => ({
                          ...g, config: { ...g.config, wolf: { teesFirst: false } }
                        }))}
                        className={`flex-1 py-2 rounded-lg text-sm font-bold border transition-colors ${
                          !selectedGame.config.wolf?.teesFirst
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-background text-muted-foreground border-border hover:border-primary"
                        }`}>Last</button>
                    </div>
                  </div>
                )}

                {/* Banker / Bloody Banker / Team Banker / Hammer multipliers */}
                {(game.type === GameType.BANKER || game.type === GameType.BLOODY_BANKER || game.type === GameType.TEAM_BANKER || game.type === GameType.HAMMER) && (
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label className="text-sm font-medium">Birdie Multiplier</Label>
                      <RadioGroup
                        value={String(selectedGame.config.birdieMultiplier ?? 1)}
                        onValueChange={(value) => {
                          updateGameConfigDeep(selectedGame.id, (g) => ({
                            ...g, config: { ...g.config, birdieMultiplier: Number(value) }
                          }));
                        }}
                        className="flex gap-4"
                      >
                        <div className="flex items-center space-x-2">
                          <RadioGroupItem value="1" id={`birdie-none-${selectedGame.id}`} />
                          <Label htmlFor={`birdie-none-${selectedGame.id}`} className="font-normal cursor-pointer">None</Label>
                        </div>
                        <div className="flex items-center space-x-2">
                          <RadioGroupItem value="2" id={`birdie-double-${selectedGame.id}`} />
                          <Label htmlFor={`birdie-double-${selectedGame.id}`} className="font-normal cursor-pointer">Double (2x)</Label>
                        </div>
                        <div className="flex items-center space-x-2">
                          <RadioGroupItem value="3" id={`birdie-triple-${selectedGame.id}`} />
                          <Label htmlFor={`birdie-triple-${selectedGame.id}`} className="font-normal cursor-pointer">Triple (3x)</Label>
                        </div>
                      </RadioGroup>
                    </div>
                    <div className="space-y-2">
                      <Label className="text-sm font-medium">Eagle Multiplier</Label>
                      <RadioGroup
                        value={String(selectedGame.config.eagleMultiplier ?? 1)}
                        onValueChange={(value) => {
                          updateGameConfigDeep(selectedGame.id, (g) => ({
                            ...g, config: { ...g.config, eagleMultiplier: Number(value) }
                          }));
                        }}
                        className="flex gap-4"
                      >
                        <div className="flex items-center space-x-2">
                          <RadioGroupItem value="1" id={`eagle-none-${selectedGame.id}`} />
                          <Label htmlFor={`eagle-none-${selectedGame.id}`} className="font-normal cursor-pointer">None</Label>
                        </div>
                        <div className="flex items-center space-x-2">
                          <RadioGroupItem value="3" id={`eagle-triple-${selectedGame.id}`} />
                          <Label htmlFor={`eagle-triple-${selectedGame.id}`} className="font-normal cursor-pointer">Triple (3x)</Label>
                        </div>
                        <div className="flex items-center space-x-2">
                          <RadioGroupItem value="5" id={`eagle-quintuple-${selectedGame.id}`} />
                          <Label htmlFor={`eagle-quintuple-${selectedGame.id}`} className="font-normal cursor-pointer">Quintuple (5x)</Label>
                        </div>
                      </RadioGroup>
                    </div>

                    {/* Team Banker-specific: Rotation Mode + 2nd Ball Tiebreaker */}
                    {game.type === GameType.TEAM_BANKER && (
                      <div className="space-y-4">
                        {!isTournamentMode ? (
                        <div className="space-y-2">
                          <Label className="text-sm font-medium">Rotation Mode</Label>
                          <RadioGroup
                            value={selectedGame.config.teamBanker?.mode || 'sixes'}
                            onValueChange={(value: 'eighteen' | 'nines' | 'sixes' | 'threes') => {
                              updateGameConfigDeep(selectedGame.id, (g) => ({
                                ...g, config: { ...g.config, teamBanker: { ...g.config.teamBanker, mode: value, useSecondBallTiebreaker: g.config.teamBanker?.useSecondBallTiebreaker ?? false } }
                              }));
                            }}
                            className="flex flex-wrap gap-3"
                          >
                            <div className="flex items-center space-x-2">
                              <RadioGroupItem value="eighteen" id={`tb-mode-18-${selectedGame.id}`} />
                              <Label htmlFor={`tb-mode-18-${selectedGame.id}`} className="font-normal cursor-pointer">18 Holes</Label>
                            </div>
                            <div className="flex items-center space-x-2">
                              <RadioGroupItem value="nines" id={`tb-mode-9-${selectedGame.id}`} />
                              <Label htmlFor={`tb-mode-9-${selectedGame.id}`} className="font-normal cursor-pointer">9's</Label>
                            </div>
                            <div className="flex items-center space-x-2">
                              <RadioGroupItem value="sixes" id={`tb-mode-6-${selectedGame.id}`} />
                              <Label htmlFor={`tb-mode-6-${selectedGame.id}`} className="font-normal cursor-pointer">6's</Label>
                            </div>
                            <div className="flex items-center space-x-2">
                              <RadioGroupItem value="threes" id={`tb-mode-3-${selectedGame.id}`} />
                              <Label htmlFor={`tb-mode-3-${selectedGame.id}`} className="font-normal cursor-pointer">3's</Label>
                            </div>
                          </RadioGroup>
                        </div>
                        ) : (
                          <p className="text-xs text-muted-foreground">Fixed to 18-hole teams in tournament mode.</p>
                        )}

                        {!isScramble && <div className="flex items-center justify-between pt-2 border-t border-border/50">
                          <div>
                            <Label className="text-sm font-medium">2nd Ball Tiebreaker</Label>
                            <p className="text-xs text-muted-foreground">If 1st balls tie, compare 2nd balls</p>
                          </div>
                          <Switch
                            checked={selectedGame.config.teamBanker?.useSecondBallTiebreaker ?? false}
                            onCheckedChange={(checked) => {
                              updateGameConfigDeep(selectedGame.id, (g) => ({
                                ...g, config: { ...g.config, teamBanker: { ...g.config.teamBanker, mode: g.config.teamBanker?.mode ?? 'sixes', useSecondBallTiebreaker: checked } }
                              }));
                            }}
                          />
                        </div>}
                      </div>
                    )}

                    {/* Hammer-specific: variant + segment length */}
                    {game.type === GameType.HAMMER && (
                      <div className="space-y-4">
                        <div className="space-y-2">
                          <Label className="text-sm font-medium">Variant</Label>
                          <RadioGroup
                            value={selectedGame.config.hammer?.variant || 'team'}
                            onValueChange={(value: 'team' | 'lr') => {
                              updateGameConfigDeep(selectedGame.id, (g) => ({
                                ...g, config: { ...g.config, hammer: { ...(g.config.hammer || { segmentLength: 18 }), variant: value, segmentLength: g.config.hammer?.segmentLength ?? 18 } }
                              }));
                            }}
                            className="space-y-2"
                          >
                            <div className="flex items-start space-x-2 p-2 rounded-lg bg-background/50">
                              <RadioGroupItem value="team" id={`hammer-team-${selectedGame.id}`} className="mt-1" />
                              <div className="flex-1">
                                <Label htmlFor={`hammer-team-${selectedGame.id}`} className="font-medium cursor-pointer">Team Hammer (2v2)</Label>
                                <p className="text-xs text-muted-foreground">Fixed teams per segment. Requires 4 players.</p>
                              </div>
                            </div>
                            <div className={`flex items-start space-x-2 p-2 rounded-lg bg-background/50 ${isScramble ? 'opacity-40' : ''}`}>
                              <RadioGroupItem value="lr" disabled={isScramble} id={`hammer-lr-${selectedGame.id}`} className="mt-1" />
                              <div className="flex-1">
                                <Label htmlFor={`hammer-lr-${selectedGame.id}`} className="font-medium cursor-pointer">LR Hammer (Left/Right)</Label>
                                <p className="text-xs text-muted-foreground">{isScramble ? 'Not available in Scramble' : 'Pick teams each hole. 4 players = 2v2; 3 players = 2v1.'}</p>
                              </div>
                            </div>
                          </RadioGroup>
                        </div>

                        {!isScramble && <div className="flex items-center justify-between pt-2 border-t border-border/50">
                          <div>
                            <Label className="text-sm font-medium">2nd Ball Tiebreaker</Label>
                            <p className="text-xs text-muted-foreground">If 1st balls tie, compare 2nd balls (2v2 only)</p>
                          </div>
                          <Switch
                            checked={selectedGame.config.hammer?.useSecondBallTiebreaker ?? false}
                            onCheckedChange={(checked) => {
                              updateGameConfigDeep(selectedGame.id, (g) => ({
                                ...g,
                                config: {
                                  ...g.config,
                                  hammer: {
                                    ...(g.config.hammer || { variant: 'team', segmentLength: 18 }),
                                    variant: g.config.hammer?.variant ?? 'team',
                                    segmentLength: g.config.hammer?.segmentLength ?? 18,
                                    useSecondBallTiebreaker: checked,
                                  },
                                },
                              }));
                            }}
                          />
                        </div>}

                        {selectedGame.config.hammer?.variant !== 'lr' && (
                          <div className="space-y-2">
                            <Label className="text-sm font-medium">Segment Length</Label>
                            <RadioGroup
                              value={String(selectedGame.config.hammer?.segmentLength ?? 18)}
                              onValueChange={(value) => {
                                updateGameConfigDeep(selectedGame.id, (g) => ({
                                  ...g, config: { ...g.config, hammer: { ...(g.config.hammer || { variant: 'team' }), variant: g.config.hammer?.variant ?? 'team', segmentLength: Number(value) as 3 | 6 | 9 | 18 } }
                                }));
                              }}
                              className="flex flex-wrap gap-3"
                            >
                              <div className="flex items-center space-x-2">
                                <RadioGroupItem value="3" id={`hammer-seg-3-${selectedGame.id}`} />
                                <Label htmlFor={`hammer-seg-3-${selectedGame.id}`} className="font-normal cursor-pointer">3 holes</Label>
                              </div>
                              <div className="flex items-center space-x-2">
                                <RadioGroupItem value="6" id={`hammer-seg-6-${selectedGame.id}`} />
                                <Label htmlFor={`hammer-seg-6-${selectedGame.id}`} className="font-normal cursor-pointer">6 holes</Label>
                              </div>
                              <div className="flex items-center space-x-2">
                                <RadioGroupItem value="9" id={`hammer-seg-9-${selectedGame.id}`} />
                                <Label htmlFor={`hammer-seg-9-${selectedGame.id}`} className="font-normal cursor-pointer">9 holes</Label>
                              </div>
                              <div className="flex items-center space-x-2">
                                <RadioGroupItem value="18" id={`hammer-seg-18-${selectedGame.id}`} />
                                <Label htmlFor={`hammer-seg-18-${selectedGame.id}`} className="font-normal cursor-pointer">18 holes</Label>
                              </div>
                            </RadioGroup>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

export default GameSelector;
