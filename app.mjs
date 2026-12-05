import { KEY, meals, fields, macros, fresh, emptyDay, dateKey, shift, shiftMonth, monthGrid, weekStart, nextCheckin, totals, waterTotal, hitList, consistency, streak, readBackup, validateProfile, load, save, batchNutrition, portionNutrition, batchBalances, logPortion, validateRecipe } from './model.mjs';

const app = document.querySelector('#app');
const nav = document.querySelector('#nav');
const notice = document.querySelector('#notice');
const pages = { Today: '⌂', Nutrition: '▤', Training: '◇', Progress: '↗', Profile: '○' };
const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const format = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const dateLabel = (key, options = { weekday: 'long', month: 'short', day: 'numeric' }) =>
  new Date(key + 'T12:00:00').toLocaleDateString(undefined, options);
let page = 'Today';
let selected = dateKey();
let calendarMonth = shiftMonth(selected, 0);
let followsToday = true;
let editing = null;
let messageTimer;
let storageError = '';
let state = initialize();
function initialize() {
  try { return load(localStorage); }
  catch {
    storageError = 'Local data could not be opened. Export the stored data before restoring a valid backup.';
    return fresh();
  }
}

const safe = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const n = value => format.format(value);
const section = (title, body) => '<section class="card"><h2>' + title + '</h2>' + body + '</section>';
const action = (label, name, value = '', attrs = '') =>
  '<button type="button" data-action="' + name + '" data-value="' + safe(value) + '" ' + attrs + '>' + label + '</button>';
const input = (label, name, value, attrs = '') =>
  '<label>' + label + '<input name="' + name + '" value="' + safe(value) + '" ' + attrs + '></label>';
const numeric = (label, name, value, min = 0, max = 10000000, step = 'any', required = true) =>
  input(label, name, value, 'type="number" inputmode="' + (step === 1 ? 'numeric' : 'decimal') +
    '" min="' + min + '" max="' + max + '" step="' + step + '"' + (required ? ' required' : ''));
const submit = label => '<button class="primary">' + label + '</button>';
const bar = (label, current, goal) => '<progress aria-label="' + safe(label) + '" max="' + goal +
  '" value="' + Math.min(current, goal) + '"></progress>';
const options = (items, current) => items.map(([value, label]) => '<option value="' + safe(value) + '"' +
  (value === current ? ' selected' : '') + '>' + safe(label) + '</option>').join('');
const select = (label, name, items, current) => '<label>' + label + '<select name="' + name + '">' +
  options(items, current) + '</select></label>';
const checked = value => value ? ' checked' : '';
const latestWeight = key => Object.keys(state.days).filter(date => date <= key && state.days[date].weight !== null)
  .sort().at(-1);
function notify(message) {
  notice.textContent = message;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => { notice.textContent = ''; }, 4600);
}
function commit(change, message, recover = false) {
  if (storageError && !recover) throw Error(storageError);
  const next = recover ? fresh() : load(localStorage);
  change(next);
  save(localStorage, next);
  state = next;
  storageError = '';
  render();
  notify(message);
}
function editDay(change, message) {
  commit(next => change(next.days[selected] ??= emptyDay()), message);
}
function weigh(key) {
  const latest = latestWeight(key);
  return latest ? state.days[latest].weight : state.profile.start;
}
function metric(label, current, goal, unit) {
  return section(label, '<div class="stat">' + n(current) + '</div><small>of ' + n(goal) + ' ' + unit +
    '</small>' + bar(label, current, goal));
}
function macroSummary(sum) {
  return macros.slice(1).map(key => '<div class="item"><div class="row"><strong>' + fields[key][0] +
    '</strong><small>' + n(sum[key]) + ' g · ' + remaining(sum[key], state.profile[key], 'g') + '</small></div>' +
    bar(fields[key][0], sum[key], state.profile[key]) + '</div>').join('');
}
function remaining(current, goal, unit) {
  return n(Math.abs(goal - current)) + ' ' + unit + (current > goal ? ' over' : ' left');
}
function workoutCount(key) {
  const start = weekStart(key);
  return Object.entries(state.days).filter(([date, day]) => date >= start && date <= shift(start, 6) && day.workout === 'done').length;
}
function foodForm(food = {}) {
  return '<form data-form="food" class="stack"><div class="form-grid">' +
    input('Food name', 'name', food.name, 'required maxlength="100"') +
    select('Meal', 'meal', meals.map(meal => [meal, meal]), food.meal ?? 'Breakfast') +
    macros.map(key => numeric(fields[key][0] + ' (' + fields[key][1] + ')', key, food[key] ?? '')).join('') +
    '</div><div class="actions">' + submit(food.id ? 'Save changes' : 'Log food') +
    (food.id ? action('Cancel', 'cancel') : '') + '</div></form>';
}
function waterCard(day) {
  const current = waterTotal(day);
  return section('Water', '<div class="row"><strong>' + n(current) + ' / ' + n(state.profile.water) + ' oz</strong>' +
    (day.water.length ? action('Undo last', 'undo-water') : '') + '</div>' + bar('Water', current, state.profile.water) +
    '<div class="actions">' + [8, 16, 24, 32].map(amount => action('+' + amount + ' oz', 'water', amount)).join('') +
    '</div><form class="actions" data-form="water">' + numeric('Custom ounces', 'amount', '', .01) + submit('Add water') + '</form>');
}
function habitMarkup(item) {
  const days = streak(state, selected, item.id);
  const custom = state.habits.some(habit => habit.id === item.id);
  let controls = '';
  if ((custom && item.target === null) || item.id === 'meals') {
    controls = '<label class="check"><input type="checkbox" data-check="' + item.id + '"' + checked(item.done) + '> Complete</label>';
  }
  if (custom && item.current !== undefined) {
    controls = '<form class="actions" data-form="habit-value" data-id="' + item.id + '">' +
      numeric('Total ' + safe(item.unit), 'amount', item.current) + submit('Save') + '</form>';
  }
  return '<div class="item"><div class="row"><strong>' + safe(item.label) + '</strong><small>' +
    (item.done ? '✓ Complete' : 'Open') + (days ? ' · ' + days + '-day streak' : '') + '</small></div>' +
    (item.current !== undefined ? '<small>' + n(item.current) + ' / ' + n(item.target) + ' ' + safe(item.unit) +
      '</small>' + bar(item.label, item.current, item.target) : '') + controls + '</div>';
}
function calendar() {
  const end = dateKey();
  const month = dateLabel(calendarMonth, { month: 'long', year: 'numeric' });
  const controls = '<div class="row calendar-header"><h3 aria-live="polite">' + safe(month) + '</h3><div class="actions">' +
    action('‹', 'month', -1, 'aria-label="Previous month"') +
    action('›', 'month', 1, 'aria-label="Next month"' + (calendarMonth >= shiftMonth(end, 0) ? ' disabled' : '')) +
    '</div></div>';
  return section('Consistency calendar', controls + '<div class="calendar">' +
    ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(label => '<small>' + label + '</small>').join('') +
    monthGrid(calendarMonth).map(date => {
      if (!date) return '<span aria-hidden="true"></span>';
      const day = Number(date.slice(-2));
      if (date > end) return '<span class="future-day">' + day + '</span>';
      const hasLog = Boolean(state.days[date]);
      const score = hasLog ? consistency(state, date) + '%' : '–';
      return action(day + '<small>' + score + '</small>', 'pick', date,
        'aria-label="' + safe(dateLabel(date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) +
        ' ' + (hasLog ? score : 'no entries')) + '" aria-pressed="' + (date === selected) + '"');
    }).join('') + '</div>');
}
function today(day) {
  const goal = state.profile.calories;
  const sum = totals(day);
  const current = weigh(selected);
  const { start, goal: target } = state.profile;
  const weightProgress = current !== null && start && target && start !== target
    ? Math.max(0, Math.min(100, Math.round((current - start) / (target - start) * 100))) : null;
  return '<section class="card hero" aria-label="Calories"><div class="ring" style="--percent:' +
    Math.min(sum.calories / goal * 100, 100) + '%"><div><strong>' + n(sum.calories) +
    '</strong><small>kcal eaten</small></div></div><div><h2>Calories</h2><p class="accent">' +
    remaining(sum.calories, goal, 'kcal') + '</p><small>' + n(goal) + ' kcal target</small></div></section>' +
    section('Macros', macroSummary(sum)) +
    '<div class="grid">' + metric('Steps', day.steps, state.profile.steps, 'steps') +
    metric('Weekly workouts', workoutCount(selected), state.profile.workouts, 'sessions') + '</div>' +
    section('Training today', trainingButtons(day)) + waterCard(day) +
    section('Weight', '<p class="stat">' + (current === null ? '–' : n(current) + ' lb') + '</p>' +
    (weightProgress === null ? '<small>Set starting and goal weights in Profile.</small>' :
      '<small>' + weightProgress + '% toward ' + n(target) + ' lb</small>' + bar('Weight goal', weightProgress, 100))) +
    section('Daily hit list · ' + consistency(state, selected) + '%', hitList(state, selected).map(habitMarkup).join('') +
    '<small>Calories count within 5% of target. Planned rest completes the training habit.</small>') +
    section('Weekly check-in', '<p>' + dateLabel(nextCheckin(selected, state.profile.checkin)) + '</p>') +
    section('Quick meal logging', foodForm()) + calendar();
}
function prepNutrition(sum) {
  return macros.map(key => n(sum[key]) + ' ' + fields[key][1] +
    (key === 'calories' ? '' : ' ' + fields[key][0].toLowerCase())).join(' · ');
}
function ingredientRow() {
  return '<fieldset data-ingredient class="form-grid"><legend>Ingredient</legend>' +
    input('Name', 'ingredientName', '', 'required maxlength="100"') +
    numeric('Ingredient weight (g)', 'weight', '', .01) +
    macros.map(key => numeric(fields[key][0] + ' per 100 g (' + fields[key][1] + ')', key, 0)).join('') +
    action('Remove ingredient', 'remove-ingredient') + '</fieldset>';
}
function draftRecipe(form) {
  const fields = form.elements;
  const ingredients = [...form.querySelectorAll('[data-ingredient]')].map(row => {
    const inputs = row.elements;
    return { name: inputs.ingredientName.value.trim(), weight: Number(inputs.weight.value),
      ...Object.fromEntries(macros.map(key => [key, Number(inputs[key].value)])) };
  });
  return { name: fields.recipeName.value.trim(), cookedWeight: Number(fields.cookedWeight.value),
    containers: Number(fields.containers.value), ingredients };
}
function updateRecipePreview(form) {
  const recipe = draftRecipe(form);
  const preview = form.querySelector('output');
  if (!recipe.ingredients.every(ingredient => ingredient.weight > 0)) {
    preview.textContent = 'Add an ingredient weight to calculate nutrition.';
    return;
  }
  const total = batchNutrition(recipe.ingredients);
  const lines = ['Batch: ' + prepNutrition(total)];
  if (recipe.cookedWeight > 0) {
    if (recipe.containers > 0) {
      const grams = recipe.cookedWeight / recipe.containers;
      lines.push('Each container (' + n(grams) + ' g): ' + prepNutrition(portionNutrition(recipe, grams, total)));
    }
    const grams = Number(form.elements.previewWeight.value);
    if (grams > 0) lines.push('Custom portion (' + n(grams) + ' g): ' + prepNutrition(portionNutrition(recipe, grams, total)));
  }
  preview.textContent = lines.join('\n');
}
function prepCard() {
  const balances = batchBalances(state);
  const recipes = state.recipes.map(recipe => {
    const available = recipe.batches.map(batch => Math.max(0, balances.get(batch)));
    const grams = recipe.cookedWeight / recipe.containers;
    const containersLeft = available.reduce((count, balance) => count + Math.floor((balance + 1e-7) / grams), 0);
    const gramsLeft = available.reduce((total, balance) => total + balance, 0);
    const canLog = Math.max(...available) >= .01;
    return '<div class="item stack"><div class="row"><h3>' + safe(recipe.name) + '</h3>' +
      action('Prepare another batch', 'prepare', recipe.id) + '</div><div><strong>' + n(gramsLeft) + ' g remaining</strong>' +
      '<p class="muted">' + containersLeft + ' full containers available · ' + n(grams) + ' g per container</p>' +
      '<small>Per container: ' + prepNutrition(portionNutrition(recipe, grams)) + '</small></div>' +
      (canLog ? '<form data-form="portion" data-id="' + recipe.id + '" class="stack"><div class="form-grid">' +
        select('Meal', 'meal', meals.map(meal => [meal, meal]), 'Lunch') +
        numeric('Custom portion (g)', 'grams', '', .01, Math.max(...available)) + '</div><output aria-live="polite"></output><div class="actions">' +
        action('Log one container', 'container', recipe.id, containersLeft ? '' : 'disabled') +
        submit('Log custom portion') + '</div></form>' : '') + '</div>';
  }).join('');
  return section('Meal prep', '<details><summary>Calculate and save a batch</summary><form class="stack" data-form="recipe">' +
    input('Recipe name', 'recipeName', '', 'required maxlength="100"') +
    '<p class="muted">Enter each ingredient’s weight and the nutrition per 100 g from its label.</p>' +
    '<div class="stack" data-ingredients>' + ingredientRow() + '</div><div>' + action('Add ingredient', 'add-ingredient') +
    '</div><div class="form-grid">' + numeric('Cooked batch weight (g)', 'cookedWeight', '', .01) +
    numeric('Number of containers', 'containers', 1, 1, 1000, 1) +
    numeric('Preview a custom portion (g)', 'previewWeight', '', .01, 10000000, 'any', false) +
    '</div><output aria-live="polite">Add an ingredient weight to calculate nutrition.</output><div>' +
    submit('Save recipe and batch') + '</div></form></details>' + recipes);
}
function nutrition(day) {
  return section('Daily totals', '<p><strong>' + n(totals(day).calories) + ' kcal</strong> · ' +
    remaining(totals(day).calories, state.profile.calories, 'kcal') + '</p>' + macroSummary(totals(day))) +
    section(editing ? 'Edit food' : 'Log a food', foodForm(day.foods.find(food => food.id === editing))) +
    meals.map(meal => section(meal, day.foods.filter(food => food.meal === meal).map(food =>
      '<div class="item row"><div><strong>' + safe(food.name) + '</strong><br><small>' + n(food.calories) + ' kcal · ' +
      n(food.protein) + ' P · ' + n(food.carbs) + ' C · ' + n(food.fat) + ' F' +
      (food.prep ? ' · ' + n(food.prep.grams) + ' g prepared' : '') + '</small></div><div class="actions">' +
      action('Edit', 'edit', food.id) + action('Delete', 'delete', food.id) + '</div></div>').join('') ||
      '<p class="muted">No entries yet.</p>')).join('') + prepCard();
}
function trainingButtons(day) {
  return '<div class="actions">' + [['done', 'Workout done'], ['rest', 'Planned rest'], ['', 'Clear']].map(([value, label]) =>
    action(label, 'workout', value, 'aria-pressed="' + (day.workout === value && value !== '') + '"')).join('') + '</div>';
}
function training(day) {
  return section('Workout status', trainingButtons(day)) +
    metric('Weekly workouts', workoutCount(selected), state.profile.workouts, 'sessions') +
    section('Steps and sleep', '<form class="stack" data-form="activity"><div class="form-grid">' +
    numeric('Daily step total', 'steps', day.steps, 0, 10000000, 1) +
    numeric('Sleep (hours)', 'sleep', day.sleep, 0, 24) + '</div><div>' + submit('Save activity') + '</div></form>');
}
function progress(day) {
  const history = Object.entries(state.days).sort(([a], [b]) => b.localeCompare(a)).slice(0, 30);
  return section('Weigh-in', '<form class="actions" data-form="weight">' +
    numeric('Weight (lb)', 'weight', day.weight, .01, 10000000, 'any', false) + submit('Save weigh-in') + '</form>') +
    calendar() + section('Recent history', history.map(([key, entry]) => '<div class="item"><strong>' + dateLabel(key) +
    '</strong><br><small>' + n(entry.steps) + ' steps · ' + n(waterTotal(entry)) + ' oz water · ' +
    (entry.weight === null ? '' : n(entry.weight) + ' lb · ') + consistency(state, key) + '% of habits</small></div>').join('') ||
    '<p class="muted">History appears as you log entries.</p>');
}
function profile() {
  const p = state.profile;
  const goals = Object.entries(fields).map(([key, [label, unit, fallback]]) =>
    numeric(label + ' (' + unit + ')', key, p[key], key === 'workouts' ? 1 : .01,
      key === 'workouts' ? 7 : key === 'sleep' ? 24 : 10000000,
      ['steps', 'workouts', 'age'].includes(key) ? 1 : 'any', fallback !== null)).join('');
  return section('Profile and goals', '<form class="stack" data-form="profile"><div class="form-grid">' + goals +
    select('Sex', 'sex', [['', 'Unspecified'], ...['Male', 'Female', 'Other'].map(value => [value, value])], p.sex) +
    select('Weekly check-in', 'checkin', weekdays.map((label, index) => [index, label]), p.checkin) +
    '</div><div>' + submit('Save goals') + '</div></form>') +
    section('Custom habits', '<form class="stack" data-form="habit"><div class="form-grid">' +
    input('Habit name', 'label', '', 'required maxlength="60"') +
    numeric('Target (blank for a checkbox)', 'target', '', .01, 10000000, 'any', false) +
    input('Unit (for numeric targets)', 'unit', '', 'maxlength="20"') + '</div><div>' + submit('Add habit') + '</div></form>' +
    state.habits.filter(habit => !habit.until).map(habit => '<div class="item row"><strong>' +
      safe(habit.label) + '</strong>' + action('Archive', 'archive', habit.id) + '</div>').join('')) +
    section('Local data', '<p>Keep a backup. Clearing browser data or losing this device can erase your entries. Backups contain personal information.</p>' +
    '<div class="stack">' + action('Export backup', 'export') +
    '<label>Restore backup (replaces local data)<input type="file" id="restore" accept=".json,application/json"></label>' +
    '<label>Import personal settings (keeps logs)<input type="file" id="settings" accept=".json,application/json"></label></div>');
}
function render() {
  const focused = document.activeElement;
  const focusAction = focused?.dataset.action;
  const focusValue = focused?.dataset.value;
  const checkedId = focused?.dataset.check;
  const day = state.days[selected] ?? emptyDay();
  const scenes = { Today: today, Nutrition: nutrition, Training: training, Progress: progress, Profile: profile };
  app.innerHTML = '<div class="page-head"><h1 tabindex="-1">' + page + '</h1>' +
    (page === 'Profile' ? '' : '<div class="actions date-control">' +
      action('‹', 'shift', -1, 'aria-label="Previous day"') + '<strong>' + dateLabel(selected) + '</strong>' +
      action('›', 'shift', 1, 'aria-label="Next day"' + (selected >= dateKey() ? ' disabled' : '')) +
      (selected !== dateKey() ? action('Today', 'today') : '') + '</div>') + '</div>' +
    (storageError ? '<p role="alert">' + safe(storageError) + '</p>' : '') + scenes[page](day);
  nav.innerHTML = Object.entries(pages).map(([name, icon]) =>
    action('<span aria-hidden="true">' + icon + '</span>' + name, 'page', name,
      page === name ? 'aria-current="page"' : '')).join('');
  if (focusAction && !focused.isConnected) {
    [...document.querySelectorAll('[data-action]')].find(button =>
      button.dataset.action === focusAction && button.dataset.value === focusValue)?.focus({ preventScroll: true });
  }
  if (checkedId && !focused.isConnected) {
    [...document.querySelectorAll('[data-check]')].find(box => box.dataset.check === checkedId)?.focus({ preventScroll: true });
  }
}
function changeDate(key) {
  selected = key;
  followsToday = key === dateKey();
  calendarMonth = shiftMonth(key, 0);
  editing = null;
  render();
}
const makeId = () => crypto.randomUUID();
function addWater(amount) {
  editDay(day => day.water.push({ id: makeId(), amount }), 'Water added.');
}
function download() {
  const raw = localStorage.getItem(KEY) ?? JSON.stringify(state, null, 2);
  const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'cut-daily-backup-' + dateKey() + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
const actions = {
  page(value) {
    page = value;
    editing = null;
    render();
    app.querySelector('h1').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  },
  shift: value => changeDate(Number(value) < 0 || selected < dateKey()
    ? shift(selected, Number(value)) : dateKey()),
  today: () => changeDate(dateKey()),
  month(value) {
    const next = shiftMonth(calendarMonth, Number(value));
    if (next <= shiftMonth(dateKey(), 0)) {
      calendarMonth = next;
      render();
    }
  },
  pick(value) {
    const top = app.querySelector('.calendar-header').getBoundingClientRect().top;
    changeDate(value);
    const updatedTop = app.querySelector('.calendar-header').getBoundingClientRect().top;
    window.scrollBy(0, updatedTop - top);
  },
  water: value => addWater(Number(value)),
  'undo-water': () => editDay(day => day.water.pop(), 'Last water entry removed.'),
  workout: value => editDay(day => { day.workout = value; }, 'Training status saved.'),
  edit(value) {
    editing = value;
    render();
    app.querySelector('[name="name"]').focus();
  },
  cancel() { editing = null; render(); },
  delete(value) {
    if (confirm('Delete this food entry?')) {
      if (editing === value) editing = null;
      editDay(day => { day.foods = day.foods.filter(food => food.id !== value); }, 'Food deleted.');
    }
  },
  archive(value) {
    commit(next => { next.habits.find(habit => habit.id === value).until = shift(dateKey(), 1); }, 'Habit archived for future days.');
  },
  'add-ingredient'(_, button) {
    const form = button.form;
    const list = form.querySelector('[data-ingredients]');
    if (list.children.length >= 100) throw Error('A recipe can contain up to 100 ingredients.');
    list.insertAdjacentHTML('beforeend', ingredientRow());
    list.lastElementChild.querySelector('input').focus();
    updateRecipePreview(form);
  },
  'remove-ingredient'(_, button) {
    const form = button.form;
    const list = form.querySelector('[data-ingredients]');
    if (list.children.length === 1) throw Error('Keep at least one ingredient.');
    button.closest('[data-ingredient]').remove();
    form.querySelector('[data-action="add-ingredient"]').focus();
    updateRecipePreview(form);
  },
  prepare(value) {
    commit(next => {
      const recipe = next.recipes.find(recipe => recipe.id === value);
      if (!recipe) throw Error('This recipe is no longer available.');
      recipe.batches.push(makeId());
    }, 'Another batch added.');
  },
  container(value, button) {
    commit(next => {
      const recipe = next.recipes.find(recipe => recipe.id === value);
      if (!recipe) throw Error('This recipe is no longer available.');
      logPortion(next, selected, value, recipe.cookedWeight / recipe.containers, button.form.elements.meal.value, makeId());
    }, 'Container logged.');
  },
  export: download
};
document.addEventListener('click', event => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  try { actions[button.dataset.action](button.dataset.value, button); }
  catch (error) { notify(error.message); }
});

const forms = {
  food(data) {
    const entry = { id: editing ?? makeId(), name: data.name.trim(), meal: data.meal,
      ...Object.fromEntries(macros.map(key => [key, Number(data[key])])) };
    if (!entry.name) throw Error('Enter a food name.');
    const previous = editing;
    editing = null;
    try {
      editDay(day => {
        if (previous) {
          const index = day.foods.findIndex(food => food.id === previous);
          if (index < 0) throw Error('This food entry was removed in another tab.');
          day.foods[index] = { ...day.foods[index], ...entry };
        } else day.foods.push(entry);
      }, previous ? 'Food updated.' : 'Food logged.');
    } catch (error) {
      editing = previous;
      throw error;
    }
  },
  recipe(_, form) {
    const recipe = { ...draftRecipe(form), id: makeId(), batches: [makeId()] };
    if (!validateRecipe(recipe)) {
      throw Error('Check ingredient names and weights, and use containers of at least 0.01 g.');
    }
    commit(next => next.recipes.push(recipe), 'Recipe and batch saved.');
  },
  portion(data, form) {
    commit(next => logPortion(next, selected, form.dataset.id, Number(data.grams), data.meal, makeId()), 'Portion logged.');
  },
  water: data => addWater(Number(data.amount)),
  activity: data => editDay(day => {
    day.steps = Number(data.steps);
    day.sleep = Number(data.sleep);
  }, 'Activity saved.'),
  weight: data => editDay(day => { day.weight = data.weight === '' ? null : Number(data.weight); }, 'Weigh-in saved.'),
  profile(data) {
    const profile = Object.fromEntries(Object.keys(fields).map(key => [key, data[key] === '' ? null : Number(data[key])]));
    commit(next => { next.profile = { ...profile, sex: data.sex, checkin: Number(data.checkin) }; }, 'Goals saved.');
  },
  habit(data) {
    const target = data.target === '' ? null : Number(data.target);
    const label = data.label.trim();
    const unit = target === null ? '' : data.unit.trim();
    if (!label || (target !== null && !unit)) throw Error('Give the habit a name and add a unit if it has a target.');
    commit(next => next.habits.push({ id: makeId(), label, unit, target, since: dateKey(), until: null }), 'Habit added.');
  },
  'habit-value': (data, form) => editDay(day => { day.habits[form.dataset.id] = Number(data.amount); }, 'Habit total saved.')
};
document.addEventListener('input', event => {
  const form = event.target.closest('form[data-form="recipe"]');
  if (form) updateRecipePreview(form);
  const portion = event.target.closest('form[data-form="portion"]');
  if (portion && event.target.name === 'grams') {
    const recipe = state.recipes.find(recipe => recipe.id === portion.dataset.id);
    const grams = Number(event.target.value);
    portion.querySelector('output').textContent = recipe && grams > 0 && Number.isFinite(grams)
      ? prepNutrition(portionNutrition(recipe, grams)) : '';
  }
});
document.addEventListener('submit', event => {
  const form = event.target;
  if (!form.dataset.form) return;
  event.preventDefault();
  try { forms[form.dataset.form](Object.fromEntries(new FormData(form)), form); }
  catch (error) { notify(error.message); }
});
document.addEventListener('change', async event => {
  const control = event.target;
  const id = control.dataset.check;
  try {
    if (id) editDay(day => {
      if (id === 'meals') day.mealsLogged = control.checked;
      else day.habits[id] = control.checked;
    }, 'Habit saved.');
    const file = control.files?.[0];
    if (!file || !['settings', 'restore'].includes(control.id)) return;
    const parsed = JSON.parse(await file.text());
    if (control.id === 'settings') {
      if (parsed.type !== 'cut-daily-profile' || !validateProfile(parsed.profile)) throw Error('Choose a valid personal settings file.');
      commit(next => { next.profile = parsed.profile; }, 'Personal settings imported.');
    } else {
      const restored = readBackup(parsed);
      if (confirm('Replace the data stored on this device with this backup?')) {
        commit(next => Object.assign(next, restored), 'Backup restored.', true);
      }
    }
  } catch (error) {
    if (id) control.checked = !control.checked;
    notify(error instanceof SyntaxError ? 'Choose a valid JSON file.' : error.message);
  } finally {
    if (control.type === 'file') control.value = '';
  }
});
const themeKey = 'cut-daily-theme';
function applyTheme() {
  try { document.documentElement.dataset.theme = localStorage.getItem(themeKey) === 'light' ? 'light' : 'dark'; }
  catch { document.documentElement.dataset.theme = 'dark'; }
}
document.querySelector('#theme').addEventListener('click', () => {
  const theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem(themeKey, theme); }
  catch { notify('The theme could not be saved on this device.'); }
});
window.addEventListener('storage', event => {
  if (event.key === KEY || event.key === null) {
    storageError = '';
    state = initialize();
    editing = null;
    render();
  }
  if (event.key === themeKey || event.key === null) applyTheme();
});
function followDate() {
  if (followsToday && selected !== dateKey()) changeDate(dateKey());
}
document.addEventListener('visibilitychange', followDate);
setInterval(followDate, 30000);
applyTheme();
render();
