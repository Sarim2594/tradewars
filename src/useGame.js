import { useEffect, useRef, useState } from 'react';
import { useGameData } from './backend';

// Loads the game and keeps it fresh. Convex pushes every change to the screen as it happens.
export function useGame(isTeam) {
  return useGameData(isTeam);
}

// Server-corrected clock that ticks four times a second.
export function useNow(offsetRef) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(i);
  }, []);
  return now + offsetRef.current;
}

// Remembers the longest remaining time seen this round, so the timer ring knows its full length.
export function useRingTotal(round, remaining) {
  const max = useRef(900);
  const last = useRef(-1);
  if (last.current !== round) { last.current = round; max.current = Math.max(remaining, 1); }
  if (remaining > max.current) max.current = remaining;
  return max.current;
}
