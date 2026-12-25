// Ball simulator. nextBall() is a pure function of the previous ball, so a restarted
// server continues the match from the last row in the database.
export const TEAMS = [
  { name: 'Mumbai Monsoon', players: ['Arjun Mehta', 'Kabir Rao', 'Vivaan Shah', 'Ishaan Nair', 'Reyansh Iyer', 'Aditya Sen', 'Dhruv Patil', 'Neel Joshi', 'Sameer Khan', 'Tanish Gill', 'Yash Verma'] },
  { name: 'Chennai Cyclones', players: ['Rohan Pillai', 'Karthik Das', 'Manav Reddy', 'Aryan Bose', 'Pranav Menon', 'Harsh Kulkarni', 'Siddharth Roy', 'Nikhil Jain', 'Farhan Ali', 'Varun Bhat', 'Deepak Yadav'] },
];
export const MAX_BALLS = 120; // 20 overs

export function nextBall(prev, rng = Math.random) {
  const fresh = !prev || prev.inningsEnd;
  const game = !prev ? 1 : prev.inningsEnd && prev.innings === 2 ? prev.game + 1 : prev.game;
  const innings = !prev ? 1 : prev.inningsEnd ? (prev.innings === 1 ? 2 : 1) : prev.innings;
  const target = innings === 2 ? (fresh ? prev.total + 1 : prev.target) : null;
  const bat = TEAMS[innings - 1];
  const bowl = TEAMS[2 - innings];

  let { total, wickets, legalBalls, strikerIdx, nonStrikerIdx } = fresh
    ? { total: 0, wickets: 0, legalBalls: 0, strikerIdx: 0, nonStrikerIdx: 1 } : prev;

  const over = Math.floor(legalBalls / 6) + 1;
  const ball = (legalBalls % 6) + 1;
  const batter = bat.players[strikerIdx];
  const nonStriker = bat.players[nonStrikerIdx];
  const bowler = bowl.players[6 + ((over - 1) % 5)];

  let runsBat = 0, extras = 0, extraType = null, wicket = false;
  const kind = rng();
  if (kind < 0.04) { extraType = 'wide'; extras = 1; }
  else if (kind < 0.055) { extraType = 'noball'; extras = 1; runsBat = pickRuns(rng()); }
  else if (rng() < 0.05) wicket = true;
  else runsBat = pickRuns(rng());

  const legal = extraType === null;
  const runs = runsBat + extras;
  total += runs;
  if (legal) legalBalls += 1;

  let out = null;
  if (wicket) {
    out = batter;
    wickets += 1;
    if (wickets < 10) strikerIdx = wickets + 1; // next in the batting order
  }
  if (runsBat % 2 === 1) [strikerIdx, nonStrikerIdx] = [nonStrikerIdx, strikerIdx];
  const overComplete = legal && legalBalls % 6 === 0;
  if (overComplete) [strikerIdx, nonStrikerIdx] = [nonStrikerIdx, strikerIdx];

  const inningsEnd = wickets === 10 || legalBalls === MAX_BALLS || (target !== null && total >= target);
  let result = null;
  if (inningsEnd && innings === 2) {
    result = total >= target ? `${bat.name} won by ${10 - wickets} wickets`
      : total === target - 1 ? 'Match tied' : `${bowl.name} won by ${target - 1 - total} runs`;
  }

  return {
    type: 'ball', seq: (prev?.seq ?? 0) + 1, game, innings, over, ball, legal,
    battingTeam: bat.name, bowlingTeam: bowl.name, batter, nonStriker, bowler,
    runsBat, extras, extraType, runs, wicket, out,
    total, wickets, legalBalls, overs: oversText(legalBalls), runRate: runRate(total, legalBalls),
    target, result, overComplete, inningsEnd, strikerIdx, nonStrikerIdx,
  };
}

function pickRuns(r) {
  if (r < 0.35) return 0;
  if (r < 0.72) return 1;
  if (r < 0.82) return 2;
  if (r < 0.83) return 3;
  if (r < 0.94) return 4;
  return 6;
}

export const oversText = (legal) => `${Math.floor(legal / 6)}.${legal % 6}`;
export const runRate = (runs, legal) => (legal ? Number((runs / (legal / 6)).toFixed(2)) : 0);
