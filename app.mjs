import { DURATION, statFields, hobbies, challengeShift, challengeIndex, challengeEnd, withinChallenge, emptyChallengeDay, newChallenge, weekProgress, dailyChallengeGoals, deleteChallenge } from './challenge.mjs';
import { searchUsda } from './foods.mjs';
import { invitePartner, acceptPartner, partnerSummary, partnerConfig, restorePartnerSession, storePartnerSession, signInPartner, renewPartner, loadPartnerPair, syncPartner, clearPartner } from './partner.mjs';
import { parseFoodLog, duplicateFood, deleteHabit, builtinGoals, KEY, meals, fields, macros, fresh, emptyDay, dateKey, shift, shiftMonth, monthGrid, weekStart, nextCheckin, totals, waterTotal, hitList, consistency, streak, readBackup, validateProfile, load, save, batchNutrition, portionNutrition, batchBalances, logPortion, validateRecipe, ratings, foodSnapshot, recentFoods, previousMeal, weekReport, parseStepImport } from './model.mjs';

const app = document.querySelector('#app');
const nav = document.querySelector('#nav');
const notice = document.querySelector('#notice');
const pages = { Today: '⌂', Nutrition: '▤', Training: '◇', Progress: '↗', Challenge: '⚑', Profile: '○' };
const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const format = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const dateLabel = (key, options = { weekday: 'long', month: 'short', day: 'numeric' }) =>
  new Date(key + 'T12:00:00').toLocaleDateString(undefined, options);
let page = 'Today';
let selected = dateKey();
let calendarMonth = shiftMonth(selected, 0);
let planDate = selected;
let followsToday = true;
let editing = null;
let messageTimer;
let storageError = '';
let state = initialize();
let partnerSession = restorePartnerSession(sessionStorage);
let sharedRows = [];
let paired = false;
let invitation = '';
let partnerStatus = '';
let sharing = false;
let syncInProgress = false;
let syncQueued = false;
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
const openPanels = new Set();
const panel = (id, title, content, hint = '') => '<details class="disclosure" data-panel="' + id + '"' +
  (openPanels.has(id) ? ' open' : '') + '><summary>' + title +
  (hint ? '<small>' + hint + '</small>' : '') + '</summary><div class="disclosure-body">' +
  content + '</div></details>';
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
  if (sharing) void refreshPartner();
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
  const barcode = input('Barcode', 'barcode', food.barcode, 'inputmode="numeric" pattern="[0-9]{8,14}" maxlength="14"') +
    (typeof window.BarcodeDetector === 'function' ?
      '<label>Scan a barcode photo<input type="file" accept="image/*" capture="environment" data-barcode-camera></label>' : '') +
    '<div>' + action('Look up barcode', 'barcode-lookup') + '</div>';
  return '<form data-form="food" class="stack"><div class="form-grid">' +
    input('Food name', 'name', food.name, 'required maxlength="100"') +
    select('Meal', 'meal', meals.map(meal => [meal, meal]), food.meal ?? 'Breakfast') +
    macros.map(key => numeric(fields[key][0] + ' (' + fields[key][1] + ')', key, food[key] ?? '')).join('') +
    '</div><div class="actions">' + submit(food.id ? 'Save changes' : 'Log food') +
    (food.id ? action('Cancel', 'cancel') : '') + '</div>' +
    (layout.extras.includes('barcode') ? panel('barcode', 'Barcode options', '<div class="stack">' + barcode + '</div>') : input('', 'barcode',food.barcode,'type="hidden"')) + '</form>';
}
function waterCard(day) {
  const current = waterTotal(day);
  const amounts = values => values.map(amount => action('+' + amount + ' oz', 'water', amount)).join('');
  return section('Water', '<p><strong>' + n(current) + ' of ' + n(state.profile.water) + ' oz</strong></p>' +
    bar('Water', current, state.profile.water) + '<div class="actions">' + amounts([8, 16]) +
    (day.water.length ? action('Undo last', 'undo-water') : '') + '</div>' +
    panel('water-options', 'Other amounts', '<div class="actions">' + amounts([24, 32]) +
      '</div><form class="actions" data-form="water">' + numeric('Custom ounces', 'amount', '', .01) + submit('Add water') + '</form>'));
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
function dateControls() {
  const label = dateLabel(selected, { weekday:'short', month:'short', day:'numeric', year:'numeric' });
  return '<div class="date-control"><div class="actions">' +
    action('‹', 'shift', -1, 'aria-label="Previous day"') +
    action(safe(label) + ' <span aria-hidden="true">▾</span>', 'toggle-dates', '',
      'id="date-toggle" aria-expanded="false" aria-controls="date-menu"') +
    action('›', 'shift', 1, 'aria-label="Next day"' + (selected >= dateKey() ? ' disabled' : '')) +
    (selected !== dateKey() ? action('Today', 'today') : '') +
    '</div><div id="date-menu" hidden role="group" aria-label="Choose a date"></div></div>';
}
function hideDates(focus = false) {
  const menu = document.getElementById('date-menu');
  if (!menu || menu.hidden) return;
  menu.hidden = true;
  const toggle = document.getElementById('date-toggle');
  toggle.setAttribute('aria-expanded', 'false');
  if (focus) toggle.focus({preventScroll:true});
}
function showDates(key, focus) {
  const menu = document.getElementById('date-menu');
  const today = dateKey(), latest = shiftMonth(today, 0);
  const start = key > latest ? latest : shiftMonth(key, 0);
  const year = start.slice(0,4), month = start.slice(5,7);
  const years = Array.from({length: Math.max(101, Number(latest.slice(0,4)) - Number(year) + 1)}, (_, i) => {
    const y = String(Number(latest.slice(0,4)) - i);
    return [y,y];
  });
  const months = Array.from({length:12}, (_,i) => {
    const value = String(i+1).padStart(2,'0');
    const date = year + '-' + value + '-01';
    return '<option value="' + value + '"' + (value === month ? ' selected' : '') +
      (date > latest ? ' disabled' : '') + '>' + safe(dateLabel(date,{month:'short'})) + '</option>';
  });
  menu.innerHTML = '<div class="month-controls">' +
    action('‹','browse-month',-1,'aria-label="Previous month"') +
    '<select aria-label="Month" id="jump-month">' + months.join('') + '</select>' +
    '<select aria-label="Year" id="jump-year">' + options(years,year) + '</select>' +
    action('›','browse-month',1,'aria-label="Next month"' + (start === latest ? ' disabled' : '')) +
    '</div><div class="calendar">' +
    ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d => '<small>' + d + '</small>').join('') +
    monthGrid(start).map(date => {
      if (!date) return '<span></span>';
      const day = Number(date.slice(-2));
      if (date > today) return '<span class="future-day">' + day + '</span>';
      return action(day,'jump-date',date,'aria-label="' + safe(dateLabel(date,{month:'long',day:'numeric',year:'numeric'})) +
        '" aria-pressed="' + (date === selected) + '"' + (date === today ? ' aria-current="date"' : ''));
    }).join('') + '</div><div class="row">' + action('Go to today','jump-date',today) + action('Close','toggle-dates') + '</div>';
  menu.hidden = false;
  menu.dataset.month = start;
  document.getElementById('date-toggle').setAttribute('aria-expanded','true');
  const target = menu.querySelector(focus);
  (target && !target.disabled ? target : menu.querySelector('#jump-month')).focus({preventScroll:true});
}
document.addEventListener('click', event => {
  if (!event.target.closest('.date-control')) hideDates();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') hideDates(true);
});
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
const layoutKey = 'cut-daily-layout-v1';
const widgets = {food:'Meals', macros:'Macro totals', water:'Water', steps:'Steps', workout:'Workout', habits:'Habit checklist', checkin:'Weekly check-in', calendar:'Calendar'};
const optionsLayout = {Training:'Training',Progress:'Progress',library:'Saved and recent meals',prep:'Meal prep',plan:'Meal planning',search:'Food search',barcode:'Barcode options'};
function presetLayout(full) {
  return {order:Object.keys(widgets), visible:full ? Object.keys(widgets) : ['food','water','steps','workout'],
    extras:full ? Object.keys(optionsLayout) : [], accent:'lime', large:false};
}
function readLayout() {
  try {
    const l = JSON.parse(localStorage.getItem(layoutKey));
    // Older layouts stored Challenge as an optional tab.
    if (Array.isArray(l?.extras)) l.extras = l.extras.filter(key => key !== 'Challenge');
    if (l && ['lime','sky','rose','violet'].includes(l.accent) && typeof l.large==='boolean' &&
      [l.order,l.visible,l.extras].every(a=>Array.isArray(a)&&new Set(a).size===a.length) &&
      l.order.length===Object.keys(widgets).length && l.order.every(k=>Object.hasOwn(widgets,k)) &&
      l.visible.every(k=>l.order.includes(k)) && l.extras.every(k=>Object.hasOwn(optionsLayout,k))) return l;
  } catch {}
  return presetLayout(false);
}
let layout = readLayout();
function updateLayout(next) {
  localStorage.setItem(layoutKey,JSON.stringify(next));
  layout=next;
  render();
}
function displaySettings() {
  const isPreset = full => ['visible','extras','order'].every(k=>JSON.stringify(layout[k])===JSON.stringify(presetLayout(full)[k]));
  const toggle = (group,key,label) => '<label class="check"><input type="checkbox" data-layout="'+group+'" value="'+key+'"'+checked(layout[group].includes(key))+'> '+label+'</label>';
  const cards = layout.order.map((key,i)=>'<div class="row item">'+toggle('visible',key,widgets[key])+
    '<div class="actions">'+['up','down'].map((dir,j)=>action(j?'↓':'↑','move-card',key,'aria-label="Move '+widgets[key]+' '+dir+'" data-dir="'+dir+'"'+
    ((!j&&i===0)||(j&&i===layout.order.length-1)?' disabled':''))).join('')+'</div></div>').join('');
  const extras = Object.entries(optionsLayout).map(([key,label])=>toggle('extras',key,label)).join('');
  return section('Your layout','<div class="grid">'+[false,true].map(full=>action(full?'Full':'Simple','layout-preset',full?'full':'simple','aria-pressed="'+isPreset(full)+'"')).join('')+'</div>'+
    '<small>Applies to this browser. Hidden cards keep their data and goals.</small>'+
    panel('layout-cards','Today cards',cards)+panel('layout-tools','Tabs and food tools',extras)+
    panel('layout-style','Appearance',select('Accent color','layoutColor',[['lime','Lime'],['sky','Sky'],['rose','Rose'],['violet','Violet']],layout.accent)+
    '<label class="check"><input type="checkbox" data-layout="large"'+checked(layout.large)+'> Larger text</label>'));
}
function today(day) {
  const sum=totals(day), p=state.profile, list=hitList(state,selected);
  const cards={
    food:()=>section('Meals','<div class="row"><strong class="stat">'+n(sum.calories)+' kcal</strong>'+action('Log food','page','Nutrition','class="primary"')+'</div>'+
      bar('Calories',sum.calories,p.calories)+'<div class="row"><small>'+remaining(sum.calories,p.calories,'kcal')+'</small><small>'+day.foods.length+' logged</small></div>'+
      panel('today-foods','What I ate',foodDiary(day))),
    macros:()=>section('Macros',macroSummary(sum)),
    water:()=>waterCard(day),
    steps:()=>section('Steps','<div class="row"><strong>'+n(day.steps)+' / '+n(p.steps)+'</strong>'+action('Update','edit-steps')+'</div>'+bar('Steps',day.steps,p.steps)+
      (quickSteps ? '<form class="actions" data-form="quick-steps">'+numeric('Daily total','steps',day.steps,0,10000000,1)+submit('Save steps')+'</form>':'')),
    workout:()=>section('Workout',trainingButtons(day)+'<small>'+workoutCount(selected)+' of '+p.workouts+' this week</small>'),
    habits:()=>panel('daily-goals','Daily checklist',section('Habits',list.map(habitMarkup).join('')||action('Manage habits','page','Profile')),list.filter(h=>h.done).length+' of '+list.length+' done'),
    checkin:()=>panel('today-checkin','Weekly check-in',checkinCard(),state.checkins[checkinDate()]?'Saved':dateLabel(nextCheckin(selected,p.checkin),{weekday:'short',month:'short',day:'numeric'})),
    calendar:()=>panel('today-calendar','Calendar',calendar())
  };
  return layout.order.filter(key=>layout.visible.includes(key)).map(key=>cards[key]()).join('')+
    '<div class="layout-link">'+action('Customize Today','customize')+'</div>';
}
let quickSteps=false;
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
  return section('Meal prep', '<details data-panel="recipe-editor"' + (openPanels.has('recipe-editor') ? ' open' : '') + '><summary>Calculate and save a batch</summary><form class="stack" data-form="recipe">' +
    input('Recipe name', 'recipeName', '', 'required maxlength="100"') +
    '<p class="muted">Enter each ingredient’s weight and the nutrition per 100 g from its label.</p>' +
    '<div class="stack" data-ingredients>' + ingredientRow() + '</div><div>' + action('Add ingredient', 'add-ingredient') +
    '</div><div class="form-grid">' + numeric('Cooked batch weight (g)', 'cookedWeight', '', .01) +
    numeric('Number of containers', 'containers', 1, 1, 1000, 1) +
    numeric('Preview a custom portion (g)', 'previewWeight', '', .01, 10000000, 'any', false) +
    '</div><output aria-live="polite">Add an ingredient weight to calculate nutrition.</output><div>' +
    submit('Save recipe and batch') + '</div></form></details>' + recipes);
}
function mealLibrary(day) {
  const recent = recentFoods(state, selected);
  const mealOptions = meals.map(name => [name, name]);
  const saved = state.savedMeals.map(meal => '<div class="item row"><strong>' + safe(meal.name) + '</strong>' +
    action('Remove', 'remove-saved', meal.id, 'aria-label="Remove ' + safe(meal.name) + ' from saved meals"') + '</div>').join('');
  const entryForm = (collection, rows, label) => rows.length ? '<form class="stack" data-form="' + collection + '"><div class="form-grid">' +
    select('Choose ' + label, 'item', rows, rows[0][0]) + select('Meal', 'meal', mealOptions, 'Lunch') +
    '</div><div>' + submit('Log ' + label) + '</div></form>' : '<p class="muted">Nothing to reuse yet.</p>';
  const save = day.foods.length ? '<form class="stack" data-form="save-meal"><div class="form-grid">' +
    input('Library name', 'name', '', 'required maxlength="100"') +
    select('Source meal', 'meal', mealOptions.filter(([meal]) => day.foods.some(food => food.meal === meal)), '') +
    '</div><div class="actions"><button class="primary" value="meal">Save whole meal</button>' +
    '<button class="primary" value="food">Save one food</button></div>' +
    select('Food to save individually', 'food', day.foods.map(food => [food.id, food.name]), '') + '</form>' : '';
  return section('Meal library', '<div class="stack">' +
    entryForm('log-saved', state.savedMeals.map(meal => [meal.id, meal.name]), 'saved item') +
    entryForm('log-recent', recent.map((food, index) => [String(index), food.name + ' · ' + n(food.calories) + ' kcal']), 'recent food') +
    '<form class="actions" data-form="copy-meal">' + select('Meal to copy', 'meal', mealOptions, 'Lunch') +
    submit('Copy most recent previous meal') + '</form>' + save + saved + '</div>');
}
function mealPlan() {
  return section('Meal plan', '<form class="stack" data-form="plan"><div class="form-grid">' +
    input('Plan date', 'planDate', planDate, 'type="date" required') +
    meals.map(meal => input(meal, meal, state.plans[planDate]?.[meal], 'maxlength="200"')).join('') +
    '</div><div>' + submit('Save meal plan') + '</div></form>');
}
const checkinDate = () => nextCheckin(shift(selected, -6), state.profile.checkin);
const ratingLabels = { hunger: 'Hunger', energy: 'Energy', performance: 'Gym performance', sleep: 'Sleep quality' };
function weeklySummary() {
  const report = weekReport(state, shift(checkinDate(), -1));
  const show = (value, unit) => value === null ? '—' : n(value) + ' ' + unit;
  const row = (label, value) => '<div class="row"><span>' + label + '</span><strong>' + value + '</strong></div>';
  return '<div class="stack">' +
    row('Weight change', show(report.weightChange, 'lb')) +
    macros.map(key => row('Average ' + fields[key][0].toLowerCase(), show(report.nutrition[key], fields[key][1]))).join('') +
    row('Average steps', show(report.steps, 'steps')) + row('Average water', show(report.water, 'oz')) +
    row('Workouts completed', String(report.workouts)) + row('Goal completion', n(report.consistency) + '%') +
    '<small>Seven days ending ' + dateLabel(shift(checkinDate(), -1)) + '. Nutrition averages use ' + report.foodDays +
    ' days with food entries. Steps and water use ' + report.trackedDays + ' days with any diary entries.</small></div>';
}
function checkinGuidance(date) {
  const periods = [21, 14, 7].map(offset => {
    const entries = Array.from({ length: 7 }, (_, index) => state.days[shift(date, index - offset)]).filter(Boolean);
    const weights = entries.filter(entry => entry.weight !== null).map(entry => entry.weight);
    const logged = entries.filter(entry => entry.mealsLogged && Math.abs(totals(entry).calories - state.profile.calories) <= state.profile.calories * .1).length;
    return weights.length >= 2 && logged >= 5 ? weights.reduce((sum, value) => sum + value, 0) / weights.length : null;
  });
  if (periods.includes(null)) return 'Keep your current target while you gather three weeks of consistent food logs and weigh-ins.';
  const change = periods[2] - periods[0];
  return Math.abs(change) < .5 ?
    'Your weekly averages have been fairly steady. Review portions and logging consistency before deciding whether to change your target.' :
    'Your weekly averages changed by ' + n(change) + ' lb over two weeks. Review the trend and keep your current target until you decide to adjust it.';
}
function checkinCard() {
  const date = checkinDate();
  const entry = state.checkins[date];
  const upcoming = nextCheckin(selected, state.profile.checkin);
  return section('Weekly check-in', '<p>' + dateLabel(date) + (entry ? ' · Saved' : '') + '</p>' +
    (upcoming !== date ? '<p class="muted">Next: ' + dateLabel(upcoming) + '</p>' : '') +
    '<details data-panel="checkin-form"' + (openPanels.has('checkin-form') ? ' open' : '') + '><summary>Check-in and weekly report</summary>' +
    '<form class="stack" data-form="checkin"><div class="form-grid">' +
    numeric('Morning weight (lb)', 'weight', entry?.weight ?? state.days[date]?.weight, .01) +
    ratings.map(key => numeric(ratingLabels[key] + ' (1–5)', key, entry?.[key] ?? '', 1, 5, 1)).join('') +
    '</div><small>1 means low and 5 means high.</small><label>Notes<textarea name="notes" maxlength="2000" rows="3">' +
    safe(entry?.notes) + '</textarea></label><div>' + submit('Save check-in') + '</div></form><hr>' +
    weeklySummary() + '<p class="muted">Current calorie target: ' + n(state.profile.calories) + ' kcal.</p><p class="muted">' + checkinGuidance(date) + '</p></details>');
}
function foodSearch() {
  return section('Search USDA FoodData Central', '<form class="stack" data-form="usda"><div class="form-grid">' +
    input('Food name or barcode', 'query', '', 'required maxlength="100"') +
    input('USDA API key', 'key', '', 'type="password" required autocomplete="off"') +
    '</div><small>Search sends the query and key to USDA. Results use nutrition per 100 g.</small><div>' +
    submit('Search USDA') + '</div><div id="usda-results" role="status"></div></form>');
}
function importPanel() {
  return panel('paste-food','Paste from ChatGPT',section('Import meals',
    '<form data-form="paste-food" class="stack"><label>One food per line<textarea name="log" maxlength="12000" rows="4" required placeholder="Lunch | Chicken bowl | 500 | 45 | 53 | 12"></textarea></label>'+
    '<small>Meal | Food | Calories | Protein (g) | Carbs (g) | Fat (g)</small>' +
    '<div class="actions">'+action('Copy instructions for ChatGPT','copy-format')+submit('Review entries')+'</div>'+
    '<output role="status"></output></form><div data-review></div>'));
}
const importPrompt = 'Format the new foods I just described for Cut / Daily. Estimate nutrition for the portions eaten, flag uncertainties outside the code block, and ask about missing portions when needed. Return one plain code block, one line per food or meal: Breakfast, Lunch, Dinner or Snack | food name | kcal | protein g | carbs g | fat g. Choose one meal category per line. Use numbers only for the last four fields. No headings, totals, bullets, or duplicate ingredients for a meal already included. Only include new entries for one day.';
function reviewFoodLog(form) {
  const target=form.nextElementSibling;
  target.replaceChildren();
  const items=parseFoodLog(form.elements.log.value);
  const date=selected, original=state.days[date]?.foods ?? [];
  const review=document.createElement('form');
  review.className='stack';
  review.innerHTML='<h3>'+safe(dateLabel(date,{month:'long',day:'numeric',year:'numeric'}))+'</h3>'+
    items.map((food,i)=>{
      const duplicate=duplicateFood(original,food)||duplicateFood(items.slice(0,i),food);
      return '<label class="check item"><input type="checkbox" '+checked(!duplicate)+'><span><strong>'+safe(food.name)+'</strong> · '+food.meal+
        '<br><small>'+safe(prepNutrition(food))+'</small>'+(duplicate?'<br><strong>Possible duplicate · skipped by default</strong>':'')+'</span></label>';
    }).join('')+'<output aria-live="polite"></output><button class="primary" type="submit"></button>';
  target.append(review);
  const boxes=[...review.querySelectorAll('input')], button=review.querySelector('button');
  const chosen=()=>items.filter((_,i)=>boxes[i].checked);
  function update() {
    const rows=chosen(), sum=totals({foods:[...original,...rows]});
    review.querySelector('output').textContent='Adding '+prepNutrition(totals({foods:rows}))+'\n\nDay after import\n'+
      macros.map(key=>fields[key][0]+' '+n(sum[key])+' '+fields[key][1]+' · '+remaining(sum[key],state.profile[key],fields[key][1])).join('\n');
    button.disabled=!rows.length;
    button.textContent='Add '+rows.length+(rows.length===1?' entry':' entries');
  }
  review.onchange=update;
  review.onsubmit=event=>{
    event.preventDefault();
    if(!review.isConnected || selected!==date || !chosen().length) return;
    try {
      const rows=chosen();
      commit(next=>{
        const day=next.days[date]??=emptyDay();
        if(JSON.stringify(day.foods)!==JSON.stringify(original)) throw Error('Diary changed. Review entries again.');
        day.foods.push(...rows.map(food=>({...food,id:makeId()})));
      },'Added '+rows.length+(rows.length===1?' entry':' entries')+' to '+dateLabel(date)+'.');
      app.querySelector('[data-panel="paste-food"]').open=false;
    } catch(error) {notify(error.message);}
  };
  update();
  review.scrollIntoView({block:'nearest'});
}

function foodActions(id) {
  return (page === 'Nutrition' ? action('Edit', 'edit', id) : '') + action('Delete', 'delete', id);
}
function foodDiary(day) {
  const diary = meals.map(meal => [meal, day.foods.filter(food => food.meal === meal)]).filter(([, foods]) => foods.length)
    .map(([meal, foods]) => '<h3>' + meal + '</h3>' + foods.map(food =>
      '<div class="item row"><div><strong>' + safe(food.name) + '</strong><br><small>' + n(food.calories) + ' kcal · ' +
      n(food.protein) + ' P · ' + n(food.carbs) + ' C · ' + n(food.fat) + ' F' +
      (food.prep ? ' · ' + n(food.prep.grams) + ' g prepared' : '') + '</small></div><div class="actions">' +
      foodActions(food.id) + '</div></div>').join('')).join('');
  return diary || '<p class="muted">No food logged for this day.</p>';
}
function nutrition(day) {
  const sum = totals(day);
  return (editing ? '' : importPanel()) + section(editing ? 'Edit food' : 'Log a food', foodForm(day.foods.find(food => food.id === editing))) +
    section('Food diary', foodDiary(day)) +
    panel('nutrition-totals', 'Nutrition totals', section('Daily totals', '<p><strong>' + n(sum.calories) +
      ' kcal</strong> · ' + remaining(sum.calories, state.profile.calories, 'kcal') + '</p>' + macroSummary(sum))) +
    (layout.extras.includes('prep') ? panel('meal-prep', 'Meal prep', prepCard()) : '') +
    (layout.extras.includes('library') ? panel('saved-meals', 'Saved and recent meals', mealLibrary(day)) : '') +
    (layout.extras.includes('plan') ? panel('meal-plan', 'Meal plan', mealPlan()) : '') +
    (layout.extras.includes('search') ? panel('food-search', 'Advanced: food database search', foodSearch()) : '');
}
function trainingButtons(day) {
  return '<div class="actions">' + [['done', 'Workout done'], ['rest', 'Planned rest'], ['', 'Clear']].map(([value, label]) =>
    action(label, 'workout', value, 'aria-pressed="' + (day.workout === value && value !== '') + '"')).join('') + '</div>';
}
let restEnds = 0;
let restTimer;
let exerciseFilter = '';
const trainingDay = () => ({ sets: [], cardio: [] });
function updateRestClock() {
  const output = app.querySelector('#rest-clock');
  if (!output) return;
  const seconds = Math.max(0, Math.ceil((restEnds - Date.now()) / 1000));
  output.textContent = seconds ? Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
    : restEnds ? 'Rest complete' : 'Ready';
}
function workoutDetails() {
  const log = state.training[selected] ?? trainingDay();
  const exercises = [...new Set(Object.entries(state.training).filter(([date]) => date <= selected)
    .flatMap(([, item]) => item.sets.map(set => set.name)))].sort();
  const exercise = exercises.includes(exerciseFilter) ? exerciseFilter : exercises[0];
  const history = exercise ? Object.entries(state.training).filter(([date]) => date <= selected).sort().flatMap(([date, item]) => {
    const matching = item.sets.filter(set => set.name === exercise);
    return matching.length ? [[date, Math.max(...matching.map(set => set.weight))]] : [];
  }) : [];
  const groups = [
    ...log.sets.map(set => [set, n(set.weight) + ' lb × ' + set.reps, 'remove-set']),
    ...log.cardio.map(entry => [entry, n(entry.minutes) + ' min · ' + n(entry.distance) + ' mi', 'remove-cardio'])
  ];
  const entries = groups.map(([item, detail, remove]) =>
    '<div class="row item"><span><strong>' + safe(item.name) + '</strong> · ' + detail + '</span>' +
    action('Remove', remove, item.id, 'aria-label="Remove ' + safe(item.name) + '"') + '</div>').join('');
  const templates = state.templates.length ? '<form class="stack" data-form="load-template">' +
    select('Workout template', 'template', state.templates.map(item => [item.id, item.name]), '') +
    '<div>' + submit('Load template') + '</div></form>' : '';
  return section('Workout details', '<div class="stack"><form class="stack" data-form="set"><div class="form-grid">' +
    input('Exercise', 'name', '', 'required maxlength="100"') + numeric('Reps', 'reps', '', 1, 1000, 1) +
    numeric('Weight (lb)', 'weight', 0) + '</div><div>' + submit('Log set') + '</div></form>' +
    '<form class="stack" data-form="cardio"><div class="form-grid">' +
    input('Cardio activity', 'name', '', 'required maxlength="100"') + numeric('Minutes', 'minutes', '', .01, 1440) +
    numeric('Distance (mi)', 'distance', 0) + '</div><div>' + submit('Log cardio') + '</div></form>' +
    entries + (log.sets.length ? '<form class="actions" data-form="save-template">' +
      input('Template name', 'name', '', 'required maxlength="100"') + submit('Save sets as template') + '</form>' : '') +
    templates + '<div class="actions"><strong id="rest-clock" role="status">Ready</strong>' +
    action('60 s rest', 'rest-timer', 60) + action('90 s rest', 'rest-timer', 90) +
    action('120 s rest', 'rest-timer', 120) + action('Stop', 'rest-timer', 0) + '</div></div>') +
    (history.length ? section('Strength history', select('Exercise history', 'exerciseHistory',
      exercises.map(name => [name, name]), exercise) + '<p>Heaviest logged set: ' +
      n(Math.max(...history.map(([, weight]) => weight))) + ' lb</p>' + trend(history.slice(-20), 'lb')) : '');
}
function trend(points, unit) {
  if (!points.length) return '<p class="muted">Log an entry to see your trend.</p>';
  const values = points.map(([, value]) => value);
  const low = Math.min(...values);
  const span = Math.max(...values) - low || 1;
  return '<div class="trend" aria-label="Interactive trend">' + points.map(([date, value]) =>
    action('●', 'trend-point', dateLabel(date) + ' · ' + n(value) + ' ' + unit,
      'style="--level:' + (90 - (value - low) / span * 90) + 'px" aria-label="' +
      safe(dateLabel(date) + ' ' + n(value) + ' ' + unit) + '"')).join('') +
    '</div><p class="muted">' + dateLabel(points[0][0], { month: 'short', day: 'numeric' }) + ' – ' +
    dateLabel(points.at(-1)[0], { month: 'short', day: 'numeric' }) + '</p>';
}
function training(day) {
  return section('Workout status', trainingButtons(day)) +
    metric('Weekly workouts', workoutCount(selected), state.profile.workouts, 'sessions') +
    section('Steps and sleep', '<form class="stack" data-form="activity"><div class="form-grid">' +
    numeric('Daily step total', 'steps', day.steps, 0, 10000000, 1) +
    numeric('Sleep (hours)', 'sleep', day.sleep, 0, 24) + '</div><div>' + submit('Save activity') + '</div></form>') +
    section('Import step total', '<form class="stack" data-form="steps">' +
      input('Paste steps or date and steps', 'steps', '', 'required maxlength="40" placeholder="YYYY-MM-DD,10000"') +
      '<div class="actions">' + (navigator.clipboard?.readText ? action('Paste clipboard', 'paste-steps') : '') + submit('Import steps') + '</div></form><small>The import replaces that day’s total.</small>') + workoutDetails();
}
function weightTrends() {
  const points = Object.entries(state.days).filter(([date, day]) => date <= selected && day.weight !== null)
    .sort().map(([date, day]) => [date, day.weight]);
  const weekly = new Map();
  for (const [date, weight] of points) {
    const week = weekStart(date);
    const weights = weekly.get(week) ?? [];
    weights.push(weight);
    weekly.set(week, weights);
  }
  const averages = [...weekly].filter(([, weights]) => weights.length >= 2).slice(-6);
  const p = state.profile;
  const current = weigh(selected);
  const show = value => value === null ? '—' : n(value) + ' lb';
  const summary = '<p>Starting ' + show(p.start) + ' · Current ' + show(current) + ' · Goal ' + show(p.goal) + '</p>' +
    (current !== null && p.start !== null ? '<p>Weight change: ' + show(current - p.start) + '</p>' : '') +
    (current !== null && p.goal !== null ? '<p>Distance to goal: ' + show(Math.abs(current - p.goal)) + '</p>' : '');
  const fraction = p.start !== null && p.goal !== null && p.start !== p.goal && current !== null
    ? (current - p.start) / (p.goal - p.start) : 0;
  const milestones = p.start !== null && p.goal !== null && p.start !== p.goal
    ? '<p>Milestones: ' + [.25, .5, .75, 1].map(level =>
      (fraction >= level ? '✓ ' : '') + n(p.start + (p.goal - p.start) * level) + ' lb').join(' · ') + '</p>' : '';
  const resting = current !== null && p.age >= 19 && p.age <= 78 && p.height && ['Male', 'Female'].includes(p.sex)
    ? 10 * current * .45359237 + 6.25 * p.height * 2.54 - 5 * p.age + (p.sex === 'Male' ? 5 : -161) : null;
  const maintenance = resting && resting > 0 ? '<p>Estimated maintenance: ' + n(Math.round(resting * 1.2 / 100) * 100) +
    '–' + n(Math.round(resting * 1.6 / 100) * 100) +
    ' kcal/day. This rough range applies two activity assumptions to a Mifflin–St Jeor resting estimate.</p>' : '';
  const currentMeasurements = state.measurements[selected] ?? {};
  return section('Weight trend', summary + milestones + maintenance + trend(points.slice(-20), 'lb') +
    averages.map(([date, weights]) => '<div class="row item"><span>Week of ' + dateLabel(date) + '</span><strong>' +
      n(weights.reduce((total, weight) => total + weight, 0) / weights.length) + ' lb average</strong></div>').join('')) +
    section('Body measurements', '<form data-form="measurements" class="stack"><div class="form-grid">' +
    ['waist', 'chest', 'hips'].map(key => numeric(key[0].toUpperCase() + key.slice(1) + ' (in)', key,
      currentMeasurements[key], .01, 300, 'any', false)).join('') +
    '</div><div>' + submit('Save measurements') + '</div></form>') +
    section('Progress photo', '<label>Add photo for the selected date<input id="progress-photo" type="file" accept="image/*"></label>' +
      '<small>Keep up to 12 compressed photos on this device. Your backup includes them.</small>' +
      (state.photos[selected] ? '<img class="progress-photo" alt="Your progress photo for ' + safe(dateLabel(selected)) +
        '" src="' + safe(state.photos[selected]) + '">' + action('Remove photo', 'remove-photo') : '')) +
    section('Calorie target history', Object.entries(state.calorieTargets).sort().reverse().slice(0, 12)
      .map(([date, target]) => '<div class="row item"><span>' + dateLabel(date) + '</span><strong>' + n(target) +
      ' kcal</strong></div>').join('') || '<p class="muted">Target changes appear here when you edit your goals.</p>');
}
function progress(day) {
  const history = Object.entries(state.days).sort(([a], [b]) => b.localeCompare(a)).slice(0, 30);
  return section('Weigh-in', '<form class="actions" data-form="weight">' +
    numeric('Weight (lb)', 'weight', day.weight, .01, 10000000, 'any', false) + submit('Save weigh-in') + '</form>') +
    weightTrends() + calendar() + section('Recent history', history.map(([key, entry]) => '<div class="item"><strong>' + dateLabel(key) +
    '</strong><br><small>' + n(entry.steps) + ' steps · ' + n(waterTotal(entry)) + ' oz water · ' +
    (entry.weight === null ? '' : n(entry.weight) + ' lb · ') + consistency(state, key) + '% of habits</small></div>').join('') ||
    '<p class="muted">History appears as you log entries.</p>');
}
function partnerCard() {
  if (!partnerSession) {
    return section('Partner sync', '<p>Connect to your private two-person Supabase project to compare weekly summaries.</p>' +
      '<form data-form="partner-login" class="stack">' +
      input('Supabase project URL', 'url', '', 'type="url" required') +
      input('Publishable key', 'key', '', 'required') +
      input('Email', 'email', '', 'type="email" autocomplete="username" required') +
      input('Password', 'password', '', 'type="password" autocomplete="current-password" required') +
      '<div>' + submit('Sign in') + '</div></form>');
  }
  if (!paired) return section('Connect with your partner',
    '<p>Both people need verified accounts in the same Supabase project.</p>' +
    '<form class="stack" data-form="invite-person">' +
    input('Partner email', 'email', '', 'type="email" required maxlength="254"') +
    submit('Generate six-digit code') + '</form>' +
    (invitation ? '<p>Share this code privately. It expires in 10 minutes.</p><output class="stat">' + safe(invitation) + '</output>' : '') +
    '<hr><form class="stack" data-form="join-partner">' +
    input('Email of the person who invited you','email','','type="email" required maxlength="254"') +
    input('Invitation code','code','','inputmode="numeric" required pattern="[0-9]{6}" maxlength="6"') +
    submit('Accept invitation') + '</form><p id="partner-status" role="status">' + safe(partnerStatus) + '</p>' +
    '<div class="actions">' + action('Check connection','sync-partner') + action('Sign out','partner-logout') + '</div>');
  const your = partnerSummary(state, dateKey());
  const other = sharedRows.find(row => row.user_id !== partnerSession.userId);
  const summary = row => row ? '<p>' + n(row.habit_rate) + '% habit completion</p><p>' +
    n(row.workouts) + ' / ' + n(row.workout_target) + ' workouts</p><p>' + n(row.steps_days) + ' step goal days · ' +
    n(row.water_days) + ' water goal days</p><p>' + (row.checkin ? 'Checked in' : 'Check-in open') + '</p>'
    : '<p class="muted">No shared summary this week.</p>';
  return section('Partner sync', '<div class="grid"><div><h3>You</h3>' + summary(your) + '</div><div><h3>Partner</h3>' +
    summary(other) + '</div></div><p>Share weekly totals for habits, steps, water, workouts and check-in completion.</p>' +
    '<p class="muted" role="status" id="partner-status">' + safe(partnerStatus) + '</p><div class="actions">' +
    action(sharing ? 'Pause sharing' : 'Start sharing', 'sharing') + action('Refresh comparison', 'sync-partner') +
    action('Delete my shared summaries', 'clear-partner') + action('Sign out', 'partner-logout') + '</div>');
}
async function refreshPartner() {
  if (!partnerSession) return;
  if (syncInProgress) {
    syncQueued = true;
    return;
  }
  syncInProgress = true;
  try {
    const original = partnerSession;
    const session = await renewPartner(original);
    if (partnerSession !== original) return;
    partnerSession = session;
    storePartnerSession(sessionStorage, session);
    const pair = await loadPartnerPair(session);
    if (partnerSession !== session) return;
    if (!pair) {
      sharing = false;
      if (paired) { paired = false; sharedRows = []; render(); }
      const status = app.querySelector('#partner-status');
      if (status) status.textContent = 'Waiting for a partner.';
      return;
    }
    paired = true;
    invitation = '';
    const rows = await syncPartner(session, pair, partnerSummary(state, dateKey()), sharing);
    if (partnerSession !== session) return;
    sharedRows = rows;
    partnerStatus = sharing ? 'Weekly summary synced.' : 'Partner comparison refreshed.';
    if (page === 'Profile') {
      const card = app.querySelector('#partner-area');
      const focused = document.activeElement?.dataset.action;
      card.innerHTML = partnerCard();
      if (focused) card.querySelector('[data-action="' + focused + '"]')?.focus({ preventScroll: true });
    }
  } catch (error) {
    partnerStatus = navigator.onLine ? error.message : 'Offline. Your local entries are saved.';
    const status = app.querySelector('#partner-status');
    if (status) status.textContent = partnerStatus;
  } finally {
    syncInProgress = false;
    if (syncQueued) {
      syncQueued = false;
      void refreshPartner();
    }
  }
}
let challengePerson = 0;
let challengeDate = dateKey();
const availableChallengeDate = challenge => {
  const today = dateKey(), end = challengeEnd(challenge);
  return today < challenge.start ? challenge.start : today > end ? end : today;
};
const optionalNumber = value => value === '' || value == null ? null : Number(value);
const challengeCheck = (label, name, value) => '<label class="check"><input type="checkbox" name="' + name + '"' + checked(value) + '> ' + safe(label) + '</label>';
function challengeSettings(person) {
  const g = person.goals;
  return panel('challenge-goals', 'Edit challenge goals', '<form class="stack" data-form="challenge-goals"><div class="form-grid">' +
    numeric('Daily steps', 'steps', g.steps, 1, 200000, 1) +
    numeric('Workouts per full week', 'workouts', g.workouts, 1, 7, 1) +
    numeric('Water goal (oz, optional)', 'water', g.water, 1, 500, 'any', false) +
    numeric('Fiber goal (g, optional)', 'fiber', g.fiber, 1, 500, 'any', false) + '</div>' +
    '<p class="muted">Set water and fiber goals suitable for you. Leave blank to log amounts without a target.</p>' +
    challengeCheck('Track my red-meat goal', 'redMeat', g.redMeat) +
    challengeCheck('Track my added-sugar goal', 'sugar', g.sugar) +
    '<div>' + submit('Save challenge goals') + '</div></form>');
}
function challengeStats(person) {
  const stats = ['startStats', 'latestStats'].map((key, i) => {
    const label = i ? 'Latest / final' : 'Starting';
    return panel('challenge-' + key, label + ' measurements', '<form class="stack" data-form="challenge-stats" data-snapshot="' + key + '"><div class="form-grid">' +
      Object.entries(statFields).map(([field,[name,unit]]) => numeric(name + ' (' + unit + ')', field, person[key][field],
        field === 'weight' ? .01 : 0, field === 'bodyFat' ? 100 : 1000, 'any', false)).join('') +
      '</div><div>' + submit('Save ' + label.toLowerCase() + ' stats') + '</div></form>');
  }).join('');
  const rows = Object.entries(statFields).map(([key,[label,unit]]) => {
    const a = person.startStats[key], b = person.latestStats[key], delta = a !== null && b !== null ? b-a : null;
    return '<div class="challenge-stat"><span>' + safe(label) + '</span><strong>' + (a === null ? '—' : n(a)) +
      '</strong><strong>' + (b === null ? '—' : n(b)) + '</strong><small>' +
      (delta === null ? '—' : (delta > 0 ? '+' : '') + n(delta) + (unit === '%' ? ' pp' : ' lb')) + '</small></div>';
  }).join('');
  return section('Starting vs. latest stats', '<p class="muted">Optional scale readings. Body fat and segment muscle values are estimates; use the same measuring method.</p>' +
    '<div class="challenge-stat stat-head"><small>Measurement</small><small>Start</small><small>Latest</small><small>Change</small></div>' +
    rows + stats);
}
function challengeScene() {
  const c = state.challenge;
  if (!c) return section('60-day challenge', '<p>Track two people independently over 60 days. Choose a start date and enter each participant’s name.</p>' +
    '<form class="stack" data-form="challenge-start"><div class="form-grid">' +
    input('Participant 1', 'first', '', 'required maxlength="40" placeholder="Your name"') +
    input('Participant 2', 'second', '', 'required maxlength="40" placeholder="Partner name"') +
    input('Start date', 'start', dateKey(), 'type="date" required') + '</div>' +
    '<p class="muted">Default challenge goals: 5 workouts per full week, 10,000 steps per day. Water and fiber targets are optional and editable. Hobby and nutrition goals are tracked separately.</p>' +
    '<div>' + submit('Start challenge') + '</div></form>' +
    '<p class="muted">Names, measurements and challenge logs stay on this device and in your exported backup.</p>');
  const today = dateKey(), end = challengeEnd(c);
  if (!withinChallenge(c, challengeDate)) challengeDate = availableChallengeDate(c);
  const p = c.people[challengePerson], d = p.days[challengeDate] ?? emptyChallengeDay(), idx = challengeIndex(c, challengeDate);
  const week = weekProgress(c, p, challengeDate);
  const elapsed = Math.max(0, Math.min(DURATION, challengeIndex(c, today)+1));
  const statuses = dailyChallengeGoals(p, d);
  const count = statuses.filter(goal => goal.done).length;
  const completedDays = Object.keys(p.days).length;
  const disabled = challengeDate > today;
  const endText = today > end ? 'Challenge ended · review your progress' : today < c.start ? 'Challenge starts soon' : 'Day ' + elapsed + ' of 60';
  const goals = statuses.map(g => '<div class="item"><div class="row"><strong>' + safe(g.label) + '</strong><small>' +
    (g.done ? '✓ Complete' : g.current === null ? 'Not logged' : 'Open') + '</small></div>' +
    (g.target ? '<small>' + (g.current === null ? '—' : n(g.current)) + ' / ' + n(g.target) + ' ' + safe(g.unit) + '</small>' + bar(g.label, g.current ?? 0, g.target) : '') + '</div>').join('');
  const dateControls = '<div class="actions challenge-dates">' +
    action('‹', 'challenge-shift', -1, 'aria-label="Previous challenge day"' + (idx === 0 ? ' disabled' : '')) +
    input('Log date', 'challengeDate', challengeDate, 'type="date" min="' + c.start + '" max="' + end + '"') +
    action('›', 'challenge-shift', 1, 'aria-label="Next challenge day"' + (idx === DURATION-1 ? ' disabled' : '')) +
    action('Today', 'challenge-today') + '</div>';
  const calendar = Array.from({length:DURATION}, (_,i) => {
    const key = challengeShift(c.start,i), entry = p.days[key], daily = dailyChallengeGoals(p, entry);
    const status = entry ? daily.filter(g=>g.done).length + '/' + daily.length : '–';
    return action((i+1) + '<small>' + status + '</small>', 'challenge-pick', key,
      'aria-label="Challenge day ' + (i+1) + ', ' + safe(dateLabel(key)) + ', ' + (entry ? status + ' goals' : 'no log') + '" aria-pressed="' + (key===challengeDate) + '"' +
      (entry && daily.every(g=>g.done) ? ' class="challenge-met"' : ''));
  }).join('');
  return section('60-day challenge', '<p class="muted">' + dateLabel(c.start, {month:'short',day:'numeric',year:'numeric'}) + ' – ' + dateLabel(end,{month:'short',day:'numeric',year:'numeric'}) + '</p>' +
    '<div class="stat">' + endText + '</div>' + bar('Challenge calendar progress',elapsed,DURATION) +
    '<div class="challenge-switch">' + c.people.map((person,i) => action(safe(person.name), 'challenge-person', i, 'aria-pressed="' + (i===challengePerson) + '"')).join('') + '</div>' +
    '<small>' + completedDays + ' of 60 days logged for ' + safe(p.name) + '</small>') +
    section('Week ' + week.week + ' · Workouts', '<div class="row"><strong class="stat">' + week.count + ' / ' + week.goal + '</strong><small>' + dateLabel(week.start,{month:'short',day:'numeric'}) + ' – ' + dateLabel(week.end,{month:'short',day:'numeric'}) + '</small></div>' +
    bar('Weekly workouts',week.count,week.goal) + '<small>Rest days do not count as workouts.' + (week.length < 7 ? ' Final partial-week goal is prorated.' : '') + '</small>') +
    section('Day ' + (idx+1) + ' · Daily hit list', dateControls + '<p class="muted">' + count + ' of ' + statuses.length + ' daily goals complete</p>' +
    goals + (disabled ? '<p>This day has not started yet.</p>' :
      '<form class="stack" data-form="challenge-day"><div class="form-grid">' +
      numeric('Steps', 'steps', d.steps, 0, 200000, 1, false) +
      numeric('Water (oz)', 'water', d.water, 0, 500, 'any', false) +
      numeric('Fiber (g)', 'fiber', d.fiber, 0, 500, 'any', false) +
      select('Workout status','workout',[['','Not logged'],['done','Workout completed'],['rest','Rest day']],d.workout) + '</div>' +
      '<h3>Nutrition habits</h3><small>These are personal goals, not required food restrictions.</small>' +
      (p.goals.redMeat ? challengeCheck('Followed my red-meat goal','redMeat',d.redMeat) : '') +
      (p.goals.sugar ? challengeCheck('Followed my added-sugar goal','sugar',d.sugar) : '') +
      '<h3>Hobbies</h3><div class="form-grid">' + hobbies.map((hobby,i)=>challengeCheck(hobby,'hobby'+i,d.hobbies.includes(hobby))).join('') + '</div>' +
      '<label>Notes<textarea maxlength="500" name="notes">' + safe(d.notes) + '</textarea></label>' +
      '<div class="actions">' + submit('Save day') + action('Copy regular log', 'challenge-copy', '', 'title="Copy this device’s steps, water and workout into the selected participant’s draft"') +
      (p.days[challengeDate] ? action('Clear this day', 'challenge-clear-day') : '') + '</div>' +
      '<small>Copy regular log fills this form only; review and save. It never writes to your normal fitness diary.</small></form>')) +
    challengeStats(p) +
    section('60-day calendar', '<p class="muted">Choose any day to view its entries. Fractions show completed daily goals; the weekly workout goal is separate.</p><div class="calendar challenge-calendar">' + calendar + '</div>') +
    section('Challenge settings', challengeSettings(p) +
      '<p class="muted">The challenge is local to this device. Both participants’ records are separate; existing partner sharing does not sync them.</p>' +
      '<div class="actions">' + action('Delete challenge', 'challenge-delete', '', 'class="danger"') + '</div>');
}

// Never include sign-in parameters, shared tokens or local logs.
const appLink = new URL('./', location.href).href;
function profile() {
  const p = state.profile;
  const goals = Object.entries(fields).map(([key, [label, unit, fallback]]) =>
    numeric(label + ' (' + unit + ')', key, p[key], key === 'workouts' ? 1 : .01,
      key === 'workouts' ? 7 : key === 'sleep' ? 24 : 10000000,
      ['steps', 'workouts', 'age'].includes(key) ? 1 : 'any', fallback !== null)).join('');
  return displaySettings() +
    panel('shortcuts','All tools','<div class="actions">'+action('Training','page','Training')+action('Progress','page','Progress')+
      action('Challenge','challenge-open')+'</div>'+panel('profile-review','Weekly check-in',checkinCard()))+
    panel('profile-targets','Profile and goals',section('Edit goals', '<form class="stack" data-form="profile"><div class="form-grid">' + goals +
    select('Sex', 'sex', [['', 'Unspecified'], ...['Male', 'Female', 'Other'].map(value => [value, value])], p.sex) +
    select('Weekly check-in', 'checkin', weekdays.map((label, index) => [index, label]), p.checkin) +
    '</div><div>' + submit('Save goals') + '</div></form>')) +
    panel('custom-list','Custom habits',section('Manage habits', '<form class="stack" data-form="habit"><div class="form-grid">' +
    input('Habit name', 'label', '', 'required maxlength="60"') +
    numeric('Target (blank for a checkbox)', 'target', '', .01, 10000000, 'any', false) +
    input('Unit (for numeric targets)', 'unit', '', 'maxlength="20"') + '</div><div>' + submit('Add habit') + '</div></form>' +
    '<p class="muted">Archive keeps your history. Delete permanently removes the habit and its entries.</p>' +
    state.habits.map(habit => '<div class="item row"><strong>' + safe(habit.label) + '</strong><div class="actions">' +
      (habit.until ? '<small>Archived</small>' : action('Archive', 'archive', habit.id)) +
      action('Delete', 'delete-habit', habit.id, 'class="danger"') + '</div></div>').join(''))) +
    panel('builtin-goals', 'Built-in checklist goals', section('Manage checklist',
      '<p>Remove a goal from the checklist and completion scores. Your logged data stays intact. Restore it here anytime.</p>' +
      hitList(state, dateKey(), true).filter(g => builtinGoals.includes(g.id)).map(g =>
        '<div class="item row"><strong>' + safe(g.label) + '</strong>' +
        action(state.hiddenGoals.includes(g.id) ? 'Restore' : 'Remove', 'toggle-goal', g.id) + '</div>').join(''))) +
    panel('share-link','Share app','<p>Send the app link only. Your meals, photos and other logs stay on this device. The link does not grant access or sync data.</p>' +
      '<label>App link<input id="app-link" readonly value="' + safe(appLink) + '"></label><div class="actions">' +
      (navigator.share ? action('Share link','share-app','','class="primary"') : '') +
      action('Copy link','copy-app') + '</div>') +
    panel('partner-tools','Partner sync','<div id="partner-area">' + partnerCard() + '</div>') +
    panel('local-backups','Backup and restore',section('Local data', '<p>Keep a backup. Clearing browser data or losing this device can erase your entries. Backups contain personal information.</p>' +
    '<div class="stack">' + action('Export backup', 'export') +
    '<label>Restore backup (replaces local data)<input type="file" id="restore" accept=".json,application/json"></label>' +
    '<label>Import personal settings (keeps logs)<input type="file" id="settings" accept=".json,application/json"></label></div>'));
}
function render() {
  document.documentElement.dataset.accent=layout.accent;
  document.documentElement.classList.toggle('large',layout.large);
  for (const detail of app.querySelectorAll('details[data-panel]')) {
    if (detail.open) openPanels.add(detail.dataset.panel);
    else openPanels.delete(detail.dataset.panel);
  }
  const focused = document.activeElement;
  const focusAction = focused?.dataset.action;
  const focusValue = focused?.dataset.value;
  const checkedId = focused?.dataset.check;
  const day = state.days[selected] ?? emptyDay();
  const scenes = { Today: today, Nutrition: nutrition, Training: training, Progress: progress, Challenge: challengeScene, Profile: profile };
  app.innerHTML = '<div class="page-head"><h1 tabindex="-1">' + page + '</h1>' +
    (['Profile','Challenge'].includes(page) ? '' : dateControls()) + '</div>' +
    (storageError ? '<p role="alert">' + safe(storageError) + '</p>' : '') + scenes[page](day);
  const tabs=Object.entries(pages).filter(([key])=>['Today','Nutrition','Challenge','Profile'].includes(key) || layout.extras.includes(key));
  nav.classList.toggle('six-tabs', tabs.length===6);
  nav.innerHTML = tabs.map(([name, icon]) =>
    action('<span aria-hidden="true">' + icon + '</span>' + name, 'page', name,
      page === name ? 'aria-current="page"' : '')).join('');
  updateRestClock();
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
  planDate = key;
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
  async 'copy-app'() {
    try {
      await navigator.clipboard.writeText(appLink);
      notify('App link copied. No personal entries included.');
    } catch {
      const field = document.getElementById('app-link');
      field.focus();
      field.select();
      notify('Copy the selected link.');
    }
  },
  async 'share-app'() {
    try { await navigator.share({title:'Cut / Daily', url:appLink}); }
    catch (error) {
      if (error.name !== 'AbortError') notify('Sharing unavailable. Tap Copy link instead.');
    }
  },
  'reload-app'() { location.reload(); },
  async 'copy-format'() {
    try { await navigator.clipboard.writeText(importPrompt); notify('Instructions copied. Paste them into your chat.'); }
    catch { prompt('Copy these instructions for ChatGPT',importPrompt); }
  },
  customize(){ actions.page('Profile'); },
  'edit-steps'(){ quickSteps=!quickSteps;render();if(quickSteps)app.querySelector('[name="steps"]')?.select(); },
  'layout-preset'(value){
    updateLayout({...presetLayout(value==='full'),large:layout.large,accent:layout.accent});
    notify('Layout saved on this device.');
  },
  'move-card'(key,button){
    const order=[...layout.order],i=order.indexOf(key),j=i+(button.dataset.dir==='up'?-1:1);
    if (i<0||j<0||j>=order.length) return;
    [order[i],order[j]]=[order[j],order[i]];
    updateLayout({...layout,order});
  },
  page(value) {
    page = value;
    editing = null;
    render();
    app.querySelector('h1').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  },
  'challenge-open'() {
    actions.page('Challenge');
  },
  'challenge-delete'() {
    if (state.challenge && !confirm('Delete the 60-day challenge for both participants? All challenge logs and measurements will be removed. Your regular fitness logs will stay.')) return;
    commit(deleteChallenge, 'Challenge deleted. Regular fitness logs kept.');
  },
  'challenge-person'(value) {
    challengePerson = Number(value); render();
  },
  'challenge-pick'(value) {
    if (state.challenge && withinChallenge(state.challenge, value)) { challengeDate = value; render(); }
  },
  'challenge-shift'(value) { actions['challenge-pick'](challengeShift(challengeDate, Number(value))); },
  'challenge-today'() { if (state.challenge) actions['challenge-pick'](availableChallengeDate(state.challenge)); },
  'challenge-copy'(_, button) {
    const day = state.days[challengeDate];
    if (!day) throw Error('No regular fitness log for this date.');
    if (!confirm('Copy the regular log on this device into the selected participant’s form?')) return;
    button.form.elements.steps.value = day.steps;
    button.form.elements.water.value = waterTotal(day);
    button.form.elements.workout.value = day.workout;
    notify('Regular log copied. Review and save the challenge day.');
  },
  'challenge-clear-day'() {
    if (confirm('Clear this participant’s challenge entries for this day?')) commit(next => {
      delete next.challenge.people[challengePerson].days[challengeDate];
    }, 'Challenge day cleared.');
  },
  'toggle-dates'() {
    if (document.getElementById('date-menu').hidden) showDates(selected, '[aria-pressed="true"]');
    else hideDates(true);
  },
  'browse-month'(value) {
    showDates(shiftMonth(document.getElementById('date-menu').dataset.month, Number(value)),
      '[data-action="browse-month"][data-value="' + value + '"]');
  },
  'jump-date'(value) {
    if (value !== selected && value <= dateKey()) changeDate(value);
    hideDates();
    document.getElementById('date-toggle').focus({preventScroll:true});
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
  delete(value, button) {
    const group = button.parentElement;
    group.innerHTML = '<strong>Delete this entry?</strong>' + action('Cancel', 'keep-food', value) +
      action('Confirm delete', 'remove-food', value, 'class="remove-food"');
    group.querySelector('button').focus({preventScroll:true});
  },
  'keep-food'(value, button) {
    const group = button.parentElement;
    group.innerHTML = foodActions(value);
    group.querySelector('[data-action="delete"]').focus({preventScroll:true});
  },
  'remove-food'(value) {
    const original = state.days[selected]?.foods.find(food => food.id === value);
    editDay(day => {
      const index = day.foods.findIndex(food => food.id === value);
      if (index < 0 || JSON.stringify(day.foods[index]) !== JSON.stringify(original))
        throw Error('Diary changed. Reload before deleting.');
      day.foods.splice(index, 1);
      if (editing === value) editing = null;
    }, 'Food deleted.');
  },
  'delete-habit'(value) {
    const habit = state.habits.find(h => h.id === value);
    if (habit && confirm('Permanently delete “' + habit.label + '” and all of its past entries? This cannot be undone.')) {
      commit(next => deleteHabit(next, value), 'Habit and its entries deleted.');
    }
  },
  'toggle-goal'(value) {
    if (!builtinGoals.includes(value)) return;
    const hide = !state.hiddenGoals.includes(value);
    commit(next => {
      next.hiddenGoals = next.hiddenGoals.filter(id => id !== value);
      if (hide) next.hiddenGoals.push(value);
    }, hide ? 'Goal removed. Your logs are unchanged.' : 'Goal restored.');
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
  sharing() {
    sharing = !sharing;
    partnerStatus = sharing ? 'Syncing your weekly summary…' : 'Sharing paused. Previously shared totals remain visible.';
    render();
    if (sharing) void refreshPartner();
  },
  'sync-partner': () => { void refreshPartner(); },
  'partner-logout'() {
    storePartnerSession(sessionStorage, null);
    partnerSession = null;
    paired = false;
    invitation = '';
    sharedRows = [];
    sharing = false;
    partnerStatus = '';
    render();
  },
  async 'clear-partner'() {
    if (!confirm('Delete the weekly summaries you have already shared?')) return;
    if (syncInProgress) throw Error('Wait for the current sync to finish.');
    sharing = false;
    const session = await renewPartner(partnerSession);
    partnerSession = session;
    storePartnerSession(sessionStorage, session);
    await clearPartner(session, await loadPartnerPair(session));
    render();
    notify('Shared summaries deleted.');
    void refreshPartner();
  },
  async 'paste-steps'(_, button) {
    try {
      button.form.elements.steps.value = await navigator.clipboard.readText();
    } catch {
      throw Error('Use your browser’s Paste command in the steps field.');
    }
  },
  'barcode-lookup'(_, button) {
    const barcode = button.form.elements.barcode.value.trim();
    if (!/^\d{8,14}$/.test(barcode)) throw Error('Enter an 8–14 digit barcode first.');
    window.open('https://world.openfoodfacts.org/product/' + barcode, '_blank', 'noopener,noreferrer');
  },
  'rest-timer'(value) {
    clearInterval(restTimer);
    restEnds = Number(value) ? Date.now() + Number(value) * 1000 : 0;
    updateRestClock();
    if (restEnds) restTimer = setInterval(() => {
      updateRestClock();
      if (Date.now() >= restEnds) clearInterval(restTimer);
    }, 250);
  },
  'trend-point': value => notify(value),
  'remove-photo'() {
    if (confirm('Remove the progress photo for this date?')) {
      commit(next => { delete next.photos[selected]; }, 'Photo removed.');
    }
  },
  'remove-set': value => editWorkout(entry => { entry.sets = entry.sets.filter(item => item.id !== value); }, 'Set removed.'),
  'remove-cardio': value => editWorkout(entry => { entry.cardio = entry.cardio.filter(item => item.id !== value); }, 'Cardio removed.'),
  'remove-saved'(value) {
    commit(next => { next.savedMeals = next.savedMeals.filter(item => item.id !== value); }, 'Removed from the meal library.');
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
  try { Promise.resolve(actions[button.dataset.action](button.dataset.value, button)).catch(error => notify(error.message)); }
  catch (error) { notify(error.message); }
});

function editWorkout(change, message) {
  commit(next => change(next.training[selected] ??= trainingDay(), next), message);
}
function addFoodSnapshots(day, foods, meal) {
  day.foods.push(...foods.map(food => ({ ...foodSnapshot(food), id: makeId(), meal })));
}
const forms = {
  'paste-food'(_,form) {
    const status=form.querySelector('output');
    status.textContent='';
    try { reviewFoodLog(form); } catch(e){ status.textContent=e.message; }
  },
  'quick-steps'(data){ quickSteps=false; editDay(day=>{day.steps=Number(data.steps);},'Steps saved.'); },
  'challenge-start'(data) {
    if (state.challenge) throw Error('A challenge already exists.');
    const first = data.first.trim(), second = data.second.trim();
    if (!first || !second) throw Error('Enter both names.');
    const c = newChallenge(data.start, [first,second]);
    challengeDate = availableChallengeDate(c);
    challengePerson = 0;
    commit(next => { next.challenge = c; next.challengeHidden = false; }, '60-day challenge started.');
  },
  'challenge-day'(data) {
    if (!state.challenge || !withinChallenge(state.challenge,challengeDate) || challengeDate > dateKey()) throw Error('Choose a challenge day that has started.');
    commit(next => {
      const person = next.challenge.people[challengePerson];
      const previous = person.days[challengeDate] ?? emptyChallengeDay();
      person.days[challengeDate] = { steps: optionalNumber(data.steps), water: optionalNumber(data.water),
        fiber: optionalNumber(data.fiber), workout: data.workout,
        redMeat: person.goals.redMeat ? data.redMeat === 'on' : previous.redMeat,
        sugar: person.goals.sugar ? data.sugar === 'on' : previous.sugar,
        hobbies: hobbies.filter((_,i) => data['hobby'+i] === 'on'), notes: data.notes.trim() };
    }, 'Challenge day saved.');
  },
  'challenge-goals'(data) {
    commit(next => { next.challenge.people[challengePerson].goals = {
      steps: Number(data.steps), workouts: Number(data.workouts),
      water: optionalNumber(data.water), fiber: optionalNumber(data.fiber),
      redMeat: data.redMeat === 'on', sugar: data.sugar === 'on' }; }, 'Challenge goals saved.');
  },
  'challenge-stats'(data, form) {
    const which = form.dataset.snapshot;
    if (!['startStats','latestStats'].includes(which)) throw Error('Invalid measurement period.');
    commit(next => { next.challenge.people[challengePerson][which] =
      Object.fromEntries(Object.keys(statFields).map(key => [key,optionalNumber(data[key])])); }, 'Challenge measurements saved.');
  },
  food(data) {
    const entry = { id: editing ?? makeId(), name: data.name.trim(), meal: data.meal,
      ...Object.fromEntries(macros.map(key => [key, Number(data[key])])) };
    if (!entry.name) throw Error('Enter a food name.');
    const barcode = data.barcode.trim();
    if (barcode) entry.barcode = barcode;
    const previous = editing;
    editing = null;
    try {
      editDay(day => {
        if (previous) {
          const index = day.foods.findIndex(food => food.id === previous);
          if (index < 0) throw Error('This food entry was removed in another tab.');
          const link = day.foods[index].prep;
          day.foods[index] = link ? { ...entry, prep: link } : entry;
        } else day.foods.push(entry);
      }, previous ? 'Food updated.' : 'Food logged.');
    } catch (error) {
      editing = previous;
      throw error;
    }
  },
  async usda(data, form) {
    const output = form.querySelector('#usda-results');
    const button = form.querySelector('button');
    output.textContent = 'Searching USDA…';
    button.disabled = true;
    try {
      const query = data.query.trim();
      if (!query || !data.key.trim()) throw Error('Enter a search term and an API key.');
      const foods = await searchUsda(query, data.key.trim());
      output.replaceChildren();
      if (!foods.length) {
        output.textContent = 'No matches with complete nutrition. Try another search or enter the food manually.';
        return;
      }
      for (const food of foods) {
        const row = document.createElement('div');
        row.className = 'row item';
        const label = document.createElement('span');
        label.textContent = food.name + ' · ' + n(food.calories) + ' kcal per 100 g';
        const use = document.createElement('button');
        use.type = 'button';
        use.textContent = 'Use 100 g values';
        use.addEventListener('click', () => {
          const diary = app.querySelector('form[data-form="food"]');
          if (editing) {
            notify('Save or cancel the current edit before using a search result.');
            return;
          }
          diary.elements.name.value = food.name;
          diary.elements.barcode.value = /^\d{8,14}$/.test(query) ? query : '';
          for (const key of macros) diary.elements[key].value = food[key];
          diary.elements.name.focus();
          notify('Filled nutrition for 100 g. Review the portion before logging.');
        });
        row.append(label, use);
        output.append(row);
      }
    } catch (error) {
      output.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  },
  async 'invite-person'(data) {
    const original = partnerSession;
    const code = await invitePartner(original, data.email);
    if (partnerSession !== original) return;
    invitation = code;
    render();
  },
  async 'join-partner'(data) {
    const original = partnerSession;
    await acceptPartner(original, data.email, data.code);
    if (partnerSession === original) await refreshPartner();
  },
  async 'partner-login'(data, form) {
    const button = form.querySelector('button[type="submit"], button.primary');
    button.disabled = true;
    try {
      const configuration = partnerConfig(data.url.trim(), data.key.trim());
      const session = await signInPartner(configuration, data.email.trim(), data.password);
      paired = Boolean(await loadPartnerPair(session));
      storePartnerSession(sessionStorage, session);
      partnerSession = session;
      render();
      void refreshPartner();
    } finally {
      button.disabled = false;
    }
  },
  set(data) {
    const name = data.name.trim();
    if (!name) throw Error('Enter an exercise name.');
    editWorkout(entry => entry.sets.push({ id: makeId(), name, reps: Number(data.reps), weight: Number(data.weight) }), 'Set logged.');
  },
  cardio(data) {
    const name = data.name.trim();
    if (!name) throw Error('Enter an activity name.');
    editWorkout(entry => entry.cardio.push({ id: makeId(), name, minutes: Number(data.minutes), distance: Number(data.distance) }), 'Cardio logged.');
  },
  'save-template'(data) {
    const name = data.name.trim();
    if (!name) throw Error('Enter a template name.');
    editWorkout((entry, next) => {
      if (!entry.sets.length) throw Error('Log a set first.');
      next.templates.push({ id: makeId(), name, sets: entry.sets.map(set => ({ ...set, id: makeId() })) });
    }, 'Workout template saved.');
  },
  'load-template'(data) {
    editWorkout((entry, next) => {
      const template = next.templates.find(item => item.id === data.template);
      if (!template) throw Error('This template is unavailable.');
      entry.sets.push(...template.sets.map(set => ({ ...set, id: makeId() })));
    }, 'Workout template loaded.');
  },
  measurements(data) {
    commit(next => {
      const values = Object.fromEntries(Object.entries(data).filter(([, value]) => value !== '')
        .map(([key, value]) => [key, Number(value)]));
      if (Object.keys(values).length) next.measurements[selected] = values;
      else delete next.measurements[selected];
    }, 'Measurements saved.');
  },
  'save-meal'(data, form, submitter) {
    const single = submitter?.value === 'food';
    const name = data.name.trim();
    if (!name) throw Error('Enter a library name.');
    commit(next => {
      const foods = (next.days[selected]?.foods ?? []).filter(food => single ? food.id === data.food : food.meal === data.meal);
      if (!foods.length) throw Error('Log the food first.');
      next.savedMeals.push({ id: makeId(), name, foods: foods.map(foodSnapshot) });
    }, 'Saved to the meal library.');
  },
  'log-saved'(data) {
    commit(next => {
      const item = next.savedMeals.find(item => item.id === data.item);
      if (!item) throw Error('This item is no longer saved.');
      addFoodSnapshots(next.days[selected] ??= emptyDay(), item.foods, data.meal);
    }, 'Saved item logged.');
  },
  'log-recent'(data) {
    const food = recentFoods(state, selected)[Number(data.item)];
    if (!food) throw Error('This item is no longer available.');
    editDay(day => addFoodSnapshots(day, [food], data.meal), 'Recent food logged.');
  },
  'copy-meal'(data) {
    commit(next => {
      const foods = previousMeal(next, selected, data.meal);
      if (!foods.length) throw Error('No previous ' + data.meal.toLowerCase() + ' to copy.');
      addFoodSnapshots(next.days[selected] ??= emptyDay(), foods, data.meal);
    }, 'Previous meal copied.');
  },
  plan(data) {
    commit(next => {
      const plan = Object.fromEntries(meals.map(meal => [meal, data[meal].trim()]).filter(([, text]) => text));
      if (Object.keys(plan).length) next.plans[data.planDate] = plan;
      else delete next.plans[data.planDate];
    }, 'Meal plan saved.');
  },
  checkin(data) {
    const date = checkinDate();
    commit(next => {
      const weight = Number(data.weight);
      next.checkins[date] = { weight, notes: data.notes.trim(),
        ...Object.fromEntries(ratings.map(key => [key, Number(data[key])])) };
      (next.days[date] ??= emptyDay()).weight = weight;
    }, 'Weekly check-in saved.');
  },
  steps(data) {
    const { date, steps } = parseStepImport(data.steps, selected);
    if (date > dateKey()) throw Error('Choose today or an earlier date.');
    commit(next => { (next.days[date] ??= emptyDay()).steps = steps; }, 'Step total replaced.');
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
    commit(next => {
      if (next.profile.calories !== profile.calories) next.calorieTargets[dateKey()] = profile.calories;
      next.profile = { ...profile, sex: data.sex, checkin: Number(data.checkin) };
    }, 'Goals saved.');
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
  if (event.target.name==='log' && event.target.form?.dataset.form==='paste-food') {
    event.target.form.nextElementSibling.replaceChildren();
    event.target.form.querySelector('output').textContent='';
  }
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
  try {
    Promise.resolve(forms[form.dataset.form](Object.fromEntries(new FormData(form)), form, event.submitter))
      .catch(error => notify(error.message));
  }
  catch (error) { notify(error.message); }
});
async function compressPhoto(file) {
  if (!file.type.startsWith('image/') || file.size > 25000000) throw Error('Choose an image smaller than 25 MB.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 640 / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [.76, .6, .45, .3]) {
      const data = canvas.toDataURL('image/jpeg', quality);
      if (data.length <= 160000) return data;
    }
    throw Error('This photo is still too large. Try cropping or resizing it.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
document.addEventListener('change', async event => {
  if (['jump-month','jump-year'].includes(event.target.id)) {
    const key = document.getElementById('jump-year').value + '-' + document.getElementById('jump-month').value + '-01';
    showDates(key, '#' + event.target.id);
    return;
  }
  const control = event.target;
  const group=control.dataset.layout;
  if (group || control.name==='layoutColor') {
    try {
      const next={...layout};
      if (!group) next.accent=control.value;
      else if(group==='large') next.large=control.checked;
      else {
        const keys=group==='visible'?layout.order:Object.keys(optionsLayout);
        next[group]=keys.filter(k=>k===control.value?control.checked:layout[group].includes(k));
      }
      updateLayout(next);
    } catch {render();notify('Could not save layout. Check device storage.');}
    return;
  }
  const id = control.dataset.check;
  if (control.name === 'challengeDate') { actions['challenge-pick'](control.value); return; }
  if (control.name === 'planDate' && control.value) {
    planDate = control.value;
    for (const meal of meals) control.form.elements[meal].value = state.plans[planDate]?.[meal] ?? '';
    return;
  }
  if (control.name === 'exerciseHistory') {
    exerciseFilter = control.value;
    render();
    app.querySelector('[name="exerciseHistory"]')?.focus({ preventScroll: true });
    return;
  }
  try {
    if (id) editDay(day => {
      if (id === 'meals') day.mealsLogged = control.checked;
      else day.habits[id] = control.checked;
    }, 'Habit saved.');
    const file = control.files?.[0];
    if (!file) return;
    if (control.hasAttribute('data-barcode-camera')) {
      const barcodeInput = control.form.elements.barcode;
      const bitmap = await createImageBitmap(file);
      try {
        const codes = await new window.BarcodeDetector().detect(bitmap);
        const barcode = codes.find(code => /^\d{8,14}$/.test(code.rawValue))?.rawValue;
        if (!barcode) throw Error('No readable barcode was found. Enter the digits manually.');
        barcodeInput.value = barcode;
        barcodeInput.focus();
        notify('Barcode found.');
      } finally {
        bitmap.close();
      }
      return;
    }
    if (control.id === 'progress-photo') {
      const date = selected;
      const photo = await compressPhoto(file);
      commit(next => {
        if (!next.photos[date] && Object.keys(next.photos).length >= 12) throw Error('Remove an older photo before adding another.');
        next.photos[date] = photo;
      }, 'Progress photo saved on this device.');
      return;
    }
    if (!['settings', 'restore'].includes(control.id)) return;
    const parsed = JSON.parse(await file.text());
    if (control.id === 'settings') {
      if (parsed.type !== 'cut-daily-profile' || !validateProfile(parsed.profile)) throw Error('Choose a valid personal settings file.');
      commit(next => {
        if (next.profile.calories !== parsed.profile.calories) next.calorieTargets[dateKey()] = parsed.profile.calories;
        next.profile = parsed.profile;
      }, 'Personal settings imported.');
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
setInterval(() => { if (partnerSession && (sharing || page === 'Profile') && navigator.onLine) void refreshPartner(); }, 60000);
window.addEventListener('online', () => { if (sharing) void refreshPartner(); });
applyTheme();
render();

if ('serviceWorker' in navigator) {
  const workers = navigator.serviceWorker;
  let controlled = Boolean(workers.controller);
  workers.addEventListener('controllerchange', () => {
    if (controlled && !document.getElementById('update-ready')) {
      const banner = document.createElement('aside');
      banner.id = 'update-ready';
      banner.className = 'top';
      banner.setAttribute('role','status');
      banner.innerHTML = '<small>Update ready. Save any unfinished entries first.</small>' + action('Refresh','reload-app');
      app.before(banner);
    }
    controlled = true;
  });
  workers.register('./sw.js', {updateViaCache:'none'}).then(registration => {
    const check = () => {
      if (navigator.onLine && !document.hidden) registration.update().catch(() => {});
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', check);
  }).catch(error => console.warn('Offline setup failed:', error));
}
