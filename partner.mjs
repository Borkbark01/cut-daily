import { consistency, hitList, shift, weekStart } from './model.mjs';

export function partnerSummary(state, key) {
  const start = weekStart(key);
  const dates = Array.from({ length: 7 }, (_, index) => shift(start, index)).filter(date => date <= key);
  const hit = id => dates.filter(date => hitList(state, date, true).some(item => item.id === id && item.done)).length;
  return {
    week_start: start,
    habit_rate: Math.round(dates.reduce((sum, date) => sum + consistency(state, date), 0) / dates.length),
    steps_days: hit('steps'),
    water_days: hit('water'),
    workouts: dates.filter(date => state.days[date]?.workout === 'done').length,
    workout_target: state.profile.workouts,
    checkin: dates.some(date => Boolean(state.checkins[date]))
  };
}

const connectionKey = 'cut-daily-partner-session';
export function partnerConfig(url, key) {
  let parsed;
  try { parsed = new URL(url); } catch { throw Error('Enter the Supabase project URL.'); }
  if (parsed.protocol !== 'https:' || !/^[a-z0-9]+\.supabase\.co$/.test(parsed.host) ||
      parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) {
    throw Error('Use the HTTPS project URL from Supabase.');
  }
  if (!/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key)) throw Error('Use a Supabase publishable key.');
  return { url: parsed.origin, key };
}
export function restorePartnerSession(storage) {
  try {
    const raw = JSON.parse(storage.getItem(connectionKey));
    if (!raw) return null;
    return { ...raw, ...partnerConfig(raw.url, raw.key) };
  } catch {
    return null;
  }
}
export function storePartnerSession(storage, session) {
  if (session) storage.setItem(connectionKey, JSON.stringify(session));
  else storage.removeItem(connectionKey);
}
async function request(connection, path, options = {}) {
  const response = await fetch(connection.url + path, {
    method: options.method ?? 'GET',
    signal: AbortSignal.timeout(15000),
    headers: { apikey: connection.key, 'Content-Type': 'application/json',
      ...(connection.access_token ? { Authorization: 'Bearer ' + connection.access_token } : {}),
      ...(options.prefer ? { Prefer: options.prefer } : {}) },
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 400 && path.includes('/auth/')) {
      throw Error('Sign-in failed or expired. Check your account or sign in again.');
    }
    throw Error('Partner sync is unavailable. Check that the project and pairing are active.');
  }
  return response.status === 204 ? null : response.json();
}
function sessionData(connection, result) {
  return { ...connection, access_token: result.access_token, refresh_token: result.refresh_token,
    userId: result.user.id, expires: Date.now() + result.expires_in * 1000 };
}
export async function signInPartner(config, email, password) {
  const data = await request(config, '/auth/v1/token?grant_type=password', {
    method: 'POST', body: { email, password }
  });
  return sessionData(config, data);
}
export async function renewPartner(session) {
  if (Date.now() < session.expires - 60000) return session;
  const config = { url: session.url, key: session.key };
  const data = await request(config, '/auth/v1/token?grant_type=refresh_token', {
    method: 'POST', body: { refresh_token: session.refresh_token }
  });
  return sessionData(config, data);
}
export async function loadPartnerPair(session) {
  const pairs = await request(session, '/rest/v1/partner_pairs?select=id&limit=2');
  if (pairs.length !== 1) throw Error('Your project must have exactly one pairing for this account.');
  return pairs[0].id;
}
export async function syncPartner(session, pair, summary, publish) {
  if (publish) {
    await request(session, '/rest/v1/partner_summaries?on_conflict=pair_id,user_id,week_start', {
      method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal',
      body: { pair_id: pair, user_id: session.userId, ...summary }
    });
  }
  return request(session, '/rest/v1/partner_summaries?select=user_id,habit_rate,steps_days,water_days,workouts,workout_target,checkin' +
    '&pair_id=eq.' + encodeURIComponent(pair) + '&week_start=eq.' + encodeURIComponent(summary.week_start));
}
export async function clearPartner(session, pair) {
  return request(session, '/rest/v1/partner_summaries?pair_id=eq.' + encodeURIComponent(pair) +
    '&user_id=eq.' + encodeURIComponent(session.userId), { method: 'DELETE', prefer: 'return=minimal' });
}

