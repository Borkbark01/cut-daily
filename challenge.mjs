export const DURATION = 60;
export const statFields = {
  weight: ['Weight', 'lb'], bodyFat: ['Body fat', '%'], muscle: ['Muscle mass', 'lb'],
  leftArm: ['Left arm muscle', 'lb'], rightArm: ['Right arm muscle', 'lb'],
  leftLeg: ['Left leg muscle', 'lb'], rightLeg: ['Right leg muscle', 'lb']
};
export const hobbies = ['Badminton', 'Tennis', 'Dancing', 'Other'];
const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const number = (x, min, max) => Number.isFinite(x) && x >= min && x <= max;
const optional = (x, min, max) => x === null || number(x, min, max);
const text = (x, max) => typeof x === 'string' && x.trim().length > 0 && x.length <= max;
const dayMs = 86400000;
const timestamp = key => Date.parse(key + 'T00:00:00Z');
export const validDate = key => typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key) &&
  Number.isFinite(timestamp(key)) && new Date(timestamp(key)).toISOString().slice(0,10) === key;
export const challengeShift = (key, amount) => new Date(timestamp(key) + amount * dayMs).toISOString().slice(0,10);
export const challengeIndex = (challenge, date) => validDate(date) ? (timestamp(date) - timestamp(challenge.start)) / dayMs : -1;
export const challengeEnd = challenge => challengeShift(challenge.start, DURATION - 1);
export const withinChallenge = (challenge, date) => {
  const index = challengeIndex(challenge, date);
  return index >= 0 && index < DURATION;
};
export const emptyChallengeDay = () => ({ steps: null, water: null, fiber: null, workout: '', redMeat: false, sugar: false, hobbies: [], notes: '' });
export const emptyStats = () => Object.fromEntries(Object.keys(statFields).map(key => [key, null]));
export function newChallenge(start, names) {
  return {
    start,
    people: names.map(name => ({
      name: name.trim(), goals: { steps: 10000, workouts: 5, water: null, fiber: null, redMeat: true, sugar: true },
      startStats: emptyStats(), latestStats: emptyStats(), days: {}
    }))
  };
}
const validStats = stats => record(stats) && Object.keys(stats).length === Object.keys(statFields).length &&
  Object.keys(statFields).every(key => optional(stats[key], 0, key === 'bodyFat' ? 100 : 1000)) &&
  (stats.weight === null || stats.weight > 0);
const validDay = day => record(day) && optional(day.steps, 0, 200000) &&
  (day.steps === null || Number.isInteger(day.steps)) && optional(day.water, 0, 500) &&
  optional(day.fiber, 0, 500) && ['', 'done', 'rest'].includes(day.workout) &&
  typeof day.redMeat === 'boolean' && typeof day.sugar === 'boolean' &&
  Array.isArray(day.hobbies) && new Set(day.hobbies).size === day.hobbies.length &&
  day.hobbies.every(hobby => hobbies.includes(hobby)) &&
  typeof day.notes === 'string' && day.notes.length <= 500;
export function validateChallenge(challenge) {
  if (challenge === null) return true;
  return record(challenge) && validDate(challenge.start) && Array.isArray(challenge.people) &&
    challenge.people.length === 2 && challenge.people.every(person => {
      const g = person?.goals;
      return record(person) && text(person.name, 40) && record(g) &&
        number(g.steps, 1, 200000) && Number.isInteger(g.steps) &&
        number(g.workouts, 1, 7) && Number.isInteger(g.workouts) &&
        optional(g.water, 1, 500) && optional(g.fiber, 1, 500) &&
        typeof g.redMeat === 'boolean' && typeof g.sugar === 'boolean' &&
        validStats(person.startStats) && validStats(person.latestStats) &&
        record(person.days) && Object.entries(person.days).every(([date, day]) => withinChallenge(challenge, date) && validDay(day));
    });
}
export function weekProgress(challenge, person, date) {
  const index = challengeIndex(challenge, date);
  if (!withinChallenge(challenge, date)) return null;
  const week = Math.floor(index / 7);
  const start = challengeShift(challenge.start, week * 7);
  const length = Math.min(7, DURATION - week * 7);
  const end = challengeShift(start, length - 1);
  const count = Object.entries(person.days).filter(([key, day]) => key >= start && key <= end && day.workout === 'done').length;
  return { week: week + 1, start, end, length, count, goal: Math.ceil(person.goals.workouts * length / 7) };
}
export function dailyChallengeGoals(person, day = emptyChallengeDay()) {
  const g = person.goals;
  const goals = [{ key: 'steps', label: 'Steps', current: day.steps, target: g.steps, unit: 'steps', done: day.steps !== null && day.steps >= g.steps }];
  for (const [key, label, unit] of [['water','Water','oz'], ['fiber','Fiber','g']]) {
    if (g[key] !== null) goals.push({ key, label, unit, current: day[key], target: g[key], done: day[key] !== null && day[key] >= g[key] });
  }
  if (g.redMeat) goals.push({key:'redMeat', label:'Red-meat goal followed', done:day.redMeat});
  if (g.sugar) goals.push({key:'sugar', label:'Added-sugar goal followed', done:day.sugar});
  return goals;
}
export function deleteChallenge(state) {
  state.challenge = null;
  state.challengeHidden = false;
}
