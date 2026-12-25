// Every number shown by the scorecard or "Ask the match" is computed here from stored balls.
import { runRate, oversText, MAX_BALLS } from './sim.js';

export function scorecard(balls, innings) {
  const list = balls.filter((b) => b.innings === innings);
  if (!list.length) return null;
  const batters = new Map();
  const bowlers = new Map();
  const batterRow = (name) => {
    if (!batters.has(name)) batters.set(name, { name, runs: 0, balls: 0, fours: 0, sixes: 0, out: false });
    return batters.get(name);
  };
  let extras = 0;
  for (const b of list) {
    const bat = batterRow(b.batter);
    batterRow(b.nonStriker);
    bat.runs += b.runsBat;
    if (b.extraType !== 'wide') bat.balls += 1;
    if (b.runsBat === 4) bat.fours += 1;
    if (b.runsBat === 6) bat.sixes += 1;
    if (b.wicket) batterRow(b.out).out = true;
    if (!bowlers.has(b.bowler)) bowlers.set(b.bowler, { name: b.bowler, legalBalls: 0, runs: 0, wickets: 0 });
    const bowl = bowlers.get(b.bowler);
    bowl.runs += b.runs;
    if (b.legal) bowl.legalBalls += 1;
    if (b.wicket) bowl.wickets += 1;
    extras += b.extras;
  }
  const last = list.at(-1);
  return {
    innings, team: last.battingTeam, total: last.total, wickets: last.wickets, overs: last.overs,
    runRate: runRate(last.total, last.legalBalls), extras, target: last.target, result: last.result,
    ballsLeft: MAX_BALLS - last.legalBalls, inningsEnd: last.inningsEnd,
    batting: [...batters.values()],
    bowling: [...bowlers.values()].map((b) => ({ ...b, overs: oversText(b.legalBalls) })),
  };
}

export const overRuns = (balls, innings, over) =>
  balls.filter((b) => b.innings === innings && b.over === over).reduce((sum, b) => sum + b.runs, 0);

export const topScorers = (card) => {
  const best = Math.max(...card.batting.map((b) => b.runs));
  return card.batting.filter((b) => b.runs === best);
};
export const bestBowler = (card) =>
  [...card.bowling].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
