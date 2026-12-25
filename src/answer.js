// "Ask the match": the LLM (or keyword rules) only picks WHICH question is being asked.
// The numbers are filled in here from stored balls, so the model cannot invent one.
import { TEAMS } from './sim.js';
import { scorecard, overRuns, topScorers, bestBowler } from './stats.js';

export const INTENTS = ['score', 'run_rate', 'top_scorer', 'top_wicket_taker', 'player_batting', 'player_bowling',
  'wickets', 'fours', 'sixes', 'extras', 'last_over', 'target', 'result', 'unknown'];

export const REFUSAL = "I can't answer that from this match's data. Try the score, run rate, top scorer, a player's figures, wickets, boundaries or the target.";

export const ALL_PLAYERS = TEAMS.flatMap((t) => t.players);

export function findPlayer(question) {
  const q = question.toLowerCase();
  const full = ALL_PLAYERS.find((p) => q.includes(p.toLowerCase()));
  if (full) return full;
  const words = q.split(/[^a-z]+/);
  return ALL_PLAYERS.find((p) => p.toLowerCase().split(' ').some((part) => words.includes(part))) ?? null;
}

// Things the stored balls can never answer. Checked before anything else.
export const unanswerable = (q) =>
  /\b(will|would|predict|chance|probability|likely|think|opinion|yesterday|previous (match|game)|last (match|game|season)|career|age|salary|toss|weather|pitch|umpire|captain|catch|catches|dropped|speed|kmph)\b/i.test(q);

export function keywordIntent(question) {
  const q = question.toLowerCase();
  const player = findPlayer(q);
  const innings = /first innings|1st innings/.test(q) ? 1 : /second innings|2nd innings/.test(q) ? 2 : null;
  const pick = (intent) => ({ intent, player, innings });
  if (player) return pick(/bowl|wicket|conced|economy|figures/.test(q) ? 'player_bowling' : 'player_batting');
  if (/top (run ?)?scorer|most runs|highest (run )?scorer|scored the most|best bat/.test(q)) return pick('top_scorer');
  if (/most wickets|wicket[- ]?taker|best bowl/.test(q)) return pick('top_wicket_taker');
  if (/run ?rate/.test(q)) return pick('run_rate');
  if (/last over|previous over/.test(q)) return pick('last_over');
  if (/target|need|chas|required/.test(q)) return pick('target');
  if (/who won|result|winner/.test(q)) return pick('result');
  if (/\bfours?\b/.test(q)) return pick('fours');
  if (/\bsix(es)?\b/.test(q)) return pick('sixes');
  if (/extras|wides?|no ?balls?/.test(q)) return pick('extras');
  if (/wickets?|fallen|\bout\b/.test(q)) return pick('wickets');
  if (/score|total|how many runs|overs/.test(q)) return pick('score');
  return pick('unknown');
}

export function answer(balls, { intent, player, innings }) {
  if (!balls.length) return 'No balls have been bowled yet.';
  const current = balls.at(-1).innings;
  const card = scorecard(balls, innings ?? current);
  if (!card) return 'That innings has not started yet.';
  const line = (b) => `${b.name} (${b.runs} off ${b.balls} balls)`;

  switch (intent) {
    case 'score': return `${card.team} are ${card.total}/${card.wickets} after ${card.overs} overs.`;
    case 'run_rate': return `${card.team}'s run rate is ${card.runRate}.`;
    case 'top_scorer': return `Top scorer for ${card.team}: ${topScorers(card).map(line).join(' and ')}.`;
    case 'top_wicket_taker': {
      const b = bestBowler(card);
      return b.wickets ? `${b.name} has the best figures: ${b.wickets}/${b.runs} in ${b.overs} overs.`
        : `No bowler has taken a wicket against ${card.team} yet.`;
    }
    case 'player_batting':
    case 'player_bowling': {
      if (!player) return REFUSAL;
      const key = intent === 'player_batting' ? 'batting' : 'bowling';
      for (const n of innings ? [innings] : [1, 2]) {
        const row = scorecard(balls, n)?.[key].find((r) => r.name === player);
        if (!row) continue;
        return key === 'batting'
          ? `${player} has ${row.runs} off ${row.balls} balls with ${row.fours} fours and ${row.sixes} sixes${row.out ? ' and is out' : ' and is not out'}.`
          : `${player} has ${row.wickets}/${row.runs} in ${row.overs} overs.`;
      }
      return `${player} has not ${key === 'batting' ? 'batted' : 'bowled'} in this match yet.`;
    }
    case 'wickets': return `${card.team} have lost ${card.wickets} wickets.`;
    case 'fours': return `${card.team} have hit ${card.batting.reduce((s, b) => s + b.fours, 0)} fours.`;
    case 'sixes': return `${card.team} have hit ${card.batting.reduce((s, b) => s + b.sixes, 0)} sixes.`;
    case 'extras': return `${card.team} have received ${card.extras} extra runs.`;
    case 'last_over': {
      const done = balls.filter((b) => b.innings === card.innings && b.overComplete).at(-1);
      return done ? `Over ${done.over} went for ${overRuns(balls, card.innings, done.over)} runs.`
        : 'No over has been completed in this innings yet.';
    }
    case 'target':
      if (card.innings === 1) return 'There is no target yet; this is the first innings.';
      if (card.inningsEnd) return `The target was ${card.target}. ${card.result}.`;
      return `${card.team} need ${card.target - card.total} runs from ${card.ballsLeft} balls (target ${card.target}).`;
    case 'result': return card.result ? `${card.result}.` : 'The match is still in progress.';
    default: return REFUSAL;
  }
}
