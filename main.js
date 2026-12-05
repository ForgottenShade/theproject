// Electron main process: opens one window running the game from index.html.
// `npm start` plays it. `npm run selftest` plays 3 games with random keys and clicks, then
// checks combat, Pedro's vision, the heavy swing, equipment and click-to-move, and
// exits non-zero if the page logged errors or a check failed. (No screenshot: on some Windows GPUs
// capturePage never resolves, which used to hang the test.)
const { app, BrowserWindow, screen } = require('electron');
const path = require('path');
const fs = require('fs');

const SELFTEST = process.argv.includes('--selftest');

function createWindow() {
  // Open at most of the screen; the map view refits itself whenever the window is resized.
  const area = screen.getPrimaryDisplay().workAreaSize;
  const win = new BrowserWindow({
    width: SELFTEST ? 1200 : Math.max(900, Math.round(area.width * 0.9)),
    height: SELFTEST ? 760 : Math.max(600, Math.round(area.height * 0.9)),
    minWidth: 640,
    minHeight: 420,
    backgroundColor: '#000000',
    title: 'Ananas aus Caracas',
    // The selftest keeps timers at full speed even when the window is covered (Windows throttles hidden windows).
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: !SELFTEST },
  });
  if (SELFTEST) runSelftest(win);
  else win.loadFile(path.join(__dirname, 'index.html'));
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function runSelftest(win) {
  // Never hang: give up after 7 minutes.
  setTimeout(() => { console.log('SELFTEST FAILED (timed out)'); app.exit(1); }, 420000).unref();
  const errors = [];
  win.webContents.on('console-message', (e) => {
    if (e.level === 'error') errors.push(e.message);
  });
  win.webContents.on('preload-error', (e, p, err) => errors.push(String(err)));
  await win.loadFile(path.join(__dirname, 'index.html'));
  const js = (code) => win.webContents.executeJavaScript(code);
  await js(`window.addEventListener('error', (e) => console.error('page error: ' + e.message))`);
  const keys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown', 'w', 'a', 's', 'd', 'e', 'i', 'f', 'q', '.', 'x', '+', '-'];
  const key = (k) => js(`window.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, cancelable: true }))`);
  // Mostly random keys, sometimes a click on a random map cell (click-to-move).
  // click(x, y) clicks map cell (x, y) where the camera shows it; randomClick() clicks a random spot on the map view.
  const click = (x, y) => js(`(() => { const c = Game.display.getContainer(); const r = c.getBoundingClientRect(); const z = Game.view; const cam = Game.camera();
    c.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + (${x} - cam[0] + 0.5) * r.width / z[0], clientY: r.top + (${y} - cam[1] + 0.5) * r.height / z[1] })); })()`);
  const randomClick = () => js(`(() => { const c = Game.display.getContainer(); const r = c.getBoundingClientRect();
    c.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + Math.random() * r.width, clientY: r.top + Math.random() * r.height })); })()`);
  const press = async (n) => {
    for (let i = 0; i < n; i++) {
      if (Math.random() < 0.1) { await randomClick(); await wait(30); }
      else await key(keys[Math.floor(Math.random() * keys.length)]);
    }
  };
  const shot = async (name) => {
    if (!process.argv.includes('--shots')) return; // capturePage can hang on some Windows GPUs
    await wait(300);
    fs.mkdirSync(path.join(__dirname, 'selftest-output'), { recursive: true });
    fs.writeFileSync(path.join(__dirname, 'selftest-output', name), (await win.webContents.capturePage()).toPNG());
  };
  const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) errors.push('check failed: ' + what); };

  for (let round = 0; round < (process.argv.includes('--social-only') ? 0 : 3); round++) {
    // Main menu -> new world
    if (round === 0) await shot('menu.png');
    await js(`document.getElementById('menu-new').click()`);
    check(await js(`Game.running && Game.level.name === 'overworld' && document.getElementById('menu').hidden`), `round ${round + 1}: menu starts a world`);
    await shot(`overworld-${round + 1}.png`);
    check(await js(`Game.level.width === 320 && Game.level.height === 100`), 'the world map is 320 x 100');
    await press(30);
    // Random keys may have walked into a town or dungeon, or starved the hero: back to the world map.
    await js(`InventoryUI.closeShop(); InventoryUI.closeChest(); if (!Game.running) { Menu.close(); Game.newWorld(); }
      if (Game.level !== Game.overworld) Game._switchTo(Game.overworld, Game.overworld.entrance); Game.player.satiation = 100; Game.player.fatigue = 0; true`);

    // Standing on the entrance does nothing until E is pressed.
    await js(`InventoryUI.toggle(false); Menu.close(); Game.player.stopTravel(); Game.player._x = Game.overworld.entrance[0]; Game.player._y = Game.overworld.entrance[1]; Game.render()`);
    check(await js(`Game.level.name`) === 'overworld', 'standing on the entrance does not enter');
    await key('e');
    check(await js(`Game.level.name`) === 'dungeon', 'E on the entrance enters the dungeon');
    check(await js(`Object.keys(Game.dungeon.memory).length < Object.keys(Game.dungeon.cells).length`), 'fog of war hides unseen cells');
    await shot(`dungeon-${round + 1}.png`);

    // Open a chest with loot and move things into the bag.
    const before = await js(`Game.player.inventory.slots.filter(Boolean).length`);
    await js(`(() => { const k = Object.keys(Game.dungeon.chests).find(k => Game.dungeon.chests[k].count('ananas') === 0); const p = k.split(',').map(Number); Game.player.stopTravel(); Game.player._x = p[0]; Game.player._y = p[1]; Game.render(); })()`);
    await key('e');
    check(await js(`InventoryUI.chest !== null && !document.getElementById('chest').hidden`), 'E on a chest opens the chest window');
    await shot(`chest-${round + 1}.png`);
    await js(`InventoryUI.move('chest', InventoryUI.chest.slots.findIndex(Boolean), 'inv', Game.player.inventory.slots.findIndex(s => !s))`);
    check(await js(`Game.player.inventory.slots.filter(Boolean).length`) >= before, 'moving an item from chest to bag');
    await js(`InventoryUI.takeAll()`);
    await key('Escape');
    check(await js(`InventoryUI.chest === null`), 'Esc closes the chest');

    // Stacking: adding bread twice keeps one stack.
    check(await js(`(() => { const c = new Container('t', 4, 4); c.add('bread', 5); c.add('bread', 7); return c.slots.filter(Boolean).length === 1 && c.count('bread') === 12; })()`), 'items stack');

    if (round < 2) await press(120); // the last round skips wandering so Pedro can't end it before the win check
    console.log(`round ${round + 1}: ${await js(`[Game.level.name, Game.running, document.getElementById('message').textContent].join(' | ')`)}`);

    // Take the stairs down to the bottom, then grab the ananas to win (if nothing killed you first).
    await js(`InventoryUI.closeShop(); InventoryUI.closeChest(); InventoryUI.toggle(false); Menu.close(); true`);
    for (let d = 0; d < 4 && await js(`Game.running && Game.level.name === 'dungeon' && !!Game.level.down`); d++) {
      await js(`Game.player.stopTravel(); Game.player._x = Game.level.down[0]; Game.player._y = Game.level.down[1]; Game.render()`);
      await key('e');
    }
    if (await js(`Game.running`)) {
      check(await js(`Game.level.name === 'dungeon' && Game.level.depth === 5 && Game.pedro && Game.pedro.level === Game.level`), 'stairs lead down to level 5, where Pedro is');
    }
    if (await js(`Game.running && Game.level.name === 'dungeon'`)) {
      await js(`(() => { const k = Object.keys(Game.dungeon.chests).find(k => Game.dungeon.chests[k].count('ananas') > 0); const p = k.split(',').map(Number); Game.player.stopTravel(); Game.player._x = p[0]; Game.player._y = p[1]; InventoryUI.openChest(Game.dungeon.chests[k]); InventoryUI.quickMove('chest', Game.dungeon.chests[k].slots.findIndex(s => s && s.id === 'ananas')); })()`);
      check(await js(`!Game.running`), 'taking the ananas wins');
    }
    await key('Escape'); // back to the menu
  }
  if (process.argv.includes('--social-only')) {
    await socialChecks(js, key, click, check, shot);
    await companionChecks(js, key, click, check, shot);
    await adventurerChecks(js, key, click, check, shot);
    await questChecks(js, key, click, check, shot);
    await riverChecks(js, key, click, check, shot);
    await biomeChecks(js, key, click, check, shot);
  } else {
    await worldChecks(js, key, click, check, shot);
    await economyChecks(js, key, click, check, shot);
    await socialChecks(js, key, click, check, shot);
    await companionChecks(js, key, click, check, shot);
    await adventurerChecks(js, key, click, check, shot);
    await questChecks(js, key, click, check, shot);
    await riverChecks(js, key, click, check, shot);
    await biomeChecks(js, key, click, check, shot);
    await combatChecks(js, key, click, check, shot);
  }

  // The map view refits when the window changes size: the canvas changes size with the window and
  // still fits inside it. (The number of cells can stay the same if the window keeps its shape.)
  await js(`Game.setZoom(4); true`);
  const w0 = await js(`window.innerWidth + 'x' + window.innerHeight`);
  const c0 = await js(`Game.display.getContainer().width + 'x' + Game.display.getContainer().height`);
  win.setSize(900, 600);
  let w1 = w0;
  for (let i = 0; i < 30 && w1 === w0; i++) { await wait(100); w1 = await js(`window.innerWidth + 'x' + window.innerHeight`); }
  await wait(400);
  if (w1 === w0) {
    console.log('skip resizing check: the window did not change size on this system');
  } else {
    const c1 = await js(`Game.display.getContainer().width + 'x' + Game.display.getContainer().height`);
    const fits = await js(`(() => { const c = Game.display.getContainer(), b = document.getElementById('game'); const v = Game.view.join(); Game.fit();
      return Game.view.join() === v && c.width <= b.clientWidth + 1 && c.height <= b.clientHeight + 1 && (c.width > b.clientWidth * 0.9 || c.height > b.clientHeight * 0.9); })()`);
    check(c1 !== c0 && fits, `resizing the window refits the map view (window ${w0} -> ${w1}, canvas ${c0} -> ${c1})`);
  }
  win.setSize(1200, 760);

  await wait(200);
  if (errors.length) console.log('Errors:\n' + errors.join('\n'));
  console.log(errors.length ? 'SELFTEST FAILED' : 'SELFTEST PASSED');
  app.exit(errors.length ? 1 : 0);
}

// Factions, towns, goods, prices, caravans, taxes and soldiers.
async function economyChecks(js, key, click, check, shot) {
  await js(`InventoryUI.closeShop(); InventoryUI.closeChest(); InventoryUI.toggle(false); Menu.close(); Game.newWorld(); Game.setZoom(4); true`);
  check(await js(`Economy.factions.length === 3 && Game.overworld.towns.length === 12 && Economy.factions.every(f => f.towns.length === 4 && f.towns.filter(t => t.capital).length === 1 && f.capital.capital)`),
    '3 factions, each with a capital and 3 regional towns');
  check(await js(`Game.overworld.towns.every(t => Game.overworld.cells[t.pos.join()].type === (t.capital ? 'capital' : 'town'))`), 'capitals (Ω) and towns (⌂) are on the world map');
  check(await js(`(() => { const w = Game.overworld; return w.towns.filter(t => !t.capital).every(t => { const r = Economy.route(Economy.faction(t.faction).capital, t);
    const inner = r.slice(1, -1); return inner.length > 0 && inner.filter(c => w.cells[c.join()].road).length >= inner.length * 0.9; }); })()`), 'roads join every regional town to its capital');
  check(await js(`(() => { const a = Economy.factions; const r = Economy.route(a[0].capital, a[1].capital); return r && r.every(p => Game.overworld.cells[p.join()].road || Game.overworld.pois[p.join()]) && !Economy.route(a[1].capital, a[2].capital); })()`), 'a road joins the two capitals on your continent (none crosses the sea)');
  check(await js(`(() => { const w = Game.overworld; return Object.keys(w.cells).every(k => w.owner[k] !== undefined) && w.towns.every(t => w.owner[t.pos.join()] === t.faction)
    && new Set(Object.values(w.owner)).size === 3; })()`), 'every square belongs to a faction, towns to their own');

  // Border toggle.
  await key('b');
  check(await js(`Game.showBorders && !document.getElementById('factions').hidden && document.querySelectorAll('#factions .faction').length === 3
    && document.querySelectorAll('#factions .faction-town').length === 12`), 'B shows the borders and the faction panel');
  check(await js(`(() => { const w = Game.overworld; const t = w.towns[0]; const look = Game._look(t.pos.join()); return Game._borderLook(w, t.pos[0], t.pos[1], look).bg !== look.bg; })()`), 'borders tint the map in faction colours');
  await js(`document.querySelector('#hud .chip.button').click()`);
  check(await js(`!Game.showBorders && document.getElementById('factions').hidden`), 'the borders button in the status bar hides them again');

  // Roads are quicker.
  await js(`(() => { const w = Game.overworld; const k = Object.keys(w.cells).find(k => { if (!w.cells[k].road || w.pois[k]) return false; const p = k.split(',').map(Number);
    return ROT.DIRS[8].some(d => { const n = (p[0] + d[0]) + ',' + (p[1] + d[1]); return w.cells[n] && w.cells[n].road && !w.pois[n] && !Game.beingAt(p[0] + d[0], p[1] + d[1]); }); });
    const p = k.split(',').map(Number); Game.player._x = p[0]; Game.player._y = p[1];
    window._roadDir = ROT.DIRS[8].find(d => { const n = (p[0] + d[0]) + ',' + (p[1] + d[1]); return w.cells[n] && w.cells[n].road && !w.pois[n] && !Game.beingAt(p[0] + d[0], p[1] + d[1]); });
    window._t0 = Clock.minutes; Game.render(); })()`);
  await js(`Game.player.tryStep(_roadDir[0], _roadDir[1])`);
  check(await js(`Clock.minutes - _t0 === 8 && Game.overworld.roadMinutes === 8`), 'a step along a road takes 8 minutes (off-road depends on the land)');

  // Towns: people, goods, prices.
  check(await js(`Game.overworld.towns.every(t => t.pop >= 300 && t.goods.length >= 1 && Economy.GOODS.every(g => t.stock[g] >= 0)) && Economy.factions.every(f => f.capital.pop > Math.max(...f.towns.filter(t => !t.capital).map(t => t.pop)))`),
    'every town has people, goods it makes and stores; capitals are the biggest');
  check(await js(`(() => { const t = Game.overworld.towns[1]; const s = t.stock.metal; t.stock.metal = 0; const hi = Economy.buyPrice(t, 'metal'); t.stock.metal = 400; const lo = Economy.buyPrice(t, 'metal');
    t.stock.metal = Economy.target(t, 'metal'); const mid = Economy.buyPrice(t, 'metal'); t.stock.metal = s; return hi === 80 && lo === 5 && mid === 20; })()`), 'prices follow supply and demand (base 20: 4x when scarce, 0.25x when plentiful)');
  check(await js(`(() => { const t = Game.overworld.towns.find(t => t.goods.includes('grain')); t.stock.grain = 100; t.housing = t.pop * 2; const p = t.pop; Economy._townHour(t); return t.pop > p && !t.hungry; })()`), 'a fed town grows');
  check(await js(`(() => { const t = Game.overworld.towns.find(t => !t.goods.includes('grain')); t.stock.grain = 0; const p = t.pop; Economy._townHour(t); return t.pop < p && t.hungry; })()`), 'a town without grain shrinks');
  check(await js(`(() => { const t = Game.overworld.towns.find(t => !t.goods.includes('stone') && !t.goods.includes('grain')) || Game.overworld.towns.find(t => !t.goods.includes('stone')); t.stock.grain = 100; t.stock.stone = 0; t.housing = t.pop; const p = t.pop; Economy._townHour(t);
    const stuck = t.pop === p; t.stock.stone = 10; Economy._townHour(t); return stuck && t.pop > p && t.stock.stone < 10; })()`), 'growing needs stone for new houses');
  check(await js(`(() => { const t = Game.overworld.towns.find(t => !t.goods.includes('metal')); t.stock.metal = 0; Economy._townHour(t); const idle = t.forgeIdle; t.stock.metal = 5; Economy._townHour(t); return idle && !t.forgeIdle; })()`), 'the blacksmith needs metal');

  // The clock drives the economy, wherever you are.
  await js(`window._ticks = 0; const _t = Economy.tick; Economy.tick = function () { _ticks++; return _t.apply(this, arguments); }; Game.passTime(30); Game.passTime(30); Game.passTime(120); true`);
  check(await js(`_ticks === 3`), 'the economy ticks once per game hour');

  // Caravans and tax collectors on the roads.
  check(await js(`Game.overworld.beings.filter(b => b instanceof Caravan).length === 3 && Game.overworld.beings.filter(b => b instanceof TaxCollector).length === 3`), 'one caravan and one tax collector per faction, on the world map');
  await js(`window._cpos = Economy.caravans.map(c => [c._x, c._y]); window._steps = []; for (let h = 0; h < 30; h++) { const before = Economy.caravans.map(c => [c._x, c._y, !!c.path]); Economy.tick();
    Economy.caravans.forEach((c, i) => { if (before[i][2]) _steps.push(Math.max(Math.abs(c._x - before[i][0]), Math.abs(c._y - before[i][1]))); }); } true`);
  check(await js(`Economy.caravans.some((c, i) => c._x !== _cpos[i][0] || c._y !== _cpos[i][1]) && _steps.length > 0 && _steps.every(d => d <= Overworld.SCALE)`), 'caravans travel two squares per game hour');
  check(await js(`(() => { const t = Game.overworld.towns.find(t => t.goods.includes('luxury') && !t.capital); const c = Economy.caravans[t.faction]; const cap = c.faction.capital;
    Economy.towns.forEach(o => Economy.GOODS.forEach(g => o.stock[g] = Economy.target(o, g))); t.stock.luxury = 300; cap.stock.luxury = 0; c.cargo = { grain: 0, stone: 0, metal: 0, luxury: 0 };
    c.at = t; c.path = null; c.purse = 2000; c.depart(); return c.plan && c.plan.good === 'luxury' && c.cargo.luxury > 0 && c.at === cap; })()`), 'a caravan buys cheap luxury goods and takes them to its capital');
  check(await js(`(() => { const c = Economy.caravans[0]; const t = c.at; const q = c.cargo[c.plan.good]; const s = t.stock[c.plan.good]; c.purse = 100; const p0 = c.purse; const tr = c.faction.treasury; c.arrive();
    return c.load() === 0 && t.stock[c.plan.good] >= Math.min(400, s + q - 0.01) && c.purse > p0 && c.faction.treasury > tr; })()`), 'at the far end the caravan sells its load and pays a tenth of the profit to its treasury');

  // Trading with a caravan.
  await js(`(() => { const c = Economy.caravans[0]; const p = Game.player; const w = Game.overworld; c.wait = 99; c.path = null;
    const d = ROT.DIRS[8].find(d => { const k = (p._x + d[0]) + ',' + (p._y + d[1]); return w.cells[k] && w.cells[k].passable && !w.pois[k] && !Game.beingAt(p._x + d[0], p._y + d[1]); });
    c._x = p._x + d[0]; c._y = p._y + d[1]; c.cargo.grain = 10; window._cd = d; p.inventory.add('gold', 200); Game.render(); })()`);
  await js(`Game.player.tryStep(_cd[0], _cd[1])`);
  check(await js(`InventoryUI.shop && InventoryUI.shop.kind === 'caravan' && InventoryUI.shop.stock.slots.filter(s => s && s.market).length === 4`), 'walking into a caravan opens its trading window');
  check(await js(`(() => { const shop = InventoryUI.shop; const i = shop.stock.slots.findIndex(s => s && s.id === 'grain'); const price = shop.stock.slots[i].price; const g = Game.player.inventory.count('gold');
    InventoryUI.quickMove('shop', i); return Game.player.inventory.count('grain') === 1 && Economy.caravans[0].cargo.grain === 9 && Game.player.inventory.count('gold') === g - price; })()`), 'buying grain from the caravan');
  check(await js(`(() => { const inv = Game.player.inventory; const i = inv.slots.findIndex(s => s && s.id === 'grain'); const g = inv.count('gold'); InventoryUI.quickMove('inv', i);
    return inv.count('grain') === 0 && Economy.caravans[0].cargo.grain === 10 && inv.count('gold') > g; })()`), 'selling grain to the caravan');
  check(await js(`(() => { const inv = Game.player.inventory; inv.add('ruby', 1); const i = inv.slots.findIndex(s => s && s.id === 'ruby'); InventoryUI.quickMove('inv', i); const kept = inv.count('ruby') === 1; inv.remove('ruby', 1); return kept; })()`), 'the caravan only deals in trade goods');
  await key('Escape');

  // Taxes and the treasury.
  check(await js(`(() => { const f = Economy.factions[1]; const tc = Economy.collectors[1]; const t = f.towns.find(t => !t.capital); t.taxOwed = 37.5; tc.at = t; tc.purse = 0; tc.arrive();
    const got = tc.purse === 37 && t.taxOwed === 0.5; const tr = f.treasury; tc.at = f.capital; tc.arrive(); return got && f.treasury === tr + 37 && tc.purse === 0; })()`), 'the tax collector collects from the towns and pays the treasury at the capital');
  check(await js(`(() => { const f = Economy.factions[1]; f.treasury = 10; f.capital.taxOwed = 0; f.soldiers = 20; Economy._payday(f); return f.soldiers === 5 && f.unpaid === 15 && /sent home/.test(Economy.news.map(n => n.text).join()); })()`), 'soldiers the treasury cannot pay are fired');
  check(await js(`(() => { const f = Economy.factions[2]; f.treasury = 5000; f.soldiers = 10; f.capital.stock.metal = 100; f.capital.stock.stone = 50; const m = f.capital.stock.metal; Economy._payday(f);
    return f.soldiers === 12 && f.capital.stock.metal < m && f.treasury < 5000; })()`), 'a rich treasury hires soldiers and buys their metal');

  // Towns: businesses and the market at the general store.
  await js(`Game.player._x = Game.overworld.town[0]; Game.player._y = Game.overworld.town[1]; Game.render(); true`);
  await key('e');
  check(await js(`Game.level.name === 'town' && Game.level.poi.goods.every(g => Game.level.businesses.some(b => b.good === g && b.doors.length > 0))`), 'the town has a business for each good it makes');
  check(await js(`(() => { const shop = Game.level.shops.general; InventoryUI.openShop(shop); const t = Game.level.poi; t.stock.stone = 20; Shops.refreshMarket(shop);
    const i = shop.stock.slots.findIndex(s => s && s.id === 'stone'); InventoryUI.quickMove('shop', i); return Game.player.inventory.count('stone') === 1 && t.stock.stone === 19; })()`), 'the general store sells trade goods from the town stores');
  check(await js(`Game.level.shops.tavern.stock.slots.find(s => s && s.id === 'hot_meal').price === Shops.STOCK.tavern.find(l => l[0] === 'hot_meal')[2]`), 'ordinary shop prices stay fixed');
  await key('Escape');
  await js(`Game.leaveTown(); true`);

  // A capital: twice the size, castle, leader, guards.
  await js(`(() => { const f = Economy.factions[1]; Game.player._x = f.capital.pos[0]; Game.player._y = f.capital.pos[1]; Game.render(); })()`);
  await key('e');
  check(await js(`Game.level.name === 'town' && Game.level.poi.capital && Math.abs(Game.level.width * Game.level.height / (Town.SIZE[0] * Town.SIZE[1]) - 2) < 0.05`), 'a capital is twice the area of a town');
  check(await js(`(() => { const c = Game.level.castle; return c && c.leader && c.leader.role === 'leader' && Game.level.cells[(c.throneSpot[0]) + ',' + (c.throneSpot[1] - 1)].type === 'throne'; })()`), 'the capital has a castle with the faction leader by the throne');
  check(await js(`Game.level.castle.guards.length === 2`), 'one guard in the courtyard for every 4 soldiers (5 left after the firing)');
  await js(`Game.level.castle.leader.interact(Game.player)`);
  check(await js(`/treasury holds/.test(document.getElementById('message').textContent)`), 'the leader tells you the state of the realm');
  check(await js(`(() => { const L = Game.level, s = L.start; let seen = { [s.join()]: 1 }, q = [s]; while (q.length) { const p = q.pop(); for (const d of ROT.DIRS[8]) { const k = (p[0] + d[0]) + ',' + (p[1] + d[1]);
    if (!seen[k] && L.cells[k] && L.cells[k].passable) { seen[k] = 1; q.push(k.split(',').map(Number)); } } } return !!seen[L.castle.throneSpot.join()] && L.buildings.every(b => b.doors.some(d => seen[d.join()])); })()`),
    'every building and the throne room can be reached from the road in');
  await js(`InventoryUI.toggle(false); Game.player._x = Game.level.castle.gate[0]; Game.player._y = Game.level.castle.gate[1] + 1; Game.setZoom(2); true`);
  await shot('capital.png');
  await js(`Game.leaveTown(); Game.setZoom(0); Game.toggleBorders(true); true`);
  await shot('borders.png');
  await js(`Game.toggleBorders(false); Game.setZoom(4); true`);
}

// Townsfolk: families, opinions, relationship flairs, proximity meetings, births and deaths
// (src/systems/Social.js). The long population check is scripts/simulate-social.js.
async function socialChecks(js, key, click, check, shot) {
  // Like js(), but a script that throws fails its check (with the error printed) instead of stopping the test.
  const q = async (code) => {
    const r = await js(`(() => { try { return (${code}); } catch (e) { return 'ERR ' + e.message + ' @ ' + String(e.stack).split('\\n')[1]; } })()`);
    if (typeof r === 'string' && r.startsWith('ERR')) { console.log(r); return false; }
    return r;
  };
  await js(`InventoryUI.closeShop(); InventoryUI.closeChest(); InventoryUI.toggle(false); Menu.close(); Game.newWorld(); Game.setZoom(4); Clock.minutes = 9 * 60; Game.enterTown(); true`);
  const folk = `Game.level.social.people.filter(p => p.alive)`;
  check(await q(`(() => { const s = Game.level.social; return s && s.people.length >= 12 && s.people.every(p => p.surname && p.first && Social.age(p) >= 0 && Game.level.beings.includes(p)); })()`),
    'every home in a new town holds a family (first name, surname, age)');
  check(await q(`(() => { const L = Game.level; const out = L.social.homes.filter(h => h.cluster && h.cluster !== 'town'); const core = L.clusters[0].core;
      return L.clusters.length >= 3 && out.length >= 3 && out.every(h => h.right < core.left || h.left > core.right || h.bottom < core.top || h.top > core.bottom)
        && L.fields.some(f => f.cluster && f.cluster !== 'town') || console.error('hamlet debug', JSON.stringify({ n: L.clusters.length, out: out.length, core, bad: out.filter(h => !(h.right < core.left || h.left > core.right || h.bottom < core.top || h.top > core.bottom)).map(h => [h.left, h.top, h.right, h.bottom, h.cluster]), f: L.fields.map(f => f.cluster) })); })()`), 'the town has hamlets and farms with their own fields outside the town proper');
  check(await q(`(() => { const L = Game.level; const out = ${folk}.filter(p => p.home.cluster !== 'town' && Social.age(p) >= 16 && Social.age(p) < 65 && p.role !== 'shopkeeper');
      return out.length > 0 && out.filter(p => p.work.cluster === p.home.cluster).length >= out.length * 0.5; })()`), 'hamlet folk mostly work the fields next to home');
  check(await q(`['m', 'f'].every(s => Social.singles(Game.level, s).length >= Social.minSingles(Game.level))`), 'there are single men and single women of marrying age');
  check(await q(`(() => { const ppl = ${folk}; return ppl.some(p => ppl.filter(q => q.home === p.home).length >= 3) && ppl.some(p => Social.age(p) < 16) && Object.keys(Social.pairs).some(k => Social.pairs[k].kin === 'sibling'); })()`),
    'households have parents and children, and siblings');
  check(await q(`Object.values(Social.people).every(p => !p.father || !Social.people[p.father] || Social.people[p.father].surname === p.surname)`),
    'surnames are patrilineal: children carry their father\'s surname');
  check(await q(`(() => { const ppl = ${folk}; return ppl.filter(p => Social.partner(p)).every(p => !Social.closeKin(p, Social.partner(p))) && ppl.filter(p => p.father).every(p => {
      const f = Social.people[p.father], m = Social.people[p.mother]; return !f || !m || !Social.closeKin(f, m); }); })()`), 'no couple and no pair of parents are close kin');
  check(await q(`(() => { const ppl = ${folk}; const kids = ppl.filter(p => p.father && Social.people[p.father].alive && Social.people[p.father].level === Game.level);
      return kids.length > 0 && kids.every(k => Social.has(k, Social.people[k.father], 'familial')); })()`), 'family flairs are inherited (children and their fathers)');
  check(await q(`(() => { const a = ${folk}.find(p => Social.age(p) >= 18 && Social.age(p) < 60); const b = ${folk}.find(p => p !== a && p !== Social.partner(a) && !Social.kinWord(a, p) && !Social.closeKin(a, p));
      return Social.opinion(a, b) === 0 && Social.opinion(a, Game.player) === 0; })()`), 'opinions of strangers and of you start at 0');
  check(await q(`Social.gainChance(20, 20) === 0.1 && Social.gainChance(-40, -40) === 0.1 && Social.gainChance(60, 20) > 0.1 && Social.gainChance(100, 60) === 0.4`),
    'flair chance: 10% at the threshold, rising to 40% the further past it');

  // Flairs: friends above 20, rivals below -40, a couple above 60, a wedding above 80; lost again below the threshold.
  check(await q(`(() => { const ppl = ${folk}; let a, b;
      for (const x of ppl) { for (const y of ppl) { if (x !== y && Social.canRomance(x, y)) { a = x; b = y; break; } } if (a) break; }
      if (!a) { a = ppl.find(p => Social.age(p) >= 18 && !Social.partner(p)); b = Social.newcomer(Game.level); b.likes = a.sex; a.likes = b.sex; b.born = a.born; }
      window._a = a; window._b = b;
      a.opinions[b.id] = 30; b.opinions[a.id] = 30;
      for (let i = 0; i < 200 && !Social.has(a, b, 'platonic'); i++) { Social.interact(a, b, 'positive'); a.opinions[b.id] = b.opinions[a.id] = 30; }
      const friends = Social.has(a, b, 'platonic') && !Social.has(a, b, 'romantic');
      a.opinions[b.id] = 70; b.opinions[a.id] = 70;
      for (let i = 0; i < 200 && !Social.has(a, b, 'romantic'); i++) { Social.interact(a, b, 'positive'); a.opinions[b.id] = b.opinions[a.id] = 70; }
      const couple = Social.has(a, b, 'romantic') && Social.partner(a) === b;
      a.opinions[b.id] = 90; b.opinions[a.id] = 90; Social.pair(a, b).since -= 60;
      for (let i = 0; i < 200 && !Social.has(a, b, 'familial'); i++) { Social.interact(a, b, 'positive'); a.opinions[b.id] = b.opinions[a.id] = 90; }
      const wed = Social.spouse(a) === b && b.home === a.home;
      return friends && couple && wed; })()`), 'friends past 20, a couple past 60, a wedding past 80 (the couple then share a home)');
  check(await q(`(() => { const a = _a, b = _b; a.opinions[b.id] = 5; b.opinions[a.id] = 5; Social.interact(a, b, 'neutral'); const lostFriend = !Social.has(a, b, 'platonic');
      a.opinions[b.id] = 20; b.opinions[a.id] = 20; Social.interact(a, b, 'neutral'); const divorced = !Social.has(a, b, 'romantic') && Social.pair(a, b).kin === 'divorced' && !Social.partner(a);
      a.opinions[b.id] = -50; b.opinions[a.id] = -50;
      for (let i = 0; i < 200 && !Social.has(a, b, 'rivalry'); i++) { Social.interact(a, b, 'negative'); a.opinions[b.id] = b.opinions[a.id] = -50; }
      const rivals = Social.has(a, b, 'rivalry');
      a.opinions[b.id] = -10; b.opinions[a.id] = -10; Social.interact(a, b, 'neutral');
      return lostFriend && divorced && rivals && !Social.has(a, b, 'rivalry'); })()`), 'flairs drop off below their threshold; rivals form below -40');
  check(await q(`(() => { const a = _a, b = _b; const calm = Social.odds(a, b); Social.pair(a, b).flairs.rivalry = true; const tense = Social.odds(a, b);
      delete Social.pair(a, b).flairs.rivalry; Social.pair(a, b).flairs.platonic = true; const warm = Social.odds(a, b); delete Social.pair(a, b).flairs.platonic;
      return tense[0] < calm[0] && tense[1] > calm[1] && warm[0] > calm[0] && warm[1] < calm[1]; })()`), 'flairs skew the odds: rivals clash more, friends get on better');
  check(await q(`(() => { const ppl = ${folk}; const kin = []; ppl.forEach(x => ppl.forEach(y => { if (x !== y && Social.closeKin(x, y) && Social.age(x) >= 18 && Social.age(y) >= 18) kin.push([x, y]); }));
      return kin.length > 0 && kin.every(([x, y]) => !Social.canRomance(x, y)); })()`), 'close kin can never become a couple');

  // Proximity: one meeting per pair per day, only within 10 squares.
  check(await q(`(() => { const orig = Social.interact; const seen = {}; let twice = 0, far = 0, n = 0;
      Social.interact = function (a, b, f) { if (b.id) { const k = Clock.day() + ':' + Social.key(a, b); if (seen[k]) twice++; seen[k] = 1; n++;
        const dx = a._x - b._x, dy = a._y - b._y; if (dx * dx + dy * dy > 100) far++; } return orig.call(Social, a, b, f); };
      for (let h = 0; h < 6; h++) { Clock.minutes += 60; Social.advance(); }
      Social.interact = orig; window._meet = { twice, far, n }; return n > 0 && twice === 0 && far === 0; })()`), 'proximity: people within 10 squares meet once a day, never twice');
  check(await q(`(() => { const n0 = _meet.n; let n = 0; const orig = Social.interact; Social.interact = function (a, b, f) { if (b.id) n++; return orig.call(Social, a, b, f); };
      Social.proximityTick(Game.level, 12); Social.interact = orig; return n === 0; })()`), 'proximity: the same hour checked again fires no second meeting');
  check(await q(`Object.values(Social.people).every(p => !p.opinions || Object.values(p.opinions).every(v => v >= -100 && v <= 100))`), 'every opinion stays between -100 and 100');
  check(await q(`(() => { const ppl = ${folk}; const a = ppl[0], b = ppl[1]; a.opinions[b.id] = 50; b.opinions[a.id] = 50; Social.pair(a, b).flairs.platonic = true;
      for (let i = 0; i < 120; i++) Social.drift(Game.level); return a.opinions[b.id] < 10 && !Social.has(a, b, 'platonic'); })()`), 'opinions drift back toward 0 day by day, and a friendship that is not kept up ends');

  // You: chatting is an interaction.
  check(await q(`(() => { const v = ${folk}.find(p => p.role !== 'shopkeeper'); const before = Social.opinion(v, Game.player); Social.interact(v, Game.player, 'positive');
      const up = Social.opinion(v, Game.player) > before; v._chatDay = -1; v.interact(Game.player); const open = Dialogue.isOpen(); Social.talk(v, 'smalltalk'); Dialogue.close();
      return up && open && v._chatDay === Clock.day() && /[(][-+]?[0-9]+/.test(Social.describe(v)); })()`),
    'chatting changes what someone thinks of you (shown when you talk to them)');
  check(await q(`(() => { const k = Game.level.shops.tavern.keeper; const b = Social.opinion(k, Game.player); Game.player.inventory.add('gold', 50);
      const i = Game.level.shops.tavern.stock.slots.findIndex(s => s && s.id === 'bread'); Shops.buy(Game.level.shops.tavern, i); return Social.opinion(k, Game.player) > b; })()`),
    'buying from a shopkeeper pleases them');

  // Births and deaths.
  check(await q(`(() => { const m = ${folk}.find(p => p.sex === 'f' && Social.partner(p) && Social.partner(p).sex === 'm'); if (!m) return true; const f = Social.partner(m);
      const n = Game.level.beings.length; const baby = Social.birth(m, f);
      return baby.surname === f.surname && baby.father === f.id && baby.mother === m.id && Game.level.beings.length === n + 1 && baby.home === m.home && baby.role === 'child'
        && Social.has(baby, m, 'familial') && Social.has(baby, f, 'familial'); })()`), 'a baby takes the father\'s surname, lives with the mother, and is family to both');
  check(await q(`(() => { const v = ${folk}.find(p => p.role !== 'shopkeeper'); Social.die(v); return !v.alive && !Game.level.beings.includes(v) && Social.people[v.id] === v; })()`),
    'someone who dies leaves the town (their record stays for family trees)');
  check(await q(`(() => { const shop = Game.level.shops.blacksmith; const k = shop.keeper; Social.die(k); const h = shop.keeper;
      return h !== k && h.alive && h.role === 'shopkeeper' && h.work === k.work && Game.level.beings.includes(h); })()`), 'a dead shopkeeper\'s shop passes to someone else');
  check(await q(`Social.deathChance(10) < Social.deathChance(40) && Social.deathChance(40) < Social.deathChance(70) && Social.deathChance(70) < Social.deathChance(90)`),
    'the chance of dying climbs with age');
  check(await q(`(() => { const c = Social.census(Game.level).people; for (let d = 0; d < 20; d++) { Clock.minutes += 1440; Social.advance(); } const n = Social.census(Game.level).people;
      return n > 0 && Math.abs(n - c) <= 6 && Game.level.social.people.every(p => p.alive && Game.level.beings.includes(p)); })()`), '20 days pass in town without errors; the town stays populated');

  // The people panel.
  await key('p');
  check(await q(`!document.getElementById('people').hidden && document.querySelectorAll('#people .household').length >= 3 && /People of/.test(document.getElementById('people').textContent)`),
    'P shows the people panel: households, couples and opinions');
  await shot('people.png');
  await key('p');
  check(await q(`document.getElementById('people').hidden`), 'P hides it again');
}

// Dialogues, the friend's discount, and companions (src/ui/Dialogue.js, src/systems/Companion.js).
async function companionChecks(js, key, click, check, shot) {
  const q = async (code) => {
    const r = await js(`(() => { try { return (${code}); } catch (e) { return 'ERR ' + e.message + ' @ ' + String(e.stack).split('\\n')[1]; } })()`);
    if (typeof r === 'string' && r.startsWith('ERR')) { console.log(r); return false; }
    return r;
  };
  await js(`InventoryUI.closeShop(); InventoryUI.closeChest(); InventoryUI.toggle(false); Dialogue.close(); Menu.close(); Game.newWorld(); Game.setZoom(4); Clock.minutes = 9 * 60; Game.enterTown(); true`);
  const adult = `Game.level.social.people.filter(p => p.alive && p.role !== 'shopkeeper' && Social.age(p) >= 18 && Social.age(p) < 60 && !Social.partner(p))`;

  // Walking into someone opens the dialogue; you pick how the chat goes.
  check(await q(`(() => { const v = ${adult}.find(x => !Quests.isGiver(x) && !Quests.deliveryFor(x)) || ${adult}[0]; window._v = v; const p = Game.player; const c = Companion._spotNear(Game.level, [v._x, v._y]);
      p.stopTravel(); p._x = c[0]; p._y = c[1]; p.tryStep(v._x - c[0], v._y - c[1]); return Dialogue.isOpen() && Dialogue.who === v && document.querySelectorAll('#dialogue button.choice').length >= 6; })()`),
    'walking into a townsperson opens a dialogue with choices');
  await key('1'); // pay a compliment
  await shot('dialogue.png');
  check(await q(`Social.opinion(_v, Game.player) > 0 && _v._chatDay === Clock.day() && [...document.querySelectorAll('#dialogue button.choice')].slice(0, 3).every(b => b.disabled)`),
    'picking "compliment" (key 1) makes them like you; chat choices are spent for the day');
  check(await q(`(() => { const o = Social.opinion(_v, Game.player); _v._chatDay = -1; Social.talk(_v, 'insult'); const down = Social.opinion(_v, Game.player) < o;
      _v._chatDay = -1; const o2 = Social.opinion(_v, Game.player); Social.talk(_v, 'smalltalk'); return down && Social.opinion(_v, Game.player) === o2; })()`), 'insults lower it, small talk leaves it');
  check(await q(`(() => { const t = Dialogue.aboutTown(_v), f = Dialogue.aboutFamily(_v), fr = Dialogue.aboutFriends(_v), en = Dialogue.aboutEnemies(_v);
      const kin = Game.level.social.people.filter(q => q !== _v && q.alive && Social.kinWord(_v, q));
      return /General Store/.test(t) && /Forge/.test(t) && kin.every(k => f.includes(k.first)) && fr.length > 10 && en.length > 10; })()`),
    'asking about the town (shops, hamlets), family (every relative named), friends and enemies');
  await js(`Dialogue.close(); true`);

  // Friend's discount.
  check(await q(`(() => { const shop = Game.level.shops.tavern; const k = shop.keeper; k.playerFlairs = {}; InventoryUI.openShop(shop); const full = shop.stock.slots.find(l => l && l.base >= 10) || shop.stock.slots.find(Boolean);
      const p0 = full.price; InventoryUI.closeShop(); k.playerFlairs.platonic = true; InventoryUI.openShop(shop); const lot = shop.stock.slots.find(l => l && l.id === full.id);
      const g = Game.player.inventory.count('gold'); Game.player.inventory.add('gold', 500); const g0 = Game.player.inventory.count('gold');
      Shops.buy(shop, shop.stock.slots.indexOf(lot)); const paid = g0 - Game.player.inventory.count('gold'); InventoryUI.closeShop();
      return lot.price === Math.max(1, Math.round(p0 * 0.9)) && paid === lot.price && shop.discount === 0.1; })()`), 'a merchant who is your friend gives you 10% off');

  // Recruiting.
  check(await q(`(() => { const v = _v; v.playerFlairs = {}; return !Companion.terms(v).ok && Companion.terms(Game.level.shops.general.keeper).ok === false; })()`), 'strangers and shopkeepers will not join you');
  check(await q(`(() => { const v = _v; v.playerFlairs = { platonic: true }; const t = Companion.terms(v); const g0 = Game.player.inventory.count('gold');
      const ok = Companion.recruit(v); return t.cost === 50 && ok && g0 - Game.player.inventory.count('gold') === 50 && v.companion && Companion.list.includes(v) && v.equipment && v.inventory.count('potion_heal') === 1; })()`),
    'a friend joins for 50 gold, with a stat block, gear and a potion');
  check(await q(`(() => { const w = ${adult}.find(p => p !== _v && !p.companion); window._w = w; w.opinions.player = 95; let n = 0;
      while (!Social.playerHas(w, 'romantic') && n++ < 300) { w._chatDay = -1; Social.talk(w, 'flirt'); w.opinions.player = 95; }
      const g0 = Game.player.inventory.count('gold'); return Social.playerHas(w, 'romantic') && Companion.terms(w).cost === 0 && Companion.recruit(w) && Game.player.inventory.count('gold') === g0; })()`),
    'flirting past 60 can win a partner, who joins for free');
  check(await q(`(() => { const w = _w; const other = ${adult}.find(p => p !== w && !p.companion); return !Social.canRomance(w, other) || Social.partner(w); })()`), 'your partner will not court anyone else');

  // Walking into a companion swaps places; T talks to them.
  check(await q(`(() => { const v = _v, p = Game.player; const a = [p._x, p._y]; const c = Companion._spotNear(Game.level, a); v._moveTo(c[0], c[1]);
      p.tryStep(c[0] - a[0], c[1] - a[1]); return p._x === c[0] && p._y === c[1] && v._x === a[0] && v._y === a[1] && !Dialogue.isOpen(); })()`), 'walking into a companion swaps places');
  await key('t');
  check(await q(`Dialogue.isOpen() && Companion.list.includes(Dialogue.who) && /Stay close/.test(document.getElementById('dialogue').textContent)`), 'T talks to your nearest companion: gear, behaviours, healing, go home');
  await js(`Dialogue.close(); true`);

  // Gear window next to your bag.
  check(await q(`(() => { const v = _v; InventoryUI.openCompanion(v); const win = document.getElementById('companion'), bag = document.getElementById('inventory');
      const shown = !win.hidden && !bag.hidden && win.nextElementSibling === bag;
      Game.player.inventory.add('longsword', 1); Game.player.inventory.add('chain_shirt', 1);
      const i = Game.player.inventory.slots.findIndex(s => s && s.id === 'longsword'); Companion.equip(v, Game.player.inventory, i, 'weapon');
      const j = Game.player.inventory.slots.findIndex(s => s && s.id === 'chain_shirt'); const ac0 = v.getAC(); Companion.equip(v, Game.player.inventory, j);
      InventoryUI.refresh(); const ok = v.equipment.weapon === 'longsword' && v.equipment.armor === 'chain_shirt' && v.getAC() > ac0 && Companion.attackOf(v).name === 'Longsword'
        && document.querySelectorAll('#comp-equip .slot.filled').length >= 2 && document.querySelectorAll('#comp-grid .slot').length === 8;
      return shown && ok; })()`), 'their gear window opens next to your bag; gear from your bag equips them (AC and attack change)');
  await shot('companion-gear.png');
  await js(`InventoryUI.closeCompanion(); InventoryUI.toggle(false); true`);

  // Into a dungeon: companions come along; not on the world map.
  await js(`Game.leaveTown(); true`);
  check(await q(`Companion.list.every(c => c.level === Game.overworld && !Game.overworld.beings.includes(c))`), 'companions are not shown on the world map');
  await js(`Game.enterDungeon(); true`);
  check(await q(`Companion.list.length === 2 && Companion.list.every(c => c.level === Game.level && Game.level.beings.includes(c) && Game.player.distanceTo(c) <= 5)`), 'they follow you into the dungeon');

  // Heal at 30%.
  check(await q(`(() => { const v = _v; v.stats.hp = Math.floor(v.stats.maxHp * 0.3); const n = v.inventory.count('potion_heal'); Companion.act(v); return v.inventory.count('potion_heal') === n - 1 && v.stats.hp > Math.floor(v.stats.maxHp * 0.3); })()`),
    'at 30% HP a companion drinks a healing potion from their bag');

  // Behaviours.
  check(await q(`(() => { const v = _v, p = Game.player; v.behaviour = 'close'; const far = Game.level.freeCellsAll.map(k => k.split(',').map(Number)).find(c => Math.max(Math.abs(c[0] - p._x), Math.abs(c[1] - p._y)) > 8 && !Game.beingAt(c[0], c[1]));
      v._moveTo(far[0], far[1]); const pl = (a, b) => { const L = Game.level; let n = 0; new ROT.Path.AStar(b[0], b[1], (x, y) => { const c = L.cells[x + ',' + y]; return !!c && c.passable; }, { topology: 8 }).compute(a[0], a[1], () => n++); return n; }; const d0 = pl([v._x, v._y], [p._x, p._y]); for (let i = 0; i < 6; i++) Companion.act(v);
      const ok = pl([v._x, v._y], [p._x, p._y]) < d0 || Companion._targets(v).length > 0; if (!ok) console.error('close debug', JSON.stringify({ far, now: [v._x, v._y], me: [p._x, p._y], d0, hp: v.stats.hp })); return ok; })()`), '"stay close": a companion left behind walks back to you');
  check(await q(`(() => { const v = _v; v.behaviour = 'clear'; const ms = () => Game.level.beings.filter(m => m.hostile && m.isAlive()); const near = () => Math.min(...ms().map(m => v.distanceTo(m)));
      if (!ms().length) return true; const t = Companion._targets(v)[0]; const pl = (a, b) => { const L = Game.level; let n = 0; new ROT.Path.AStar(b[0], b[1], (x, y) => { const c = L.cells[x + ',' + y]; return !!c && c.passable; }, { topology: 8 }).compute(a[0], a[1], () => n++); return n; }; const d0 = pl([v._x, v._y], [t._x, t._y]); let swings = 0; const orig = Combat.attack;
      Combat.attack = function (a, d, at, o) { if (a === v) swings++; return orig.call(Combat, a, d, at, o); };
      const p0 = [v._x, v._y]; for (let i = 0; i < 6; i++) Companion.act(v); Combat.attack = orig;
      const ok = swings > 0 || !t.isAlive() || pl([v._x, v._y], [t._x, t._y]) < d0; if (!ok) console.error('clear debug', JSON.stringify({ p0, now: [v._x, v._y], t: [t._x, t._y], d0, hp: v.stats.hp, max: v.stats.maxHp, downed: v.downed, lvl: v.level === Game.level, beh: v.behaviour })); return ok; })()`), '"clear this level": they head for the monsters, wherever they are');
  check(await q(`(() => { const v = _v; v.behaviour = 'close'; v.stats.hp = v.stats.maxHp; const c = Companion._spotNear(Game.level, [v._x, v._y]); const m = new Monster(c[0], c[1], 'goblin', Game.level);
      Game.level.beings.push(m); Game.level.scheduler.add(m, true); const hp0 = m.stats.hp; let swings = 0; const orig = Combat.attack;
      Combat.attack = function (a, d, at, o) { if (a === v && d === m) swings++; return orig.call(Combat, a, d, at, o); };
      for (let i = 0; i < 8 && m.isAlive(); i++) Companion.act(v); Combat.attack = orig; return swings > 0; })()`), 'a companion attacks an enemy next to it');
  check(await q(`(() => { const v = _v; Game.level.beings.filter(m => m.hostile).forEach(m => { m.stats.hp = 0; }); v.behaviour = 'clear'; Companion.act(v); return v.behaviour === 'close'; })()`),
    'once the level is clear they go back to staying close');

  // Downed, flashing, healing.
  check(await q(`(() => { const v = _v; v.takeDamage(999, null); const now = Date.now; Date.now = () => 0; const c1 = Companion.colorOf(v); Date.now = () => 400; const c2 = Companion.colorOf(v); Date.now = now;
      const pos = [v._x, v._y]; Companion.act(v); return v.downed && v.stats.hp === 0 && Game.level.beings.includes(v) && c1 !== c2 && v._x === pos[0] && v._y === pos[1] && !!Companion._timer; })()`),
    'at 0 HP a companion is downed (not dead): it flashes and does nothing');
  check(await q(`(() => { const v = _v; const m = new Monster(v._x + 1, v._y, 'goblin', Game.level); Game.level.beings.push(m); const c = Companion._spotNear(Game.level, [m._x, m._y]);
      const p = Game.player; const far = Game.level.freeCellsAll.map(k => k.split(',').map(Number)).find(k => Math.max(Math.abs(k[0] - m._x), Math.abs(k[1] - m._y)) > 12);
      p._x = far[0]; p._y = far[1]; const hp = v.stats.hp; m.act(); const ignored = v.stats.hp === 0 && v.downed; Game.level.beings.splice(Game.level.beings.indexOf(m), 1); return ignored; })()`),
    'monsters leave a downed companion alone');
  check(await q(`(() => { const v = _v; Game.player.inventory.add('potion_heal', 1); const n = Game.player.inventory.count('potion_heal'); Companion.givePotion(v);
      return !v.downed && v.stats.hp > 0 && Game.player.inventory.count('potion_heal') === n - 1; })()`), 'giving a downed companion one of your potions gets them back up');
  check(await q(`(() => { const v = _v; v.takeDamage(999, null); Game.level.beings.filter(m => m.hostile).forEach(m => { m.stats.hp = 0; }); const t0 = Clock.minutes; Companion.bandage(v);
      return !v.downed && v.stats.hp >= 1 && v.stats.hp <= 4 && Clock.minutes === t0 + 10; })()`), 'or bandage them: 10 minutes, 1d4 HP');
  check(await q(`(() => { const v = _v; v.takeDamage(999, null); Game.takeStairs(-1); return Companion.list.includes(v) && v.downed; })()`), 'a downed companion comes with you when you leave the level');
  check(await q(`(() => { const v = _v; Companion.givePotion(v); Game.player.inventory.add('potion_heal', 1); const home = v.homeLevel; Companion.dismiss(v);
      return !v.companion && !Companion.list.includes(v) && home.beings.includes(v) && v.level === home && v._inArea(v.home); })()`), '"go home" sends a companion back to their house');
  check(await q(`document.querySelectorAll('#hud .bar').length >= 3`), 'companion HP shows in the status bar');
}

// The world: map size and zoom, the clock and its light, towns, shops, villagers, food, sleep,
// and dungeon levels.
// Travelling adventurers: taverns, gear for sale, dungeon maps, moving between towns; 5-level dungeons.
async function adventurerChecks(js, key, click, check, shot) {
  const q = async (code) => {
    const r = await js(`(() => { try { return (${code}); } catch (e) { return 'ERR ' + e.message + ' @ ' + String(e.stack).split('\\n')[1]; } })()`);
    if (typeof r === 'string' && r.startsWith('ERR')) { console.log(r); return false; }
    return r;
  };
  await js(`InventoryUI.closeShop(); InventoryUI.closeChest(); InventoryUI.toggle(false); Dialogue.close(); Menu.close(); Game.newWorld(); Game.setZoom(4); Clock.minutes = 9 * 60;
    window._pass = (m) => { for (let i = 0; i < m; i += 60) { Game.passTime(Math.min(60, m - i)); const p = Game.player; p.satiation = 100; p.fatigue = 0; p.stats.hp = p.stats.maxHp; } }; true`);
  check(await q(`GameMap.DEPTH === 5 && GameMap.MONSTERS_PER_LEVEL.length === 5 && GameMap.MONSTER_WEIGHTS.length === 5`), 'dungeons are 5 levels deep');
  check(await q(`Object.values(Game.overworld.pois).filter(p => p.kind === 'dungeon').length >= 5`), 'more dungeons, near the regional towns');
  check(await q(`Adventurers.list.length === Adventurers.COUNT && Adventurers.list.every(a => a.town && a.mapOf && a.mapOf.kind === 'dungeon' && !a.mapSold && a.gear.length >= Adventurers.GEAR[0])`),
    'adventurers start in towns with gear and a map of a dungeon to sell');
  check(await q(`Adventurers.list.every(a => a.mapOf === Adventurers.nearestDungeon(a.town))`), 'their map is of the dungeon nearest their town');
  check(await q(`Adventurers.list.every(a => a.gear.every(g => Items.get(g.id).rarity !== 'common'))`), 'their gear is better than the shops (uncommon or rarer)');

  // Into an adventurer's town: they're in the tavern.
  await js(`(() => { const a = Adventurers.list[0]; window._a = a; Game.enterTown(a.town.pos); })()`);
  check(await q(`(() => { const a = _a, b = a.being; const tav = Game.level.buildings.find(x => x.kind === 'tavern');
      return b && Game.level.beings.includes(b) && b.role === 'adventurer' && tav.inside.some(c => c[0] === b._x && c[1] === b._y); })()`), 'an adventurer staying in town stands in the tavern');
  check(await q(`Game.level.beings.filter(b => b.adventurer).length === Adventurers.here(Game.level.poi).length`), 'only the adventurers staying here are in town');
  check(await q(`(() => { const b = _a.being; return b.getAC() > 10 && b.getColor() === Adventurers.COLOR; })()`), 'they wear armour (AC above 10)');

  // Talking: the dialogue offers the map and their gear.
  check(await q(`(() => { const b = _a.being, p = Game.player; const c = Companion._spotNear(Game.level, [b._x, b._y]); p.stopTravel(); p._x = c[0]; p._y = c[1];
      p.tryStep(b._x - c[0], b._y - c[1]); const t = document.getElementById('dialogue').textContent;
      return Dialogue.isOpen() && Dialogue.who === b && t.includes(_a.mapOf.name) && /leagues/.test(t) && /gear/.test(t); })()`), 'walking into an adventurer opens their dialogue: map, gear, directions');
  await shot('adventurer.png');
  check(await q(`(() => { const inv = Game.player.inventory; inv.remove('gold', inv.count('gold')); const err = Adventurers.buyMap(_a); return /40 gold/.test(err) && !_a.mapSold; })()`), 'no map without 40 gold');
  check(await q(`(() => { const d = _a.mapOf; Game.player.inventory.add('gold', 100); Dialogue.adventurer(_a.being);
      document.querySelectorAll('#dialogue button.choice')[0].click();
      const lv = d.levels; const full = (l) => Object.keys(l.cells).every(k => l.memory[k]);
      return _a.mapSold && d.mapped === 3 && Game.player.inventory.count('gold') === 60 && lv.length === 3 && lv.every(full) && Game.level.name === 'town'; })()`),
    'buying the map puts the first 3 levels of the dungeon on your map (and costs 40 gold)');
  check(await q(`(() => { const t = document.getElementById('dialogue').textContent; return /sold/.test(t) && document.querySelectorAll('#dialogue button.choice')[0].disabled; })()`), 'one map per town: sold out until they move');
  check(await q(`(() => { const d = _a.mapOf; return Object.values(d.levels[0].chests).length > 0 && Object.keys(d.levels[0].chests).every(k => d.levels[0].memory[k].ch === d.levels[0].cells[k].ch); })()`), 'the map shows the layout, not the chests');

  // Their gear: buy one thing, it's gone from their pack; sell them something, it's added.
  check(await q(`(() => { const a = _a; Dialogue.close(); const shop = Shops.adventurer(a); InventoryUI.openShop(shop); const lot = shop.stock.slots[0]; const n = a.gear.length;
      Game.player.inventory.add('gold', lot.price); const ok = Shops.buy(shop, 0);
      return ok && a.gear.length === n - 1 && Game.player.inventory.count(lot.id) >= 1 && InventoryUI.shop === shop; })()`), 'buying from their pack: it is gone from their stock');
  check(await q(`(() => { const a = _a, shop = InventoryUI.shop; const inv = Game.player.inventory; inv.add('dagger', 1); const i = inv.slots.findIndex(s => s && s.id === 'dagger');
      const ok = Shops.sell(shop, i); return ok && a.gear.some(g => g.id === 'dagger') && shop.stock.slots.some(l => l && l.id === 'dagger'); })()`), 'selling them gear adds it to their pack');
  await js(`InventoryUI.closeShop(); InventoryUI.toggle(false); true`);

  // In the dungeon the map is already drawn, and travel can be planned through it.
  check(await q(`(() => { const d = _a.mapOf; Game.leaveTown(); Game.enterDungeon(d.pos); const l = Game.level; return l === d.levels[0] && /map shows the first 3 levels/.test(document.getElementById('message').textContent); })()`),
    'entering a mapped dungeon: your map is already drawn');
  check(await q(`(() => { const l = Game.level; return l.down && !!l.memory[l.down.join(',')]; })()`), 'the stairs down are on the map');
  await js(`Game._switchTo(Game.overworld, Game.overworld.town); true`);

  // Time passes: they leave, travel and arrive in another town with a fresh map.
  check(await q(`(() => { const a = _a, from = a.town; _pass(Math.max(60, a.leaveAt - Clock.minutes + 60));
      return a.town === null && a.dest && a.dest !== from && !a.being && !from.level.beings.some(b => b.adventurer === a); })()`), 'when their stay is up they set off for another town');
  check(await q(`(() => { const a = _a, dest = a.dest; _pass(Math.max(60, a.arriveAt - Clock.minutes + 60));
      return a.town === dest && !a.mapSold && a.mapOf === Adventurers.nearestDungeon(dest); })()`), 'arriving in a new town, they have a new map to sell');
  check(await q(`(() => { const a = _a; Game.enterTown(a.town.pos); return a.being && Game.level.beings.includes(a.being); })()`), 'and they are in that town’s tavern');
  check(await q(`(() => { const days = {}; Adventurers.list.forEach(a => { days[a.id] = []; });
      for (let h = 0; h < 24 * 20; h++) { _pass(60); Adventurers.list.forEach(a => { if (a.town) days[a.id].push(a.town.name); }); }
      return Adventurers.list.every(a => new Set(days[a.id]).size >= 3); })()`), 'over 20 days every adventurer visits 3 or more towns');
  await js(`Game._switchTo(Game.overworld, Game.overworld.town); true`);
}

// Quests, monster loot, threat, "stay behind me", world-map vision, pause menu and dev mode.
async function questChecks(js, key, click, check, shot) {
  const q = async (code) => {
    const r = await js(`(() => { try { return (${code}); } catch (e) { return 'ERR ' + e.message + ' @ ' + String(e.stack).split('\\n')[1]; } })()`);
    if (typeof r === 'string' && r.startsWith('ERR')) { console.log(r); return false; }
    return r;
  };
  await js(`InventoryUI.closeShop(); InventoryUI.closeChest(); InventoryUI.toggle(false); Dialogue.close(); Menu.close(); if (Dev.on) Dev.set(false); Game.newWorld(); Game.setZoom(4); Clock.minutes = 9 * 60;
    window._pass = (m) => { for (let i = 0; i < m; i += 60) { Game.passTime(Math.min(60, m - i)); const p = Game.player; p.satiation = 100; p.fatigue = 0; p.stats.hp = p.stats.maxHp; } };
    Game.player.inventory.add('gold', 500); Game.enterTown(); true`);
  const adults = `Game.level.social.people.filter(p => p.alive && p.role !== 'shopkeeper' && Social.age(p) >= 16 && !p.companion)`;

  // Who gives quests.
  check(await q(`Game.level.social.people.filter(p => p.role === 'shopkeeper').every(p => Quests.isGiver(p))`), 'every shopkeeper gives quests');
  check(await q(`(() => { let n = 0, g = 0; for (let t = 0; t < 40; t++) { ${adults}.forEach(p => { delete p._giver; n++; if (Quests.isGiver(p)) g++; }); } const r = g / n; console.log('quest givers among other adults: ' + Math.round(r * 100) + '%'); return r > 0.15 && r < 0.25; })()`),
    'about 1 in 5 other grown-ups gives quests');
  check(await q(`${adults}.filter(p => Social.age(p) < 16).every(p => !Quests.isGiver(p)) && Game.level.social.people.filter(p => Social.age(p) < 16).every(p => !Quests.isGiver(p))`), 'children do not give quests');

  // Fetch: things lying around town.
  check(await q(`(() => { const k = Game.level.social.people.find(p => p.role === 'shopkeeper'); window._k = k; k.opinions.player = 0; const qu = Quests.offer(k, 'fetch'); window._q = qu;
      Dialogue.villager(k); const t = document.getElementById('dialogue').textContent; return qu.type === 'fetch' && /Any work for me/.test(t); })()`), 'a shopkeeper offers a job in their dialogue ("Any work for me?")');
  check(await q(`(() => { const btn = [...document.querySelectorAll('#dialogue button.choice')].find(b => /Any work/.test(b.textContent)); btn.click();
      const t = document.getElementById('dialogue').textContent; [...document.querySelectorAll('#dialogue button.choice')].find(b => /do it/.test(b.textContent)).click();
      const piles = Object.values(Game.level.chests).filter(c => c.questPile && c.count(_q.item) === 1);
      return /Reward/.test(t) && _q.state === 'active' && Quests.active.includes(_q) && piles.length === _q.count; })()`), 'accepting a fetch job scatters the things around town');
  check(await q(`(() => { Dialogue.close(); Game.render(); const d = Dialogue; d.journal(); const t = document.getElementById('dialogue').textContent; d.close(); return /Quest journal/.test(t) && /found 0 of/.test(t); })()`), 'J journal lists the quest and how far along it is');
  await js(`Dialogue.close(); true`);
  await key('j');
  check(await q(`Dialogue.isOpen() && /Quest journal/.test(document.getElementById('dialogue').textContent)`), 'J opens the quest journal');
  await js(`Dialogue.close(); true`);
  check(await q(`(() => { const L = Game.level; const keys = Object.keys(L.chests).filter(k => L.chests[k].questPile); const p = Game.player;
      keys.forEach(k => { const c = k.split(',').map(Number); p._x = c[0]; p._y = c[1]; InventoryUI.openChest(L.chests[k]); InventoryUI.takeAll(); InventoryUI.closeChest(); });
      Game.render(); return Game.player.inventory.count(_q.item) === _q.count && Quests.ready(_q) && !Object.values(L.chests).some(c => c.questPile); })()`), 'picking them up: the quest is ready (and the piles are gone)');
  check(await q(`(() => { const g0 = Game.player.inventory.count('gold'), o0 = _k.opinions.player; Dialogue.villager(_k);
      [...document.querySelectorAll('#dialogue button.choice')].find(b => /what you asked for/.test(b.textContent)).click();
      return _q.state === 'done' && Game.player.inventory.count('gold') === g0 + _q.reward && Game.player.inventory.count(_q.item) === 0 && _k.opinions.player >= o0 + 20 && !Quests.active.includes(_q); })()`), 'handing it in: gold, and they like you 20 more');
  check(await q(`(() => { Dialogue.villager(_k); const b = [...document.querySelectorAll('#dialogue button.choice')].find(b => /Any work/.test(b.textContent)); Dialogue.close(); return b && b.disabled && /not today/.test(b.textContent); })()`), 'no new job from them for a couple of days');

  // Dungeon item, stolen item, rescue: all in a dungeon near town.
  const giver = `(() => { const p = ${adults}.find(p => !p.quest); p._giver = true; return p; })()`;
  check(await q(`(() => { const g = ${giver}; const qu = Quests.offer(g, 'dungeon'); qu.depth = 2; window._qd = qu; Quests.accept(qu);
      const L = Game._dungeonLevel(qu.dungeon, 2); const pack = L.chests[qu.where];
      return Quests._dungeonsNear(Game.level.poi).includes(qu.dungeon) && pack && pack.count(qu.item) === 1; })()`), 'dungeon job: the thing is in a pack on the right level of a nearby dungeon');
  check(await q(`(() => { const g = ${giver}; const qu = Quests.offer(g, 'loot'); qu.depth = 3; qu.monster = 'goblin'; qu.monsterName = 'goblin'; window._ql = qu; Quests.accept(qu);
      const L = Game._dungeonLevel(qu.dungeon, 3); const m = L.beings.find(b => b.carrying === qu.item); window._m = m;
      return m && m.kind === 'goblin' && m.loot.count(qu.item) === 1 && m.getColor() === Monster.CARRIER_COLOR; })()`), 'stolen-item job: a monster of the right kind carries it (and shows in magenta)');
  check(await q(`(() => { const g = ${giver}; const qu = Quests.offer(g, 'rescue'); qu.depth = 1; window._qr = qu; Quests.accept(qu);
      const c = qu.captive; return c.captive && !c.level && !Game.level.beings.includes(c) && /rescue/.test(Quests.title(qu)); })()`), 'rescue job: a captive waits for the dungeon level to be made');
  check(await q(`(() => { const g = ${giver}; const qu = Quests.offer(g, 'deliver'); window._qv = qu; const n0 = Game.player.inventory.count(qu.item); Quests.accept(qu);
      return qu.dest && qu.dest !== Game.level.poi && Game.player.inventory.count(qu.item) === n0 + 1; })()`), 'delivery job: you get the letter or parcel to take to another town');

  // Into the dungeon.
  await js(`Game.leaveTown(); Game.enterDungeon(_qr.dungeon.pos); true`);
  check(await q(`(() => { const c = _qr.captive; return Game.level.depth === 1 && c.level === Game.level && Game.level.beings.includes(c) && c.captive; })()`), 'the captive is on their dungeon level');
  check(await q(`(() => { const c = _qr.captive, L = Game.level; const m = new Monster(0, 0, 'goblin', L); const s = Companion._spotNear(L, [c._x, c._y]); m._moveTo(s[0], s[1]); L.beings.push(m); L.scheduler.add(m, true);
      const p = Game.player; p._x = L.start[0]; p._y = L.start[1]; const hp = c.stats.hp, pos = [c._x, c._y]; let swings = 0; const orig = Combat.attack;
      Combat.attack = function (a, d, at, o) { if (a === c || d === c) swings++; return orig.call(Combat, a, d, at, o); };
      for (let i = 0; i < 5; i++) { c.act(); m.act(); } Combat.attack = orig; window._gm = m;
      return swings === 0 && c._x === pos[0] && c._y === pos[1]; })()`), 'a captive does not fight, and monsters leave them be');
  check(await q(`(() => { const c = _qr.captive, p = Game.player; const s = Companion._spotNear(Game.level, [c._x, c._y]); p._x = s[0]; p._y = s[1];
      p.tryStep(c._x - s[0], c._y - s[1]); const open = Dialogue.isOpen() && Dialogue.who === c;
      [...document.querySelectorAll('#dialogue button.choice')].find(b => /Come with me/.test(b.textContent)).click();
      return open && c.companion && Companion.list.includes(c) && !c.captive && Quests.ready(_qr); })()`), 'talking to them frees them: they join you for free');
  check(await q(`(() => { const c = _qr.captive, m = _gm, L = Game.level; c._moveTo(m._x + 1, m._y); if (!L.cells[c._x + ',' + c._y].passable || Game.beingAt(c._x, c._y)) c._moveTo(m._x - 1, m._y);
      c.behaviour = 'close'; Game.player._x = c._x; Game.player._y = c._y + 1; let swings = 0; const orig = Combat.attack;
      Combat.attack = function (a, d, at, o) { if (a === c) swings++; return orig.call(Combat, a, d, at, o); };
      for (let i = 0; i < 3; i++) Companion.act(c); Combat.attack = orig; return swings > 0 || !m.isAlive(); })()`), 'once freed, they fight');

  // Loot: monsters carry it, and it drops when they die.
  check(await q(`(() => { const L = Game._dungeonLevel(_ql.dungeon, 3); const m = _m; const k = m._x + ',' + m._y; const before = m.loot.slots.filter(Boolean).length;
      m.takeDamage(999, Game.player); const pile = L.chests[k]; return pile && pile.count(_ql.item) === 1 && pile.slots.filter(Boolean).length >= before; })()`), 'killing the thief drops what it carried, the stolen thing too');
  check(await q(`(() => { let n = 0, any = 0; for (let i = 0; i < 200; i++) { const m = new Monster(0, 0, 'goblin', { depth: 2 }); if (m.loot.slots.some(Boolean)) any++; } return any > 100; })()`), 'most monsters carry some loot');
  check(await q(`(() => { const L = Game._dungeonLevel(_qd.dungeon, 2); const p = Game.player; const c = _qd.where.split(',').map(Number); Game._switchTo(L, c);
      InventoryUI.openChest(L.chests[_qd.where]); InventoryUI.takeAll(); InventoryUI.closeChest(); const L3 = Game._dungeonLevel(_ql.dungeon, 3);
      const k = Object.keys(L3.chests).find(k => L3.chests[k].count(_ql.item)); L3.chests[k].remove(_ql.item, 1); p.inventory.add(_ql.item, 1);
      return Quests.ready(_qd) && Quests.ready(_ql); })()`), 'with the lost and the stolen things in your bag, those jobs are ready');

  // Back to town: hand in the rescue, the dungeon and stolen ones.
  await js(`Game._switchTo(Game.overworld, Game.overworld.town); Game.enterTown(); true`);
  check(await q(`(() => { const g = _qr.giver; Dialogue.villager(g); [...document.querySelectorAll('#dialogue button.choice')].find(b => /I found/.test(b.textContent)).click();
      return _qr.state === 'done' && Companion.list.includes(_qr.captive); })()`), 'bringing the captive back finishes the rescue; they stay with you');
  check(await q(`(() => { Quests.complete(_qd); Quests.complete(_ql); return _qd.state === 'done' && _ql.state === 'done'; })()`), 'the lost and stolen things go back to their owners');

  // Delivery in the other town.
  await js(`Game.leaveTown(); Game.enterTown(_qv.dest.pos); true`);
  check(await q(`(() => { const k = Game.level.shops.general.keeper; Dialogue.villager(k); const b = [...document.querySelectorAll('#dialogue button.choice')].find(b => /for you from/.test(b.textContent));
      const g0 = Game.player.inventory.count('gold'); b.click(); return _qv.state === 'done' && Game.player.inventory.count('gold') === g0 + _qv.reward && Game.player.inventory.count(_qv.item) === 0; })()`), 'the general store in the other town takes the delivery and pays');
  await js(`Dialogue.close(); true`);

  // Threat.
  await js(`Game.leaveTown(); Game.enterDungeon(); true`);
  check(await q(`(() => { const p = Game.player; const e0 = p.equipment.armor; p.equipment.armor = null; const a = Threat.gear(p); p.equipment.armor = 'plate_armor'; const b = Threat.gear(p); p.equipment.armor = e0; return b > a; })()`), 'threat: heavier gear draws more attention');
  check(await q(`(() => { const L = Game.level, p = Game.player, c = _qr.captive; c.downed = false; c.stats.hp = c.stats.maxHp;
      L.beings.filter(b => b.hostile).forEach(b => { L.scheduler.remove(b); }); L.beings = L.beings.filter(b => !b.hostile);
      const free = L.freeCellsAll.map(k => k.split(',').map(Number)).filter(q => { const d = (x, y) => L.cells[x + ',' + y] && L.cells[x + ',' + y].passable; return d(q[0] + 1, q[1]) && d(q[0] - 1, q[1]) && d(q[0], q[1] + 1) && d(q[0] + 1, q[1] + 1) && d(q[0] - 1, q[1] + 1); });
      const s = free[0]; const m = new Monster(s[0], s[1], 'goblin', L); L.beings.push(m); L.scheduler.add(m, true); window._tm = m;
      p._x = s[0] - 1; p._y = s[1]; c._moveTo(s[0] + 1, s[1]); m.alerted = true; Game.render();
      Threat.add(m, c, 40); let hitC = 0, hitP = 0; const orig = Combat.attack; Combat.attack = function (a, d) { if (a === m) { if (d === c) hitC++; if (d === Game.player) hitP++; } return { hit: false }; };
      m.act(); const first = m.target; Threat.add(m, p, 80); m.act(); Combat.attack = orig;
      return first === c && hitC === 1 && m.target === p && hitP === 1; })()`), 'threat: a monster attacks whoever hurt it most, and switches when you hurt it more');
  check(await q(`(() => { const L = Game.level, c = _qr.captive, m = _tm, p = Game.player; const s = Companion._spotNear(L, [c._x + 3, c._y + 3]) || Companion._spotNear(L, [c._x, c._y + 2]);
      const m2 = new Monster(s[0], s[1], 'goblin', L); L.beings.push(m2); L.scheduler.add(m2, true); m.threat.clear(); m2.threat.clear(); Threat.add(m2, p, 50); m2.target = p; m.target = c;
      c.behaviour = 'clear'; const t = Companion._targets(c); const ok = t[0] === m2 && Companion.priority(c, m2) > Companion.priority(c, m); c.behaviour = 'close'; return ok; })()`), 'threat: companions go first for the monster after you');

  // Stay behind me.
  check(await q(`(() => { const L = Game.level, c = _qr.captive, m = _tm, p = Game.player; L.beings.filter(b => b.hostile && b !== m).forEach(b => { L.scheduler.remove(b); L.beings.splice(L.beings.indexOf(b), 1); });
      c.behaviour = 'behind'; c.equipment.weapon = 'club'; m.windup = null; p._x = m._x - 1; p._y = m._y; c._moveTo(m._x, m._y + 1);
      let swings = 0; const orig = Combat.attack; Combat.attack = function (a, d, at, o) { if (a === c) swings++; return orig.call(Combat, a, d, at, o); };
      for (let i = 0; i < 3; i++) Companion.act(c); Combat.attack = orig;
      return c.distanceTo(m) >= 2 && c.distanceTo(p) <= 2 && swings === 0; })()`), '"stay behind me": a companion steps out of the enemy’s reach but stays by you');
  check(await q(`(() => { Dialogue.companion(_qr.captive); const t = document.getElementById('dialogue').textContent; Dialogue.close(); return /Stay behind me/.test(t); })()`), '"stay behind me" is one of the behaviours you can pick');

  // World-map vision.
  await js(`Game._switchTo(Game.overworld, Game.overworld.town); true`);
  check(await q(`(() => { const ow = Game.overworld; return ow.fog && Object.values(ow.pois).filter(p => p.kind === 'town').every(t => !!ow.memory[t.pos.join(',')]) && Object.keys(ow.cells).filter(k => ow.cells[k].road).every(k => !!ow.memory[k]); })()`),
    'the world map has fog; towns and roads are known from the start');
  check(await q(`(() => { const v = Game.visible, ks = Object.keys(v); const p = Game.player; return ks.length > 20 && ks.every(k => { const q = k.split(',').map(Number); return Math.max(Math.abs(q[0] - p._x), Math.abs(q[1] - p._y)) <= Sight.WORLD_HILL; }) && Object.keys(Game.overworld.memory).length < Object.keys(Game.overworld.cells).length; })()`),
    'you see a small radius around you on the world map');
  check(await q(`(() => { const mk = (types) => { const cells = {}; for (let x = 0; x < 12; x++) for (let y = 0; y < 3; y++) cells[x + ',' + y] = Tiles.make('plain', x, y); types.forEach(([x, t]) => cells[x + ',1'] = Tiles.make(t, x, 1)); return { cells }; };
      const open = Sight.world(mk([]), 0, 1)['5,1'], oneHill = Sight.world(mk([[2, 'hill']]), 0, 1)['5,1'], twoHills = Sight.world(mk([[2, 'hill'], [3, 'hill']]), 0, 1)['5,1'], mountain = Sight.world(mk([[2, 'mountain']]), 0, 1);
      return open && oneHill && !twoHills && !mountain['5,1'] && mountain['2,1']; })()`), 'hills half block the view (two hide what is behind), mountains block it; you still see the mountain');
  check(await q(`(() => { const ow = Game.overworld, c = Economy.caravans ? Economy.caravans[0] : ow.beings[0]; if (!c) return true; const far = !Game.visible[c.getX() + ',' + c.getY()]; return !far || !Game.canPlayerSee(c); })()`), 'caravans out of sight are not shown');

  // Pause menu and dev mode.
  await js(`InventoryUI.closeChest(); InventoryUI.closeShop(); InventoryUI.toggle(false); Dialogue.close(); Menu.close(); true`);
  await key('Escape');
  check(await q(`Menu.isOpen() && !document.getElementById('menu-tabs').hidden && document.getElementById('menu-title').textContent === 'Paused'`), 'Esc opens the pause menu with tabs');
  check(await q(`(() => { document.getElementById('tab-options').click(); const ok = !document.getElementById('menu-options').hidden && document.getElementById('menu-main').hidden;
      const box = document.getElementById('opt-dev'); box.checked = true; box.dispatchEvent(new Event('change')); return ok && Dev.on; })()`), 'the Options tab has the dev mode toggle');
  await shot('pause-options.png');
  await key('Escape');
  check(await q(`(() => { const p = Game.player; Game.render(); const hp = p.stats.hp; p.takeDamage(999, null); _pass(24 * 60); Game.render();
      return p.stats.hp === p.stats.maxHp && Game.running && p.satiation === 100 && p.fatigue === 0 && p.inventory.count('gold') >= Dev.GOLD; })()`), 'dev mode: infinite HP and gold, no hunger or fatigue');
  check(await q(`(() => { Game.render(); return Object.keys(Game.visible).length === Object.keys(Game.overworld.cells).length; })()`), 'dev mode: perfect vision on the world map');
  check(await q(`(() => { Game.enterDungeon(); Game.render(); const L = Game.level; return Object.keys(Game.visible).length === Object.keys(L.cells).length && L.beings.filter(b => b.hostile).every(b => Game.canPlayerSee(b)); })()`), 'dev mode: perfect vision in dungeons (every monster in view)');
  await js(`Game._switchTo(Game.overworld, Game.overworld.town); Game.enterTown(); true`);
  check(await q(`(() => { const v = ${adults}.find(p => !p.companion); window._dv = v; Dialogue.villager(v); const b = [...document.querySelectorAll('#dialogue button.choice.dev')];
      const col = b.length ? getComputedStyle(b[0]).color : ''; return b.some(x => /set their opinion/.test(x.textContent)) && col !== getComputedStyle([...document.querySelectorAll('#dialogue button.choice:not(.dev)')][0]).color; })()`),
    'dev mode: an extra dialogue line, in a different colour');
  check(await q(`(() => { const v = _dv; const pick = (re) => { Dialogue.villager(v); [...document.querySelectorAll('#dialogue button.choice')].find(b => /set their opinion/.test(b.textContent)).click();
      [...document.querySelectorAll('#dialogue button.choice')].find(b => re.test(b.textContent)).click(); return Social.opinion(v, 'player'); };
      const a = pick(/^1\\. -100/), ra = Social.playerHas(v, 'rivalry'); const b = pick(/^2\\. 0/); const c = pick(/^3\\. 100/), fc = Social.playerHas(v, 'platonic');
      return a === -100 && ra && b === 0 && c === 100 && fc && !Social.playerHas(v, 'rivalry'); })()`), 'dev mode: set their opinion of you to -100, 0 or 100');
  await shot('dev-dialogue.png');
  check(await q(`(() => { const kid = Game.level.social.people.find(p => Social.age(p) < 16 && !p.companion); const keeper = Game.level.shops.tavern.keeper;
      return Companion.terms(kid).ok && Companion.terms(keeper).ok && Companion.recruit(kid) && kid.companion; })()`), 'dev mode: anyone joins you (a child, a shopkeeper...)');
  await js(`Dialogue.close(); Dev.set(false); true`);
  check(await q(`(() => { const kid = Companion.list.find(c => Social.age(c) < 16); Companion.dismiss(kid); const v = ${adults}.find(p => !p.companion && !Social.playerHas(p, 'platonic') && !Social.playerHas(p, 'romantic'));
      return !Dev.on && !Companion.terms(v).ok; })()`), 'dev mode off: the usual rules again');
  await js(`Game._switchTo(Game.overworld, Game.overworld.town); true`);
}

// Rivers and streams on the world map and in towns.
async function riverChecks(js, key, click, check, shot) {
  const q = async (code) => {
    const r = await js(`(() => { try { return (${code}); } catch (e) { return 'ERR ' + e.message + ' @ ' + String(e.stack).split('\\n')[1]; } })()`);
    if (typeof r === 'string' && r.startsWith('ERR')) { console.log(r); return false; }
    return r;
  };
  await js(`InventoryUI.closeShop(); InventoryUI.closeChest(); InventoryUI.toggle(false); Dialogue.close(); Menu.close(); if (Dev.on) Dev.set(false);
    for (let i = 0; i < 25; i++) { Game.newWorld(); const w = Game.overworld.towns.map(t => Town.waterAt(t)); if (w.includes('river') && w.includes('stream')) break; } Game.setZoom(4); true`);
  check(await q(`(() => { const c = Object.values(Game.overworld.cells); return c.some(x => x.type === 'wriver') && c.some(x => x.type === 'wstream'); })()`), 'the world map has rivers and streams');
  check(await q(`(() => { const cells = Game.overworld.cells; const wet = k => cells[k] && (cells[k].type === 'wriver' || cells[k].type === 'wstream' || cells[k].bridgeOver);
      const seen = {}; let comps = 0, ok = 0;
      for (const k in cells) { if (!wet(k) || seen[k]) continue; comps++; let sea = false; const qu = [k]; seen[k] = true;
        for (let i = 0; i < qu.length; i++) { const [x, y] = qu[i].split(',').map(Number); for (const d of ROT.DIRS[8]) { const n = (x + d[0]) + ',' + (y + d[1]);
          if (cells[n] && (cells[n].type === 'water' || cells[n].type === 'lake')) sea = true; if (wet(n) && !seen[n]) { seen[n] = true; qu.push(n); } } }
        if (sea) ok++; }
      return comps > 0 && ok === comps; })()`), 'every river and stream runs into a sea or a lake');
  check(await q(`Object.values(Game.overworld.cells).filter(c => c.bridgeOver).every(c => c.type === 'wbridge' && c.road && c.passable)`), 'where a road crosses a river or stream there is a bridge');
  check(await q(`(() => { const ow = Game.overworld, p = Game.player; Game._switchTo(ow, ow.start);
      const test = (type) => { for (const k in ow.cells) { if (ow.cells[k].type !== type) continue; const [x, y] = k.split(',').map(Number);
        for (const d of ROT.DIRS[8]) { const fx = x - d[0], fy = y - d[1], f = ow.cells[fx + ',' + fy]; if (f && f.passable && !f.road && !/^w(river|stream|bridge)$/.test(f.type) && !Game.poiAt(fx, fy) && !Game.beingAt(fx, fy) && !Game.beingAt(x, y)) {
          p.stopTravel(); p._x = fx; p._y = fy; const m0 = Clock.minutes; p.tryStep(d[0], d[1]); return p._x === x && p._y === y ? Clock.minutes - m0 : -1; } } } return 0; };
      const r = test('wriver'), s = test('wstream'); return r === 45 && s === 25; })()`), 'wading: a step into a river takes 45 minutes, into a stream 25');

  // Towns on the water.
  check(await q(`(() => { const t = Game.overworld.towns.find(t => Town.waterAt(t) === 'river'); window._rt = t; Game.enterTown(t.pos); const L = Game.level;
      return L.water === 'river' && L.waterCells.length > L.height && L.waterCells.every(k => !L.cells[k].passable || L.cells[k].type === 'bridge') && /A river runs through town/.test(document.getElementById('message').textContent); })()`),
    'a town on a river has the river across its map (deep: you cannot wade it)');
  check(await q(`(() => { const L = Game.level; return L.waterCells.some(k => L.cells[k].type === 'bridge'); })()`), 'with bridges where its roads cross');
  check(await q(`(() => { const L = Game.level, cells = L.cells; const seen = {}, qu = [L.start.join(',')]; seen[qu[0]] = true;
      for (let i = 0; i < qu.length; i++) { const [x, y] = qu[i].split(',').map(Number); for (const d of ROT.DIRS[8]) { const n = (x + d[0]) + ',' + (y + d[1]); if (!seen[n] && cells[n] && cells[n].passable) { seen[n] = true; qu.push(n); } } }
      const r = c => seen[c[0] + ',' + c[1]]; return L.buildings.every(b => b.doors.some(r)) && L.fields.every(f => f.inside.some(r)); })()`), 'every house, shop and field can still be reached');
  check(await q(`(() => { const L = Game.level; const xs = L.waterCells.map(k => k.split(',').map(Number)); return xs.some(c => c[1] === 0) && xs.some(c => c[1] === L.height - 1); })()`), 'the river runs from the north edge to the south edge');
  await shot('town-river.png');
  check(await q(`(() => { Game.leaveTown(); const t = Game.overworld.towns.find(t => Town.waterAt(t) === 'stream'); Game.enterTown(t.pos); const L = Game.level;
      return L.water === 'stream' && L.waterCells.every(k => L.cells[k].passable || L.cells[k].type === 'deepwater') && L.waterCells.some(k => L.cells[k].type === 'tstream'); })()`), 'a town on a stream has a stream you can wade through (until it meets a lake or the sea)');
  check(await q(`Game.overworld.towns.filter(t => !t.capital).some(t => Town.waterAt(t))`), 'some towns stand by the water');
  await js(`Game._switchTo(Game.overworld, Game.overworld.town); true`);
}

// Kinds of land on the world map (climate by latitude, moisture), and the towns that take them on.
async function biomeChecks(js, key, click, check, shot) {
  const q = async (code) => {
    const r = await js(`(() => { try { return (${code}); } catch (e) { return 'ERR ' + e.message + ' @ ' + String(e.stack).split('\\n')[1]; } })()`);
    if (typeof r === 'string' && r.startsWith('ERR')) { console.log(r); return false; }
    return r;
  };
  const WANT = ['desert', 'erg', 'dhill', 'dmountain', 'savannah', 'floodplain', 'jungle', 'terraced', 'taiga', 'tundra', 'glacier', 'steppe', 'wetland', 'swamp', 'lake', 'farmland', 'island'];
  await js(`InventoryUI.closeShop(); InventoryUI.closeChest(); InventoryUI.toggle(false); Dialogue.close(); Menu.close(); if (Dev.on) Dev.set(false); window._seen = {};
    for (let i = 0; i < 8; i++) { Game.newWorld(); Object.values(Game.overworld.cells).forEach(c => _seen[c.type] = (_seen[c.type] || 0) + 1);
      if (${JSON.stringify(WANT)}.every(t => _seen[t])) break; } Game.setZoom(4); true`);
  const missing = await js(`${JSON.stringify(WANT)}.filter(t => !_seen[t]).join(', ')`);
  if (missing) console.log('missing biomes: ' + missing);
  check(missing === '', 'the world has deserts (sand seas, desert hills and mountains), savannah, floodplains, jungle, terraced hills, taiga, tundra, glaciers, steppe, wetlands, swamps, lakes, farmland and tropical islands');
  check(await q(`Object.keys(Game.overworld.cells).length === 320 * 100 && Game.overworld.width === 320 && Overworld.SCALE === 2`), 'the world map is twice as detailed (320 x 100)');
  const lat = `(k => { const y = +k.split(',')[1], H = Game.overworld.height; return Math.abs(y - (H - 1) / 2) / ((H - 1) / 2); })`;
  check(await q(`(() => { const cells = Game.overworld.cells, L = ${lat}; const avg = ts => { const ks = Object.keys(cells).filter(k => ts.includes(cells[k].type)); return ks.reduce((a, k) => a + L(k), 0) / ks.length; };
      window._lat = [avg(['desert', 'erg', 'jungle', 'savannah']), avg(['tundra', 'glacier', 'taiga'])]; return _lat[0] < 0.45 && _lat[1] > 0.6; })()`), 'hot lands lie near the equator, cold lands toward the poles');
  console.log('  mean latitude hot / cold: ' + (await js(`_lat.map(x => x.toFixed(2)).join(' / ')`)));
  check(await q(`(() => { const cells = Game.overworld.cells, L = ${lat}; return Object.keys(cells).every(k => (cells[k].type !== 'glacier' || L(k) > 0.5) && (cells[k].type !== 'jungle' || L(k) < 0.55)); })()`), 'no glaciers in the tropics, no jungle near the poles');
  check(await q(`(() => { const w = Game.overworld, cells = w.cells, seen = {}; let ok = true;
      for (const k in cells) { if (cells[k].type !== 'lake' || seen[k]) continue; const qu = [k]; seen[k] = true;
        for (let i = 0; i < qu.length; i++) { const [x, y] = qu[i].split(',').map(Number); if (x === 0 || y === 0 || x === w.width - 1 || y === w.height - 1) ok = false;
          for (const d of ROT.DIRS[4]) { const n = (x + d[0]) + ',' + (y + d[1]); if (cells[n] && cells[n].type === 'lake' && !seen[n]) { seen[n] = true; qu.push(n); } } } }
      return ok && Object.values(cells).some(c => c.type === 'lake'); })()`), 'lakes are inland water (they never reach the map edge)');
  check(await q(`(() => { const w = Game.overworld, R = 7 * Overworld.SCALE; return Object.keys(w.cells).filter(k => w.cells[k].type === 'farmland').every(k => { const [x, y] = k.split(',').map(Number);
      return w.towns.some(t => Math.max(Math.abs(t.pos[0] - x), Math.abs(t.pos[1] - y)) <= R); }); })()`), 'farmland lies around the towns');
  check(await q(`(() => { const cells = Game.overworld.cells; const ok = ['island', 'water', 'lake', 'wriver', 'wstream'];
      const bad = []; Object.keys(cells).filter(k => cells[k].type === 'island').forEach(k => { const [x, y] = k.split(',').map(Number); ROT.DIRS[8].forEach(d => { const nx = x + d[0], ny = y + d[1], n = cells[nx + ',' + ny];
        if (n && !ok.includes(n.type) && !Tiles[n.type].peak && !Game.poiAt(nx, ny)) bad.push(n.type + '@' + nx + ',' + ny); }); });
      if (bad.length) console.log('island next to ' + bad.slice(0, 5).join(' ')); return !bad.length; })()`), 'tropical islands stand alone in the water');
  check(await q(`(() => { const w = Game.overworld, m = Overworld._landmasses(w.cells, w.width, w.height); const t = w.towns;
      return m.length >= 2 && m[1].length > 900 * 4 && t.filter(x => x.continent === 0).length === 8 && t.filter(x => x.continent === 1).length === 4
        && Economy.factions.every((f, i) => t.filter(x => x.faction === i).every(x => x.continent === (i < 2 ? 0 : 1))); })()`), 'two continents: yours holds two kingdoms, the other one');
  check(await q(`(() => { const w = Game.overworld, home = w.pois[w.town.join()]; const reach = Overworld._distances(w.cells, w.start.join(), w.width, w.height);
      return w.towns.every(t => !!reach[t.pos.join()] === (t.continent === home.continent)) && !!reach[w.entrance.join()]; })()`), 'there is no way across the sea (the ananas dungeon is on your continent)');
  check(await q(`(() => { const w = Game.overworld, cells = w.cells, seen = {}; let max = 0;
      for (const k in cells) { if (cells[k].type !== 'lake' || seen[k]) continue; const qu = [k]; seen[k] = true;
        for (let i = 0; i < qu.length; i++) { const [x, y] = qu[i].split(',').map(Number); for (const d of ROT.DIRS[4]) { const n = (x + d[0]) + ',' + (y + d[1]); if (cells[n] && cells[n].type === 'lake' && !seen[n]) { seen[n] = true; qu.push(n); } } }
        max = Math.max(max, qu.length); }
      window._maxLake = max; return max > 0 && max <= Overworld.LAKE_MAX * 4; })()`), 'lakes are small (at most ' + 80 * 4 + ' squares)');
  check(await q(`!Tiles.water.passable && !Tiles.lake.passable`), 'you cannot walk on the sea or a lake');
  check(await q(`(() => { const home = Game.overworld.pois[Game.overworld.town.join()]; return Adventurers.list.every(a => (a.town || a.dest).continent === home.continent); })()`), 'adventurers stay on your continent');
  check(await q(`Game.overworld.towns.every(t => t.biome && Tiles[t.biome] && Tiles[t.biome].town)`), 'towns stand on land that can hold a town (not glaciers, sand seas or mountains)');
  check(await q(`Biomes.name('erg') === 'Sand sea' && Biomes.name('dmountain') === 'Desert mountains' && Biomes.name('island') === 'Tropical island'`), 'each kind of land has a name');

  // Every town takes on its land: ground, plants, water.
  {
    const res = await q(`(() => { const out = []; for (const t of Game.overworld.towns) { Game._switchTo(Game.overworld, t.pos); Game.enterTown(t.pos); const L = Game.level;
        const want = Town.LANDS[t.biome] ? t.biome : 'plain'; const biomeOk = L.biome === want || (want === 'plain' && L.biome === 'farmland');
        const ground = Town.LANDS[L.biome].ground; const n = Object.values(L.cells).filter(c => c.type === ground).length;
        const shoreOk = !t.shore || (L.shore === t.shore && L.shoreCells.length > 0) || !L.shore;
        const reach = Town._allReachable(L, L.cells);
        out.push([t.name, t.biome, L.biome, biomeOk, n > L.width * L.height * 0.15, shoreOk, reach, t.shore ? t.shore.kind + '-' + t.shore.side : '', L.shoreCells ? L.shoreCells.length : 0].join('|'));
        Game.leaveTown(); } return out.join(';'); })()`);
    const rows = String(res).split(';').map(r => r.split('|'));
    console.log('  towns: ' + rows.map(r => `${r[1]}${r[7] ? '/' + r[7] : ''}`).join(', '));
    check(rows.length >= 12 && rows.every(r => r[3] === 'true'), 'every town map takes on the land of its square on the world map');
    check(rows.every(r => r[4] === 'true'), 'its ground is that land (sand in deserts, snow in taiga and tundra, mud in swamps ...)');
    check(rows.every(r => r[5] === 'true') && rows.some(r => r[7] && +r[8] > 0), 'towns by a lake or the sea have its shore along the matching edge');
    check(rows.every(r => r[6] === 'true'), 'every house, shop and field can still be reached');
  }
  const hot = await q(`(() => { const t = Game.overworld.towns.find(t => ['desert', 'dhill'].includes(t.biome)) || Game.overworld.towns.find(t => ['savannah', 'jungle', 'steppe'].includes(t.biome)); if (!t) return ''; Game.enterTown(t.pos); return t.biome; })()`);
  if (hot) await shot('town-hot.png');
  const cold = await q(`(() => { Game.leaveTown(); const t = Game.overworld.towns.find(t => ['taiga', 'tundra'].includes(t.biome)) || Game.overworld.towns.find(t => ['swamp', 'wetland'].includes(t.biome)); if (!t) return ''; Game.enterTown(t.pos); return t.biome; })()`);
  if (cold) await shot('town-cold.png');
  console.log('  town screenshots: ' + hot + ', ' + cold);
  check(await q(`(() => { if (Game.level.name === 'town') Game.leaveTown(); return Game.level === Game.overworld; })()`), 'back on the world map');
  await js(`Dev.set(true); Game.setZoom(0); Game.render(); true`);
  await shot('world-biomes.png');
  await js(`Dev.set(false); Game.setZoom(4); Game._switchTo(Game.overworld, Game.overworld.town); true`);
}

async function worldChecks(js, key, click, check, shot) {
  const stepAnywhere = `(() => { const p = Game.player; for (const d of ROT.DIRS[8]) { const x = p._x + d[0], y = p._y + d[1]; const c = Game.cellAt(x, y);
    if (c && c.passable && !c.road && !Game.beingAt(x, y) && !Game.poiAt(x, y)) { p.tryStep(d[0], d[1]); return; } } })()`;
  await js(`InventoryUI.closeShop(); InventoryUI.closeChest(); InventoryUI.toggle(false); Menu.close(); Game.newWorld(); Game.setZoom(4); true`);
  check(await js(`Clock.text() === 'Day 1 08:00'`), 'the clock starts at day 1, 08:00');
  await js(stepAnywhere);
  check(await js(`(() => { const c = Game.cellAt(Game.player._x, Game.player._y); return Clock.minutes === 8 * 60 + c.minutes && Tiles.plain.minutes === 15; })()`), 'a step on the world map takes as long as the land it enters (15 minutes on plains)');

  // Zoom and camera.
  await js(`Game.setZoom(0); true`);
  check(await js(`Game.display.getOptions().width === 320 && Game.display.getOptions().height === 100 && Game.camera().join() === '0,0'`), 'zoomed all the way out shows the whole 320 x 100 map');
  await js(`Game.player._x = 160; Game.player._y = 50; Game.setZoom(7); true`);
  check(await js(`(() => { const v = Game.view; return v[0] >= 32 && v[1] >= 10 && v[0] < 320 && Game.camera().join() === (160 - Math.floor(v[0] / 2)) + ',' + (50 - Math.floor(v[1] / 2)); })()`), 'zoomed in, the camera centres on the player');
  check(await js(`(() => { const c = Game.display.getContainer(), b = document.getElementById('game'); return c.width <= b.clientWidth + 1 && c.height <= b.clientHeight + 1 && (c.width > b.clientWidth * 0.9 || c.height > b.clientHeight * 0.9); })()`), 'the map view fills the window without overflowing');
  await js(`Game.player._x = 2; Game.player._y = 1; true`);
  check(await js(`Game.camera().join() === '0,0'`), 'the camera stops at the map edge');
  await key('-');
  check(await js(`Game.zoom === 6`), 'the - key zooms out');
  await js(`Game.setZoom(4); Game.player._x = Game.overworld.town[0]; Game.player._y = Game.overworld.town[1]; Game.render(); true`);

  // Daylight.
  check(await js(`Clock.minutes = 12 * 60; Clock.light().join() === '255,255,255'`), 'full daylight at noon');
  check(await js(`Clock.minutes = 23 * 60; Clock.light()[0] < 100 && Clock.isNight()`), 'dark at night');
  await js(`Clock.minutes = 9 * 60; true`);

  // Town.
  await key('e');
  check(await js(`Game.level.name === 'town' && Game.level.width === Town.SIZE[0] && Game.level.height === Town.SIZE[1] && Town.SIZE[0] * Town.SIZE[1] > Game.WIDTH * Game.HEIGHT`), 'E on the town marker enters a town (bigger than a dungeon level)');
  check(await js(`['tavern', 'blacksmith', 'general'].every(k => Game.level.shops[k] && Game.level.shops[k].keeper)`), 'the town has a tavern, a blacksmith and a general store, each with a shopkeeper');
  check(await js(`Game.level.buildings.every(b => b.doors.length > 0) && Game.level.buildings.find(b => b.kind === 'tavern').beds.length > 0`), 'every building has a door, the tavern has beds');
  check(await js(`Game.level.beings.filter(b => b.role !== 'shopkeeper').length >= 3 && Game.level.fields.length >= 1`), 'villagers and fields');
  check(await js(`(() => { const L = Game.level, s = L.start; return L.beings.every(b => { let n = 0;
      new ROT.Path.AStar(b._x, b._y, (x, y) => (x === b._x && y === b._y) || !!(L.cells[x + ',' + y] && L.cells[x + ',' + y].passable), { topology: 8 }).compute(s[0], s[1], () => n++); return n > 0; }); })()`), 'everyone in town can be reached from the town gate');
  const m0 = await js(`Clock.minutes`);
  await js(stepAnywhere);
  check(await js(`Clock.minutes`) === m0 + 1, 'a step in town takes 1 minute');
  await shot('town.png');

  // Shops.
  await js(`Game.player.inventory.add('gold', 200); InventoryUI.openShop(Game.level.shops.tavern); true`);
  check(await js(`InventoryUI.shop === Game.level.shops.tavern && !document.getElementById('shop').hidden`), 'walking into the innkeeper opens the tavern shop');
  const g0 = await js(`Game.player.inventory.count('gold')`);
  await js(`InventoryUI.quickMove('shop', InventoryUI.shop.stock.slots.findIndex(s => s && s.id === 'hot_meal'), true)`);
  check(await js(`Game.player.inventory.count('hot_meal') === 1 && Game.player.inventory.count('gold') === ${g0} - InventoryUI.shop.stock.slots.find(s => s && s.id === 'hot_meal').price`), 'buying a meal costs gold coins');
  const g1 = await js(`Game.player.inventory.count('gold')`);
  await js(`Game.player.inventory.add('ruby', 1); InventoryUI.quickMove('inv', Game.player.inventory.slots.findIndex(s => s && s.id === 'ruby'))`);
  check(await js(`Game.player.inventory.count('ruby') === 0 && Game.player.inventory.count('gold') === ${g1} + 50`), 'selling a ruby gets half its 100 gold price');
  await shot('shop.png');
  await key('Escape');
  check(await js(`InventoryUI.shop === null`), 'Esc closes the shop');
  check(await js(`(() => { const ids = Game.level.shops.blacksmith.stock.slots.filter(Boolean).map(s => s.id); return ids.length >= 30 && ['greatsword', 'rapier', 'half_plate', 'longbow'].every(i => ids.includes(i)) && ids.every(i => Combat.slotFor(i)); })()`), 'the blacksmith sells the 5e weapons and armour, all equippable');
  check(await js(`Game.level.shops.general.stock.slots.some(s => s && s.id === 'camp_kit')`), 'the general store sells camping kits');

  // Food.
  await js(`Game.player.satiation = 40; InventoryUI.useItem(Game.player.inventory.slots.findIndex(s => s && s.id === 'hot_meal'))`);
  check(await js(`Game.player.satiation >= 89 && Game.player.satiation <= 90 && Game.player.inventory.count('hot_meal') === 0`), 'eating stew fills the satiation bar');
  const sat = await js(`Game.player.satiation`);
  await js(`Game.passTime(150); true`);
  check(await js(`Math.abs(Game.player.satiation - (${sat} - 10)) < 0.001`), 'satiation drops 1 point per 15 minutes');

  // Sleeping at the inn.
  await js(`(() => { const b = Game.level.buildings.find(b => b.kind === 'tavern').beds[0]; Game.player.stopTravel(); Game.player._x = b[0]; Game.player._y = b[1];
    Game.player.fatigue = 80; Game.player.stats.hp = 1; window._t0 = Clock.minutes; window._g0 = Game.player.inventory.count('gold'); Game.render(); })()`);
  await key('e');
  check(await js(`Game.player.fatigue === 0 && Clock.minutes === _t0 + 480 && Game.player.inventory.count('gold') === _g0 - 1 && Game.player.stats.hp === Game.player.stats.maxHp`), 'a tavern bed costs 1 gold: 8 hours of sleep, fatigue 0, full HP');

  // Villagers go to work.
  await js(`Clock.minutes = Math.floor(Clock.minutes / 1440) * 1440 + 6 * 60 + 30; Game.level.beings.forEach(b => b.placeForTime()); true`);
  check(await js(`Game.level.beings.filter(b => b.role !== 'shopkeeper').every(b => b._inArea(b.home))`), 'at 6:30 villagers are at home');
  await js(`Clock.minutes += 40; for (let i = 0; i < 250; i++) Game.level.beings.forEach(b => b.act()); true`);
  check(await js(`(() => { const v = Game.level.beings.filter(b => b.role !== 'shopkeeper'); return v.filter(b => b._inArea(b.work)).length >= Math.ceil(v.length / 2); })()`), 'after 7:00 villagers walk from home to their jobs');

  // Leaving town: the X key, and the map edge.
  await key('x');
  check(await js(`Game.level === Game.overworld && Game.player._x === Game.overworld.town[0] && Game.player._y === Game.overworld.town[1]`), 'X leaves town for the world map');
  await key('e');
  await js(`Game.player.stopTravel(); Game.player._x = Game.level.start[0]; Game.player._y = Game.level.start[1]; Game.render(); Game.player.tryStep(-1, 0); true`);
  check(await js(`Game.level === Game.overworld`), 'walking off the edge of town leaves it');

  // Camping, starving.
  await js(`Game.player.fatigue = 90; window._t0 = Clock.minutes; InventoryUI.useItem(Game.player.inventory.slots.findIndex(s => s && s.id === 'camp_kit'))`);
  check(await js(`Game.player.fatigue === 0 && Clock.minutes === _t0 + 480`), 'the camping kit sleeps 8 hours anywhere outside town');
  await js(`Game.player.satiation = 0; Game.player.stats.hp = 10; Game.passTime(125); true`);
  check(await js(`Game.player.stats.hp === 8`), 'starving costs 1 HP an hour');
  await js(`Game.player.satiation = 100; Game.player.stats.hp = Game.player.stats.maxHp; true`);

  // Dungeon levels.
  await js(`Game.enterDungeon(); true`);
  check(await js(`Game.level.depth === 1 && Game.level.beings.length === 3 && !!Game.level.down && Object.values(Game.level.chests).every(c => c.count('ananas') === 0)`), 'dungeon level 1: 3 monsters, stairs down, no ananas');
  const m1 = await js(`Clock.minutes`);
  await js(stepAnywhere);
  check(await js(`Clock.minutes`) === m1 + 1, 'a step in a dungeon takes 1 minute');
  await js(`Game.takeStairs(1); true`);
  check(await js(`Game.level.depth === 2 && Game.level.beings.length === 5 && Game.player._x === Game.level.start[0]`), 'level 2: more monsters, you arrive on the stairs up');
  await js(`Game.takeStairs(1); Game.takeStairs(1); true`);
  check(await js(`Game.level.depth === 4 && !!Game.level.down && Game.level.beings.length === 8 && !Game.pedro`), 'level 4: 8 monsters, stairs further down');
  await js(`Game.takeStairs(1); true`);
  check(await js(`Game.level.depth === 5 && !Game.level.down && Game.level.beings.length === 11 && Game.pedro && Game.pedro.level === Game.level && Object.values(Game.level.chests).some(c => c.count('ananas') === 1)`), 'level 5 (the bottom): 10 monsters plus Pedro, and the ananas');
  await js(`Game.takeStairs(-1); true`);
  check(await js(`Game.level.depth === 4 && Game.player._x === Game.level.down[0] && Game.player._y === Game.level.down[1]`), 'going up arrives on the stairs down');
  await js(`for (let i = 0; i < 4; i++) Game.takeStairs(-1); true`);
  check(await js(`Game.level === Game.overworld && Game.player._x === Game.overworld.entrance[0]`), 'the stairs up from level 1 lead back to the world map');
  check(await js(`(() => { const rare = d => { let n = 0; for (let i = 0; i < 4000; i++) { const r = Items.randomItem(d).rarity; if (r === 'rare' || r === 'epic') n++; } return n; }; return rare(3) > rare(1) * 1.5; })()`), 'deeper levels roll better loot');
}

// Rules checks: stat block, dice, equipment, Pedro's vision and diagonal moves, attacks, Dodge,
// the heavy swing and its tell, dying, killing Pedro, and click-to-move with its interrupt.
async function combatChecks(js, key, click, check, shot) {
  // A fresh world, in the dungeon. Hide Pedro's turns from random chance by stubbing dice where needed.
  await js(`InventoryUI.toggle(false); Menu.close(); Game.newWorld(); Game.player._x = Game.overworld.entrance[0]; Game.player._y = Game.overworld.entrance[1]; Game.render()`);

  // Click-to-move on the overworld: click a cell a few steps away and wait to arrive.
  // Pick a cell 3-6 steps away by an actual short path (mountains can force long detours).
  const target = await js(`(() => { const p = Game.player; const cells = Game.overworld.cells;
    for (const k in cells) { const q = k.split(',').map(Number); const d = Math.max(Math.abs(q[0] - p._x), Math.abs(q[1] - p._y));
      if (!cells[k].passable || d < 3 || d > 6 || !Game.overworld.memory[k]) continue;
      let n = 0; new ROT.Path.AStar(q[0], q[1], (x, y) => !!(cells[x + ',' + y] && cells[x + ',' + y].passable && Game.overworld.memory[x + ',' + y]), { topology: 8 }).compute(p._x, p._y, () => n++);
      if (n > 0 && n - 1 <= 6) return q; }
    return null; })()`);
  if (target) {
    await click(target[0], target[1]);
    for (let i = 0; i < 200 && await js(`!!Game.player.path`); i++) await wait(50);
    await wait(100);
    check(await js(`Game.player._x === ${target[0]} && Game.player._y === ${target[1]}`), 'clicking a cell walks there (diagonals allowed)');
  }
  await js(`Game.player.stopTravel(); Game.player._x = Game.overworld.entrance[0]; Game.player._y = Game.overworld.entrance[1]; Game.render()`);
  await key('e');
  check(await js(`Game.level === Game.dungeon`), 'combat world: entered the dungeon');
  // Down to Pedro's level, and clear out the other monsters so only Pedro takes turns.
  for (let d = 0; d < 4; d++) {
    await js(`Game.player._x = Game.level.down[0]; Game.player._y = Game.level.down[1]; Game.render()`);
    await key('e');
  }
  await js(`Game.level.beings.filter(b => b !== Game.pedro).forEach(b => Game.level.scheduler.remove(b)); Game.level.beings = [Game.pedro]; Game.render(); true`);

  // Stat block.
  check(await js(`(() => { const s = Game.player.stats; return Combat.ABILITIES.every(k => s.abilities[k] >= 3 && s.abilities[k] <= 18)
      && s.maxHp === Math.max(1, 10 + Combat.mod(s.abilities.con)) && s.hp === s.maxHp && s.prof === 2; })()`), 'player stats: 4d6-drop-lowest abilities, fighter HP');
  check(await js(`Game.player.getAC() === 11 + Combat.mod(Game.player.stats.abilities.dex)`), 'leather armour AC = 11 + Dex');
  check(await js(`(() => { for (let i = 0; i < 2000; i++) { const r = Dice.roll('2d6+1').total; const a = Dice.abilityScore(); if (r < 3 || r > 13 || a < 3 || a > 18) return false; } return true; })()`), 'dice stay in range');
  check(await js(`Game.pedro.stats.ac === 13 && Game.pedro.stats.maxHp === 15 && Game.pedro.stats.attack.bonus === 5`), 'Pedro uses the orc stat block');
  check(await js(`!Game.pedro.alerted && !Game.pedro.canSee(Game.player)`), 'Pedro starts out of sight and unaware');

  // Equipment.
  await js(`InventoryUI.toggle(true); ['longsword', 'iron_shield', 'chainmail', 'greataxe'].forEach(id => Game.player.inventory.add(id, 1)); InventoryUI.refresh()`);
  const idx = (id) => `Game.player.inventory.slots.findIndex(s => s && s.id === '${id}')`;
  await js(`InventoryUI.useItem(${idx('chainmail')}); InventoryUI.useItem(${idx('iron_shield')}); InventoryUI.useItem(${idx('longsword')})`);
  check(await js(`Game.player.equipment.armor === 'chainmail' && Game.player.equipment.shield === 'iron_shield' && Game.player.equipment.weapon === 'longsword' && Game.player.getAC() === 18`), 'equipping chain mail + shield gives AC 18');
  check(await js(`Game.player.inventory.count('leather_armor') === 1 && Game.player.inventory.count('dagger') === 1`), 'swapped-out gear goes back to the bag');
  check(await js(`Combat.playerAttack(Game.player).dice.indexOf('1d8') === 0`), 'longsword with a shield: 1d8');
  await js(`InventoryUI.useItem(${idx('greataxe')})`);
  check(await js(`Game.player.equipment.weapon === 'greataxe' && !Game.player.equipment.shield && Game.player.inventory.count('iron_shield') === 1`), 'a two-handed weapon takes the shield off');
  await js(`InventoryUI.useItem(${idx('longsword')})`);
  check(await js(`Combat.playerAttack(Game.player).dice.indexOf('1d10') === 0`), 'versatile longsword with no shield: 1d10');
  check(await js(`document.querySelectorAll('#equip-grid .slot').length === 4 && !document.getElementById('gear').hidden && document.querySelectorAll('#sheet .ability').length === 6`), 'character sheet and equipment slots show with the bag');
  await js(`Game.player.unequip('armor')`);
  check(await js(`Game.player.equipment.armor === null && Game.player.getAC() === 10 + Combat.mod(Game.player.stats.abilities.dex)`), 'unequipping armour');
  await js(`InventoryUI.toggle(false)`);

  // Find an open diagonal in a room: cells a, a+(1,1), a+(2,2) all floor.
  const diag = await js(`(() => { const c = Game.dungeon.cells; for (const k in c) { const [x, y] = k.split(',').map(Number);
      const ok = (dx) => c[(x + dx) + ',' + (y + dx)] && c[(x + dx) + ',' + (y + dx)].passable && !Game.dungeon.chests[(x + dx) + ',' + (y + dx)];
      if ((c[k].type === 'wood' || c[k].type === 'stone') && ok(0) && ok(1) && ok(2)) return [x, y]; } return null; })()`);
  // Vision: a hidden Pedro doesn't come for you.
  const hiddenOk = await js(`(() => { const pe = Game.pedro, pl = Game.player; let ok = true;
      for (let i = 0; i < 30; i++) { if (pe.canSee(pl)) break; pe.act(); if (pe.alerted || pe.lastSeen) { ok = pe.canSee(pl); break; } }
      return ok; })()`);
  check(hiddenOk, 'Pedro ignores a player he cannot see');

  // Diagonal chase.
  await js(`Monster.HEAVY_CHANCE = 0`);
  await js(`Game.player._x = ${diag[0] + 2}; Game.player._y = ${diag[1] + 2}; Game.pedro._x = ${diag[0]}; Game.pedro._y = ${diag[1]}; Game.pedro.act()`);
  check(await js(`Game.pedro.alerted && Game.pedro._x === ${diag[0] + 1} && Game.pedro._y === ${diag[1] + 1}`), 'Pedro sees you and steps diagonally toward you');

  // Attacks and Dodge, with a stubbed d20.
  await js(`window._d20 = Dice.d20; window.d20q = []; Dice.d20 = () => window.d20q.length ? window.d20q.shift() : 10; true`);
  await js(`d20q = [18, 3]`);
  check(await js(`Combat.attack(Game.pedro, Game.player, Game.pedro.stats.attack, { disadvantage: true }).hit === false`), 'Dodge: disadvantage keeps the lower d20 (18, 3 -> miss)');
  await js(`d20q = [18, 3]; Game.player.stats.hp = 100`);
  check(await js(`(() => { const r = Combat.attack(Game.pedro, Game.player, Game.pedro.stats.attack, {}); return r.hit && r.damage >= 4 && r.damage <= 15 && Game.player.stats.hp === 100 - r.damage; })()`), 'a hit rolls 1d12+3 damage and lowers HP');
  await js(`d20q = [20]`);
  check(await js(`(() => { const r = Combat.attack(Game.pedro, Game.player, Game.pedro.stats.attack, {}); return r.crit && r.damage >= 5 && r.damage <= 27; })()`), 'natural 20: critical hit doubles dice');
  await js(`d20q = [1]`);
  check(await js(`Combat.attack(Game.player, Game.pedro, { name: 'test', bonus: 50, dice: '1d4', type: 'piercing' }, {}).hit === false`), 'natural 1 always misses');

  // Q and F on your turn (Pedro next to you).
  await js(`Game.player.stats.hp = 100; Game.pedro.stats.hp = 15; Game.pedro._x = ${diag[0] + 1}; Game.pedro._y = ${diag[1] + 1}; Game.render()`);
  await js(`d20q = [15, 2]`); // Pedro's attack during his turn, with disadvantage: 2 -> miss
  await key('q');
  check(await js(`Game.player.stats.hp === 100 && /dodge/i.test(document.getElementById('message').textContent)`), 'Q dodges and Pedro attacks with disadvantage');
  await js(`d20q = [17, 3]`); // you hit (17 + bonus vs 13), Pedro misses (3)
  await key('f');
  check(await js(`/You attack Pedro/.test(document.getElementById('message').textContent) && Game.pedro.stats.hp < 15`), 'F attacks the adjacent enemy');

  // Heavy swing: tell, then step away.
  await js(`Game.pedro._startWindup(Game.player); Game.render()`);
  check(await js(`!!Game.pedro.windup && /WINDING UP/.test(document.getElementById('hud').textContent) && /greataxe high/.test(document.getElementById('message').textContent)`), 'heavy swing wind-up shows a tell');
  await js(`InventoryUI.toggle(true)`);
  await shot('combat.png');
  await js(`InventoryUI.toggle(false)`);
  const away = await js(`(() => { const p = Game.player; for (const d of ROT.DIRS[8]) { const x = p._x + d[0], y = p._y + d[1];
      const c = Game.cellAt(x, y); if (c && c.passable && !Game.beingAt(x, y)) return [x, y]; } return null; })()`);
  const hpBefore = await js(`Game.player.stats.hp`);
  await js(`d20q = [20, 20]; Game.player._x = ${away[0]}; Game.player._y = ${away[1]}; Game.pedro.act()`);
  check(await js(`Game.player.stats.hp === ${hpBefore} && Game.pedro.offBalance && !Game.pedro.windup`), 'stepping off the red square dodges the heavy swing; Pedro is off balance');
  // Heavy swing that lands.
  await js(`Game.pedro._x = ${diag[0] + 1}; Game.pedro._y = ${diag[1] + 1}; Game.player._x = ${diag[0] + 2}; Game.player._y = ${diag[1] + 2}; Game.pedro._startWindup(Game.player); d20q = [15]; Game.pedro.act()`);
  check(await js(`Game.player.stats.hp <= ${hpBefore} - 5 && Game.player.stats.hp >= ${hpBefore} - 27`), 'the heavy swing hits for 2d12+3 if you stay');

  // Click-to-move interrupt: walk across known cells, Pedro appears, you stop.
  await js(`Game.pedro.stats.hp = 15; Game.pedro._x = -50; Game.pedro._y = -50; Game.pedro.alerted = false; Game.pedro.lastSeen = null; Game.pedro.windup = null; Game.pedro.act = function () {}; Game.render()`);
  // Healing potion (Pedro is out of the way, so the turn it takes is safe).
  await js(`Game.player.stats.hp = 1; Game.player.inventory.add('potion_heal', 1); InventoryUI.useItem(${idx('potion_heal')})`);
  check(await js(`Game.player.stats.hp >= 5 && Game.player.stats.hp <= 11`), 'healing potion heals 2d4+2');

  await js(`(() => { const s = Game.dungeon.start; Game.player._x = s[0]; Game.player._y = s[1]; for (const k in Game.dungeon.cells) Game.dungeon.memory[k] = Game._look(k); Game.render(); })()`);
  const far = await js(`(() => { const p = Game.player; let best = null, bd = 0; for (const k in Game.dungeon.cells) { const c = Game.dungeon.cells[k]; if (!c.passable) continue;
      const q = k.split(',').map(Number); const d = Math.max(Math.abs(q[0] - p._x), Math.abs(q[1] - p._y)); if (d > bd) { bd = d; best = q; } } return best; })()`);
  await js(`Game.player.travelTo(${far[0]}, ${far[1]})`);
  await wait(250);
  check(await js(`!!Game.player.path`), 'click-to-move walks a long path step by step');
  // Put Pedro two cells ahead on the path, in plain view.
  await js(`(() => { const p = Game.player.path; const c = p[Math.min(2, p.length - 1)]; Game.pedro._x = c[0]; Game.pedro._y = c[1]; })()`);
  await wait(300);
  check(await js(`Game.player.path === null && !(Game.player._x === ${far[0]} && Game.player._y === ${far[1]}) && /You see Pedro and stop/.test(document.getElementById('message').textContent)`), 'walking stops when an enemy comes into view');

  // Killing Pedro leaves his remains.
  await js(`delete Game.pedro.act; Game.pedro.stats.hp = 1; d20q = [20]; Game.pedro._x = Game.player._x + 1; Game.pedro._y = Game.player._y;
    if (!Game.cellAt(Game.pedro._x, Game.pedro._y).passable) { Game.pedro._x = Game.player._x - 1; } Game.render()`);
  const pk = await js(`Game.pedro._x + ',' + Game.pedro._y`);
  await js(`Game.player.attackTarget(Game.pedro)`);
  check(await js(`!Game.pedro.isAlive() && Game.dungeon.chests['${pk}'] && Game.dungeon.chests['${pk}'].count('greataxe') >= 1 && Game.running`), 'killing Pedro drops his greataxe; the game goes on');

  // Exhaustion: a full fatigue bar gives your attacks disadvantage.
  await js(`Game.player.fatigue = 100; d20q = [20, 1]; true`);
  check(await js(`Combat.attack(Game.player, Game.pedro, { name: 'test', bonus: 5, dice: '1d4', type: 'piercing' }, {}).hit === false`), 'exhausted: attacks roll with disadvantage');
  await js(`Game.player.fatigue = 0; true`);

  // Dying ends the game (to a monster on the first level).
  await js(`Game.newWorld(); Game.enterDungeon(); Game.player.stats.hp = 1; const m = Game.level.beings[0]; m.stats.heavy = null;
    const p = Game.player; const spot = ROT.DIRS[8].map(d => [p._x + d[0], p._y + d[1]]).find(c => Game.cellAt(c[0], c[1]) && Game.cellAt(c[0], c[1]).passable && !Game.beingAt(c[0], c[1]));
    m._x = spot[0]; m._y = spot[1]; d20q = [20]; m.act()`);
  check(await js(`!Game.running && Game.player.stats.hp === 0 && /You died/.test(document.getElementById('banner').textContent)`), 'dropping to 0 HP ends the game');

  await js(`Dice.d20 = window._d20; Monster.HEAVY_CHANCE = 0.3; true`);
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
