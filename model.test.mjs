import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { KEY, fresh, emptyDay, shift, shiftMonth, monthGrid, weekStart, nextCheckin, totals, waterTotal,
  hitList, consistency, streak, readBackup, load, save, batchNutrition, portionNutrition, batchBalances, logPortion } from './model.mjs';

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

test('Phase 1 data migrates with its existing profile, meals and habits', () => {
  const original = fresh();
  const { recipes, ...previous } = original;
  previous.version = 1;
  previous.days['2026-06-01'] = { ...emptyDay(), steps: 1234 };
  previous.days['2026-06-01'].foods.push({
    id: randomUUID(), name: 'Example', meal: 'Snack', calories: 100, protein: 5, carbs: 5, fat: 5
  });
  assert.deepEqual(readBackup(previous), { ...previous, version: original.version, recipes: [], savedMeals: [], plans: {}, checkins: {}, templates: [], training: {}, measurements: {}, calorieTargets: {}, photos: {} });
});

test('recipe macros scale by cooked weight and inventory tracks each batch', () => {
  const state = fresh();
  const recipe = {
    id: randomUUID(), name: 'Batch', cookedWeight: 600, containers: 3, batches: [randomUUID()],
    ingredients: [
      { name: 'A', weight: 200, calories: 100, protein: 5, carbs: 10, fat: 2 },
      { name: 'B', weight: 100, calories: 400, protein: 20, carbs: 40, fat: 10 }
    ]
  };
  state.recipes.push(recipe);
  const date = '2026-06-01';
  assert.deepEqual(batchNutrition(recipe.ingredients), { calories: 600, protein: 30, carbs: 60, fat: 14 });
  assert.deepEqual(portionNutrition(recipe, 300), { calories: 300, protein: 15, carbs: 30, fat: 7 });
  logPortion(state, date, recipe.id, 200, 'Lunch', randomUUID());
  assert.equal(batchBalances(state).get(recipe.batches[0]), 400);
  assert.throws(() => logPortion(state, date, recipe.id, 401, 'Lunch', randomUUID()), /enough/);
  recipe.batches.push(randomUUID());
  logPortion(state, date, recipe.id, 401, 'Dinner', randomUUID());
  assert.deepEqual([...batchBalances(state).values()], [400, 199]);
  const stored = readBackup(JSON.parse(JSON.stringify(state)));
  stored.days[date].foods.shift();
  assert.deepEqual([...batchBalances(stored).values()], [600, 199]);
  stored.days[date].foods[0].prep.grams = 700;
  assert.throws(() => readBackup(stored), /more grams/);
});

test('step import distinguishes a selected day from a dated total', async () => {
  const { parseStepImport } = await import('./model.mjs');
  assert.deepEqual(parseStepImport('2026-06-01, 10000', '2026-06-04'), { date: '2026-06-01', steps: 10000 });
  assert.deepEqual(parseStepImport('123', '2026-06-04'), { date: '2026-06-04', steps: 123 });
  assert.throws(() => parseStepImport('2026-02-30,500', '2026-06-04'), /whole step count/);
});

test('partner summary shares aggregate metrics only', async () => {
  const { partnerSummary } = await import('./partner.mjs');
  const state = fresh();
  const key = '2026-06-01';
  state.days[key] = { ...emptyDay(), steps: state.profile.steps, workout: 'done', weight: 145 };
  state.checkins[key] = { weight: 145, notes: 'Private' };
  assert.deepEqual(partnerSummary(state, key), {
    week_start: key, habit_rate: 29, steps_days: 1, water_days: 0, workouts: 1,
    workout_target: state.profile.workouts, checkin: true
  });
});

test('USDA conversion uses nutrient IDs, requires units, and preserves zero values', async () => {
  const { mapUsdaFood } = await import('./foods.mjs');
  const food = { description: 'Example', fdcId: 1, foodNutrients: [
    { nutrientId: 1008, value: 100, unitName: 'KCAL' },
    { nutrientId: 1003, value: 5, unitName: 'G' },
    { nutrientId: 1005, value: 20, unitName: 'g' },
    { nutrientId: 1004, value: 0, unitName: 'G' }
  ] };
  assert.deepEqual(mapUsdaFood(food), { name: 'Example', id: 1, calories: 100, protein: 5, carbs: 20, fat: 0 });
  assert.equal(mapUsdaFood({ ...food, foodNutrients: food.foodNutrients.slice(0, 3) }), null);
});


import { newChallenge, validateChallenge, challengeEnd, challengeShift, weekProgress, emptyChallengeDay, dailyChallengeGoals, deleteChallenge } from './challenge.mjs';

test('v4 backup migrates without changing regular fitness logs', () => {
  const { challenge, challengeHidden, ...old } = fresh();
  old.version = 4;
  old.days['2026-12-31'] = { ...emptyDay(), steps: 1200, weight: 200 };
  const migrated = readBackup(old);
  assert.equal(migrated.version, fresh().version);
  assert.deepEqual(migrated.days, old.days);
  assert.equal(migrated.challenge, null);
  assert.equal(migrated.challengeHidden, false);
});

test('challenge tracks two participants and persists independently; delete only removes challenge', () => {
  const storage = memory(), state = fresh();
  state.days['2027-01-01'] = { ...emptyDay(), steps: 321 };
  state.challenge = newChallenge('2027-01-01', ['Person A','Person B']);
  const [a,b] = state.challenge.people;
  a.goals.water = 70;
  a.goals.fiber = 25;
  a.startStats.weight = 200;
  a.latestStats.weight = 198;
  a.days['2027-01-01'] = { ...emptyChallengeDay(), steps: 10000, water: 70, fiber: 25, workout: 'done', redMeat: true, sugar: true, hobbies: ['Tennis'] };
  b.days['2027-01-01'] = { ...emptyChallengeDay(), workout: 'rest', steps: 5000 };
  assert.equal(dailyChallengeGoals(a,a.days['2027-01-01']).every(g => g.done), true);
  assert.equal(dailyChallengeGoals(b,b.days['2027-01-01']).every(g => g.done), false);
  assert.equal(weekProgress(state.challenge,a,'2027-01-01').count, 1);
  assert.equal(weekProgress(state.challenge,b,'2027-01-01').count, 0);
  save(storage,state);
  const reopened = load(storage);
  assert.deepEqual(reopened,state);
  deleteChallenge(reopened);
  save(storage,reopened);
  assert.equal(load(storage).challengeHidden,false);
  assert.equal(load(storage).challenge,null);
  assert.deepEqual(load(storage).days,state.days);
});

test('challenge dates include exactly 60 days and prorate final partial week', () => {
  const c = newChallenge('2027-01-01',['A','B']);
  assert.equal(challengeEnd(c),'2027-03-01');
  assert.deepEqual(weekProgress(c,c.people[0],challengeEnd(c)),{week:9,start:'2027-02-26',end:'2027-03-01',length:4,count:0,goal:3});
  assert.equal(weekProgress(c,c.people[0],challengeShift(c.start,60)),null);
  assert.equal(validateChallenge(c),true);
  c.people[0].days[challengeShift(c.start,60)] = emptyChallengeDay();
  assert.equal(validateChallenge(c),false);
});

test('rejects malformed challenge backup before replacing storage', () => {
  const storage = memory(), state = fresh();
  save(storage,state);
  const original = storage.getItem(KEY);
  state.challenge = newChallenge('2027-01-01',['A','B']);
  state.challenge.people[0].startStats.bodyFat = 110;
  assert.throws(() => save(storage,state), /challenge data/);
  assert.equal(storage.getItem(KEY),original);
});

import { deleteHabit, builtinGoals } from './model.mjs';
test('deleting an archived habit removes only its own past entries', () => {
  const a=randomUUID(), b=randomUUID(), storage=memory(), state=fresh();
  state.habits=[a,b].map(id=>({id,label:'Same name',since:'2026-03-01',until:id===a?'2026-03-04':null,target:null,unit:''}));
  for (const key of ['2026-03-01','2026-03-02']) state.days[key]={...emptyDay(),steps:925,habits:{[a]:true,[b]:false}};
  deleteHabit(state,a);
  save(storage,state);
  const reopened=load(storage);
  assert.deepEqual(reopened.habits.map(h=>h.id),[b]);
  for (const day of Object.values(reopened.days)) assert.deepEqual(day,{...emptyDay(),steps:925,habits:{[b]:false}});
  assert.throws(()=>deleteHabit(state,'water'));
});
test('v5 migration, hiding all checklist goals and restoring steps preserve raw logs',()=>{
  const {hiddenGoals,...old}=fresh();
  old.version=5;
  const key='2026-03-01';
  old.days[key]={...emptyDay(),steps:10000};
  const state=readBackup(old);
  assert.deepEqual(state.hiddenGoals,[]);
  state.hiddenGoals=[...builtinGoals];
  assert.equal(consistency(state,key),0);
  assert.equal(hitList(state,key).length,0);
  state.hiddenGoals=state.hiddenGoals.filter(id=>id!=='steps');
  assert.equal(consistency(readBackup(state),key),100);
  assert.throws(()=>readBackup({...state,hiddenGoals:['bogus']}));
});

import { invitePartner, acceptPartner, loadPartnerPair, syncPartner } from './partner.mjs';
test('two sample accounts use a six-digit code and sharing needs an active pair', async t => {
  const config = {url:'https://example.supabase.co',key:'fixture'};
  const a = {...config,access_token:'test-a'}, b = {...config,access_token:'test-b'};
  let paired = false;
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    const data = JSON.parse(options.body ?? '{}');
    if (url.endsWith('/invite_partner')) {
      assert.equal(options.headers.Authorization,'Bearer test-a');
      assert.equal(data.recipient_email,'b@example.org');
      return Response.json('012345');
    }
    if (url.endsWith('/accept_partner')) {
      assert.equal(options.headers.Authorization,'Bearer test-b');
      paired = data.inviter_email==='a@example.org' && data.invitation_code==='012345';
      return Response.json(paired);
    }
    assert.match(url,/partner_pairs/);
    return Response.json(paired ? [{id:'sample'}] : []);
  });
  assert.equal(await loadPartnerPair(a),null);
  await assert.rejects(syncPartner(a,null,{},true),/Connect/);
  const code = await invitePartner(a,'b@example.org');
  await assert.rejects(acceptPartner(b,'a@example.org','12345'),/six/);
  await assert.rejects(acceptPartner(b,'a@example.org','000000'),/Check/);
  await acceptPartner(b,'a@example.org',code);
  assert.equal(await loadPartnerPair(a),'sample');
  assert.equal(await loadPartnerPair(b),'sample');
});

import {parseFoodLog,duplicateFood} from './model.mjs';
test('pasted meals preserve portions, totals, decimals and existing diary items',()=>{
  const rows=parseFoodLog('lunch | Bowl | 500 kcal | 45 g | 53 | 12\r\nSnack | Yogurt | 120 | 15 | 13.5 | 0.5');
  assert.deepEqual(totals({foods:rows}),{calories:620,protein:60,carbs:66.5,fat:12.5});
  assert.equal(duplicateFood(rows,{...rows[0],name:'BOWL'}),true);
  assert.equal(duplicateFood(rows,{...rows[0],meal:'Dinner'}),false);
  assert.equal(parseFoodLog('Dinner | Plate | 1,020 | 80 | 85 | 40')[0].calories,1020);
  const state=fresh(), storage=memory();
  state.days['2027-01-01']={...emptyDay(),foods:rows.map(row=>({...row,id:randomUUID()}))};
  save(storage,state);
  assert.deepEqual(load(storage),state);
});
test('reject incomplete, negative, summary and mixed-invalid imports',()=>{
  for(const bad of ['', 'Lunch | Bowl | 200 | 20 | 30', 'Dinner | Test | 1 | -5 | 1 | 0','Snack | Total | 120 | 10 | 20 | 0','Lunch | Bowl | 200 | 20 | 30 | 1\ninvalid']) assert.throws(()=>parseFoodLog(bad));
});
