import { validateChallenge } from './challenge.mjs';
export const KEY = 'cut-daily';
export const VERSION = 6;
export const meals = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];
export const fields = {
  calories: ['Calories', 'kcal', 2000], protein: ['Protein', 'g', 100],
  carbs: ['Carbohydrates', 'g', 250], fat: ['Fat', 'g', 65],
  steps: ['Steps', 'steps', 8000], water: ['Water', 'oz', 64],
  workouts: ['Weekly workouts', 'sessions', 3], sleep: ['Sleep', 'hours', 8],
  start: ['Starting weight', 'lb', null], goal: ['Goal weight', 'lb', null],
  age: ['Age', 'years', null], height: ['Height', 'in', null]
};
export const macros = ['calories', 'protein', 'carbs', 'fat'];
export const defaults = { ...Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, value[2]])), sex: '', checkin: 1 };
export const fresh = () => ({ version: VERSION, profile: { ...defaults }, days: {}, hiddenGoals: [], habits: [], recipes: [], savedMeals: [], plans: {}, checkins: {}, templates: [], training: {}, measurements: {}, calorieTargets: {}, photos: {}, challenge: null, challengeHidden: false });
export const emptyDay = () => ({ foods: [], water: [], steps: 0, sleep: 0, workout: '', mealsLogged: false, weight: null, habits: {} });
export const dateKey = (date = new Date()) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
const localDate = key => new Date(key + 'T12:00:00');
export function shift(key, amount) {
  const date = localDate(key);
  date.setDate(date.getDate() + amount);
  return dateKey(date);
}
export function shiftMonth(key, amount) {
  const date = localDate(key.slice(0, 7) + '-01');
  date.setMonth(date.getMonth() + amount);
  return dateKey(date);
}
export function monthGrid(key) {
  const start = shiftMonth(key, 0);
  const end = shiftMonth(start, 1);
  const first = weekStart(start);
  const cells = [];
  for (let day = first; day < end; day = shift(day, 1)) {
    cells.push(day < start ? null : day);
  }
  while (cells.length % 7) cells.push(null);
  return cells;
}
const weekday = key => localDate(key).getDay();
export const weekStart = key => shift(key, -((weekday(key) + 6) % 7));
export const nextCheckin = (key, target) => shift(key, (target - weekday(key) + 7) % 7);
export const totals = day => Object.fromEntries(macros.map(key => [key, day.foods.reduce((sum, entry) => sum + entry[key], 0)]));
export const waterTotal = day => day.water.reduce((sum, entry) => sum + entry.amount, 0);
export const builtinGoals = ['calories','protein','steps','water','workout','sleep','meals'];
export function deleteHabit(state, id) {
  if (!state.habits.some(h => h.id === id)) throw Error('Habit no longer exists.');
  state.habits = state.habits.filter(h => h.id !== id);
  for (const day of Object.values(state.days)) delete day.habits[id];
}
export function hitList(state, key, includeHidden = false) {
  const day = state.days[key] ?? emptyDay();
  const profile = state.profile;
  const sum = totals(day);
  const numeric = (id, label, current, target, unit, done = current >= target) => ({ id, label, current, target, unit, done });
  return [
    numeric('calories', 'Stay near calorie target', sum.calories, profile.calories, 'kcal', Math.abs(sum.calories - profile.calories) <= profile.calories * 0.05),
    numeric('protein', 'Reach protein target', sum.protein, profile.protein, 'g'),
    numeric('steps', 'Reach step goal', day.steps, profile.steps, 'steps'),
    numeric('water', 'Reach water goal', waterTotal(day), profile.water, 'oz'),
    { id: 'workout', label: 'Workout or planned rest', done: Boolean(day.workout) },
    numeric('sleep', 'Get enough sleep', day.sleep, profile.sleep, 'hours'),
    { id: 'meals', label: 'Log all meals', done: day.mealsLogged },
    ...state.habits.filter(habit => habit.since <= key && (!habit.until || habit.until > key)).map(habit =>
      habit.target === null
        ? { ...habit, done: Boolean(day.habits[habit.id]) }
        : numeric(habit.id, habit.label, day.habits[habit.id] ?? 0, habit.target, habit.unit))
  ].filter(item => includeHidden || !state.hiddenGoals.includes(item.id));
}
export function consistency(state, key) {
  const list = hitList(state, key);
  if (!list.length) return 0;
  return Math.round(100 * list.filter(item => item.done).length / list.length);
}
export function streak(state, key, id) {
  let count = 0;
  if (!hitList(state, key).find(item => item.id === id)?.done) key = shift(key, -1);
  while (state.days[key] && hitList(state, key).find(item => item.id === id)?.done) {
    count++;
    key = shift(key, -1);
  }
  return count;
}
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const number = (value, min = 0, max = 1e7) => Number.isFinite(value) && value >= min && value <= max;
const string = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const validDate = key => typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key) && dateKey(localDate(key)) === key;
const id = value => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);
const unique = entries => new Set(entries.map(entry => entry.id)).size === entries.length;
const optional = new Set(['start', 'goal', 'age', 'height']);
export function validateProfile(profile) {
  return record(profile) && Object.keys(fields).every(key =>
    optional.has(key) && profile[key] === null || number(profile[key], 0.01) &&
    (!['steps', 'workouts', 'age'].includes(key) || Number.isInteger(profile[key])) &&
    (key !== 'workouts' || profile[key] <= 7) && (key !== 'sleep' || profile[key] <= 24)) &&
    ['', 'Male', 'Female', 'Other'].includes(profile.sex) &&
    Number.isInteger(profile.checkin) && number(profile.checkin, 0, 6);
}
export function batchNutrition(ingredients) {
  return Object.fromEntries(macros.map(key => [key,
    ingredients.reduce((total, ingredient) => total + ingredient.weight * ingredient[key] / 100, 0)
  ]));
}
export function portionNutrition(recipe, grams, total = batchNutrition(recipe.ingredients)) {
  return Object.fromEntries(macros.map(key => [key, total[key] * grams / recipe.cookedWeight]));
}
export function batchBalances(state) {
  const balances = new Map();
  for (const recipe of state.recipes) {
    for (const batch of recipe.batches) balances.set(batch, recipe.cookedWeight);
  }
  for (const day of Object.values(state.days)) {
    for (const food of day.foods) {
      if (food.prep) balances.set(food.prep.batch, balances.get(food.prep.batch) - food.prep.grams);
    }
  }
  return balances;
}
const gramsTolerance = 1e-7;
export function logPortion(state, date, recipeId, grams, meal, entryId) {
  if (!number(grams, .01)) throw Error('Enter a portion weight of at least 0.01 g.');
  const recipe = state.recipes.find(item => item.id === recipeId);
  if (!recipe) throw Error('This recipe is no longer available.');
  const balances = batchBalances(state);
  const batch = recipe.batches.find(batch => balances.get(batch) + gramsTolerance >= grams);
  if (!batch) throw Error('No prepared batch has enough for this portion.');
  const day = state.days[date] ??= emptyDay();
  day.foods.push({ id: entryId, name: recipe.name, meal, ...portionNutrition(recipe, grams),
    prep: { batch, grams } });
}
export function validateRecipe(recipe) {
  return record(recipe) && id(recipe.id) && string(recipe.name, 100) &&
    number(recipe.cookedWeight, .01) && Number.isInteger(recipe.containers) &&
    number(recipe.containers, 1, 1000) && recipe.cookedWeight / recipe.containers >= .01 && Array.isArray(recipe.ingredients) &&
    number(recipe.ingredients.length, 1, 100) && recipe.ingredients.every(ingredient =>
      record(ingredient) && string(ingredient.name, 100) && number(ingredient.weight, .01) &&
      macros.every(key => number(ingredient[key]))) &&
    Object.values(batchNutrition(recipe.ingredients)).every(total => number(total)) &&
    Array.isArray(recipe.batches) && recipe.batches.length > 0 && recipe.batches.every(id);
}
export const ratings = ['hunger', 'energy', 'performance', 'sleep'];
export const foodSnapshot = food => ({ name: food.name, ...Object.fromEntries(macros.map(key => [key, food[key]])) });
export function previousMeal(state, key, meal) {
  const prior = Object.keys(state.days).filter(date => date < key).sort().reverse()
    .find(date => state.days[date].foods.some(food => food.meal === meal));
  return prior ? state.days[prior].foods.filter(food => food.meal === meal).map(foodSnapshot) : [];
}
export function recentFoods(state, key) {
  const foods = new Map();
  for (const date of Object.keys(state.days).filter(date => date <= key).sort().reverse()) {
    for (const entry of [...state.days[date].foods].reverse()) {
      const food = foodSnapshot(entry);
      const token = JSON.stringify({ ...food, name: food.name.toLowerCase() });
      if (!foods.has(token)) foods.set(token, food);
      if (foods.size === 12) return [...foods.values()];
    }
  }
  return [...foods.values()];
}
export function weekReport(state, end) {
  const dates = Array.from({ length: 7 }, (_, index) => shift(end, index - 6));
  const entries = dates.filter(date => state.days[date]);
  const foodDays = entries.filter(date => state.days[date].foods.length > 0);
  const weighIns = Object.keys(state.days).filter(date => date <= end && state.days[date].weight !== null).sort();
  const earlier = weighIns.filter(date => date < dates[0]).at(-1);
  const latest = weighIns.filter(date => date >= dates[0]).at(-1);
  const average = (days, value) => days.length ? days.reduce((sum, date) => sum + value(date), 0) / days.length : null;
  return {
    weightChange: earlier && latest ? state.days[latest].weight - state.days[earlier].weight : null,
    nutrition: Object.fromEntries(macros.map(key => [key, average(foodDays, date => totals(state.days[date])[key])])),
    foodDays: foodDays.length, trackedDays: entries.length,
    steps: average(entries, date => state.days[date].steps),
    water: average(entries, date => waterTotal(state.days[date])),
    workouts: entries.filter(date => state.days[date].workout === 'done').length,
    consistency: average(dates, date => consistency(state, date))
  };
}
export function parseStepImport(text, fallback) {
  const match = /^(?:(\d{4}-\d{2}-\d{2})\s*,\s*)?(\d+)$/.exec(text.trim());
  const date = match?.[1] ?? fallback;
  const steps = Number(match?.[2]);
  if (!validDate(date) || !Number.isInteger(steps) || !number(steps)) {
    throw Error('Paste a whole step count or YYYY-MM-DD,steps.');
  }
  return { date, steps };
}
export function readBackup(input) {
  if (!record(input)) throw Error('Choose a valid Cut / Daily backup.');
  if (input.version === 1) input = { ...input, version: 2, recipes: [] };
  if (input.version === 2) input = { ...input, version: 3, savedMeals: [], plans: {}, checkins: {} };
  if (input.version === 3) input = { ...input, version: 4, templates: [], training: {}, measurements: {}, calorieTargets: {}, photos: {} };
  if (input.version === 4) input = { ...input, version: 5, challenge: null, challengeHidden: false };
  if (input.version === 5) input = { ...input, version: 6, hiddenGoals: [] };
  if (input.version !== VERSION) throw Error('This backup uses an unsupported data version.');
  const { challenge, challengeHidden, hiddenGoals } = input;
  if (!Array.isArray(hiddenGoals) || new Set(hiddenGoals).size !== hiddenGoals.length ||
    !hiddenGoals.every(id => builtinGoals.includes(id))) throw Error('Invalid checklist settings.');
  if (!validateChallenge(challenge) || typeof challengeHidden !== 'boolean' || (challengeHidden && challenge !== null)) throw Error('The challenge data is invalid.');
  const { profile, days, habits, recipes, savedMeals, plans, checkins, templates, training, measurements, calorieTargets, photos } = input;
  const validSet = entry => record(entry) && id(entry.id) && string(entry.name, 100) &&
    Number.isInteger(entry.reps) && number(entry.reps, 1, 1000) && number(entry.weight);
  const validCardio = entry => record(entry) && id(entry.id) && string(entry.name, 100) &&
    number(entry.minutes, .01, 1440) && number(entry.distance);
  const dated = (items, check) => record(items) && Object.entries(items).every(([date, item]) => validDate(date) && check(item));
  if (!Array.isArray(templates) || !templates.every(template => record(template) && id(template.id) &&
      string(template.name, 100) && Array.isArray(template.sets) && template.sets.length > 0 &&
      template.sets.every(validSet) && unique(template.sets)) || !unique(templates) ||
      !dated(training, item => record(item) && Array.isArray(item.sets) && item.sets.every(validSet) &&
        unique(item.sets) && Array.isArray(item.cardio) && item.cardio.every(validCardio) && unique(item.cardio)) ||
      !dated(measurements, item => record(item) && Object.keys(item).length > 0 &&
        Object.entries(item).every(([key, value]) => ['waist', 'chest', 'hips'].includes(key) && number(value, .01, 300))) ||
      !dated(calorieTargets, value => number(value, .01)) ||
      !dated(photos, value => typeof value === 'string' && value.length <= 160000 &&
        /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) || Object.keys(photos).length > 12) {
    throw Error('Workout, measurement, or calorie target data is invalid.');
  }
  if (!Array.isArray(savedMeals) || !savedMeals.every(meal => record(meal) && id(meal.id) &&
    string(meal.name, 100) && Array.isArray(meal.foods) && meal.foods.length > 0 &&
    meal.foods.every(food => record(food) && string(food.name, 100) && macros.every(key => number(food[key])))) ||
    !unique(savedMeals) || !record(plans) || !Object.entries(plans).every(([date, slots]) =>
      validDate(date) && record(slots) && Object.entries(slots).every(([meal, plan]) =>
        meals.includes(meal) && string(plan, 200))) ||
    !record(checkins) || !Object.entries(checkins).every(([date, checkin]) =>
      validDate(date) && record(checkin) && number(checkin.weight, .01) &&
      ratings.every(key => Number.isInteger(checkin[key]) && number(checkin[key], 1, 5)) &&
      typeof checkin.notes === 'string' && checkin.notes.length <= 2000)) {
    throw Error('The meal library, plans, or check-ins are invalid.');
  }
  if (!Array.isArray(recipes) || !recipes.every(validateRecipe) || !unique(recipes)) {
    throw Error('The backup contains invalid recipes.');
  }
  const batchIds = recipes.flatMap(recipe => recipe.batches);
  const knownBatches = new Set(batchIds);
  if (knownBatches.size !== batchIds.length) throw Error('The backup contains duplicate batch IDs.');
  if (!validateProfile(profile) || !record(days) || !Array.isArray(habits) ||
      !habits.every(h => record(h) && id(h.id) && string(h.label, 60) && validDate(h.since) &&
        (h.until === null || validDate(h.until) && h.until >= h.since) &&
        (h.target === null && h.unit === '' || number(h.target, 0.01) && string(h.unit, 20))) ||
      !unique(habits)) throw Error('The profile or habit definitions are invalid.');
  const habitIds = new Map(habits.map(habit => [habit.id, habit]));
  for (const [key, day] of Object.entries(days)) {
    if (!validDate(key) || !record(day) || !Array.isArray(day.foods) || !Array.isArray(day.water) ||
        !day.foods.every(food => record(food) && id(food.id) && string(food.name, 100) &&
          meals.includes(food.meal) && macros.every(macro => number(food[macro])) &&
          (food.barcode === undefined || typeof food.barcode === 'string' && /^\d{8,14}$/.test(food.barcode)) &&
          (food.prep === undefined || record(food.prep) && knownBatches.has(food.prep.batch) &&
            number(food.prep.grams, .01))) ||
        !day.water.every(entry => record(entry) && id(entry.id) && number(entry.amount, 0.01)) ||
        !unique(day.foods) || !unique(day.water) || !number(day.steps) || !Number.isInteger(day.steps) ||
        !number(day.sleep, 0, 24) || !['', 'done', 'rest'].includes(day.workout) ||
        typeof day.mealsLogged !== 'boolean' || !(day.weight === null || number(day.weight, 0.01)) ||
        !record(day.habits) || !Object.entries(day.habits).every(([key, value]) => {
          const habit = habitIds.get(key);
          return habit && (habit.target === null ? typeof value === 'boolean' : number(value));
        })) throw Error('The backup contains an invalid daily entry.');
  }
  const restored = { version: VERSION, profile, days, hiddenGoals, habits, recipes, savedMeals, plans, checkins, templates, training, measurements, calorieTargets, photos, challenge, challengeHidden };
  if ([...batchBalances(restored).values()].some(grams => grams < -gramsTolerance)) {
    throw Error('The backup contains a batch with more grams logged than prepared.');
  }
  return restored;
}
export function load(storage) {
  const raw = storage.getItem(KEY);
  return raw === null ? fresh() : readBackup(JSON.parse(raw));
}
export function save(storage, state) {
  storage.setItem(KEY, JSON.stringify(readBackup(state)));
}


// One food per line. Never infer missing macros or import a summary row.
export function parseFoodLog(text) {
  if (typeof text !== 'string' || text.length > 12000) throw Error('Paste up to 12,000 characters.');
  const lines = text.trim().replace(/^```(?:text)?[ \t]*\r?\n/i,'').replace(/\r?\n```$/,'').split(/\r?\n/).filter(line=>line.trim());
  if (!lines.length || lines.length > 50) throw Error('Paste between 1 and 50 food entries.');
  return lines.map((line,index)=>{
    const parts = line.trim().replace(/^\||\|$/g,'').split('|').map(part=>part.trim());
    const [category,name,...amounts] = parts;
    const meal = meals.find(m=>m.toLowerCase()===category.toLowerCase());
    const fail = msg => { throw Error('Line '+(index+1)+': '+msg); };
    if (!meal || parts.length!==6) fail('Use Breakfast, Lunch, Dinner or Snack, then food name, calories, protein, carbs and fat separated by |.');
    if (!name || name.length>100 || /^(?:daily |day |meal |grand )?totals?\b|^remaining\b/i.test(name)) fail('Use a food name up to 100 characters. Omit totals.');
    const food={meal,name};
    amounts.forEach((amount,i)=>{
      const raw=amount.replace(i===0 ? /\s*(?:kcal|cal|calories)$/i : /\s*g$/i,'');
      if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,3})?$/.test(raw)) fail('Check '+macros[i]+'. Enter a nonnegative number.');
      const value=Number(raw.replaceAll(',',''));
      if (value>(i===0?30000:5000)) fail('Check the portion and units for '+macros[i]+'.');
      food[macros[i]]=value;
    });
    return food;
  });
}
export function duplicateFood(foods, item) {
  return foods.some(f=>f.meal===item.meal && f.name.trim().toLowerCase()===item.name.toLowerCase()
    && macros.every(key=>f[key]===item[key]));
}
