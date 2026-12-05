// Headless check of the townsfolk simulation (src/systems/Social.js): makes a real town with
// Town.generate, then lets game time pass hour by hour (proximity meetings every hour, births and
// deaths at midnight) and prints the population as it goes.
//
//   node scripts/simulate-social.js                 one town, one year, month by month
//   node scripts/simulate-social.js --capital       a capital (twice the homes)
//   node scripts/simulate-social.js --runs 50       50 towns, one year each: the average curve
//   node scripts/simulate-social.js --years 50      one town for 50 years, year by year
//   node scripts/simulate-social.js --seed 7        a different world
//
// No window is opened: the game files are loaded into a sandbox with a stub for the message log.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i < 0 ? def : (args[i + 1] && !args[i + 1].startsWith('--') ? Number(args[i + 1]) : true); };
const DUMP = (() => { const i = args.indexOf('--dump'); return i < 0 ? null : args[i + 1]; })();
const RUNS = opt('runs', 1), YEARS = opt('years', 1), SEED = opt('seed', 1), CAPITAL = !!opt('capital', false), QUIET = !!opt('quiet', false);

const root = path.join(__dirname, '..');
const ctx = { console, Math, Date, JSON, Object, Array, Infinity, isFinite };
ctx.window = ctx;
vm.createContext(ctx);
ctx.ROT = require(path.join(root, 'node_modules', 'rot-js'));
vm.runInContext('var UI = { log: function () {}, show: function () {}, hud: function () {} };', ctx);
['src/game/Items.js', 'src/game/Inventory.js', 'src/systems/Combat.js', 'src/systems/Clock.js', 'src/game/Shops.js', 'src/game/Tiles.js',
  'src/game/Entity.js', 'src/systems/NPC.js', 'src/systems/Economy.js', 'src/systems/Social.js', 'src/game/Town.js', 'src/game/Game.js'
].forEach(f => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f }));
const run = (code) => vm.runInContext(code, ctx);

// Count what happens (installed once; `current` is the run being counted).
let current = null;
const origLog = ctx.Social._log.bind(ctx.Social);
ctx.Social._log = (p, t) => {
  if (/ was born /.test(t)) current.births++;
  else if (/ died/.test(t)) current.deaths++;
  else if (/ married /.test(t)) current.weddings++;
  else if (/ courting/.test(t)) current.courtships++;
  else if (/ split up/.test(t)) current.splits++;
  else if (/ divorced/.test(t)) current.divorces++;
  else if (/ moved to town/.test(t)) current.arrivals++;
  else if (/ moved away/.test(t)) current.leavers++;
  origLog(p, t);
};
// Count meetings and catch any pair meeting twice in a day.
const origInteract = ctx.Social.interact.bind(ctx.Social);
let seen = {}, seenDay = -1;
ctx.Social.interact = (a, b, forced) => {
  if (b && b.id) {
    if (ctx.Clock.day() !== seenDay) { seen = {}; seenDay = ctx.Clock.day(); }
    const k = ctx.Social.key(a, b);
    if (seen[k]) current.doubled++;
    seen[k] = true;
    current.meetings++;
  }
  const out = origInteract(a, b, forced);
  if (b && b.id) current.outcomes[out]++;
  return out;
};

// One settlement through `days` days. Returns the population at the start of every day and what happened.
function simulate(seed, days) {
  ctx.ROT.RNG.setSeed(seed);
  run('Clock.reset(); Social.reset(); Social.quiet = true;');
  run("Economy.factions = [{ name: 'Test Kingdom', leader: 'King Test', soldiers: 8 }];");
  ctx.level = ctx.Town.generate(Math.round(ctx.Town.SIZE[0] * (CAPITAL ? Math.SQRT2 : 1)), Math.round(ctx.Town.SIZE[1] * (CAPITAL ? Math.SQRT2 : 1)), 'Testville', { capital: CAPITAL, faction: 0, goods: ['grain'] });
  const L = ctx.level, S = ctx.Social;
  const counts = { outcomes: { positive: 0, neutral: 0, negative: 0 }, arrivals: 0, leavers: 0, births: 0, deaths: 0, weddings: 0, courtships: 0, splits: 0, divorces: 0, meetings: 0, doubled: 0 };
  current = counts;
  // Flairs: a snapshot of every living pair's flairs each day; the difference is what was gained or lost.
  const FL = ['platonic', 'romantic', 'familial', 'rivalry'];
  const flairs = { gained: {}, lost: {}, monthly: [], inherited: {} };
  FL.forEach(f => { flairs.gained[f] = 0; flairs.lost[f] = 0; });
  const snap = () => {
    const out = {};
    for (const k in S.pairs) {
      const [a, b] = k.split('|').map(id => S.people[id]);
      if (!a || !b || !a.alive || !b.alive) continue;
      for (const f of FL) if (S.pairs[k].flairs[f]) out[k + ':' + f] = f;
    }
    return out;
  };
  let before = snap();
  let month = null;
  const newMonth = () => { month = { gained: {}, lost: {}, active: {} }; FL.forEach(f => { month.gained[f] = 0; month.lost[f] = 0; }); flairs.monthly.push(month); };
  FL.forEach(f => { flairs.inherited[f] = Object.values(before).filter(x => x === f).length; });
  const pop = [];
  const ageMix = [];
  const start = S.census(L);
  for (let d = 0; d < days; d++) {
    pop.push(L.social.people.length);
    if (d % S.YEAR_DAYS === 0) ageMix.push(S.census(L));
    if (d % 30 === 0) newMonth();
    const bornBefore = new Set(L.social.people.map(p => p.id));
    run('Clock.advance(1440); Social.advance();');
    const after = snap();
    // A baby's inherited family ties are not "gained" by an interaction: count them apart.
    const isNewborn = (k) => k.split(':')[0].split('|').some(id => !bornBefore.has(+id));
    for (const k in after) if (!before[k]) { if (after[k] === 'familial' && isNewborn(k)) { flairs.newbornKin = (flairs.newbornKin || 0) + 1; continue; } flairs.gained[after[k]]++; month.gained[after[k]]++;
      if (after[k] === 'platonic') { const [a, b] = k.split(':')[0].split('|').map(id => S.people[id]); if (S.pairs[S.key(a, b)].flairs.familial) flairs.kinFriends = (flairs.kinFriends || 0) + 1; } }
    for (const k in before) if (!after[k]) {
      const ids = k.split(':')[0].split('|');
      const died = ids.some(id => !S.people[id] || !S.people[id].alive);
      if (died) { flairs.endedByDeath = (flairs.endedByDeath || 0) + 1; continue; }
      flairs.lost[before[k]]++; month.lost[before[k]]++;
    }
    FL.forEach(f => { month.active[f] = Object.values(after).filter(x => x === f).length; });
    month.singles = [S.singles(L, 'm').length, S.singles(L, 'f').length];
    before = after;
  }
  pop.push(L.social.people.length);
  // Sanity: no couple or parents who are close kin; children carry their father's surname.
  const all = Object.values(S.people);
  let incest = 0, badName = 0, outOfRange = 0;
  for (const k in S.pairs) {
    const [a, b] = k.split('|').map(id => S.people[id]);
    if (!a || !b) continue;
    if ((S.pairs[k].flairs.romantic || S.pairs[k].kin === 'spouse') && S.closeKin(a, b)) incest++;
  }
  all.forEach(p => {
    if (p.father && S.people[p.father] && S.people[p.father].surname !== p.surname) badName++;
    if (p.father && p.mother && S.closeKin(S.people[p.father], S.people[p.mother])) incest++;
    Object.values(p.opinions || {}).forEach(v => { if (v < -100 || v > 100) outOfRange++; });
  });
  if (DUMP) dump(L, S);
  return { pop, counts, flairs, start, end: S.census(L), ageMix, incest, badName, outOfRange, log: L.social.log, homes: L.social.homes.length };
}

// --dump file.json: the town after the run (map, houses, people, every pair's scores and flairs) for
// scripts/plot-relationships.py.
function dump(L, S) {
  const code = { grass: '.', tree: 't', road: '=', field: 'f', bwall: '#', bdoor: '#', floor: 'o', cwall: '#', cobble: '=' };
  const rows = [];
  for (let y = 0; y < L.height; y++) { let r = ''; for (let x = 0; x < L.width; x++) { const c = L.cells[x + ',' + y]; r += (c && code[c.type]) || 'o'; } rows.push(r); }
  const homes = L.social.homes.map(h => ({ left: h.left, top: h.top, right: h.right, bottom: h.bottom, cluster: h.cluster || 'town' }));
  const live = L.social.people.filter(p => p.alive);
  const people = live.map(p => ({ id: p.id, name: S.fullName(p), sex: p.sex, age: Math.floor(S.age(p)), role: p.role,
    home: L.social.homes.indexOf(p.home), cluster: p.home.cluster || 'town', work: p.work && p.work.cluster ? p.work.cluster : (p.work && p.work.name) || '' }));
  const pairs = [];
  for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
    const a = live[i], b = live[j], pr = S.pairs[S.key(a, b)];
    const score = (S.opinion(a, b) + S.opinion(b, a)) / 2;
    const fl = pr ? Object.keys(pr.flairs).filter(f => pr.flairs[f]) : [];
    if (fl.length || Math.abs(score) >= 1) pairs.push({ a: a.id, b: b.id, score: Math.round(score * 10) / 10, flairs: fl, kin: pr ? pr.kin : null });
  }
  const fields = L.fields.map(f => ({ left: f.left, top: f.top, right: f.right, bottom: f.bottom, cluster: f.cluster || 'town' }));
  fs.writeFileSync(DUMP, JSON.stringify({ width: L.width, height: L.height, rows, homes, fields, people, pairs, clusters: L.clusters || [], day: ctx.Clock.day() }));
}

const days = YEARS * 365;
const results = [];
for (let r = 0; r < RUNS; r++) results.push(simulate(SEED + r, days));

const step = YEARS > 1 ? 365 : 30;
const label = YEARS > 1 ? 'Year' : 'Day';
const pad = (s, n) => String(s).padStart(n);
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;

console.log(`${RUNS} ${CAPITAL ? 'capital' : 'town'}${RUNS > 1 ? 's' : ''}, ${YEARS} year${YEARS > 1 ? 's' : ''} (${days} days), seed ${SEED}${RUNS > 1 ? '-' + (SEED + RUNS - 1) : ''}, ${results[0].homes} homes`);
console.log(`${label.padEnd(5)} population${RUNS > 1 ? ' (mean, min-max)' : ''}`);
for (let d = 0; d <= days; d += step) {
  const v = results.map(x => x.pop[d]);
  const m = avg(v);
  const bar = '#'.repeat(Math.round(m / 2));
  console.log(`${pad(YEARS > 1 ? d / 365 : d, 5)} ${pad(m.toFixed(RUNS > 1 ? 1 : 0), 6)}${RUNS > 1 ? pad(Math.min(...v) + '-' + Math.max(...v), 9) : ''}  ${bar}`);
}
const sum = (f) => results.reduce((s, x) => s + f(x), 0);
const c = (k) => sum(x => x.counts[k]) / RUNS;
const startPop = avg(results.map(x => x.pop[0])), endPop = avg(results.map(x => x.pop[days]));
console.log(`\nPer ${RUNS > 1 ? 'town (mean)' : 'town'}: start ${startPop.toFixed(1)} -> end ${endPop.toFixed(1)} (${((endPop / startPop - 1) * 100).toFixed(1)}%), ` +
  `births ${c('births').toFixed(1)}, deaths ${c('deaths').toFixed(1)}, courtships ${c('courtships').toFixed(1)}, weddings ${c('weddings').toFixed(1)}, ` +
  `split-ups ${c('splits').toFixed(1)}, divorces ${c('divorces').toFixed(1)}, newcomers ${c('arrivals').toFixed(1)}, moved away ${c('leavers').toFixed(1)}`);
console.log(`Meetings ${c('meetings').toFixed(0)} (pairs meeting twice in one day: ${sum(x => x.counts.doubled)})`);
const e = (k) => (sum(x => x.end[k]) / RUNS).toFixed(1), s0 = (k) => (sum(x => x.start[k]) / RUNS).toFixed(1);
console.log(`Start: ${s0('children')} children, ${s0('elders')} 65+, ${s0('couples')} couples, ${s0('friends')} friendships, ${s0('rivals')} rivalries, ${s0('family')} family ties`);
console.log(`End:   ${e('children')} children, ${e('elders')} 65+, ${e('couples')} couples, ${e('friends')} friendships, ${e('rivals')} rivalries, ${e('family')} family ties`);
console.log(`Checks: close-kin couples/parents ${sum(x => x.incest)}, children without their father's surname ${sum(x => x.badName)}, scores outside -100..100 ${sum(x => x.outOfRange)}`);
if (RUNS === 1 && !QUIET) {
  console.log('\nTown news:');
  results[0].log.slice(-25).forEach(l => console.log(`  Day ${l.day}: ${l.text}`));
}

// Flair report: what was gained and lost (by interactions), month by month, for one settlement.
if (RUNS === 1 && !QUIET) {
  const F = results[0].flairs, FL = ['platonic', 'romantic', 'familial', 'rivalry'];
  const o = results[0].counts.outcomes, tot = o.positive + o.neutral + o.negative;
  console.log(`\nInteractions between townsfolk: ${tot} (positive ${(100 * o.positive / tot).toFixed(1)}%, neutral ${(100 * o.neutral / tot).toFixed(1)}%, negative ${(100 * o.negative / tot).toFixed(1)}%)`);
  console.log('\nFlairs        at start  gained  lost  at end');
  const last = F.monthly[F.monthly.length - 1].active;
  FL.forEach(f => console.log(`  ${f.padEnd(10)} ${pad(F.inherited[f], 9)} ${pad(F.gained[f], 7)} ${pad(F.lost[f], 5)} ${pad(last[f], 7)}`));
  console.log(`  (${F.kinFriends || 0} of the ${F.gained.platonic} new friendships are between family members; familial "gained" = weddings; also ${F.newbornKin || 0} family ties came with newborns, ${F.endedByDeath || 0} flairs ended with a death or someone moving away)`);
  console.log('\n30-day months (13* = the last 5 days)');
  console.log('Month  gained: friend romance family rival | lost: friend romance family rival | active: friend romance family rival | single men/women 18-40');
  F.monthly.forEach((m, i) => console.log(`${pad(i + 1, 5)}${i === 12 ? '*' : ' '}         ${FL.map(f => pad(m.gained[f], 6)).join(' ')}  |       ${FL.map(f => pad(m.lost[f], 6)).join(' ')}  |        ${FL.map(f => pad(m.active[f], 6)).join(' ')}  | ${pad(m.singles[0], 6)} /${pad(m.singles[1], 3)}`));
}
