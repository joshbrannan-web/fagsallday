import { useEffect, useMemo, useRef, useState } from 'react';
import { GameType, Round } from '@/types';
import { isMutualBirdie, isGrossBirdie, MUTUAL_BIRDIE_KEY } from '@/lib/mutualBirdie';
import { getTeamBankerMode, getTeamBankerStretchForHole, getTeamBankerTeamAssignment } from '@/services/teamBankerEngine';
import { getHammerHoleTeams, getHammerSegmentLength, getHammerVariant } from '@/services/hammerEngine';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

interface Props {
  round: Round;
  hole: number;
  isReadOnly: boolean;
  updateGameData: (gameId: string, hole: number, key: string, value: any) => void;
}

/** Games on this hole where each side has a gross birdie and a birdie multiplier is in play. */
export const getMutualBirdieGames = (round: Round, hole: number): { id: string; name: string }[] => {
  const par = round.course.holes.find(h => h.number === hole)?.par;
  const scores = round.scores?.[hole];
  if (!par || !scores) return [];
  const start = (round as any).startHole || 1;
  const out: { id: string; name: string }[] = [];
  for (const g of round.games) {
    const hd = round.gameData?.[g.id]?.[hole] || {};
    if (g.type === GameType.BANKER || g.type === GameType.BLOODY_BANKER) {
      const mult = g.config?.birdieMultiplier ?? (g.config?.birdieTriple ? 3 : 1);
      const bankerId = hd._META_BANKER_ID || hd.bankerId;
      if (mult <= 1 || !bankerId || !isGrossBirdie(scores[bankerId], par)) continue;
      const others = round.players.filter(p => p.id !== bankerId).map(p => scores[p.id]);
      if (others.some(s => isGrossBirdie(s, par))) out.push({ id: g.id, name: g.name });
    } else if (g.type === GameType.TEAM_BANKER) {
      const mode = getTeamBankerMode(round.gameData, g.id, start);
      const a = getTeamBankerTeamAssignment(round.gameData, g.id, getTeamBankerStretchForHole(hole, mode, start), mode, start);
      if (a && a.birdieMultiplier > 1 && isMutualBirdie(a.teamA.map(p => scores[p]), a.teamB.map(p => scores[p]), par)) {
        out.push({ id: g.id, name: g.name });
      }
    } else if (g.type === GameType.HAMMER) {
      if ((g.config?.birdieMultiplier ?? 1) <= 1) continue;
      const t = getHammerHoleTeams(round.gameData, g.id, hole, getHammerVariant(g), getHammerSegmentLength(g), start);
      if (t && isMutualBirdie(t.teamA.map(p => scores[p]), t.teamB.map(p => scores[p]), par)) {
        out.push({ id: g.id, name: g.name });
      }
    }
  }
  return out;
};

const MutualBirdiePrompt = ({ round, hole, isReadOnly, updateGameData }: Props) => {
  const games = useMemo(() => getMutualBirdieGames(round, hole), [round, hole]);
  const unanswered = games.filter(g => typeof round.gameData?.[g.id]?.[hole]?.[MUTUAL_BIRDIE_KEY] !== 'boolean');
  const [open, setOpen] = useState(false);
  const asked = useRef<Set<string>>(new Set());

  const askKey = `${hole}:${unanswered.map(g => g.id).join(',')}`;
  useEffect(() => {
    if (isReadOnly || unanswered.length === 0 || asked.current.has(askKey)) return;
    asked.current.add(askKey);
    setOpen(true);
  }, [askKey, isReadOnly, unanswered.length]);

  if (games.length === 0) return null;

  const setAll = (value: boolean, ids = unanswered.map(g => g.id)) =>
    ids.forEach(id => updateGameData(id, hole, MUTUAL_BIRDIE_KEY, value));

  return (
    <>
      <div className="mx-4 mt-3 rounded-xl border border-primary/30 bg-primary/5 p-3 space-y-2">
        <p className="text-xs font-bold uppercase tracking-wider text-primary">Both teams birdied — Birdie Multiplier?</p>
        {games.map(g => {
          const on = round.gameData?.[g.id]?.[hole]?.[MUTUAL_BIRDIE_KEY] === true;
          return (
            <div key={g.id} className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium">{g.name}</span>
              <div className="flex gap-1">
                {[true, false].map(v => (
                  <button
                    key={String(v)}
                    disabled={isReadOnly}
                    onClick={() => updateGameData(g.id, hole, MUTUAL_BIRDIE_KEY, v)}
                    className={`px-4 py-1.5 rounded-lg text-xs font-bold border transition-colors ${on === v ? 'bg-primary text-primary-foreground border-primary' : 'bg-card text-muted-foreground border-border'}`}
                  >
                    {v ? 'Yes' : 'No'}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <AlertDialog open={open} onOpenChange={(o) => { if (!o) { setAll(false); } setOpen(o); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Birdie Multiplier?</AlertDialogTitle>
            <AlertDialogDescription>
              Both sides made a birdie on hole {hole}. Should the birdie multiplier count
              {unanswered.length > 0 ? ` for ${unanswered.map(g => g.name).join(', ')}` : ''}? You can change this on the hole later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setAll(false)}>No</AlertDialogCancel>
            <AlertDialogAction onClick={() => setAll(true)}>Yes</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

export default MutualBirdiePrompt;
