import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { KEY, fresh, emptyDay, shift, shiftMonth, monthGrid, weekStart, nextCheckin, totals, waterTotal,
  hitList, consistency, streak, readBackup, load, save } from './model.mjs';

const memory = () => {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
};

test('load preserves serialized logs across separate app sessions', () => {
  const storage = memory();
  const state = load(storage);
  const day = state.days['2026-06-01'] = emptyDay();
  day.foods.push({ id: randomUUID(), meal: 'Lunch', name: 'Test meal', calories: 540, protein: 35, carbs: 45, fat: 12 });
  day.water.push({ id: randomUUID(), amount: 16 });
  save(storage, state);
  const reopened = load(storage);
  assert.deepEqual(reopened, state);
  assert.deepEqual(totals(reopened.days['2026-06-01']), { calories: 540, protein: 35, carbs: 45, fat: 12 });
  assert.equal(waterTotal(reopened.days['2026-06-01']), 16);
});

test('invalid restores reject without overwriting existing storage', () => {
  const storage = memory();
  save(storage, fresh());
  const original = storage.getItem(KEY);
  assert.throws(() => save(storage, { ...fresh(), version: 99 }), /unsupported/);
  const backup = fresh();
  backup.days['2026-02-30'] = emptyDay();
  assert.throws(() => save(storage, backup), /invalid daily entry/);
  assert.equal(storage.getItem(KEY), original);
  const valid = fresh();
  valid.days['2026-02-28'] = { ...emptyDay(), steps: 123 };
  save(storage, readBackup(JSON.parse(JSON.stringify(valid))));
  assert.equal(load(storage).days['2026-02-28'].steps, 123);
});

test('habits evaluate independently each day and honor rest and custom targets', () => {
  const state = fresh();
  const first = '2026-06-01';
  const second = shift(first, 1);
  const third = shift(second, 1);
  const habit = { id: randomUUID(), label: 'Mobility', target: 10, unit: 'min', since: first, until: third };
  state.habits.push(habit);
  state.days[first] = { ...emptyDay(), steps: state.profile.steps, workout: 'rest', habits: { [habit.id]: 10 } };
  state.days[second] = { ...emptyDay(), steps: state.profile.steps, workout: 'done', habits: { [habit.id]: 9 } };
  assert.equal(consistency(state, first), 38);
  assert.equal(streak(state, second, 'steps'), 2);
  assert.equal(streak(state, third, 'steps'), 2);
  assert.equal(consistency(state, third), 0);
  assert.equal(hitList(state, third).some(entry => entry.id === habit.id), false);
  assert.equal(hitList(state, first).find(entry => entry.id === 'workout').done, true);
});

test('week boundaries and check-in use local calendar days', () => {
  assert.equal(shift('2026-01-01', -1), '2025-12-31');
  assert.equal(weekStart('2026-06-07'), '2026-06-01');
  assert.equal(nextCheckin('2026-06-07', 1), '2026-06-08');
  assert.equal(nextCheckin('2026-06-08', 1), '2026-06-08');
});

test('month navigation and grids handle leap days and year boundaries', () => {
  assert.equal(shiftMonth('2026-01-31', -1), '2025-12-01');
  assert.equal(shiftMonth('2026-12-31', 1), '2027-01-01');
  const february = monthGrid('2024-02-29');
  assert.equal(february.length, 35);
  assert.deepEqual(february.slice(0, 5), [null, null, null, '2024-02-01', '2024-02-02']);
  assert.equal(february.filter(Boolean).at(-1), '2024-02-29');
  assert.equal(monthGrid('2026-03-01').length, 42);
});
