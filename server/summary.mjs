import {ownerOf} from './merge.mjs';

const week = 7 * 24 * 60 * 60 * 1000;

export function summarize({ids, done, assignments, now = new Date()}) {
  const until = now.getTime();
  const since = until - week;
  const empty = () => ({total: 0, done: 0, lastWeek: 0});
  const all = empty();
  const unassigned = empty();
  const people = new Map(assignments.map(({author}) => [author, empty()]));
  for (const id of ids) {
    const finished = Boolean(done[id]);
    const time = Date.parse(done[id]);
    const recent = finished && time >= since && time <= until;
    for (const counts of [all, people.get(ownerOf(assignments, id)) ?? unassigned]) {
      counts.total += 1;
      if (finished) counts.done += 1;
      if (recent) counts.lastWeek += 1;
    }
  }
  return {
    total: all.total,
    done: all.done,
    remaining: all.total - all.done,
    lastWeek: all.lastWeek,
    people: [...people]
      .map(([author, counts]) => ({author, ...counts}))
      .sort((a, b) => b.done - a.done || a.author.localeCompare(b.author)),
    unassigned: {total: unassigned.total, done: unassigned.done},
  };
}
