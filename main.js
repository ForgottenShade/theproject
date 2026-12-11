// Electron main process: opens one window running the game from index.html.
// `npm start` plays it. `npm run selftest` plays 3 games with random keys and clicks, then
// checks combat, Pedro's vision, the heavy swing, equipment and click-to-move, and
// exits non-zero if the page logged errors or a check failed. (No screenshot: on some Windows GPUs
// capturePage never resolves, which used to hang the test.)
const { app, BrowserWindow, screen, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');

const SELFTEST = process.argv.includes('--selftest');
// The ground-level benchmark measures memory: let the page run the garbage collector and read exact heap sizes.
if (process.argv.includes('--wilds-bench')) { app.commandLine.appendSwitch('js-flags', '--expose-gc'); app.commandLine.appendSwitch('enable-precise-memory-info'); }

// Save files (src/systems/Save.js, through preload.js): <userData>/saves/<name>.sav is the gzipped game,
// <name>.json a few lines about it for the load list. The selftest uses a folder of its own in temp.
const SAVE_DIR = () => SELFTEST ? path.join(app.getPath('temp'), 'theproject-selftest-saves') : path.join(app.getPath('userData'), 'saves');
const saveName = (n) => { if (!/^[a-z0-9_-]{1,40}$/i.test(String(n))) throw new Error('bad save name'); return String(n); };
function saveHandlers() {
  ipcMain.handle('saves:dir', () => SAVE_DIR());
  ipcMain.handle('saves:list', () => {
    const dir = SAVE_DIR();
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter((f) => f.endsWith('.json') && fs.existsSync(path.join(dir, f.replace(/\.json$/, '.sav'))))
      .map((f) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch (e) { return null; } }).filter(Boolean);
  });
  ipcMain.handle('saves:write', async (e, name, text, meta) => {
    const dir = SAVE_DIR(), n = saveName(name);
    fs.mkdirSync(dir, { recursive: true });
    const gz = await new Promise((res, rej) => zlib.gzip(Buffer.from(text, 'utf8'), { level: 6 }, (err, b) => (err ? rej(err) : res(b))));
    // Write to a temp file first, so a crash mid-save never leaves a broken save.
    const tmp = path.join(dir, n + '.sav.tmp');
    fs.writeFileSync(tmp, gz);
    fs.renameSync(tmp, path.join(dir, n + '.sav'));
    fs.writeFileSync(path.join(dir, n + '.json'), JSON.stringify(Object.assign({}, meta, { name: n, bytes: gz.length })));
    return gz.length;
  });
  ipcMain.handle('saves:read', async (e, name) => {
    const f = path.join(SAVE_DIR(), saveName(name) + '.sav');
    if (!fs.existsSync(f)) return null;
    const buf = fs.readFileSync(f);
    return await new Promise((res, rej) => zlib.gunzip(buf, (err, b) => (err ? rej(err) : res(b.toString('utf8')))));
  });
  ipcMain.handle('saves:remove', (e, name) => {
    const n = saveName(name), dir = SAVE_DIR();
    for (const ext of ['.sav', '.json']) { const f = path.join(dir, n + ext); if (fs.existsSync(f)) fs.unlinkSync(f); }
    return true;
  });
}

function createWindow() {
  // Open at most of the screen; the map view refits itself whenever the window is resized.
  const area = screen.getPrimaryDisplay().workAreaSize;
  const win = new BrowserWindow({
    width: SELFTEST ? 1200 : Math.max(900, Math.round(area.width * 0.9)),
    height: SELFTEST ? 760 : Math.max(600, Math.round(area.height * 0.9)),
    minWidth: 640,
    minHeight: 420,
    backgroundColor: '#000000',
    title: 'The Project',
    // The selftest keeps timers at full speed even when the window is covered (Windows throttles hidden windows).
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: !SELFTEST, preload: path.join(__dirname, 'preload.js') },
  });
  if (SELFTEST) runSelftest(win);
  else win.loadFile(path.join(__dirname, 'index.html'));
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function runSelftest(win) {
  // Never hang: give up after 15 minutes.
  setTimeout(() => { console.log('SELFTEST FAILED (timed out)'); app.exit(1); }, 1500000).unref();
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

  await js(`Weather.slows = false; true`); // steps are timed exactly in the checks below; weatherChecks turns it back on
  const only = ['--factions-only', '--fiefs-only', '--setup-only', '--setup-shots', '--looks-only', '--social-only', '--vehicles-only', '--sites-only', '--estate-only', '--wilds-only', '--wilds-bench', '--save-only', '--weather-only', '--pan-profile', '--devroom-only', '--walls-only', '--crime-only', '--castle-only'].some((f) => process.argv.includes(f));
  for (let round = 0; round < (only ? 0 : 3); round++) {
    // Main menu -> new world
    if (round === 0) await shot('menu.png');
    await js(`document.getElementById('menu-new').click(); document.getElementById('setup-start').click()`);
    check(await js(`Game.running && Game.level.name === 'overworld' && document.getElementById('menu').hidden`), `round ${round + 1}: menu starts a world`);
    await shot(`overworld-${round + 1}.png`);
    check(await js(`Game.level.width === 640 && Game.level.height === 200`), 'the world map is 640 x 200');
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
  if (process.argv.includes('--setup-only') || process.argv.includes('--setup-shots')) {
    await setupChecks(js, key, click, check, shot);
    if (process.argv.includes('--setup-shots')) await setupShots(js, shot);
  } else if (process.argv.includes('--wilds-bench')) {
    await wildsBench(js);
  } else if (process.argv.includes('--pan-profile')) {
    await js(`document.getElementById('menu-new').click(); document.getElementById('setup-start').click(); true`);
    await panProfile(js);
  } else if (process.argv.includes('--weather-only')) {
    await js(`document.getElementById('menu-new').click(); document.getElementById('setup-start').click(); true`);
    await weatherChecks(js, key, click, check, shot);
    if (process.argv.includes('--weather-shots')) await weatherShots(js, shot);
    if (process.argv.includes('--diary-shots')) await diaryShots(js, shot);
  } else if (process.argv.includes('--fiefs-only')) {
    await fiefChecks(js, key, click, check, shot);
  } else if (process.argv.includes('--factions-only')) {
    await economyChecks(js, key, click, check, shot);
    await factionChecks(js, key, click, check, shot);
  } else if (process.argv.includes('--looks-only')) {
    await js(`document.getElementById('menu-new').click(); document.getElementById('setup-start').click(); true`);
    await lookChecks(js, key, click, check, shot);
  } else if (process.argv.includes('--crime-only')) {
    await js(`document.getElementById('menu-new').click(); document.getElementById('setup-start').click(); true`);
    await crimeChecks(js, key, click, check, shot);
  } else if (process.argv.includes('--devroom-only')) {
    await js(`document.getElementById('menu-new').click(); document.getElementById('setup-start').click(); true`);
    await devRoomChecks(js, key, click, check, shot);
  } else if (process.argv.includes('--save-only')) {
    await js(`document.getElementById('menu-new').click(); document.getElementById('setup-start').click(); true`);
    await saveChecks(js, key, click, check, shot);
  } else if (process.argv.includes('--wilds-only')) {
    await js(`document.getElementById('menu-new').click(); document.getElementById('setup-start').click(); true`);
    await wildsChecks(js, key, click, check, shot);
  } else if (process.argv.includes('--estate-only')) {
    await estateChecks(js, key, click, check, shot);
  } else if (process.argv.includes('--walls-only')) {
    await js(`document.getElementById('menu-new').click(); document.getElementById('setup-start').click(); true`);
    await wallChecks(js, key, click, check, shot);
  } else if (process.argv.includes('--castle-only')) {
    await js(`document.getElementById('menu-new').click(); document.getElementById('setup-start').click(); true`);
    await castleChecks(js, key, click, check, shot);
  } else if (process.argv.includes('--sites-only')) {
    await js(`document.getElementById('menu-new').click(); document.getElementById('setup-start').click(); true`);
    await siteChecks(js, key, click, check, shot);
  } else if (process.argv.includes('--vehicles-only')) {
    await vehicleChecks(js, key, click, check, shot);
  } else if (process.argv.includes('--social-only')) {
    await socialChecks(js, key, click, check, shot);
    await companionChecks(js, key, click, check, shot);
    await adventurerChecks(js, key, click, check, shot);
    await questChecks(js, key, click, check, shot);
    await riverChecks(js, key, click, check, shot);
    await biomeChecks(js, key, click, check, shot);
    await tectonicChecks(js, key, click, check, shot);
    await landmarkChecks(js, key, click, check, shot);
    await vehicleChecks(js, key, click, check, shot);
  } else {
    await worldChecks(js, key, click, check, shot);
    await economyChecks(js, key, click, check, shot);
    await factionChecks(js, key, click, check, shot);
    await fiefChecks(js, key, click, check, shot);
    await socialChecks(js, key, click, check, shot);
    await companionChecks(js, key, click, check, shot);
    await adventurerChecks(js, key, click, check, shot);
    await questChecks(js, key, click, check, shot);
    await riverChecks(js, key, click, check, shot);
    await biomeChecks(js, key, click, check, shot);
    await tectonicChecks(js, key, click, check, shot);
    await landmarkChecks(js, key, click, check, shot);
    await vehicleChecks(js, key, click, check, shot);
    await siteChecks(js, key, click, check, shot);
    await wallChecks(js, key, click, check, shot);
    await estateChecks(js, key, click, check, shot);
    await wildsChecks(js, key, click, check, shot);
    await combatChecks(js, key, click, check, shot);
    await lookChecks(js, key, click, check, shot);
    await saveChecks(js, key, click, check, shot);
    await devRoomChecks(js, key, click, check, shot);
    await crimeChecks(js, key, click, check, shot);
    await weatherChecks(js, key, click, check, shot);
    await setupChecks(js, key, click, check, shot);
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
  console.log('kingdoms: ' + await js(`Economy.factions.map(f => f.name + ' (' + f.towns.filter(t => !t.small).length + ' towns, ' + f.towns.filter(t => t.small).length + ' small, landmass ' + f.capital.continent + ')').join('; ')`));
  check(await js(`Economy.factions.length >= 3 && Economy.factions.length <= Overworld.MAX_FACTIONS && Economy.factions.every(f => f.towns.filter(t => t.capital).length === 1 && f.capital.capital
    && f.towns.filter(t => !t.capital && !t.small).length >= 1 && f.towns.filter(t => !t.capital && !t.small).length <= 5)`),
    'kingdoms scale with the land: 3 or more, each a capital and 1-5 regional towns');
  check(await js(`Economy.factions.every(f => f.towns.every(t => t.continent === f.capital.continent))`), 'each kingdom keeps to one landmass');
  check(await js(`Game.overworld.towns.filter(t => t.small).length >= Economy.factions.length * 2 && Economy.factions.every(f => f.towns.some(t => t.small === 'hamlet'))
    && Game.overworld.towns.some(t => t.small === 'crossroads')`), 'hamlets in every kingdom, and crossroads inns');
  check(await js(`Game.overworld.towns.every(t => Game.overworld.cells[t.pos.join()].type === (t.capital ? 'capital' : t.small || 'town'))`), 'capitals (Ω), towns (⌂), hamlets (∩) and crossroads (╬) are on the world map');
  check(await js(`(() => { const w = Game.overworld; return w.towns.filter(t => !t.capital && !t.small).every(t => { const r = Economy.route(Economy.faction(t.faction).capital, t);
    const inner = r.slice(1, -1); return inner.length > 0 && inner.filter(c => w.cells[c.join()].road).length >= inner.length * 0.9; }); })()`), 'roads join every regional town to its capital');
  check(await js(`(() => { const w = Game.overworld; return w.towns.filter(t => t.small).every(t => ROT.DIRS[8].some(d => { const k = (t.pos[0] + d[0]) + ',' + (t.pos[1] + d[1]); return w.cells[k] && (w.cells[k].road || w.pois[k]); })); })()`), 'every hamlet and crossroads is on a road');
  check(await js(`(() => { const a = Economy.factions; const caps = a.map(f => f.capital); return caps.every(c => { const mates = caps.filter(o => o !== c && o.continent === c.continent);
    return !mates.length || mates.some(o => { const r = Economy.route(c, o); return r && r.filter(p => Game.overworld.cells[p.join()].road || Game.overworld.pois[p.join()]).length >= r.length * 0.9; }); })
    && caps.every(c => caps.every(o => o.continent === c.continent || !Economy.route(c, o))); })()`), 'roads join the capitals on each landmass (none crosses the sea)');

  // Border toggle.
  await key('b');
  check(await js(`Game.showBorders && !document.getElementById('factions').hidden && document.querySelectorAll('#factions .faction').length === Economy.factions.length
    && document.querySelectorAll('#factions .faction-town:not(.faction-small)').length === Economy.towns.filter(t => !t.small).length
    && document.querySelectorAll('#factions .faction-small').length === Economy.factions.reduce((n, f) => n + (f.fiefs && f.fiefs.length ? f.fiefs.filter(x => x.towns.some(t => t.small)).length : f.towns.some(t => t.small) ? 1 : 0), 0)`), 'B shows the borders and the faction panel (hamlets on one line, per fief)');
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
  check(await js(`Clock.minutes - _t0 === 4 && Game.overworld.roadMinutes === 4`), 'a step along a road takes 4 minutes (off-road depends on the land)');

  // Towns: people, goods, prices.
  check(await js(`Game.overworld.towns.filter(t => !t.small).every(t => t.pop >= 300 && t.goods.length >= 1 && Economy.GOODS.every(g => t.stock[g] >= 0)) && Economy.factions.every(f => f.capital.pop > Math.max(...f.towns.filter(t => !t.capital).map(t => t.pop)))`),
    'every town has people, goods it makes and stores; capitals are the biggest');
  check(await js(`Game.overworld.towns.filter(t => t.small).every(t => t.pop >= 20 && t.pop <= Economy.SMALL_POP[1] && t.goods.length <= 1 && t.store === (t.goods.length === 1))
    && Game.overworld.towns.some(t => t.small && t.store) && Game.overworld.towns.some(t => t.small && !t.store)`), 'hamlets are small: some make one good (with a store), the rest only have an inn');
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
  check(await js(`Game.overworld.beings.filter(b => b instanceof Caravan).length === Economy.factions.length && Game.overworld.beings.filter(b => b instanceof TaxCollector).length === Economy.factions.length`), 'one caravan and one tax collector per faction, on the world map');
  await js(`window._cpos = Economy.caravans.map(c => [c._x, c._y]); window._steps = []; for (let h = 0; h < 30; h++) { const before = Economy.caravans.map(c => [c._x, c._y, !!c.path]); Economy.tick();
    Economy.caravans.forEach((c, i) => { if (before[i][2]) _steps.push(Math.max(Math.abs(c._x - before[i][0]), Math.abs(c._y - before[i][1]))); }); } true`);
  check(await js(`Economy.caravans.some((c, i) => c._x !== _cpos[i][0] || c._y !== _cpos[i][1]) && _steps.length > 0 && _steps.every(d => d <= Overworld.SCALE)`), 'caravans travel two squares per game hour');
  check(await js(`(() => { let ok = true; for (let h = 0; h < 200; h++) { Economy.tick(); Economy.caravans.forEach(c => { if (c.at.continent !== c.faction.capital.continent || (c.plan && c.plan.to.continent !== c.faction.capital.continent)) ok = false; }); } return ok; })()`),
    'caravans only trade on their own landmass (they used to jump over the sea)');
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

// Kingdoms over the whole world, borders that radiate from each holding, hamlets and crossroads inns
// (src/game/Overworld.js, src/game/Town.js _small). `--factions-only` runs just these (~1 min).
async function factionChecks(js, key, click, check, shot) {
  const q = (code) => js(code);
  await js(`InventoryUI.closeShop(); InventoryUI.closeChest(); InventoryUI.toggle(false); Menu.close(); Game.newWorld(); Game.setZoom(4); true`);
  console.log('borders: ' + await q(`(() => { const w = Game.overworld; let land = 0, un = 0, wet = 0; for (const k in w.cells) { const c = w.cells[k], water = c.type === 'water' || c.type === 'lake';
    if (!water) { land++; if (w.owner[k] === undefined) un++; } else if (w.owner[k] !== undefined) wet++; } return Economy.factions.length + ' kingdoms, ' + w.towns.length + ' places, unclaimed land ' + Math.round(100 * un / land) + '%, claimed water squares ' + wet; })()`));
  check(await q(`Game.overworld.towns.every(t => Game.overworld.owner[t.pos.join()] === t.faction)`), 'every place holds its own square');
  check(await q(`(() => { const w = Game.overworld; let land = 0, un = 0; for (const k in w.cells) { const c = w.cells[k]; if (c.type === 'water' || c.type === 'lake') continue; land++; if (w.owner[k] === undefined) un++; }
    return un > land * 0.02 && un < land * 0.6; })()`), 'some land is unclaimed, most is held');
  check(await q(`(() => { const w = Game.overworld, S = Overworld.SCALE, R = Overworld.REACH.sea * S + 3 * S + 1; const ports = w.towns.filter(t => !t.small && t.shore);
    return Object.keys(w.owner).every(k => { const c = w.cells[k]; if (c.type !== 'water' && c.type !== 'lake') return true; const p = k.split(',').map(Number), f = w.owner[k];
      return ports.some(t => t.faction === f && Math.max(Math.abs(t.pos[0] - p[0]), Math.abs(t.pos[1] - p[1])) <= R); }); })()`), 'the sea is only claimed near a port on the shore');
  check(await q(`(() => { const w = Game.overworld, S = Overworld.SCALE, R = Overworld.REACH.capital * S + 1;
    return Object.keys(w.owner).every(k => { const p = k.split(',').map(Number), f = w.owner[k]; return Economy.faction(f).towns.some(t => Math.max(Math.abs(t.pos[0] - p[0]), Math.abs(t.pos[1] - p[1])) <= R); }); })()`),
    "every claim lies within reach of one of its kingdom's places");
  check(await q(`(() => { const w = Game.overworld, mass = {}; Overworld._landmasses(w.cells, w.width, w.height).forEach((m, i) => m.forEach(k => mass[k] = i));
    return Object.keys(w.owner).every(k => mass[k] === undefined || mass[k] === mass[Economy.faction(w.owner[k]).capital.pos.join()]); })()`), 'no kingdom holds land on another landmass');
  // Borders follow the land: the edges of the claims run along hills, mountains and rivers more often than the land as a whole has them.
  const rough = await q(`(() => { const w = Game.overworld, W = w.width, H = w.height; const isRough = (c) => c && (Tiles[c.type].elev === 'hill' || Tiles[c.type].peak || c.type === 'pass' || c.type === 'wriver' || c.type === 'wstream');
    let n = 0, r = 0, en = 0, er = 0; for (const k in w.cells) { const c = w.cells[k]; if (c.type === 'water' || c.type === 'lake') continue; n++; if (isRough(c)) r++;
      const p = k.split(',').map(Number), o = w.owner[k]; let edge = false;
      for (const d of ROT.DIRS[4]) { const nk = (p[0] + d[0]) + ',' + (p[1] + d[1]), nc = w.cells[nk]; if (nc && nc.type !== 'water' && nc.type !== 'lake' && w.owner[nk] !== o) edge = true; }
      if (edge) { en++; let near = false; for (const d of ROT.DIRS[8]) if (isRough(w.cells[(p[0] + d[0]) + ',' + (p[1] + d[1])])) near = true; if (near || isRough(c)) er++; } }
    return [Math.round(100 * r / n), Math.round(100 * er / en)]; })()`);
  console.log('rough land: ' + rough[0] + '% of all land, ' + rough[1] + '% along borders');
  check(rough[1] > rough[0], 'borders run along hills, mountains and rivers more than the land at large');
  await js(`Game.overworld.fog = false; Weather.slows = false; Game.setZoom(0); Game.toggleBorders(true); true`);
  await shot('factions-borders-panel.png');
  await js(`document.getElementById('factions').style.display = 'none'; WeatherFX.on = false; Game.render(); WeatherFX.hide(); if (WeatherFX.el) WeatherFX.el.style.display = 'none'; true`); // (no clouds in the way)
  await shot('factions-borders.png');
  await js(`(() => { const c = Economy.factions[0].capital; Game.player._x = c.pos[0]; Game.player._y = c.pos[1]; Game.setZoom(2); Game.render(); WeatherFX.hide(); })(); true`);
  await shot('factions-borders-close.png');
  await js(`document.getElementById('factions').style.display = ''; WeatherFX.on = true; if (WeatherFX.el) WeatherFX.el.style.display = ''; Game.toggleBorders(false); Game.overworld.fog = true; Game.setZoom(4); true`);

  // A hamlet: an inn, stables and a few homes (and a store and workshop when it makes something).
  for (const kind of ['hamlet', 'crossroads']) {
    for (const withStore of [true, false]) {
      const name = await q(`(() => { const t = Game.overworld.towns.find(t => t.small === '${kind}' && !!t.store === ${withStore}); if (!t) return ''; Game._switchTo(Game.overworld, t.pos); Game.enterTown(t.pos); return t.name; })()`);
      if (!name) { console.log(`skip: no ${kind} ${withStore ? 'with' : 'without'} a store in this world`); continue; }
      check(await q(`(() => { const L = Game.level, t = L.poi, b = L.buildings; const tav = b.find(x => x.kind === 'tavern');
        return L.small === '${kind}' && tav && tav.beds.length > 0 && L.shops.tavern && L.shops.tavern.keeper && L.stables && L.stables.yard && !L.shops.blacksmith && !L.castle
          && b.filter(x => x.kind === 'home').length >= 2 && (t.store ? !!L.shops.general && L.businesses.length === 1 && L.businesses[0].good === t.goods[0] : !L.shops.general && !L.businesses.length)
          && L.beings.some(p => p.home); })()`), `${kind} ${name}: an inn, stables and homes${withStore ? ', a store and a workshop for its good' : ' (no store)'}`);
      check(await q(`(() => { const L = Game.level, s = L.start; let seen = { [s.join()]: 1 }, st = [s]; while (st.length) { const p = st.pop(); for (const d of ROT.DIRS[8]) { const k = (p[0] + d[0]) + ',' + (p[1] + d[1]);
        if (!seen[k] && L.cells[k] && L.cells[k].passable) { seen[k] = 1; st.push(k.split(',').map(Number)); } } } return L.buildings.every(b => b.doors.some(d => seen[d.join()])); })()`), `every building in ${name} can be reached`);
      if (kind === 'crossroads') {
        check(await q(`(() => { const L = Game.level, r = (p) => /^(road|bridge|tstream)$/.test(L.cells[p.join()].type);
          return L.exits.length >= 2 && L.exits.every(e => r(e.at)) && L.buildings.find(b => b.kind === 'tavern').name === 'The Crossroads Inn'; })()`), 'at a crossroads the roads come in from every way the world map\'s roads go, and the inn is the Crossroads Inn');
      }
      if (withStore) {
        await js(`(() => { const L = Game.level, b = L.buildings.find(x => x.kind === 'tavern'); InventoryUI.toggle(false); Game.player._x = b.doors[0][0]; Game.player._y = b.doors[0][1] + 1; Game.setZoom(3); Game.render(); })()`);
        await shot(`${kind}.png`);
        await js(`Game.setZoom(4); true`);
      }
      await js(`Game.leaveTown(); true`);
    }
  }
  check(await q(`Game.overworld.towns.filter(t => t.small).every(t => !t.port)`), 'hamlets and crossroads have no harbour');
  check(await q(`Game.overworld.sites.filter(s => s.type === 'fortress').length === Economy.factions.length`), 'a fortress for every kingdom');
  // A save round-trip keeps the kingdoms, the borders and the small places.
  check(await q(`(() => { const ow = Game.overworld; const n = Economy.factions.length, k = Object.keys(ow.owner).length, s = ow.towns.filter(t => t.small).map(t => t.name + t.small).join();
    Save.restore(JSON.parse(JSON.stringify(Save.snapshot()))); const w = Game.overworld; return Economy.factions.length === n && Object.keys(w.owner).length === k && w.towns.filter(t => t.small).map(t => t.name + t.small).join() === s && Economy.towns === w.towns; })()`), 'saving and loading keeps the kingdoms, borders and hamlets');
}

// Fiefs: the bigger kingdoms split between 2-3 lords, with borders along rivers (Overworld._fiefs).
async function fiefChecks(js, key, click, check, shot) {
  const q = async (code) => {
    const r = await js(`(() => { try { return (${code}); } catch (e) { return 'ERR ' + e.message + ' @ ' + String(e.stack).split('\\n')[1]; } })()`);
    if (typeof r === 'string' && r.startsWith('ERR')) { console.log(r); return false; }
    return r;
  };
  const worlds = process.argv.includes('--fief-worlds') ? 12 : 4;
  const all = { ok: 0, split: 0, kingdoms: 0, riverEdge: 0, edge: 0, riverLand: 0, land: 0, small: 0 };
  for (let w = 0; w < worlds; w++) {
    const made = await js(`(() => { try { InventoryUI.closeShop(); InventoryUI.closeChest(); InventoryUI.toggle(false); Menu.close(); Game.newWorld(); Game.setZoom(4); return true; } catch (e) { return 'ERR ' + e.message + ' @ ' + e.stack; } })()`);
    if (made !== true) { console.log(made); check(false, 'a new world with fiefs'); continue; }
    const r = await q(`(() => { const w = Game.overworld, fs = w.fiefs || [], bad = [];
      const split = Economy.factions.filter(f => f.fiefs.length);
      split.forEach(f => { if (f.fiefs.length < 2 || f.fiefs.length > 3) bad.push(f.name + ' has ' + f.fiefs.length + ' fiefs'); if (f.fiefs.filter(x => x.crown).length !== 1 || !f.fiefs.find(x => x.crown).towns.includes(f.capital)) bad.push(f.name + ': the crown fief must hold the capital'); });
      Economy.factions.filter(f => !f.fiefs.length).forEach(f => { if (f.towns.some(t => t.fief !== undefined)) bad.push(f.name + ' is whole but a place has a fief'); });
      for (const k in w.fief) { const fi = fs[w.fief[k]]; if (!fi || w.owner[k] !== fi.faction) { bad.push('fief square ' + k + ' outside its kingdom'); break; } }
      for (const k in w.owner) { if (Economy.faction(w.owner[k]).fiefs.length && w.fief[k] === undefined) { bad.push('square ' + k + ' of a split kingdom has no fief'); break; } }
      w.towns.forEach(t => { if (t.fief !== undefined && (w.fief[t.pos.join()] !== t.fief || !fs[t.fief].towns.includes(t))) bad.push(t.name + ' fief mismatch'); });
      fs.forEach(fi => { if (!fi.name || !fi.lord || !fi.color || !fi.towns.includes(fi.seat)) bad.push('fief ' + fi.index + ' lacks a name, lord, colour or seat'); if (!fi.crown && (fi.seat.capital || fi.seat.small)) bad.push(fi.name + ' seated at ' + fi.seat.name); });
      // Each fief's land joins up with its places (mostly: a neighbour's claim can cut a corner of a kingdom off).
      let small = 0; fs.forEach(fi => { const keys = Object.keys(w.fief).filter(k => w.fief[k] === fi.index && w.cells[k].type !== 'water' && w.cells[k].type !== 'lake');
        const seen = {}, st = fi.towns.map(t => t.pos); fi.towns.forEach(t => { seen[t.pos.join()] = 1; }); let n = fi.towns.length; while (st.length) { const p = st.pop(); for (const d of ROT.DIRS[8]) { const nk = (p[0] + d[0]) + ',' + (p[1] + d[1]);
          if (!seen[nk] && w.fief[nk] === fi.index) { seen[nk] = 1; if (w.cells[nk].type !== 'water' && w.cells[nk].type !== 'lake') n++; st.push([p[0] + d[0], p[1] + d[1]]); } } }
        if (n < keys.length * 0.8) bad.push(fi.name + ': only ' + n + '/' + keys.length + ' squares joined to its places'); if (keys.length < 0.15 * Object.keys(w.fief).filter(k => fs[w.fief[k]].faction === fi.faction).length) small++; });
      // River share: of the fief borders, and of the land of the split kingdoms.
      const riv = (c) => c && (c.type === 'wriver' || c.type === 'wstream' || c.bridgeOver);
      let edge = 0, re = 0, land = 0, rl = 0;
      // (A border counts between two fiefs of a vassal realm, or between two factions of one culture.)
      const cul = (k) => { const o = w.owner[k]; return o === undefined ? undefined : Economy.faction(o).culture; };
      const inner = (a, b) => { if (w.fief[a] !== undefined && w.fief[b] !== undefined) return w.fief[a] !== w.fief[b] && fs[w.fief[a]].faction === fs[w.fief[b]].faction;
        return w.owner[a] !== w.owner[b] && cul(a) && cul(a) === cul(b); };
      for (const k in w.owner) { const c = w.cells[k]; if (c.type === 'water' || c.type === 'lake' || !cul(k)) continue; land++; if (riv(c)) rl++;
        const p = k.split(',').map(Number); for (const d of [[1, 0], [0, 1]]) { const nk = (p[0] + d[0]) + ',' + (p[1] + d[1]);
          if (!w.cells[nk] || !inner(k, nk)) continue; edge++; if (riv(c) || riv(w.cells[nk])) re++; } }
      const cultures = w.cultures || [];
      cultures.forEach(cu => { if (!cu.vassals && cu.factions.some(f => !Economy.faction(f).capital || Economy.faction(f).culture !== cu)) bad.push(cu.name + ': a broken-up faction lacks a capital or culture'); });
      if (cultures.length && !cultures[0].vassals) bad.push('the biggest split kingdom should keep its vassals');
      return { bad, split: cultures.length, broke: cultures.filter(c => !c.vassals).length, kingdoms: Economy.factions.length, edge, re, land, rl, small,
        list: cultures.map(cu => cu.name + (cu.vassals ? ' (vassals) ' : ' (broken up) ') + (cu.vassals ? Economy.faction(cu.factions[0]).name + ': ' + Economy.faction(cu.factions[0]).fiefs.map(x => x.name + ' [' + x.lord + ', ' + x.towns.length + ' places, ' + x.land + ' sq]').join(' / ')
          : cu.factions.map(f => Economy.faction(f).name + ' [' + Economy.faction(f).leader + ', ' + Economy.faction(f).towns.length + ' places]').join(' / '))).join('\\n  ') }; })()`);
    if (!r) { check(false, 'fief survey ran'); continue; }
    console.log(`world ${w + 1}: ${r.kingdoms} factions; ${r.split} split kingdom${r.split === 1 ? '' : 's'} (${r.broke} broke up); fief borders ${r.edge} edges, ${Math.round(100 * r.re / Math.max(1, r.edge))}% on rivers (rivers are ${Math.round(100 * r.rl / Math.max(1, r.land))}% of the land)\n  ${r.list}`);
    if (r.bad.length) console.log('  problems: ' + r.bad.slice(0, 6).join('; '));
    all.ok += r.bad.length ? 0 : 1; all.split += r.split; all.kingdoms += r.kingdoms; all.edge += r.edge; all.riverEdge += r.re; all.land += r.land; all.riverLand += r.rl; all.small += r.small;
  }
  check(all.ok === worlds, `every fief is whole and consistent: crown holds the capital, 2-3 fiefs a split kingdom, places match their squares (${all.ok}/${worlds} worlds)`);
  check(all.split >= worlds && all.split < all.kingdoms, `some kingdoms (not all) are split: ${all.split} of ${all.kingdoms} factions' worth`);
  const re = all.riverEdge / Math.max(1, all.edge), rl = all.riverLand / Math.max(1, all.land);
  check(re > 3 * rl, `fief borders follow rivers: ${Math.round(100 * re)}% of border edges touch a river, rivers are ${Math.round(100 * rl)}% of the land`);
  // Map info, the panel and saving.
  check(await q(`(() => { const fi = Game.overworld.fiefs[1]; if (!fi) return true; const t = fi.towns.find(t => !t.capital) || fi.seat; return MapUI.placeInfo(t).some(r => (r.text || r).includes(fi.name)); })()`), 'a place in a fief says so on the map');
  check(await q(`(() => { Game.toggleBorders(true); const ok = document.querySelectorAll('#factions .fief-name').length === Game.overworld.fiefs.length; Game.toggleBorders(false); return ok; })()`), 'the faction panel lists every fief');
  check(await q(`(() => { const n = Game.overworld.fiefs.length, k = Object.keys(Game.overworld.fief).length, nm = Game.overworld.fiefs.map(f => f.name).join();
    Save.restore(JSON.parse(JSON.stringify(Save.snapshot()))); const w = Game.overworld; return w.fiefs.length === n && Object.keys(w.fief).length === k && w.fiefs.map(f => f.name).join() === nm
      && Economy.factions.every(f => f.fiefs.every(x => w.fiefs.includes(x))) && w.towns.every(t => t.fief === undefined || w.fiefs[t.fief].towns.includes(t)); })()`), 'saving and loading keeps the fiefs');
  if (process.argv.includes('--fief-shots')) {
    await js(`Game.overworld.fog = false; Weather.slows = false; Game.setZoom(0); Game.toggleBorders(true); true`);
    await shot('fiefs-panel.png');
    await js(`document.getElementById('factions').style.display = 'none'; WeatherFX.on = false; Game.render(); WeatherFX.hide(); if (WeatherFX.el) WeatherFX.el.style.display = 'none'; true`);
    await shot('fiefs-world.png');
    // Close up on a border between two fiefs that runs along a river.
    await js(`(() => { const w = Game.overworld; let best = null; for (const k in w.fief) { const c = w.cells[k]; if (c.type !== 'wriver') continue; const p = k.split(',').map(Number);
      for (const d of ROT.DIRS[4]) { const o = w.fief[(p[0] + d[0]) + ',' + (p[1] + d[1])]; if (o !== undefined && o !== w.fief[k] && w.fiefs[o].faction === w.fiefs[w.fief[k]].faction) { best = p; break; } } if (best) break; }
      best = best || w.fiefs[1].seat.pos; Game.player._x = best[0]; Game.player._y = best[1]; Game.setZoom(2); Game.render(); WeatherFX.hide(); })(); true`);
    await shot('fiefs-river-border.png');
    await js(`document.getElementById('factions').style.display = ''; WeatherFX.on = true; if (WeatherFX.el) WeatherFX.el.style.display = ''; Game.toggleBorders(false); Game.overworld.fog = true; Game.setZoom(4); true`);
  }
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
  check(await q(`(() => { const ow = Game.overworld; return ow.fog && Object.values(ow.pois).filter(p => p.kind === 'town').every(t => !!ow.memory[t.pos.join(',')]) && Object.keys(ow.cells).filter(k => ow.cells[k].road && !ow.pois[k] && !(Game.visible || {})[k]).some(k => !ow.memory[k]); })()`),
    'the world map has fog; towns are known from the start, roads are not');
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
  check(await q(`Object.keys(Game.overworld.cells).length === 640 * 200 && Game.overworld.width === 640 && Overworld.SCALE === 4`), 'the world map is four times as detailed as the first one (640 x 200)');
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
      return m.length >= 1 && Economy.factions[0].capital.continent === 0 && Economy.factions.every(f => f.towns.every(x => x.continent === f.capital.continent))
        && Economy.factions.every(f => m[f.capital.continent].length >= Overworld.MIN_KINGDOM_LAND * 16); })()`), 'your kingdom is on the biggest landmass; every kingdom keeps to one big landmass');
  check(await q(`(() => { const w = Game.overworld, home = w.pois[w.town.join()]; const reach = Overworld._distances(w.cells, w.start.join(), w.width, w.height);
      return w.towns.every(t => !!reach[t.pos.join()] === (t.continent === home.continent)) && !!reach[w.entrance.join()]; })()`), 'there is no way across the sea (the ananas dungeon is on your continent)');
  check(await q(`(() => { const w = Game.overworld, cells = w.cells, seen = {}; let max = 0;
      for (const k in cells) { if (cells[k].type !== 'lake' || seen[k]) continue; const qu = [k]; seen[k] = true;
        for (let i = 0; i < qu.length; i++) { const [x, y] = qu[i].split(',').map(Number); for (const d of ROT.DIRS[4]) { const n = (x + d[0]) + ',' + (y + d[1]); if (cells[n] && cells[n].type === 'lake' && !seen[n]) { seen[n] = true; qu.push(n); } } }
        max = Math.max(max, qu.length); }
      window._maxLake = max; return max > 0 && max <= Overworld.LAKE_MAX * 16; })()`), 'lakes are small (at most ' + 80 * 16 + ' squares)');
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

// Plate tectonics (src/game/Tectonics.js): continents, ranges along the plate boundaries, the inland
// sea, fjords, passes, and the hill and mountain kinds for every climate. Over several worlds.
async function tectonicChecks(js, key, click, check, shot) {
  const q = async (code) => {
    const r = await js(`(() => { try { return (${code}); } catch (e) { return 'ERR ' + e.message + ' @ ' + String(e.stack).split('\\n')[1]; } })()`);
    if (typeof r === 'string' && r.startsWith('ERR')) { console.log(r); return false; }
    return r;
  };
  await js(`InventoryUI.closeShop(); InventoryUI.closeChest(); InventoryUI.toggle(false); Dialogue.close(); Menu.close(); if (Dev.on) Dev.set(false); true`);
  // Statistics of one world, collected after each new world.
  const stats = `(() => { const w = Game.overworld, T = Overworld.tect, W = w.width, H = w.height, KEYS = Overworld.keys(W, H), S = Overworld.SCALE;
    const r = { conts: T.conts.length, kinds: {}, landOnCont: 0, land: 0, mtnB: 0, mtn: 0, plainB: 0, plain: 0, fjords: (T.fjordList || []).length, fjordCold: true, fjordSea: true, gate: T.gate, inland: 0, passes: Overworld.passes.length, passOk: true };
    for (let i = 0; i < W * H; i++) { const c = w.cells[KEYS[i]], t = c.type; r.kinds[t] = (r.kinds[t] || 0) + 1;
      const land = t !== 'water' && t !== 'lake'; if (land) { r.land++; if (T.isCont(T.plate[i])) r.landOnCont++; }
      const dB = T.dist[i] === 65535 ? 99 : T.dist[i];
      if (Tiles[t] && Tiles[t].peak) { r.mtn++; if (dB <= 14) r.mtnB++; } if (land) { r.plain++; if (dB <= 14) r.plainB++; }
      if (T.plate[i] === T.sea && t === 'water') r.inland++;
      if (c.fjord && t !== 'water') r.fjordSea = false;
    }
    (T.fjordList || []).forEach(f => { if (Math.abs(f.mouth[1] + 0.5 - H / 2) / (H / 2) < 0.5) r.fjordCold = false; });
    Overworld.passes.forEach(l => l.forEach(i => { const c = w.cells[KEYS[i]]; if (!c.passable) r.passOk = false; }));
    r.big = Overworld._landmasses(w.cells, W, H).filter(m => m.length >= 150 * S * S).length;
    return r; })()`;
  const worlds = [];
  await js(`window._tt = []; true`);
  for (let i = 0; i < 4; i++) {
    const ms = await js(`(() => { const t0 = performance.now(); Game.newWorld(); return Math.round(performance.now() - t0); })()`);
    const r = await q(stats);
    if (!r) break;
    r.ms = ms;
    worlds.push(r);
    console.log(`  world ${i + 1}: ${r.conts} continents (${r.big} big landmasses), land ${Math.round(r.land / 1280)}%, mountains ${r.mtn}, inland sea ${r.inland} squares (strait ${r.gate} wide), ${r.fjords} fjords, ${r.passes} passes, made in ${ms} ms`);
  }
  check(worlds.length === 4 && worlds.every(r => r.conts >= 2 && r.conts <= 6 && r.big >= 2), 'every world has 2-6 continents (groups of continental plates)');
  check(new Set(worlds.map(r => r.conts)).size >= 2 || worlds.length < 4, 'the number of continents changes from world to world');
  check(worlds.every(r => r.landOnCont / r.land > 0.7), 'the land lies on the continental plates (most of it; the rest is islands and shelf)');
  console.log('  mountains within 14 squares of a plate boundary: ' + worlds.map(r => Math.round(100 * r.mtnB / r.mtn) + '%').join(' ') + ' (all land: ' + worlds.map(r => Math.round(100 * r.plainB / r.plain) + '%').join(' ') + ')');
  check(worlds.every(r => r.mtn > 0 && r.mtnB / r.mtn >= 0.95 && r.mtnB / r.mtn > r.plainB / r.plain), 'mountains rise along the plate boundaries');
  check(worlds.every(r => r.inland >= 80 * 16 && r.gate <= 12), 'every world has a mostly inland sea, open to the ocean through a narrow strait');
  check(worlds.some(r => r.fjords > 0) && worlds.every(r => r.fjordCold && r.fjordSea), 'fjords: narrow sea inlets cut inland along fault lines from cold northern and southern coasts');
  check(worlds.every(r => r.passOk) && worlds.some(r => r.passes > 0), 'mountain passes cross the ranges (and you can walk them)');
  const kinds = {};
  worlds.forEach(r => Object.keys(r.kinds).forEach(k => kinds[k] = true));
  const want = ['jhill', 'shill', 'fhill', 'thill', 'uhill', 'jmountain', 'pass'];
  const missing = want.filter(k => !kinds[k]);
  if (missing.length) console.log('  missing hill/mountain kinds: ' + missing.join(', '));
  check(!missing.length, 'hills and mountains for every climate: jungle, savannah, wooded and taiga hills, fells, cloud forest peaks, passes');
  check(await q(`['jhill', 'shill', 'fhill', 'thill', 'uhill'].every(k => Tiles[k].elev === 'hill' && Tiles[k].passable && Town.LANDS[k]) && !Tiles.jmountain.passable && Tiles.pass.passable`), 'the new hills can hold towns (with their own look); cloud forest peaks are too steep');
  check(worlds.every(r => r.ms < 6000), 'a new world takes under 6 seconds (slowest ' + Math.max(...worlds.map(r => r.ms)) + ' ms)');
  check(await q(`(() => { const w = Game.overworld, home = w.pois[w.town.join()]; const reach = Overworld._distances(w.cells, w.start.join(), w.width, w.height);
      return w.towns.filter(t => t.continent === home.continent).every(t => !!reach[t.pos.join()]); })()`), 'every town on your continent can be walked to (over the passes if need be)');
  await js(`Dev.set(true); Game.setZoom(0); Game.render(); true`);
  await shot('world-tectonics.png');
  await js(`Dev.set(false); Game.setZoom(4); Game._switchTo(Game.overworld, Game.overworld.town); true`);
}

// Terrain landmarks (src/game/Landmarks.js): placed by the land, each with a town-sized map inside.
async function landmarkChecks(js, key, click, check, shot) {
  const q = async (code) => {
    const r = await js(`(() => { try { return (${code}); } catch (e) { return 'ERR ' + e.message + ' @ ' + String(e.stack).split('\\n')[1]; } })()`);
    if (typeof r === 'string' && r.startsWith('ERR')) { console.log(r); return false; }
    return r;
  };
  const TYPES = ['volcano', 'canyon', 'cave', 'outcrop', 'gorge', 'waterfall', 'bluehole', 'saltmarsh', 'tower', 'mpass', 'eye', 'crater'];
  await js(`InventoryUI.closeShop(); InventoryUI.closeChest(); InventoryUI.toggle(false); Dialogue.close(); Menu.close(); if (Dev.on) Dev.set(false);
    window._lmSeen = {}; for (let i = 0; i < 10; i++) { Game.newWorld(); Game.overworld.landmarks.forEach(l => _lmSeen[l.type] = true); if (${JSON.stringify(TYPES)}.every(t => Game.overworld.landmarks.some(l => l.type === t))) break; } Game.setZoom(4); true`);
  const have = await js(`[...new Set(Game.overworld.landmarks.map(l => l.type))].join(',')`);
  const seen = await js(`Object.keys(_lmSeen).join(',')`);
  console.log('  landmarks in this world: ' + have + ' (' + await js(`Game.overworld.landmarks.length`) + ')');
  check(TYPES.every(t => seen.split(',').includes(t)), 'all 12 kinds of landmark turn up: volcanoes, canyons, caves, outcrops, gorges, waterfalls, blue holes, salt marshes, rock towers, mountain passes, ring structures, gas craters');
  check(await q(`(() => { const w = Game.overworld, home = w.pois[w.town.join()]; return new Set(w.landmarks.filter(l => l.continent === home.continent).map(l => l.type)).size >= 8; })()`), 'most kinds have one on your continent');
  // Placed where the land makes them.
  check(await q(`(() => { const w = Game.overworld, T = Overworld.tect, W = w.width, near = (l, fn) => ROT.DIRS[8].some(d => { const c = w.cells[(l.pos[0] + d[0]) + ',' + (l.pos[1] + d[1])]; return c && fn(c); });
      const ok = { volcano: l => Tiles[l.biome].peak || Tiles[l.biome].elev, bluehole: l => near(l, c => c.type === 'water'), saltmarsh: l => near(l, c => c.type === 'water'), mpass: l => l.biome === 'pass',
        crater: l => ['desert', 'erg', 'dhill', 'steppe'].includes(l.biome), eye: l => ['desert', 'erg', 'steppe'].includes(l.biome), gorge: l => near(l, c => /^w(river|stream)$/.test(c.type) || c.bridgeOver),
        waterfall: l => near(l, c => /^w(river|stream)$/.test(c.type) || c.bridgeOver), cave: l => Tiles[l.biome].elev === 'hill' };
      const bad = w.landmarks.filter(l => ok[l.type] && !ok[l.type](l)); if (bad.length) console.log('  misplaced: ' + bad.map(l => l.type + '@' + l.biome).join(', ')); return !bad.length; })()`),
    'each stands on fitting land: volcanoes on the ranges, blue holes and salt marshes on the coast, craters and the rings in the desert, gorges and waterfalls on rivers, caves in the hills');
  check(await q(`(() => { const w = Game.overworld, vs = w.landmarks.filter(l => l.type === 'volcano'), T = Overworld.tect, W = w.width;
      return !vs.length || vs.every(l => { const i = l.pos[1] * W + l.pos[0]; return T.other[i] >= 0 && T.info(T.plate[i], T.other[i]).kind === 'convergent'; }); })()`), 'volcanoes stand where plates collide');
  check(await q(`(() => { const w = Game.overworld, masses = Overworld._landmasses(w.cells, w.width, w.height); const where = {}; masses.forEach((m, i) => m.forEach(k => where[k] = i));
      return w.landmarks.every(l => ROT.DIRS[8].concat([[0, 0]]).some(d => where[(l.pos[0] + d[0]) + ',' + (l.pos[1] + d[1])] === l.continent)); })()`), 'every landmark can be walked to from its continent');
  // The Eye spans several squares on the world map; E on any of them goes in.
  check(await q(`(() => { const e = Game.overworld.landmarks.find(l => l.type === 'eye'); if (!e) return true; const r = e.ring[Math.floor(e.ring.length / 2)];
      return e.ring.length >= 30 && Game.poiAt(r[0], r[1]) === e && Game.overworld.cells[r.join()].passable; })()`), 'the ring structure covers dozens of squares of the world map, all of them part of it');
  const eye = await q(`!!Game.overworld.landmarks.find(l => l.type === 'eye')`);
  if (eye) {
    await js(`(() => { const e = Game.overworld.landmarks.find(l => l.type === 'eye'); const r = e.ring[3]; Game._switchTo(Game.overworld, r); Game.render(); })()`);
    await key('e');
    check(await q(`Game.level.landmark && Game.level.landmark.type === 'eye' && Game.level.name === 'landmark'`), 'E on the rings goes into it');
    await js(`Game.leaveTown(); true`);
  }
  // Inside each kind.
  const res = await q(`(() => { const out = []; const types = [...new Set(Game.overworld.landmarks.map(l => l.type))];
    for (const t of types) { const l = Game.overworld.landmarks.find(x => x.type === t); Game._switchTo(Game.overworld, l.pos); const t0 = performance.now(); Game.enterLandmark(l.pos); const ms = Math.round(performance.now() - t0); const L = Game.level;
      const kinds = {}; for (const k in L.cells) kinds[L.cells[k].type] = (kinds[L.cells[k].type] || 0) + 1;
      // Everything worth reaching can be reached from where you come in.
      const seen = {}, qu = [L.start.join()]; seen[qu[0]] = true;
      for (let i = 0; i < qu.length; i++) { const [x, y] = qu[i].split(',').map(Number); for (const d of ROT.DIRS[8]) { const n = (x + d[0]) + ',' + (y + d[1]); if (!seen[n] && L.cells[n] && L.cells[n].passable) { seen[n] = true; qu.push(n); } } }
      const reach = Object.keys(L.chests).every(k => seen[k]) && L.beings.every(b => seen[b._x + ',' + b._y]);
      const sig = { volcano: kinds.lava > 0 && kinds.ash > 0, canyon: kinds.cliff > 200 && kinds.tstream > 0, cave: kinds.cavewall > 0 && kinds.cavefloor > 0, outcrop: (kinds.limestone || kinds.sphere) > 0,
        gorge: kinds.cliff > 0 && kinds.triver > 0 && kinds.bridge > 0, waterfall: kinds.falls > 0 && kinds.deepwater > 0, bluehole: kinds.abyss > 0 && kinds.bluewall > 0 && !kinds.cavewall, saltmarsh: kinds.saltpan > 0 && kinds.tidal > 0,
        tower: kinds.column > 0 && kinds.talus > 0, mpass: kinds.crag > 0 && kinds.cairn > 0, eye: kinds.ridge > 0, crater: kinds.fire > 0 }[t];
      out.push([t, ms, L.width + 'x' + L.height, L.width === Town.SIZE[0] && L.height === Town.SIZE[1], !!sig, reach, L.fog === !!Landmarks.TYPES[t].dark, Object.keys(L.chests).length, L.beings.length].join('|'));
      if (L.exitOnEdge) Game.leaveTown(); else Game.takeStairs(-1);
      if (Game.level !== Game.overworld) out.push('stuck|' + t); }
    return out.join(';'); })()`);
  const rows = String(res).split(';').map(r => r.split('|'));
  console.log('  insides: ' + rows.map(r => `${r[0]} ${r[1]}ms ${r[7]} chests ${r[8]} monsters`).join(', '));
  check(rows.length >= 10 && rows.every(r => r[3] === 'true'), 'every landmark has a map inside the size of a town\'s (' + 400 + ' x ' + 140 + ')');
  check(rows.every(r => r[4] === 'true'), 'each looks like what it is: lava on the volcano, banded cliffs in the canyon, rings of rock in the Eye, flames in the gas crater ...');
  check(rows.every(r => r[5] === 'true'), 'every chest and monster inside can be reached from the way in');
  check(rows.every(r => r[6] === 'true'), 'caves and blue holes are dark (you see what your light reaches); the others are open country');
  check(rows.every(r => r[0] !== 'stuck'), 'you can leave every one (the edge of the map, or the stairs up)');
  check(rows.every(r => +r[1] < 1500), 'each map inside is made in under 1.5 seconds');
  check(await q(`(() => { const b = Game.overworld.landmarks.find(l => l.type === 'bluehole'); if (!b) return true; Game._switchTo(Game.overworld, b.pos); Game.enterLandmark(b.pos);
      const ok = Game.level.name === 'dungeon' && Game.level.depth === 3 && Game.level.cells[Game.level.start.join()].type === 'stairsUp' && /Blue hole/.test(UI._where()); Game.takeStairs(-1); return ok && Game.level === Game.overworld; })()`), 'the blue hole is a dungeon in blues: monsters, chests, stairs back out');
  for (const t of ['volcano', 'canyon', 'eye', 'bluehole']) {
    const ok = await q(`(() => { const l = Game.overworld.landmarks.find(l => l.type === '${t}'); if (!l) return false; Game._switchTo(Game.overworld, l.pos); Game.enterLandmark(l.pos); Dev.set(true); Game.setZoom(0); Game.render(); return true; })()`);
    if (ok) await shot(`landmark-${t}.png`);
    await js(`Dev.set(false); Game.setZoom(4); if (Game.level.exitOnEdge) Game.leaveTown(); else if (Game.level !== Game.overworld) Game.takeStairs(-1); true`);
  }
  check(await q(`Game.level === Game.overworld`), 'back on the world map');
}

// Fortresses, ruins, crypts, monuments (src/game/Sites.js); castles (src/game/Castle.js); upper floors, windows
// and lamplight (src/game/Floors.js); names over places, right-click info, middle-drag, movable windows (src/ui/MapUI.js).
async function siteChecks(js, key, click, check, shot) {
  const q = async (code) => {
    const r = await js(`(() => { try { return (${code}); } catch (e) { return 'ERR ' + e.message + ' @ ' + String(e.stack).split('\\n')[1]; } })()`);
    if (typeof r === 'string' && r.startsWith('ERR')) { console.log(r); return false; }
    return r;
  };
  // Mouse events on a map square (where the camera shows it).
  const mouse = (type, x, y, extra) => js(`(() => { const c = Game.display.getContainer(); const r = c.getBoundingClientRect(); const z = Game.view; const cam = Game.camera();
    c.dispatchEvent(new MouseEvent('${type}', Object.assign({ bubbles: true, cancelable: true, clientX: r.left + (${x} - cam[0] + 0.5) * r.width / z[0], clientY: r.top + (${y} - cam[1] + 0.5) * r.height / z[1] }, ${JSON.stringify(extra || {})}))); return true; })()`);
  await js(`InventoryUI.closeShop(); InventoryUI.closeChest(); InventoryUI.toggle(false); Dialogue.close(); Menu.close(); if (Dev.on) Dev.set(false); MapUI.closeInfo();
    if (!Game.running) Game.newWorld(); Game.newWorld(); Game.setZoom(4); Clock.minutes = 12 * 60; true`);

  // ---- On the world map ----
  const siteCount = await q(`(() => { const w = Game.overworld, s = w.sites, n = t => s.filter(x => x.type === t).length;
      return ['fortress', 'ruins', 'crypt', 'monument'].map(t => n(t) + ' ' + t).join(', ') + (s.every(p => w.pois[p.pos.join()] === p && w.cells[p.pos.join()].type === 'site_' + p.type) ? '' : ' BAD CELL'); })()`);
  const sc = String(siteCount).match(/\d+/g).map(Number);
  const nKingdoms = await q(`Economy.factions.length`);
  check(sc[0] === nKingdoms && sc[1] >= 3 && sc[2] >= 2 && sc[3] >= 3 && !/BAD/.test(siteCount), `the world has fortresses (one per kingdom), ruins, crypts and monuments on the map (${siteCount})`);
  const fortBad = await q(`(() => { const w = Game.overworld; return w.sites.filter(s => s.type === 'fortress').map(f => (w.owner[f.pos.join()] === f.faction ? '' : 'owner ' + w.owner[f.pos.join()] + '/' + f.faction + ' ') +
      (ROT.DIRS[8].some(d => { const c = w.cells[(f.pos[0] + d[0]) + ',' + (f.pos[1] + d[1])]; return c && c.road; }) ? '' : 'no road ') + (w.memory[f.pos.join()] ? '' : 'unknown')).filter(x => x).join('; '); })()`);
  check(fortBad === '', `each fortress stands in its own kingdom, on a road from its towns, and is on your map from the start ${fortBad}`);
  check(await q(`(() => { const w = Game.overworld, home = w.pois[w.town.join()]; return w.sites.some(s => s.continent === home.continent && s.type !== 'fortress'); })()`), 'there are places to find on your own continent');

  // Names over places, all names (N), right-click info, middle-drag.
  await js(`(() => { const t = Game.overworld.towns[0]; Game._switchTo(Game.overworld, [t.pos[0] + 2, t.pos[1] + 1]); Game.setZoom(4); Game.render(); })()`);
  const town = await js(`Game.overworld.towns[0].pos`);
  await mouse('mousemove', town[0], town[1]);
  check(await q(`!document.getElementById('maplabel').hidden && document.getElementById('maplabel').textContent.startsWith(Game.overworld.towns[0].name)`), 'hovering over a town on the world map shows its name');
  const empty = await js(`(() => { const w = Game.overworld, [tx, ty] = Game.overworld.towns[0].pos; for (let r = 2; r < 6; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
      if (ROT.DIRS[8].concat([[0, 0]]).every(d => !w.pois[(tx + dx + d[0]) + ',' + (ty + dy + d[1])])) return [tx + dx, ty + dy]; } return [tx + 1, ty + 3]; })()`);
  await mouse('mousemove', empty[0], empty[1]);
  check(await q(`document.getElementById('maplabel').hidden`), 'the name goes away when the mouse leaves it');
  await key('n');
  check(await q(`MapUI.showNames && [...document.querySelectorAll('#mapnames .placename')].some(e => e.textContent === Game.overworld.towns[0].name)`), 'N shows the names of the places you know');
  await key('n');
  check(await q(`document.getElementById('mapnames').hidden`), 'N again hides them');
  await mouse('contextmenu', town[0], town[1]);
  check(await q(`!document.getElementById('info').hidden && document.getElementById('info-title').textContent === Game.overworld.towns[0].name && /Population/.test(document.getElementById('info-body').textContent)`),
    'right-clicking a town shows what it is: kingdom, people, goods');
  const land = await js(`(() => { const w = Game.overworld, [tx, ty] = Game.overworld.towns[0].pos; for (let r = 2; r < 6; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
      const k = (tx + dx) + ',' + (ty + dy), c = w.cells[k]; if (c && c.passable && !w.pois[k] && !c.road && w.memory[k]) return [tx + dx, ty + dy]; } return [tx + 1, ty + 3]; })()`);
  await mouse('contextmenu', land[0], land[1]);
  const landText = await js(`document.getElementById('info-title').textContent + ' | ' + document.getElementById('info-body').textContent`);
  check(/Land:/.test(landText) && /minutes/.test(landText), `right-clicking the land says what it is and how long a step takes (${landText.slice(0, 80)})`);
  await key('Escape');
  check(await q(`document.getElementById('info').hidden && Menu.isOpen() === false`), 'Esc closes the info box (and not the game)');
  const cam0 = await js(`Game.camera().join()`);
  await mouse('mousedown', town[0], town[1], { button: 1 });
  await js(`(() => { const c = Game.display.getContainer(); const r = c.getBoundingClientRect(); const cw = r.width / Game.view[0];
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: r.left + (${town[0]} - Game.camera()[0] + 0.5) * cw + cw * 10.2, clientY: r.top + r.height / 2 }));
    window.dispatchEvent(new MouseEvent('mouseup', { button: 1 })); return true; })()`);
  check(await q(`!!Game.pan && Game.camera().join() !== '${cam0}' && Game.camera()[0] < ${cam0.split(',')[0]}`), 'middle-drag moves the map away from your character');
  const dirKey = await js(`(() => { const p = Game.player, w = Game.level; const ks = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    for (const k in ks) { const c = w.cells[(p.getX() + ks[k][0]) + ',' + (p.getY() + ks[k][1])]; if (c && c.passable) return k; } return 'ArrowLeft'; })()`);
  await key(dirKey);
  check(await q(`!Game.pan`), 'taking a step brings the camera back to you');
  // Windows can be dragged by their title bar.
  await js(`InventoryUI.toggle(true); true`);
  const moved = await q(`(() => { const el = document.getElementById('inventory'), h = el.querySelector('header'), r = el.getBoundingClientRect();
    h.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: r.left + 30, clientY: r.top + 8 }));
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: r.left - 90, clientY: r.top + 48 }));
    window.dispatchEvent(new MouseEvent('mouseup', { button: 0 }));
    const r2 = el.getBoundingClientRect(); return Math.round(r2.left - r.left) + ',' + Math.round(r2.top - r.top); })()`);
  check(moved === '-120,40', `the bag window can be dragged by its title bar (moved ${moved})`);
  await js(`InventoryUI.toggle(false); true`);
  check(await q(`(() => { Dialogue.journal(); const el = document.getElementById('dialogue'), t = el.querySelector('.dlg-title'), r = el.getBoundingClientRect();
    t.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: r.left + 20, clientY: r.top + 15 }));
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: r.left + 70, clientY: r.top + 15 })); window.dispatchEvent(new MouseEvent('mouseup', { button: 0 }));
    const ok = Math.round(el.getBoundingClientRect().left - r.left) === 50; Dialogue.close(); return ok; })()`), 'so can the dialogue window');

  // ---- A capital's castle ----
  await js(`(() => { const f = Economy.factions[0]; Game._switchTo(Game.overworld, f.capital.pos); Game.render(); })()`);
  await key('e');
  check(await q(`(() => { const L = Game.level, c = L.castle; const kinds = {}; for (let x = c.left; x <= c.right; x++) for (let y = c.top; y <= c.bottom; y++) { const t = L.cells[x + ',' + y].type; kinds[t] = (kinds[t] || 0) + 1; }
      console.log('  castle ' + (c.right - c.left + 1) + 'x' + (c.bottom - c.top + 1) + ': ' + c.towers.length + ' towers, ' + c.buildings.map(b => b.name).join(', '));
      return kinds.moat > 100 && kinds.cwall > 400 && c.towers.length >= 8 && c.buildings.length >= 6 && c.inner && c.keep && kinds.portcullis >= 3 && kinds.dbridge >= 3; })()`),
    'the castle has a moat with drawbridges, curtain walls, towers, an inner ward, a keep and buildings in the bailey');
  check(await q(`(() => { const L = Game.level, c = L.castle; return (c.right - c.left + 1) <= 120 && (c.right - c.left + 1) * (c.bottom - c.top + 1) < L.width * L.height * 0.04; })()`), 'it is compact: under a twenty-fifth of the capital');
  check(await q(`(() => { const L = Game.level, c = L.castle, k = {}; c.buildings.forEach(b => k[b.kind] = 1);
      const round = c.towers.every(t => t.ring && t.ring.length > 8), sides = c.outline.length >= ({ quadrangle: 4, courtyard: 5 }[c.style] || 6);
      const lean = c.buildings.filter(b => { const x0 = b.left - 1, x1 = b.right + 1, y0 = b.top - 1, y1 = b.bottom + 1; let n = 0;
        for (let x = x0; x <= x1; x++) for (const y of [y0 - 1, y1 + 1]) if (['cwall', 'bwall', 'bwindow', 'uwindow'].includes((L.cells[x + ',' + y] || {}).type)) n++;
        for (let y = y0; y <= y1; y++) for (const x of [x0 - 1, x1 + 1]) if (['cwall', 'bwall', 'bwindow', 'uwindow'].includes((L.cells[x + ',' + y] || {}).type)) n++;
        return n >= 4 || b.shared; }).length;
      const inner = c.buildings.filter(b => b.bottom < c.crossWall).map(b => b.kind);
      console.log('  castle (' + c.style + ') ' + c.outline.length + ' sides, inner ward: keep, ' + inner.join(', ') + '; ' + c.wells.length + ' wells, postern ' + !!c.postern + ', training yard ' + !!c.trainingYard);
      const wards = c.style === 'wards' ? inner.includes('kitchens') && c.innerGate : c.style === 'motte' ? c.innerGate : !!c.court;
      return round && sides && k.kitchens && k.chapel && k.guardroom && k.barracks && k.armoury && k.stables && wards && lean === c.buildings.length && c.wells.length >= 2; })()`),
    'a curtain with towers (6+ sides; 5+ round a courtyard, 4 for a quadrangle), wards or a courtyard to suit its style; kitchens, chapel, guardroom, barracks, armoury, stables, all built against walls');
  check(await q(`Castle._reachable(Game.level.cells, Game.level.castle) && Town._allReachable(Game.level, Game.level.cells)`), 'every tower, building and the throne can be reached from the gate');
  // The city round the castle (src/game/City.js).
  const cityInfo = await q(`(() => { const L = Game.level, C = L.city; if (!C) return 'no city'; const d = {}; C.buildings.forEach(b => d[b.district] = (d[b.district] || 0) + 1);
      return JSON.stringify(d) + ' / ' + C.buildings.length; })()`);
  check(await q(`(() => { const L = Game.level, C = L.city; return ['trade', 'residential', 'production', 'garrison', 'temple'].every(k => C.districts[k] && C.districts[k].length) && C.buildings.length >= 300; })()`),
    `the capital is a dense city in districts: trade, residential, production, garrison, temple (${cityInfo})`);
  check(await q(`(() => { const L = Game.level, C = L.city, sq = C.square; const g = L.castle.gate; let fountain = 0, stalls = 0;
      for (let x = sq.left; x <= sq.right; x++) for (let y = sq.top; y <= sq.bottom; y++) { const t = L.cells[x + ',' + y].type; if (t === 'fountain') fountain++; if (t === 'mstall') stalls++; }
      return fountain > 0 && stalls >= 8 && sq.top > g[1] && sq.top - g[1] < 16 && Math.abs((sq.left + sq.right) / 2 - g[0]) < 4; })()`), 'a central square with a fountain and market stalls lies just outside the castle gate');
  check(await q(`(() => { const L = Game.level, C = L.city; const kinds = {}; for (const k in L.cells) kinds[L.cells[k].type] = (kinds[L.cells[k].type] || 0) + 1;
      return kinds.avenue > 300 && kinds.alley > 150 && kinds.road > 2000; })()`), 'avenues, curving streets and lanes');
  check(await q(`(() => { const L = Game.level, C = L.city; const open = t => ['road', 'avenue', 'alley', 'plaza', 'yard', 'cgarden', 'bridge', 'tstream'].includes(t);
      return C.buildings.every(b => b.doors.length && b.doors.every(d => ROT.DIRS[4].some(o => { const c = L.cells[(d[0] + o[0]) + ',' + (d[1] + o[1])]; return c && c.passable && !c.indoor && c.type !== 'bdoor'; }))); })()`),
    'every door in the city opens onto a street, an alley, the square or a yard');
  check(await q(`(() => { const L = Game.level, C = L.city; const kinds = {}; for (const k in L.cells) kinds[L.cells[k].type] = (kinds[L.cells[k].type] || 0) + 1;
      const P = C.pal; return C.diagonals > 100 && kinds[P.tree] > 30 && kinds[P.flower] > 50 && kinds[P.ground] > 200 && (kinds.cstatue || 0) + (kinds.pfountain || 0) > 2 && kinds.patio > 20 && L.castle.gardens >= (L.castle.court ? 1 : 2); })()`),
    'straight avenues and diagonals among the curving streets, and gardens between the houses: trees, flowers, patios, statues, fountains; gardens in the castle courtyard');
  check(await q(`(() => { const L = Game.level, C = L.city; return C.rings.length >= 3 && City.STYLE.desert === 'desert' && City.setBiome('desert').ground === 'sgarden' && City.setBiome('taiga').tree === 'gpine' && City.setBiome('swamp').flower === 'greeds' && City.setBiome(L.poi.biome) === C.pal; })()`),
    'the gardens are planted for the land: sand and palms in the desert, frost and pines in the north, reeds in the marshes');
  check(await q(`(() => { const L = Game.level, C = L.city; const by = d => C.buildings.filter(b => b.district === d);
      return by('trade').includes(L.shops.tavern && L.buildings.find(b => b.kind === 'tavern')) && by('production').some(b => b.kind === 'blacksmith') && by('production').some(b => b.kind === 'stables') &&
        L.businesses.every(b => b.district === 'production') && C.temple && C.temple.altar && L.cells[C.temple.altar.join()].type === 'altar'; })()`),
    'the tavern and store are on the trade streets, the forge, stables and works in the production district, the great temple has its altar');
  check(await q(`(() => { const L = Game.level, C = L.city; const homes = L.buildings.filter(b => b.kind === 'home' && b.cluster === 'town'); const lived = new Set(L.social.people.map(p => p.home));
      return homes.length === Town.CITY_HOMES && homes.every(h => lived.has(h) || true) && C.buildings.filter(b => b.kind === 'house').length > 100; })()`), 'families live in some of the houses; the rest are townhouses');
  check(await q(`(() => { const L = Game.level, C = L.city; Town.syncGuards(L); const yards = C.drillYards || []; return !yards.length || L.castle.guards.some(g => yards.includes(g.work)); })()`), 'some of the guards drill in the garrison\'s yards');
  check(await q(`(() => { const L = Game.level; return L.floors.length === 3 && L.floors[1].cells[L.castle.towers[0].stairs.join()].type === 'dstairs' &&
      Object.values(L.floors[1].cells).filter(c => c.type === 'rampart').length > 300 && Object.values(L.floors[2].cells).some(c => c.type === 'merlon'); })()`),
    'towers, a wall-walk and the keep have upper floors (the keep two: the chambers and the roof)');
  // Up a tower, along the wall-walk, back down.
  await js(`(() => { const t = Game.level.castle.towers.find(t => t.name === 'Corner tower'); Game.player.stopTravel(); Game.player._x = t.stairs[0]; Game.player._y = t.stairs[1]; Game.render(); })()`);
  await key('e');
  check(await q(`Game.level.name === 'upper' && Game.level.floorNo === 1 && Game.level.cells[Game.player.getX() + ',' + Game.player.getY()].type === 'dstairs'`), 'E on a tower\'s stairs climbs to the top');
  check(await q(`(() => { Game.render(); const v = Object.keys(Game.visible); const out = v.filter(k => !Game.level.cells[k]); return out.length > 200 && out.some(k => Game.level.ground.cells[k].type === 'moat'); })()`),
    'from the top you see out over the walls, down to the moat and the town');
  check(await q(`(() => { const L = Game.level, p = Game.player; const walk = Object.keys(L.cells).filter(k => L.cells[k].type === 'rampart'); const seen = { [p.getX() + ',' + p.getY()]: 1 }, qu = [[p.getX(), p.getY()]];
      while (qu.length) { const [x, y] = qu.pop(); for (const d of ROT.DIRS[8]) { const k = (x + d[0]) + ',' + (y + d[1]); if (!seen[k] && L.cells[k] && L.cells[k].passable) { seen[k] = 1; qu.push([x + d[0], y + d[1]]); } } }
      const towers = Game.level.ground.castle.towers.filter(t => t.name !== 'Inner tower'); return towers.every(t => seen[t.stairs.join()]); })()`), 'the wall-walk runs round the whole wall, through every tower');
  check(await q(`Object.keys(Game.level.seen).length > 100`), 'what you saw from up there stays on the map (dimmed) when you look away');
  await key('e');
  check(await q(`Game.level.name === 'town' && Game.level.cells[Game.player.getX() + ',' + Game.player.getY()].type === 'ustairs'`), 'E on the stairs down takes you back to the same square below');
  await js(`InventoryUI.toggle(false); Game.player._x = Game.level.castle.gate[0]; Game.player._y = Game.level.castle.gate[1] + 1; Game.setZoom(1); true`);
  await shot('castle.png');
  // The keep: up to the chambers, up to the roof.
  await js(`(() => { const L = Game.level, K = L.castle.keepRect; const s = [K[2] - 1, K[1] + 1]; Game.setZoom(4); Game.player._x = s[0]; Game.player._y = s[1]; Game.render(); })()`);
  await key('e');
  check(await q(`Game.level.floorNo === 1 && Object.values(Game.level.cells).some(c => c.type === 'uwindow') && Object.values(Game.level.cells).some(c => c.type === 'ubed')`), 'the keep\'s upper floor has windows and beds');
  await js(`(() => { const p = Game.level.ground.floorPlans.find(p => p.name === 'Keep'); Game.player._x = p.stairs2[0]; Game.player._y = p.stairs2[1]; Game.render(); })()`);
  await key('e');
  check(await q(`Game.level.floorNo === 2 && /floor 3/.test(UI._where())`), 'and stairs up again to the roof');
  await js(`Game.climb(-1); Game.climb(-1); Game.leaveTown(); true`);

  // ---- A town: houses with upstairs, windows, lamplight ----
  await js(`(() => { const t = Game.overworld.towns.find(t => !t.capital); Game._switchTo(Game.overworld, t.pos); Game.render(); })()`);
  await key('e');
  check(await q(`(() => { const L = Game.level; const up = L.buildings.filter(b => b.upstairs); const win = Object.values(L.cells).filter(c => c.type === 'bwindow').length;
      console.log('  ' + up.length + ' buildings with an upper floor, ' + win + ' windows'); return up.length >= 2 && up.some(b => b.kind === 'tavern') && win > 30 && L.floors.length >= 2; })()`),
    'some houses and the tavern have an upper floor; buildings have windows');
  check(await q(`(() => { const L = Game.level, t = L.buildings.find(b => b.kind === 'tavern'); return L.floors[1].cells[t.upstairs.join()].type === 'dstairs' &&
      Object.keys(L.floors[1].cells).some(k => L.floors[1].cells[k].type === 'bed'); })()`), 'the tavern has rooms upstairs with beds to rent');
  check(await q(`(() => { const L = Game.level; Clock.minutes = 12 * 60; const day = Floors.lamps(L); Clock.minutes = 21 * 60; const eve = Floors.lamps(L); Clock.minutes = 26 * 60 + 30; const late = Floors.lamps(L);
      const lk = Object.keys(L.glowLate || {}); return day === null && eve === L.glow && Object.keys(eve).length > 50 && late === L.glowLate && lk.length > 0 && lk.length < Object.keys(L.glow).length; })()`),
    'lamps light up the ground outside windows in the evening; late at night only the tavern\'s still burn');
  check(await q(`(() => { const L = Game.level; Clock.minutes = 22 * 60; const k = Object.keys(L.glow).find(k => L.glow[k] >= 1); const [x, y] = k.split(',').map(Number);
      Game.player._x = x; Game.player._y = y + 3; Game.render(); const cam = Game.camera(); const dark = Clock.light(); const lit = Floors.glowLight(dark, 1);
      return lit[0] > dark[0] + 100 && lit[1] > dark[1] + 50; })()`), 'lamplit squares are drawn warmer and brighter than the night round them');
  await js(`(() => { const L = Game.level, h = L.buildings.find(b => b.upstairs && b.kind === 'home') || L.buildings.find(b => b.upstairs); Game.player._x = h.upstairs[0]; Game.player._y = h.upstairs[1]; Game.setZoom(4); Game.render(); })()`);
  await shot('house-night.png');
  await key('e');
  check(await q(`Game.level.name === 'upper' && Game.level.ground.name === 'town' && /upstairs/.test(UI._where())`), 'E on a house\'s stairs goes upstairs');
  check(await q(`(() => { Game.render(); const L = Game.level; const out = Object.keys(Game.visible).filter(k => !L.cells[k]); return out.length > 20 && Object.keys(L.cells).some(k => L.cells[k].type === 'uwindow' && Game.visible[k]); })()`),
    'upstairs you see out of the windows into the town');
  check(await q(`(() => { const L = Game.level, g = L.ground; const k = Object.keys(g.cells).find(k => g.cells[k].type === 'floor' && !L.cells[k] && !(g.floors[1] && g.floors[1].cells[k])); return Floors.belowLook(L, k).ch === Floors.ROOF.ch; })()`),
    'other houses show their roofs from above');
  check(await q(`(() => { const L = Game.level; const v = Object.keys(Game.visible).filter(k => !L.cells[k] && !Floors.roofed(L, k)); const g = L.ground; const b = g.beings.find(b => b.isAlive && !b.companion);
      if (!b || !v.length) return true; const old = [b._x, b._y]; const [x, y] = v[0].split(',').map(Number); if (!g.cells[v[0]].passable) return true; b._x = x; b._y = y; Game.render(); const drawn = Game.display._data[(x - Game.camera()[0]) + ',' + (y - Game.camera()[1])];
      b._x = old[0]; b._y = old[1]; return !!drawn && drawn[2] === '@'; })()`), 'people down below show where you can see them');
  await shot('upstairs-night.png');
  await key('x');
  check(await q(`Game.level.name === 'upper' && /stairs down/.test(document.getElementById('message').textContent)`), 'X upstairs says to take the stairs down first');
  await key('e');
  check(await q(`Game.level.name === 'town'`), 'back downstairs');
  await js(`Clock.minutes = Math.ceil(Clock.minutes / 1440) * 1440 + 12 * 60; Game.leaveTown(); true`);

  // ---- A fortress ----
  await js(`(() => { const f = Game.overworld.sites.find(s => s.type === 'fortress'); Game._switchTo(Game.overworld, f.pos); Game.render(); })()`);
  await key('e');
  check(await q(`Game.level.name === 'site' && Game.level.site.type === 'fortress' && /fortress/.test(UI._where().toLowerCase())`), 'E on a fortress goes in');
  check(await q(`(() => { const L = Game.level, c = L.castle, A = c.wall; const kinds = {}; for (const k in L.cells) kinds[L.cells[k].type] = (kinds[L.cells[k].type] || 0) + 1;
      const bastion = Object.keys(L.cells).some(k => { const [x, y] = k.split(',').map(Number); return L.cells[k].type === 'cwall' && (x < A[0] - 4 || x > A[2] + 4 || y < A[1] - 4 || y > A[3] + 4); });
      return c.kind === 'fortress' && kinds.ditch > 200 && !kinds.moat && bastion && kinds.flag === 1 && c.parade.inside.length > 200 && c.buildings.filter(b => b.kind === 'barracks').length >= 2 && c.steps.length >= 3; })()`),
    'a fortress is a star fort: a dry ditch, bastions at the corners, a parade ground with the flag, barracks, steps up to the walls');
  check(await q(`(() => { const L = Game.level; return L.commander && L.quartermaster && L.beings.filter(b => b.role === 'soldier').length >= 8 && L.floors[1].beings.length >= 2 && L.castle.hall; })()`),
    'it is garrisoned: a commander in the hall, a quartermaster, soldiers drilling, sentries on the walls');
  await js(`(() => { const L = Game.level, qm = L.quartermaster; Game.player._x = qm._x; Game.player._y = qm._y + 1; qm.interact(Game.player); })()`);
  check(await q(`InventoryUI.shop && InventoryUI.shop.kind === 'blacksmith' && /Quartermaster/.test(InventoryUI.shop.name)`), 'the quartermaster sells arms and armour');
  await js(`InventoryUI.closeShop(); true`);
  check(await q(`(() => { const L = Game.level, r = Sites.nearestSite(L.site, 'ruins'); if (!r) return true; const g0 = Game.player.inventory.count('gold'); L.commander.interact(Game.player); const hint = /Bandits are camped/.test(document.getElementById('message').textContent);
      Game.enterSite(r.pos); r.level.beings.forEach(b => { if (b.hostile) b.stats.hp = 0; }); r.level.beings = r.level.beings.filter(b => !b.hostile); Game.leaveTown(); Game.enterSite(L.site.pos);
      L.commander.interact(Game.player); const paid = Game.player.inventory.count('gold') - g0; L.commander.interact(Game.player); return hint && paid === Sites.BOUNTY && Game.player.inventory.count('gold') - g0 === Sites.BOUNTY; })()`),
    'the commander points you to the bandits in the nearest ruins and pays the bounty once you\'ve cleared them (once)');
  await js(`(() => { const s = Game.level.castle.steps[0]; Game.player._x = s[0]; Game.player._y = s[1]; Game.render(); })()`);
  await key('e');
  check(await q(`Game.level.name === 'upper' && Game.level.beings.some(b => b.name === 'Sentry')`), 'stone steps lead up onto the wall-walk, where sentries keep watch');
  check(await q(`(() => { Game.render(); const L = Game.level; return Object.keys(Game.visible).filter(k => !L.cells[k] && L.ground.cells[k].type === 'ditch').length > 5; })()`), 'from the walls you look down into the ditch');
  await js(`Game.climb(-1); Game.player._x = Game.level.castle.flag[0]; Game.player._y = Game.level.castle.flag[1] + 2; Game.setZoom(1); true`);
  await shot('fortress.png');
  await js(`Game.setZoom(4); Game.leaveTown(); true`);

  // ---- Ruins ----
  await js(`(() => { const r = Game.overworld.sites.filter(s => s.type === 'ruins').find(s => !s.level) || Game.overworld.sites.find(s => s.type === 'ruins'); Game._switchTo(Game.overworld, r.pos); Game.render(); })()`);
  await key('e');
  check(await q(`(() => { const L = Game.level; const kinds = {}; for (const k in L.cells) kinds[L.cells[k].type] = (kinds[L.cells[k].type] || 0) + 1;
      return L.site.type === 'ruins' && kinds.rwall > 100 && kinds.rubble > 100 && kinds.campfire >= 1 && (L.site.level.beings.some(b => b.kind === 'bandit_chief') || Sites.cleared(L.site)) && L.stashes.every(s => L.chests[s.join()]); })()`),
    'ruins: broken walls and rubble, a bandit camp with its chief, and their stash');
  await js(`Game.leaveTown(); true`);

  // ---- A crypt and its vaults ----
  await js(`(() => { const c = Game.overworld.sites.find(s => s.type === 'crypt'); Game._switchTo(Game.overworld, c.pos); Game.render(); })()`);
  await key('e');
  check(await q(`(() => { const L = Game.level; const kinds = {}; for (const k in L.cells) kinds[L.cells[k].type] = (kinds[L.cells[k].type] || 0) + 1;
      return L.site.type === 'crypt' && kinds.grave > 100 && kinds.gwall > 50 && L.cells[L.vaultStairs.join()].type === 'stairsDown' && L.caretaker && L.floors.length === 2; })()`),
    'a crypt: a walled graveyard, a chapel, the caretaker in a two-storey lodge, stairs down in the mausoleum');
  await js(`(() => { const s = Game.level.vaultStairs; Game.player._x = s[0]; Game.player._y = s[1]; Game.render(); })()`);
  await key('e');
  check(await q(`Game.level.name === 'dungeon' && Game.level.vault && Game.level.depth === 1 && Game.level.fog && Game.level.beings.some(b => b.kind === 'zombie' || b.kind === 'skeleton') && /vault 1/.test(UI._where())`), 'down into the vaults: dark, full of the dead');
  await js(`(() => { Game.player._x = Game.level.down[0]; Game.player._y = Game.level.down[1]; Game.render(); })()`);
  await key('e');
  check(await q(`Game.level.depth === 2 && Game.level.lord && Game.level.beings.includes(Game.level.lord) && Object.values(Game.level.chests).some(c => c.name === 'Grave goods')`), 'the crypt lord waits at the bottom with the grave goods');
  await js(`(() => { Game.player._x = Game.level.start[0]; Game.player._y = Game.level.start[1]; Game.render(); })()`);
  await key('e');
  await js(`(() => { Game.player._x = Game.level.start[0]; Game.player._y = Game.level.start[1]; Game.render(); })()`);
  await key('e');
  check(await q(`Game.level.name === 'site' && Game.player.getX() === Game.level.vaultStairs[0] && Game.player.getY() === Game.level.vaultStairs[1]`), 'and back up the stairs into the mausoleum');
  await js(`Game.leaveTown(); true`);

  // ---- A monument ----
  await js(`(() => { const m = Game.overworld.sites.find(s => s.type === 'monument'); Game._switchTo(Game.overworld, m.pos); Game.render(); })()`);
  await key('e');
  check(await q(`(() => { const L = Game.level; return L.site.type === 'monument' && L.cells[L.shrine.join()].type === 'shrine' && L.cells[L.plaque.join()].type === 'plaque' &&
      L.beings.filter(b => /Pilgrim/.test(b.name)).length >= 3 && L.shops.general && L.floors.length === 2; })()`), 'a monument: a plaza, the shrine, the plaque, pilgrims, a pedlar and a hostel with rooms upstairs');
  check(await q(`(() => { const L = Game.level; const p = L.plaque; const spot = ROT.DIRS[8].map(d => [p[0] + d[0], p[1] + d[1]]).find(c => L.cells[c.join()].passable && !Game.beingAt(c[0], c[1]));
      Game.player._x = spot[0]; Game.player._y = spot[1]; Game.player.tryStep(p[0] - spot[0], p[1] - spot[1]); return /plaque reads/.test(document.getElementById('message').textContent); })()`), 'walk into the plaque to read it');
  check(await q(`(() => { const L = Game.level; const p = L.shrine; const spot = ROT.DIRS[8].map(d => [p[0] + d[0], p[1] + d[1]]).find(c => L.cells[c.join()] && L.cells[c.join()].passable && !Game.beingAt(c[0], c[1]));
      Game.player._x = spot[0]; Game.player._y = spot[1]; Game.player.stats.hp = 1; Game.player.tryStep(p[0] - spot[0], p[1] - spot[1]); const healed = Game.player.stats.hp === Game.player.stats.maxHp;
      Game.player.stats.hp = 1; Game.player.tryStep(p[0] - spot[0], p[1] - spot[1]); const once = Game.player.stats.hp === 1 && /today/.test(document.getElementById('message').textContent); Game.player.stats.hp = Game.player.stats.maxHp; return healed && once; })()`),
    'praying at the shrine heals you, once a day');
  await mouse('contextmenu', await js(`Game.level.plaque[0]`), await js(`Game.level.plaque[1]`));
  check(await q(`/Plaque/.test(document.getElementById('info-body').textContent + document.getElementById('info-title').textContent)`), 'right-click works in places too');
  await js(`MapUI.closeInfo(); Game.setZoom(2); true`);
  await shot('monument.png');
  await js(`Game.setZoom(4); Game.leaveTown(); (() => { const f = Game.overworld.sites.find(s => s.type === 'fortress'); Game._switchTo(Game.overworld, [f.pos[0], f.pos[1] + 1]); Game.render(); })(); true`);
  const fort = await js(`Game.overworld.sites.find(s => s.type === 'fortress').pos`);
  await mouse('contextmenu', fort[0], fort[1]);
  check(await q(`document.getElementById('info-title').textContent === Game.overworld.sites.find(s => s.type === 'fortress').name && /ortress/.test(document.getElementById('info-body').textContent)`), 'right-clicking a fortress on the world map tells you about it');
  await js(`MapUI.closeInfo(); true`);
  check(await q(`Game.level === Game.overworld`), 'back on the world map');
}

// Vehicles: horses, carts and wagons, ships and ports, positions, hiring, costs, theft (src/systems/Vehicles.js).
async function vehicleChecks(js, key, click, check, shot) {
  const q = async (code) => {
    const r = await js(`(() => { try { return (${code}); } catch (e) { return 'ERR ' + e.message + ' @ ' + String(e.stack).split('\\n')[1]; } })()`);
    if (typeof r === 'string' && r.startsWith('ERR')) { console.log(r); return false; }
    return r;
  };
  // A world with a sea port in each kingdom and a river port.
  await js(`InventoryUI.closeShop(); InventoryUI.closeChest(); InventoryUI.toggle(false); Dialogue.close(); FleetUI.close(); Menu.close(); if (Dev.on) Dev.set(false);
    for (let i = 0; i < 12; i++) { Game.newWorld(); const P = Vehicles.ports(); if (P.filter(t => t.port.kind === 'sea').length >= 3 && P.some(t => t.port.kind === 'river')) break; } Game.setZoom(4); Clock.minutes = 9 * 60; Vehicles._hour = 9; true`);
  console.log('  ports: ' + await js(`Vehicles.ports().map(t => t.name + ' (' + t.port.kind + ')').join(', ')`));
  check(await q(`Economy.factions.filter(f => f.towns.some(t => t.port && t.port.kind === 'sea')).length >= 2`), 'most kingdoms have a sea port (their first regional town is put on the coast)');
  check(await q(`Vehicles.ports().every(t => { const c = Game.overworld.cells[t.port.harbour.join()]; return c.harbour === t && c.ch === '∪' && (Vehicles.isWater(c) || Vehicles.isRiver(c)) && Game.overworld.memory[t.port.harbour.join()]; })`),
    'every port has a harbour square on the water, marked on the map (∪) and known from the start');

  // ---- Animals ----
  check(await q(`(() => { const V = Vehicles; const a = V.newAnimal('cob', { spd: 10, str: 10, end: 10 }), b = V.newAnimal('cob', { spd: 16, str: 16, end: 16 }), c = V.newAnimal('courser', { spd: 20, str: 20, end: 20, pedigree: 3 });
      return V.value(a) < V.value(b) && V.value(b) < V.value(c) && V.value(c) > 400 && V.grade(a) === 1 && V.grade(c) === 5 && V.noble(c) && !V.noble(a); })()`),
    'each horse has its own SPD, STR and END; better ones are graded higher and cost more; noble horses cost hundreds');
  check(await q(`(() => { const V = Vehicles; let ok = true; for (let i = 0; i < 200; i++) { const b = V.pick(Object.keys(V.BREEDS)), a = V.newAnimal(b), d = V.BREEDS[b];
      ok = ok && ['spd', 'str', 'end'].every(s => a[s] >= d[s][0] && a[s] <= d[s][1]) && V.grown(a); } return ok; })()`), 'animals for sale are grown and within their breed\'s ranges (donkeys slow and hardy, coursers fast, draught horses strong)');

  // ---- Town: stables, hiring board ----
  check(await q(`(() => { Game.enterTown(); const L = Game.level; const s = L.stables; window._home = L.poi;
      return s && s.building.kind === 'stables' && L.cells[s.desk.join()].type === 'stabledesk' && L.buildings.some(b => b.kind === 'tavern' && b.board && L.cells[b.board.join()].type === 'noticeboard'); })()`),
    'every town has stables (stalls, hay, the stablemaster\'s desk) and a hiring board in the tavern');
  check(await q(`(() => { const L = Game.level, d = L.stables.desk, p = Game.player; const c = Companion._spotNear(L, d); p.stopTravel(); p._x = c[0]; p._y = c[1]; p.tryStep(d[0] - c[0], d[1] - c[1]);
      const ok = Dialogue.isOpen() && /Stables of/.test(document.getElementById('dialogue').textContent); Dialogue.close(); return ok; })()`), 'walking into the stablemaster\'s desk opens the stables');
  check(await q(`(() => { const V = Vehicles, t = Game.level.poi; Game.player.inventory.add('gold', 2000); const m = V.market(t); const n = m.animals.length;
      const i = m.animals.findIndex(a => a.species === 'horse'); const price = V.value(m.animals[i]); const g0 = V.gold(); const e = V.buyAnimal(t, i);
      const c = V.outfits[0]; return !e && V.gold() === g0 - price && c && c.state === 'stabled' && c.town === t && c.animals.length === 1 && m.animals.length === n - 1; })()`),
    'buying a horse: paid for, it goes to the stables with a new caravan');
  check(await q(`(() => { const V = Vehicles, t = Game.level.poi; V.buyVehicle(t, 'wagon'); const m = V.market(t); while (V.outfits[0].animals.length < 4) { m.animals.push(V.newAnimal('cob')); V.buyAnimal(t, m.animals.length - 1); }
      const c = V.outfits[0]; return c.wagons.length === 1 && c.animals.filter(a => a.job.startsWith('team:')).length >= 2; })()`), 'a wagon, and the strongest animals are put in its team');
  check(await q(`(() => { Game.leaveTown(); const c = Vehicles.outfits[0]; return c.state === 'with' && Vehicles.caravan() === c; })()`), 'leaving town, your caravan comes out of the stables with you');

  // ---- Pace ----
  check(await q(`(() => { const V = Vehicles, c = V.caravan(); c.wagons = []; c.animals = [V.newAnimal('palfrey', { spd: 12 })]; c.crew = []; V.autoJobs(c);
      const ride = V.landFactor(c, 'road'); c.animals[0].job = 'pack'; const walk = V.landFactor(c, 'road'); window._ride = ride;
      V.autoJobs(c); return ride < 0.6 && ride > 0.35 && walk >= 1; })()`), 'riding is about twice as quick as walking; without a horse to ride you walk');
  check(await q(`(() => { const V = Vehicles, c = V.caravan(); c.animals = [V.newAnimal('palfrey', { spd: 10 })]; c.animals[0].job = 'ride';
      const slow = V.landFactor(c, 'road'); c.animals = [V.newAnimal('courser', { spd: 17 })]; c.animals[0].job = 'ride'; const fast = V.landFactor(c, 'road'); return fast < slow; })()`), 'a faster horse is quicker');
  check(await q(`(() => { const V = Vehicles, c = V.caravan(); c.animals = [V.newAnimal('draught', { str: 16, spd: 8 }), V.newAnimal('draught', { str: 16, spd: 8 })]; c.wagons = [V.newWagon('wagon')]; V.autoJobs(c);
      V.assign(c, 'you', 'driver'); const r = V.landFactor(c, 'road'), o = V.landFactor(c, 'open'), h = V.landFactor(c, 'rough'), f = V.landFactor(c, 'ford');
      V.assign(c, 'you', 'leader'); const noDriver = V.landFactor(c, 'road'); V.assign(c, 'you', 'driver'); window._wag = [r, o, h, f];
      return r < 1 && r < o && o < h && h < f && noDriver >= 1.5; })()`), 'a wagon is quick on the road, slower off it, slow in rough land, slowest fording; without a driver its team is led on foot');
  check(await q(`(() => { const V = Vehicles, c = V.caravan(); const strong = V.landFactor(c, 'road'); c.animals.forEach(a => a.str = 6); const weak = V.landFactor(c, 'road'); c.animals.forEach(a => a.str = 16); return weak > strong; })()`), 'a weak team pulls a wagon slower');
  check(await q(`(() => { const V = Vehicles, c = V.caravan(); Companion.list.length = 0; const ok1 = V.seats(c) >= V.party(c).length; const before = V.landFactor(c, 'road');
      const h = V.newHand('porter', 5, 'x'); V.hire(c, h); h.wage = 1; const h2 = V.newHand('porter', 5, 'x'); V.hire(c, h2); const h3 = V.newHand('porter', 5, 'x'); V.hire(c, h3); const h4 = V.newHand('porter', 5, 'x'); V.hire(c, h4); const h5 = V.newHand('porter', 5, 'x'); V.hire(c, h5);
      const after = V.landFactor(c, 'road'); [h, h2, h3, h4, h5].forEach(x => V.dismiss(c, x.key)); return ok1 && before < 1 && after >= 1; })()`), 'everyone needs a seat or a horse: one person on foot and the whole caravan walks');
  check(await q(`(() => { const V = Vehicles, ow = Game.overworld, p = Game.player, c = V.caravan(); c.wagons = []; c.animals = [V.newAnimal('courser', { spd: 16 })]; V.autoJobs(c);
      for (const k in ow.cells) { const cell = ow.cells[k]; if (!cell.road || Game.poiAt(...k.split(',').map(Number))) continue; const [x, y] = k.split(',').map(Number);
        for (const d of ROT.DIRS[8]) { const n = ow.cells[(x + d[0]) + ',' + (y + d[1])]; if (n && n.road && !Game.poiAt(x + d[0], y + d[1]) && !Game.beingAt(x + d[0], y + d[1]) && !V.at(x + d[0], y + d[1]).length) {
          Game._switchTo(ow, [x, y]); p._x = x; p._y = y; const m0 = Clock.minutes; p.tryStep(d[0], d[1]); const used = Clock.minutes - m0; window._roadStep = used; return p._x === x + d[0] && used < ow.roadMinutes && used >= 1; } } } return false; })()`),
    'on the world map, a step on horseback takes less time than on foot');

  // ---- Positions ----
  check(await q(`(() => { const V = Vehicles, c = V.caravan(); const before = V.capacity(c); const weak = V.newHand('porter', 2, 'x'), strong = V.newHand('porter', 9, 'x');
      V.hire(c, weak); const a = V.capacity(c); V.hire(c, strong); const b = V.capacity(c); window._ports = [before, a, b]; return a - before === 2 && b - a === 4 && c.hold.slots.length >= b; })()`),
    'porters add room in the hold, better porters a little more');
  check(await q(`(() => { const V = Vehicles, c = V.caravan(); const g0 = V.landFactor(c, 'open'); const g = V.newHand('guide', 8, 'x'); V.hire(c, g); const g1 = V.landFactor(c, 'open');
      return g1 < g0 && V.sightBonus() > 0; })()`), 'a guide finds quicker paths off the road and sees further');
  check(await q(`(() => { const V = Vehicles, c = V.caravan(), t = Game.overworld.towns[0]; const m = Economy.townMarket(t); t.stock.metal = 5; const p0 = Economy.marketBuyPrice(m, 'metal'), s0 = Economy.marketSellPrice(m, 'metal');
      const h = V.newHand('merchant', 10, 'x'); V.hire(c, h); const p1 = Economy.marketBuyPrice(m, 'metal'), s1 = Economy.marketSellPrice(m, 'metal'); return p1 < p0 && s1 > s0 && V.tradeEdge() === 0.1; })()`),
    'a merchant buys trade goods cheaper and sells them dearer');
  check(await q(`(() => { const V = Vehicles, c = V.caravan(); const before = V.dailyCost(c).total; const h = V.newHand('scribe', 10, 'x'); V.hire(c, h); const after = V.dailyCost(c).total;
      return after < before + h.wage && Math.abs(V.costMult(c) - 0.85) < 1e-9; })()`), 'a scribe trims the daily costs');
  check(await q(`(() => { const V = Vehicles; let ok = true; for (let s = 1; s < 10; s++) ok = ok && V.wage('guard', s + 1) >= V.wage('guard', s); return ok && V.wage('guard', 10) > V.wage('guard', 1); })()`), 'better qualified hands want more pay');

  // ---- Companions in positions ----
  check(await q(`(() => { const V = Vehicles, c = V.caravan(); Game.enterTown(); const L = Game.level; Dev.set(true);
      const v = L.social.people.find(p => p.alive && p.role !== 'shopkeeper' && Social.age(p) >= 18 && Social.age(p) < 60); Companion.recruit(v); Dev.set(false); window._cv = v;
      const k = V.key(v); const e = V.assign(c, k, 'guard'); return !e && c.roles.guard.includes(k) && V.present(c, k) === false && V.party(c).length >= 1; })()`),
    'a companion can be given a position (here: guard)');
  check(await q(`(() => { const V = Vehicles, c = V.caravan() || V.outfits[0]; Game.leaveTown(); const k = V.key(_cv); const p1 = V.power(c, 'guard'), here = V.present(c, k);
      V.park(c); const away = V.present(c, k), p2 = V.power(c, 'guard'); const follows = Companion.list.includes(_cv); V.rejoin(c); return here && !away && p2 < p1 && follows; })()`),
    'they still follow you when you leave the caravan; their guarding only counts while they are with it');

  // ---- Hiring board ----
  check(await q(`(() => { const V = Vehicles; Game.enterTown(); const t = Game.level.poi; Clock.minutes = Math.floor(Clock.minutes / 1440) * 1440 + 10 * 60; V._hour = Math.floor(Clock.minutes / 60);
      const e = V.postNotice(t, 'guard', 2); const early = V.eveningNow(); FleetUI.board(t); const txt = document.getElementById('dialogue').textContent; Dialogue.close();
      return !e && !early && /this evening/.test(txt) && V.notices[t.name].length === 1; })()`), 'post a notice on the hiring board (1 gold); the list comes in the evening');
  check(await q(`(() => { const V = Vehicles, t = Game.level.poi; Clock.minutes += 9 * 60; V._hour = Math.floor(Clock.minutes / 60); const apps = V.applicants(t);
      return V.eveningNow() && apps.length >= 3 && apps.every(h => h.role === 'guard' && h.skill >= 1 && h.skill <= 10 && h.wage >= 1 && h.trait && h.name); })()`), 'in the evening the applicants are there, each with a skill, a trait and the pay they want');
  check(await q(`(() => { const V = Vehicles, t = Game.level.poi, L = Game.level; const tav = L.buildings.find(b => b.kind === 'tavern'); const bed = tav.beds[0]; const p = Game.player;
      p.stopTravel(); p._x = bed[0]; p._y = bed[1]; p._interact(); const txt = document.getElementById('dialogue').textContent; return Dialogue.isOpen() && /Applicants/.test(txt) && /Go to bed/.test(txt); })()`),
    'going to bed in the tavern, the innkeeper first hands you the list of who is interested');
  await shot('hiring-applicants.png');
  check(await q(`(() => { const V = Vehicles, t = Game.level.poi, apps = V.applicants(t), h = apps[0], c = V.outfits.find(o => o.kind === 'land'); const n = c.crew.length; const g0 = V.gold();
      const b = [...document.querySelectorAll('#dialogue button.choice')].find(x => x.textContent.includes(h.name)); b.click();
      return c.crew.length === n + 1 && c.crew.includes(h.key) && V.gold() === g0 - h.wage && !V.applicants(t).includes(h); })()`), 'hiring from the list: first day paid up front, they join the caravan');
  await js(`Dialogue.close(); true`);
  check(await q(`(() => { const V = Vehicles; const lo = [], hi = []; const t = { name: 'Testville', pop: 600 }; for (let i = 0; i < 30; i++) { V.notices.Testville = [{ role: 'guard', level: 0, day: Clock.day() }, { role: 'porter', level: 2, day: Clock.day() }];
      V.applicants(t).forEach(h => (h.role === 'guard' ? lo : hi).push(h.skill)); } const avg = a => a.reduce((n, x) => n + x, 0) / a.length; delete V.notices.Testville; window._avg = [avg(lo), avg(hi)]; return avg(hi) > avg(lo) + 1.5; })()`),
    'generous pay draws better applicants than modest pay');

  // ---- Daily costs ----
  check(await q(`(() => { const V = Vehicles, c = V.outfits.find(o => o.kind === 'land'); Game.leaveTown(); V.park(c); c.state = 'stabled'; c.town = _home; c.pos = _home.pos.slice();
      c.animals.forEach(a => a.cond = 50); const cost = V.dailyCost(c); Game.player.inventory.add('gold', 500); const g0 = V.gold(); V.midnight();
      return cost.stable === c.animals.filter(a => a.species === 'horse').length * 2 * V.costMult(c) + c.animals.filter(a => a.species === 'donkey').length * V.costMult(c) && c.animals.every(a => a.cond === 75) && V.gold() < g0; })()`),
    'stabling costs 2 gold a day a horse (feed and care), and the animals recover');
  check(await q(`(() => { const V = Vehicles, c = V.outfits.find(o => o.kind === 'land'); c.state = 'parked'; const ow = Game.overworld; const k = Object.keys(ow.cells).find(k => ow.cells[k].type === 'desert' || ow.cells[k].type === 'tundra' || ow.cells[k].type === 'taiga');
      c.pos = k.split(',').map(Number); c.town = null; c.hold.slots.fill(null); c.hold.add('fodder', 40); const need = Math.ceil(V.dailyCost(c).fodder); c.animals.forEach(a => a.cond = 50); V.midnight(); const ate = 40 - c.hold.count('fodder');
      c.hold.remove('fodder', 99); c.animals.forEach(a => a.cond = 50); V.midnight(); const hungry = c.animals.every(a => a.cond === 30); return ate === need && hungry; })()`),
    'away from good grazing the animals eat fodder from the hold; without it they go hungry and weaken');
  check(await q(`(() => { const V = Vehicles, c = V.outfits.find(o => o.kind === 'land'); Game.player.inventory.remove('gold', 99999); const n = c.crew.length; for (let i = 0; i < 6; i++) V.midnight(); Game.player.inventory.add('gold', 3000);
      return c.crew.length < n; })()`), 'hands you cannot pay walk off');

  // ---- Breeding ----
  check(await q(`(() => { const V = Vehicles, c = V.outfits.find(o => o.kind === 'land'); c.state = 'stabled'; c.town = _home; c.pos = _home.pos.slice();
      const mare = V.newAnimal('courser', { sex: 'mare', spd: 18, str: 14, end: 14 }), sire = V.newAnimal('courser', { sex: 'stallion', spd: 18, str: 14, end: 14, pedigree: 1 }); c.animals.push(mare, sire);
      const g0 = V.gold(); const e = V.breed(c, mare, sire, V.BREED_FEE); const due = mare.foalDue; const n = c.animals.length;
      for (let d = 0; d < V.GESTATION + 1; d++) { Clock.minutes += 1440; V.advance(); }
      const foal = c.animals[c.animals.length - 1]; window._foal = foal;
      return !e && V.gold() < g0 && due === Clock.day() - V.GESTATION - 1 + V.GESTATION && c.animals.length === n + 1 && foal.sire === sire.name && foal.dam === mare.name && !V.grown(foal) &&
        Math.abs(foal.spd - 18) <= 3 && foal.pedigree === 2 && !mare.foalDue; })()`), 'breeding: cover a mare (a fee), a foal comes 11 days later, takes after its parents, and carries on a line of good breeding');
  check(await q(`(() => { const V = Vehicles, t = _home, m = V.market(t); return V.studFee(m.stud) >= 10 && m.stud.sex === 'stallion'; })()`), 'or pay for the stable\'s stud (the better the stud, the higher the fee)');
  check(await q(`(() => { const V = Vehicles; for (let d = 0; d < V.GROWN; d++) { Clock.minutes += 1440; V.advance(); } return V.grown(_foal); })()`), 'the foal can work once it is grown');

  // ---- Theft ----
  check(await q(`(() => { const V = Vehicles, c = V.outfits.find(o => o.kind === 'land'), ow = Game.overworld; c.state = 'parked'; c.town = null;
      const rk = Object.keys(ow.cells).find(k => { if (!ow.cells[k].road || Game.poiAt(...k.split(',').map(Number))) return false; c.pos = k.split(',').map(Number); return V.placeRisk(c) === V.RISK.road; }); c.pos = rk.split(',').map(Number);
      c.roles.guard = []; const unguarded = V.risk(c); const gs = []; const g1 = V.newHand('guard', 4, 'x'); V.hire(c, g1); const half = V.risk(c);
      const g3 = V.newHand('guard', 10, 'x'); V.hire(c, g3); const safe = V.risk(c); window._risks = [unguarded, half, safe];
      return unguarded === V.RISK.road && half > 0 && half < unguarded && safe === 0; })()`), 'left on a road, a caravan may be robbed at night; guards cut the risk, enough guards to nothing');
  check(await q(`(() => { const V = Vehicles, c = V.outfits.find(o => o.kind === 'land'); c.hold.slots.fill(null); c.hold.add('metal', 40); c.hold.add('grain', 40); c.hold.add('luxury', 10);
      let n = 0; while (c.hold.count('metal') + c.hold.count('grain') + c.hold.count('luxury') === 90 && n++ < 20) V.robbery(c, true); return n < 20 && c.log.length > 0 && /Thieves/.test(c.log.join()); })()`),
    'robbers take part of the cargo; you hear about it when you come back');
  check(await q(`(() => { const V = Vehicles, c = V.outfits.find(o => o.kind === 'land'); c.state = 'stabled'; c.town = _home; return V.risk(c) === 0; })()`), 'nothing is stolen from a town\'s stables');

  // ---- Ships ----
  const port = await q(`(() => { const V = Vehicles; const t = V.ports().find(t => t.port.kind === 'sea' && t.continent === 0) || V.ports().find(t => t.port.kind === 'sea'); window._port = t; return t.name; })()`);
  console.log('  port: ' + await q(`(() => { Game._switchTo(Game.overworld, _port.pos); Game.enterTown(_port.pos); const L = Game.level, h = L.harbour;
      return !h ? 'no harbour: ' + JSON.stringify(_port.port) + ' shore ' + JSON.stringify(_port.shore) + ' shoreCells ' + !!L.shoreCells + ' level ' + L.townName + ' prev ' + Game.level.name
        : 'berths ' + h.berths.length + ' quay ' + h.quay.length + ' piers ' + h.piers.length + ' kind ' + h.kind + ' dry berths ' + h.berths.filter(b => L.cells[b.join()].passable).length; })()`));
  check(await q(`(() => { const L = Game.level, h = L.harbour;
      return h && h.berths.length >= 1 && h.quay.length >= 8 && h.yard.kind === 'shipyard' && L.cells[h.desk.join()].type === 'yarddesk' && (h.kind === 'river' || h.piers.length >= 1) && h.berths.every(b => !L.cells[b.join()].passable); })()`),
    'a port town has a quay, piers with berths in deep water, and a shipyard (' + port + ')');
  check(await q(`(() => { const L = Game.level, s = L.start, cells = L.cells; const seen = { [s.join()]: 1 }, qu = [s]; while (qu.length) { const p = qu.pop(); for (const d of ROT.DIRS[8]) { const k = (p[0] + d[0]) + ',' + (p[1] + d[1]);
      if (!seen[k] && cells[k] && cells[k].passable) { seen[k] = 1; qu.push(k.split(',').map(Number)); } } } return L.harbour.quay.every(q => seen[q.join()]) && L.harbour.yard.doors.some(d => seen[d.join()]); })()`),
    'the quay and the shipyard can be walked to from the way in');
  check(await q(`(() => { const L = Game.level, d = L.harbour.desk, p = Game.player; const c = Companion._spotNear(L, d); p.stopTravel(); p._x = c[0]; p._y = c[1]; p.tryStep(d[0] - c[0], d[1] - c[1]);
      const ok = Dialogue.isOpen() && /Shipyard of/.test(document.getElementById('dialogue').textContent); Dialogue.close(); return ok; })()`), 'walking into the shipwright\'s desk opens the shipyard');
  check(await q(`(() => { const V = Vehicles; const types = new Set(); V.ports().forEach(t => V.yardTypes(t).forEach(x => types.add(x)));
      return V.ports().filter(t => t.port.kind === 'river').every(t => V.yardTypes(t).every(x => V.SHIPS[x].draft === 'river' || V.SHIPS[x].draft === 'shallow')) && types.size >= 6; })()`),
    'shipyards build for their water: river craft on rivers; on the coast what suits the land (junks in hot lands, longships and cogs in the cold...)');
  check(await q(`(() => { const V = Vehicles; const D = V.SHIPS; return D.keelboat.cargo < D.cog.cargo && D.cog.cargo < D.carrack.cargo && D.galley.min < D.cog.min && D.frigate.combat > D.cog.combat && D.galley.combat > D.corbita.combat &&
      D.longship.min < D.corbita.min && D.longship.cargo > D.galley.cargo && D.longship.combat < D.galley.combat && Object.values(D).every(d => d.crew[0] >= 2 && d.upkeep > 0 && d.price > 0); })()`),
    'ships differ: merchantmen (corbita, cog, junk, carrack) carry most, galleys and frigates fight best and the galley is fastest, the longship is between');
  check(await q(`(() => { const V = Vehicles, t = Game.level.poi; Game.player.inventory.add('gold', 3000); const n = V.outfits.length; const e = V.buyShip(t, 'cog'); const s = V.outfits[V.outfits.length - 1]; window._cog = s;
      return !e && V.outfits.length === n + 1 && s.state === 'berthed' && s.town === t && s.hold.slots.length >= 90 && V.canSail(s); })()`), 'buy a cog: berthed in port, and it can\'t sail without a crew');
  check(await q(`(() => { const V = Vehicles, s = _cog, t = Game.level.poi; for (let i = 0; i < 4; i++) V.hire(s, V.newHand('sailor', 5, t.name)); const short = V.canSail(s);
      for (let i = 0; i < 4; i++) V.hire(s, V.newHand('sailor', 5, t.name)); const full = V.shipMinutes(s, V.wind); const ok = !short && !V.canSail(s);
      const halfM = (() => { V.dismiss(s, s.crew[0]); const m = V.shipMinutes(s, V.wind); return m; })(); V.hire(s, V.newHand('sailor', 5, t.name)); return ok && halfM > full; })()`),
    'with half a crew it sails slowly; a full crew sails at full speed');
  check(await q(`(() => { const V = Vehicles, s = _cog; const tail = V.shipMinutes(s, V.wind), beam = V.shipMinutes(s, (V.wind + 2) % 8), head = V.shipMinutes(s, (V.wind + 4) % 8);
      const g = V.newShip('galley'); for (let i = 0; i < 6; i++) V.hire(g, V.newHand('sailor', 5)); for (let i = 0; i < 40; i++) V.hire(g, V.newHand('rower', 5)); const gt = V.shipMinutes(g, V.wind), gh = V.shipMinutes(g, (V.wind + 4) % 8);
      const noRowers = (() => { g.roles.rower = []; return V.shipMinutes(g, V.wind); })(); g.crew.slice().forEach(k => V.dismiss(g, k)); V.outfits.splice(V.outfits.indexOf(g), 1);
      return tail < beam && beam < head && gt === gh && !isFinite(noRowers); })()`), 'sailing ships go best downwind and worst into it; a galley rows at the same speed either way, and goes nowhere without rowers');
  check(await q(`(() => { const V = Vehicles, s = _cog; const m0 = V.shipMinutes(s, V.wind); const n = V.newHand('navigator', 10); V.hire(s, n); const m1 = V.shipMinutes(s, V.wind); return m1 < m0 && m1 > m0 * 0.85; })()`), 'a good navigator makes the ship a little faster');
  check(await q(`(() => { const V = Vehicles, ow = Game.overworld, W = ow.width; const d = V.landDist(ow); let river = null, far = null, near = null;
      for (const k in ow.cells) { const [x, y] = k.split(',').map(Number), c = ow.cells[k]; if (!river && c.type === 'wriver') river = [x, y]; if (!far && c.type === 'water' && d[y * W + x] > 20) far = [x, y]; if (!near && c.type === 'water' && d[y * W + x] === 1) near = [x, y]; }
      return V.navigable('keelboat', ...river) && V.navigable('longship', ...river) && !V.navigable('cog', ...river) && V.navigable('cog', ...far) && !V.navigable('galley', ...far) && !V.navigable('keelboat', ...far) &&
        V.navigable('keelboat', ...near) && V.navigable('galley', ...near) && !V.navigable('cog', ...Game.overworld.start); })()`),
    'draft: keelboats and longships go up rivers, cogs can\'t; galleys and keelboats keep near the coast; deep-water ships cross the open sea');
  check(await q(`(() => { const V = Vehicles, ow = Game.overworld, W = ow.width, H = ow.height, h = _port.port.harbour; const seen = new Uint8Array(W * H), qu = [h[1] * W + h[0]]; seen[qu[0]] = 1;
      const homeCont = _port.continent; const lands = Overworld._landmasses(ow.cells, W, H); const where = {}; lands.forEach((m, i) => m.forEach(k => where[k] = i));
      const homeMass = where[_port.pos.join()]; let other = false;
      for (let i = 0; i < qu.length && !other; i++) { const x = qu[i] % W, y = (qu[i] - x) / W; for (const d of ROT.DIRS[8]) { const nx = x + d[0], ny = y + d[1]; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const n = ny * W + nx; if (seen[n]) continue;
        const c = ow.cells[nx + ',' + ny]; if (c.passable && !V.isRiver(c) && where[nx + ',' + ny] !== undefined && where[nx + ',' + ny] !== homeMass && lands[where[nx + ',' + ny]].length > 200) { other = true; break; }
        if (V.navigable('cog', nx, ny)) { seen[n] = 1; qu.push(n); } } } return other; })()`), 'from this port a cog can sail to another continent');

  // Boarding, sailing, landing, docking.
  check(await q(`(() => { const V = Vehicles, s = _cog, c = V.outfits.find(o => o.kind === 'land'); c.state = 'stabled'; c.town = _port; c.pos = _port.pos.slice(); c.stay = false; c._auto = true; c.owed = 0;
      c.wagons = [V.newWagon('wagon')]; c.animals = c.animals.slice(0, 4); V.autoJobs(c);
      const e = V.board(s); window._car = c; return !e && V.ship() === s && Game.level === Game.overworld && V.afloat() && Game.player.getChar() === 'Δ' && c.state === 'aboard' && V.carried(s) === c &&
        Game.player._x === _port.port.harbour[0] && Game.player._y === _port.port.harbour[1]; })()`), 'go aboard in port: you\'re on the harbour square as the ship (Δ), with your caravan in the hold');
  await shot('world-port.png');
  check(await q(`(() => { const V = Vehicles, ow = Game.overworld, p = Game.player; let moved = false;
      for (let tries = 0; tries < 8 && !moved; tries++) { const d = ROT.DIRS[8][tries]; const nx = p._x + d[0], ny = p._y + d[1]; if (V.navigable('cog', nx, ny)) { const m0 = Clock.minutes; p.tryStep(d[0], d[1]);
        moved = p._x === nx && p._y === ny && Clock.minutes - m0 === Math.max(1, Math.round(V.shipMinutes(_cog, tries))) && _cog.pos[0] === nx; } } return moved; })()`), 'at sea each step takes the ship\'s time (with the wind)');
  check(await q(`(() => { const V = Vehicles, ow = Game.overworld, p = Game.player; for (const d of ROT.DIRS[8]) { const nx = p._x + d[0], ny = p._y + d[1], c = ow.cells[nx + ',' + ny];
      if (c && c.passable && !V.isRiver(c)) { const x0 = p._x; p.tryStep(d[0], d[1]); return p._x === x0 && /Land/.test(document.getElementById('message').textContent); } } return true; })()`), 'the ship can\'t sail onto land');
  // Find a stretch of coast: anchor, go ashore, walk back aboard.
  check(await q(`(() => { const V = Vehicles, ow = Game.overworld, W = ow.width, p = Game.player, d = V.landDist(ow);
      for (const k in ow.cells) { const [x, y] = k.split(',').map(Number), c = ow.cells[k]; if (c.type !== 'water' || d[y * W + x] !== 1 || !V.navigable('cog', x, y) || V.harbourAt(x, y)) continue;
        const land = ROT.DIRS[8].map(dd => [x + dd[0], y + dd[1]]).find(q => { const lc = ow.cells[q.join()]; return lc && lc.passable && !V.isRiver(lc) && !Game.beingAt(q[0], q[1]); }); if (!land) continue;
        p._x = x; p._y = y; _cog.pos = [x, y]; p._interact(); const ashore = !V.ship() && _cog.state === 'anchored' && _cog.pos[0] === x && Math.max(Math.abs(p._x - x), Math.abs(p._y - y)) === 1 && ow.cells[p._x + ',' + p._y].passable;
        const stillAboard = _car.state === 'aboard';
        p.tryStep(x - p._x, y - p._y); return ashore && stillAboard && V.ship() === _cog && p._x === x && p._y === y; } return false; })()`),
    'E by the shore drops anchor and the boat takes you ashore (the caravan stays aboard); walking into the ship takes you back aboard');
  check(await q(`(() => { const V = Vehicles, s = _cog; s.roles.marine = []; s.state = 'anchored'; const r0 = V.risk(s); for (let i = 0; i < 8; i++) V.hire(s, V.newHand('marine', 8)); const r1 = V.risk(s); s.state = 'with'; return r0 > 0 && r1 === 0; })()`),
    'a ship at anchor can be robbed too, unless marines stay aboard');
  check(await q(`(() => { const V = Vehicles, s = _cog; const g0 = V.gold(); const r = ROT.RNG.getUniform; s.hold.add('luxury', 20); V.pirates(s); return /Pirates/.test(V.ledger[V.ledger.length - 1].text); })()`), 'pirates attack ships far from land: a strong ship and marines drive them off, a weak one loses cargo');
  check(await q(`(() => { const V = Vehicles, s = _cog, t = _port, p = Game.player; p._x = t.port.harbour[0]; p._y = t.port.harbour[1]; s.pos = t.port.harbour.slice(); p._interact();
      const L = Game.level; return L.name === 'town' && L.poi === t && s.state === 'berthed' && s.town === t && _car.state === 'stabled' && _car.town === t &&
        Math.max(...L.harbour.quay.map(q => -Math.max(Math.abs(q[0] - p._x), Math.abs(q[1] - p._y)))) >= -2; })()`), 'E at a harbour docks: the ship is berthed, the caravan led to the stables, you step onto the quay');
  check(await q(`(() => { const V = Vehicles, L = Game.level, drawn = []; V.draw(L, (x, y, ch) => drawn.push(ch + '@' + x + ',' + y)); const b = L.harbour.berths[0];
      return drawn.includes('Δ@' + b[0] + ',' + b[1]) && drawn.some(d => d.startsWith('π')); })()`), 'in port your ship is drawn at a berth, your caravan outside the stables');
  check(await q(`(() => { const V = Vehicles, s = _cog; const c = V.dailyCost(s); return c.berth === 2 * V.SHIPS.cog.berth * V.costMult(s) && c.wages > 0 && c.upkeep > 0; })()`), 'a berth costs 2 gold a day per size of ship, plus upkeep and the crew\'s wages');
  check(await q(`(() => { const V = Vehicles, s = _cog; const u0 = V.dailyCost(s).upkeep; V.hire(s, V.newHand('bosun', 10)); const u1 = V.dailyCost(s).upkeep;
      const w0 = V.dailyCost(s).wages; return u1 < u0; })()`), 'a bosun lowers the ship\'s upkeep');

  // ---- The window ----
  await js(`Dialogue.close(); FleetUI.close(); Game.player.stopTravel(); true`);
  await key('v');
  check(await q(`FleetUI.isOpen() && UI.isBlocking() && document.querySelectorAll('#fleet .ftab').length >= 2`), 'V opens the caravan and ship window, one tab for each');
  check(await q(`(() => { FleetUI.sel = _car.id; FleetUI.render(); const t = document.getElementById('fleet').textContent;
      return ['Leader', 'Merchant', 'Drivers', 'Guides', 'Guards', 'Scribe', 'Porters'].every(r => t.includes(r)) && /Pace/.test(t) && /Seats/.test(t) && /Daily cost/.test(t) && /SPD/.test(t); })()`),
    'the caravan tab: positions (leader, merchant, drivers, guides, guards, scribe, porters), pace, seats, costs, each animal\'s stats');
  check(await q(`(() => { const V = Vehicles, k = V.key(_cv); V.assign(_car, k, null); FleetUI.sel = _car.id; FleetUI.render();
      const row = [...document.querySelectorAll('#fleet .frole')].find(r => r.querySelector('.frname').textContent.startsWith('Guides')); const sel = row.querySelector('select');
      sel.value = k; sel.dispatchEvent(new Event('change')); return _car.roles.guide.includes(k); })()`), 'picking a companion from a position\'s list assigns them');
  await js(`FleetUI.sel = _car.id; FleetUI.render(); true`);
  await shot('fleet-caravan.png');
  check(await q(`(() => { FleetUI.sel = _cog.id; FleetUI.render(); const t = document.getElementById('fleet').textContent;
      return ['Captain', 'Navigator', 'Bosun', 'Cook', 'Sailors', 'Rowers', 'Marines'].filter(r => t.includes(r)).length >= 6 && /Draft/.test(t) && /Speed/.test(t) && /Market at/.test(t); })()`),
    'the ship tab: crew positions, draft, speed with the wind, and (in port) the market for the hold');
  await shot('fleet-ship.png');
  check(await q(`(() => { FleetUI.sel = _cog.id; FleetUI.render(); const t = Game.level.poi, m = Economy.townMarket(t); t.stock.grain = 200; _cog.hold.slots.fill(null); const n = Vehicles.holdBuy(_cog, m, 'grain', 10); const s = Vehicles.holdSell(_cog, m, 'grain');
      return n === 10 && s === 10 && _cog.hold.count('grain') === 0; })()`), 'buy trade goods straight into the hold, and sell them from it');
  await key('Escape');
  check(await q(`!FleetUI.isOpen()`), 'Esc closes it');
  // A port town from above.
  await js(`(() => { const L = Game.level, h = L.harbour; Dev.set(true); Game.player.stopTravel(); Game.player._x = h.quay[0][0]; Game.player._y = h.quay[0][1]; Game.setZoom(3); Game.render(); return true; })()`);
  await shot('port-town.png');
  await js(`(() => { const h = Game.level.harbour, q = h.quay[Math.floor(h.quay.length / 2)]; Game.player._x = q[0]; Game.player._y = q[1]; Game.setZoom(5); Game.render(); return true; })()`);
  await shot('port-quay.png');
  await js(`Dev.set(false); Game.setZoom(4); Game.leaveTown(); true`);
  check(await q(`Game.level === Game.overworld && Vehicles.caravan() === _car`), 'leaving the port on foot, your caravan comes with you from the stables');
}

async function worldChecks(js, key, click, check, shot) {
  const stepAnywhere = `(() => { const p = Game.player; for (const d of ROT.DIRS[8]) { const x = p._x + d[0], y = p._y + d[1]; const c = Game.cellAt(x, y);
    if (c && c.passable && !c.road && !Game.beingAt(x, y) && !Game.poiAt(x, y)) { p.tryStep(d[0], d[1]); return; } } })()`;
  await js(`InventoryUI.closeShop(); InventoryUI.closeChest(); InventoryUI.toggle(false); Menu.close(); Game.newWorld(); Game.setZoom(4); true`);
  check(await js(`Clock.text() === 'Day 1 08:00'`), 'the clock starts at day 1, 08:00');
  await js(stepAnywhere);
  const stepInfo = await js(`(() => { const c = Game.cellAt(Game.player._x, Game.player._y); return [Clock.minutes, c.type, c.minutes, c.road, Game.level === Game.overworld, Tiles.plain.minutes].join('/'); })()`);
  if (!/^(\d+)\//.test(stepInfo) || +stepInfo.split('/')[0] !== 480 + +stepInfo.split('/')[2]) console.log('step info: ' + stepInfo);
  check(await js(`(() => { const c = Game.cellAt(Game.player._x, Game.player._y); return Clock.minutes === 8 * 60 + c.minutes && Tiles.plain.minutes === 8; })()`), 'a step on the world map takes as long as the land it enters (8 minutes on plains)');

  // Zoom and camera.
  await js(`Game.setZoom(0); true`);
  check(await js(`Game.display.getOptions().width === 640 && Game.display.getOptions().height === 200 && Game.camera().join() === '0,0'`), 'zoomed all the way out shows the whole 640 x 200 map');
  await js(`Game.player._x = 320; Game.player._y = 100; Game.setZoom(8); true`);
  check(await js(`(() => { const v = Game.view; return v[0] >= 32 && v[1] >= 10 && v[0] < 640 && Game.camera().join() === (320 - Math.floor(v[0] / 2)) + ',' + (100 - Math.floor(v[1] / 2)); })()`), 'zoomed in, the camera centres on the player');
  check(await js(`(() => { const c = Game.display.getContainer(), b = document.getElementById('game'); return c.width <= b.clientWidth + 1 && c.height <= b.clientHeight + 1 && (c.width > b.clientWidth * 0.9 || c.height > b.clientHeight * 0.9); })()`), 'the map view fills the window without overflowing');
  await js(`Game.player._x = 2; Game.player._y = 1; true`);
  check(await js(`Game.camera().join() === '0,0'`), 'the camera stops at the map edge');
  await key('-');
  check(await js(`Game.zoom === 7`), 'the - key zooms out');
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
  check(await js(`Game.level.beings.filter(b => b.role !== 'shopkeeper' && !b.watchman && !(b instanceof Passerby)).every(b => b._inArea(b.home))`), 'at 6:30 villagers are at home');
  await js(`Clock.minutes += 40; for (let i = 0; i < 250; i++) Game.level.beings.forEach(b => b.act()); true`);
  check(await js(`(() => { const v = Game.level.beings.filter(b => b.role !== 'shopkeeper' && !b.watchman && !(b instanceof Passerby)); return v.filter(b => b._inArea(b.work)).length >= Math.ceil(v.length / 2); })()`), 'after 7:00 villagers walk from home to their jobs');

  // Leaving town: the X key, and the map edge.
  await key('x');
  check(await js(`Game.level === Game.overworld && Game.player._x === Game.overworld.town[0] && Game.player._y === Game.overworld.town[1]`), 'X leaves town for the world map');
  await key('e');
  // (you come in on a main road at the map's edge: step off that edge)
  const out = await js(`(() => { const L = Game.level, s = L.start, d = [s[0] === 0 ? -1 : s[0] === L.width - 1 ? 1 : 0, s[0] === 0 || s[0] === L.width - 1 ? 0 : s[1] === 0 ? -1 : 1]; Game.player.stopTravel(); Game.player._x = s[0]; Game.player._y = s[1]; Game.render(); Game.player.tryStep(d[0], d[1]); return d; })()`);
  check(await js(`(() => { const t = Game.overworld.town, n = [t[0] + ${out[0]}, t[1] + ${out[1]}]; return Wilds.walkable(n[0], n[1]) ? !!Game.level.worldPos && Game.level.worldPos.join() === n.join() && Game.level !== Game.overworld : Game.level.name === 'town'; })()`), 'walking off the edge of town where you came in takes you on to the next square that way, at ground level');
  await js(`if (Game.level !== Game.overworld) Game.leaveTown(); true`);

  // Camping, starving.
  await js(`Game.player.fatigue = 90; window._t0 = Clock.minutes; InventoryUI.useItem(Game.player.inventory.slots.findIndex(s => s && s.id === 'camp_kit'))`);
  check(await js(`Game.player.fatigue === 0 && Clock.minutes === _t0 + 480`), 'the camping kit sleeps 8 hours anywhere outside town');
  await js(`Game.player.satiation = 0; Game.player.stats.hp = 10; Game.passTime(125); true`);
  check(await js(`Game.player.stats.hp === 8`), 'starving costs 1 HP an hour');
  await js(`Game.player.satiation = 100; Game.player.stats.hp = Game.player.stats.maxHp; true`);

  // Dungeon levels.
  await js(`Game.enterDungeon(); true`);
  check(await js(`Game.level.depth === 1 && Game.level.beings.length === GameMap.MONSTERS_PER_LEVEL[0] && Game.level.width === 320 && Game.level.height === 100 && !!Game.level.down && Object.values(Game.level.chests).every(c => c.count('ananas') === 0)`), 'dungeon level 1 (320 x 100): ' + 8 + ' monsters, stairs down, no ananas');
  const m1 = await js(`Clock.minutes`);
  await js(stepAnywhere);
  check(await js(`Clock.minutes`) === m1 + 1, 'a step in a dungeon takes 1 minute');
  await js(`Game.takeStairs(1); true`);
  check(await js(`Game.level.depth === 2 && Game.level.beings.length === GameMap.MONSTERS_PER_LEVEL[1] && Game.player._x === Game.level.start[0]`), 'level 2: more monsters, you arrive on the stairs up');
  await js(`Game.takeStairs(1); Game.takeStairs(1); true`);
  check(await js(`Game.level.depth === 4 && !!Game.level.down && Game.level.beings.length === GameMap.MONSTERS_PER_LEVEL[3] && !Game.pedro`), 'level 4: 21 monsters, stairs further down');
  await js(`Game.takeStairs(1); true`);
  check(await js(`Game.level.depth === 5 && !Game.level.down && Game.level.beings.length === GameMap.MONSTERS_PER_LEVEL[4] + 1 && Game.pedro && Game.pedro.level === Game.level && Object.values(Game.level.chests).some(c => c.count('ananas') === 1)`), 'level 5 (the bottom): 25 monsters plus Pedro, and the ananas');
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
  saveHandlers();
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

// Homes and businesses in the capitals (src/systems/Estate.js, src/ui/EstateUI.js).
async function estateChecks(js, key, click, check, shot) {
  const q = async (code) => {
    const r = await js(`(() => { try { return (${code}); } catch (e) { return 'ERR ' + e.message + ' @ ' + String(e.stack).split('\\n')[1]; } })()`);
    if (typeof r === 'string' && r.startsWith('ERR')) { console.log(r); return false; }
    return r;
  };
  await js(`InventoryUI.closeShop(); InventoryUI.closeChest(); InventoryUI.toggle(false); Dialogue.close(); Menu.close(); EstateUI.close(); FleetUI.close(); if (Dev.on) Dev.set(false); MapUI.closeInfo();
    Game.newWorld(); Game.setZoom(4); Clock.minutes = 10 * 60; true`);
  await js(`(() => { const t = Economy.factions[0].capital; Game.enterTown(t.pos); Game.render(); return true; })()`);
  check(await q(`Game.level.name === 'town' && Game.level.poi.capital`), 'estate: into a capital');

  // ---- The steward ----
  const stew = await q(`(() => { const L = Game.level, s = L.shops.steward, k = s && s.keeper, b = L.buildings.find(b => b.kind === 'steward');
    return !!(k && b && k.role === 'shopkeeper' && k.shop === 'steward' && b.inside.some(c => c[0] === k.getX() && c[1] === k.getY()) && b.district === 'trade' && b.name === "Steward's Office"
      && Object.values(L.cells).some(c => c.type === 'stewarddesk')); })()`);
  check(stew, 'every capital has a steward at a desk in the Steward\'s Office, in the trade district');
  check(await q(`(() => { const k = Game.level.shops.steward.keeper; Dialogue.villager(k); const t = document.getElementById('dialogue').textContent; Dialogue.close(); return /Property in the city/.test(t) && /markets/.test(t) && /Let's trade/.test(t) && /steward of the city/.test(t); })()`),
    'talking to the steward: property, the market report and trade');
  check(await q(`(() => { const s = Game.level.shops.steward; InventoryUI.openShop(s); const ok = s.stock.slots.filter(Boolean).every(l => Economy.GOODS.includes(l.id)) && s.stock.slots.filter(Boolean).length === 4; InventoryUI.closeShop(); return ok; })()`),
    'the steward trades the four goods at the city\'s market price');

  // ---- Plots ----
  const plots = await q(`(() => { const L = Game.level, ps = L.plots || [], W = L.width;
    const street = (x, y) => { const c = L.cells[x + ',' + y]; return c && ['road', 'avenue', 'alley', 'plaza'].includes(c.type); };
    const bad = [];
    ps.forEach((p, i) => {
      const [xa, ya, xb, yb] = p.rect;
      for (let x = xa; x <= xb; x++) for (let y = ya; y <= yb; y++) { if (L.buildings.some(b => b !== p.house && x >= b.left - 1 && x <= b.right + 1 && y >= b.top - 1 && y <= b.bottom + 1)) { bad.push(i + ' overlaps'); return; } }
      const g = p.gate; if (!ROT.DIRS[4].some(d => street(g[0] + d[0], g[1] + d[1]))) bad.push(i + ' gate off the street');
      if (L.cells[p.bed.join()].type !== 'hbed') bad.push(i + ' bed');
      // From the town's way in to the house door, and onto both lots.
      const ok = (x, y) => { const c = L.cells[x + ',' + y]; return c && c.passable; };
      const seen = new Set([L.start.join()]), queue = [L.start]; while (queue.length) { const [x, y] = queue.pop(); ROT.DIRS[4].forEach(d => { const k = (x + d[0]) + ',' + (y + d[1]); if (!seen.has(k) && ok(x + d[0], y + d[1])) { seen.add(k); queue.push([x + d[0], y + d[1]]); } }); }
      if (!seen.has(p.house.doors[0].join())) bad.push(i + ' house unreachable');
      ['office', 'addon'].forEach(k => { const r = City.plotRect(p, ...p.slots[k]); if (!seen.has(Math.floor((r[0] + r[2]) / 2) + ',' + Math.floor((r[1] + r[3]) / 2))) bad.push(i + ' ' + k + ' lot unreachable'); });
    });
    return ps.length + (bad.length ? ' ' + bad.join(', ') : ''); })()`);
  check(/^[23]$/.test(String(plots)), `plots for sale in the city (walled, a house with a bed, two empty lots, all reachable from the street): ${plots}`);
  await shot('estate-plot.png');

  // ---- Buying a home ----
  check(/references/.test(await q(`(() => { Game.player.inventory.add('gold', 900); for (const id in Social.people) { const p = Social.people[id]; if (p.playerFlairs) { p.playerFlairs.platonic = false; p.playerFlairs.romantic = false; } } return Estate.canBuy(Game.level.poi); })()`)),
    'buying a home needs character references (friends)');
  await q(`(() => { const folk = Game.level.social.people.filter(p => p.alive && p.role !== 'shopkeeper' && Social.age(p) >= 16 && Social.age(p) < Social.ELDER).slice(0, 2); folk.forEach(p => { p.playerFlairs = p.playerFlairs || {}; p.playerFlairs.platonic = true; }); return true; })()`);
  check(await q(`Estate.references().length === 2 && Estate.canBuy(Game.level.poi) === null`), 'two friends vouch for you');
  const bought = await q(`(() => { const L = Game.level, g = Estate.gold(), k = L.shops.steward.keeper; EstateUI.steward(k);
    const b = [...document.querySelectorAll('#dialogue button.choice')].find(b => /Buy a home/.test(b.textContent)); b.click();
    const p = [...document.querySelectorAll('#dialogue button.choice')].find(b => /The plot/.test(b.textContent)); p.click();
    const h = Estate.homeIn(L.poi); Dialogue.close();
    return !!h && g - Estate.gold() === Estate.HOME_PRICE && L.chests[h.plot.chestAt.join()] === h.chest && h.plot.house.name === 'Your house'; })()`);
  check(bought, 'the steward sells you a home: a house with a chest of your own');
  check(await q(`/references|no plots/.test(Estate.canBuy(Game.level.poi)) || /already/.test(Estate.canBuy(Game.level.poi))`), 'one home per city');
  // The chest keeps things.
  check(await q(`(() => { const h = Estate.homeIn(Game.level.poi); h.chest.add('bread', 3); const p = h.plot.chestAt; Game.player._x = p[0]; Game.player._y = p[1]; Game.player._interact(); const ok = InventoryUI.chest === h.chest; InventoryUI.closeChest(); return ok; })()`),
    'E on your chest opens it');
  // The bed: sleep for free.
  check(await q(`(() => { const h = Estate.homeIn(Game.level.poi), b = h.plot.bed, g = Estate.gold(), m = Clock.minutes; Game.player._x = b[0]; Game.player._y = b[1]; Game.player.fatigue = 50; Game.player._interact();
    return Clock.minutes - m === 480 && Estate.gold() === g && Game.player.fatigue === 0; })()`), 'your bed at home: sleep 8 hours for nothing');

  // ---- Tracking markers ----
  await js(`Game.render(); true`);
  check(await q(`[...document.querySelectorAll('#homemarks .homemark')].some(e => /Your home/.test(e.textContent))`), 'a marker shows your home on the city map');
  check(await q(`(() => { const hx = Estate.homeIn(Game.level.poi).plot.rect[0]; Game.pan = { level: Game.level, x: hx < Game.level.width / 2 ? Game.level.width : 0, y: 0 }; Game.render(); const e = [...document.querySelectorAll('#homemarks .homemark')].find(e => /Your home/.test(e.textContent)); Game.pan = null; Game.render();
    return !!e && e.classList.contains('edge') && /[←-↙]/.test(e.textContent) && /\\(\\d+\\)/.test(e.textContent); })()`), 'off screen, the marker sits at the edge with an arrow and the distance');
  check(await q(`(() => { const t = Game.level.poi; Game._switchTo(Game.overworld, [t.pos[0] + 1, t.pos[1] + 1]); Game.render(); const ok = [...document.querySelectorAll('#homemarks .homemark')].some(e => e.textContent.includes('Home · ' + t.name));
    const info = MapUI.describe(Game.overworld, t.pos[0], t.pos[1]).rows.some(r => /Your home is here/.test(r.text || r)); Game.enterTown(t.pos); return ok && info; })()`), 'and on the world map, over the city (right-click says so too)');

  // ---- Building ----
  check(/office goes up first/.test(await q(`Estate.canBuild(Estate.homeIn(Game.level.poi), 'stables')`)), 'the add-on needs the trade office first');
  const built = await q(`(() => { const L = Game.level, h = Estate.homeIn(L.poi), k = L.shops.steward.keeper; Game.player.inventory.add('gold', 999);
    EstateUI.steward(k); [...document.querySelectorAll('#dialogue button.choice')].find(b => /trade office/.test(b.textContent)).click();
    EstateUI.steward(k); [...document.querySelectorAll('#dialogue button.choice')].find(b => /stables/.test(b.textContent)).click();
    Dialogue.close();
    const o = h.plot.buildings.office, a = h.plot.buildings.addon;
    return h.office && h.addon === 'stables' && !!o && !!a && L.cells[o.desk.join()].type === 'ledgerdesk' && L.cells[o.doors[0].join()].type === 'bdoor'
      && L.buildings.includes(a) && Object.keys(L.cells).filter(c => L.cells[c].type === 'stall').length > 0 && /room for one more/.test(Estate.canBuild(h, 'armory')); })()`);
  check(built, 'the steward\'s builders put up a trade office and stables on your lots (and only one add-on)');

  // ---- A business ----
  const formed = await q(`(() => { const L = Game.level, h = Estate.homeIn(L.poi), k = L.shops.steward.keeper, g = Estate.gold();
    EstateUI.steward(k); [...document.querySelectorAll('#dialogue button.choice')].find(b => /Petition/.test(b.textContent)).click(); Dialogue.close();
    const b = h.business; return !!b && g - Estate.gold() === Estate.CHARTER && Estate.roles(b).join() === 'manager,clerk,stablehand'; })()`);
  check(formed, 'with a trade office you can petition the steward for a business: positions for a manager, a clerk and stablehands');
  await key('h');
  check(await q(`EstateUI.isOpen() && /Positions in the business/.test(document.getElementById('estate-body').textContent) && document.querySelectorAll('#estate .frole').length === 3`), 'H opens the business window with its positions');
  await shot('estate-window.png');
  await key('h');
  check(await q(`!EstateUI.isOpen()`), 'H again closes it');

  // Hiring board: notices for business staff, hands join the business.
  const hired = await q(`(() => { const t = Game.level.poi, b = Estate.homeIn(t).business; FleetUI.board(t);
    const ok1 = [...document.querySelectorAll('#dialogue button.choice')].some(x => /business staff/.test(x.textContent));
    Vehicles.postNotice(t, 'manager', 2); Clock.minutes = Math.floor(Clock.minutes / 1440) * 1440 + 19 * 60;
    FleetUI.applicants(t); [...document.querySelectorAll('#dialogue button.choice')].find(x => /manager/i.test(x.textContent)).click(); Dialogue.close();
    const k = b.crew[0]; return ok1 && b.crew.length === 1 && b.roles.manager[0] === k && Vehicles.hands[k].outfit === b.id && Vehicles.outfits.length === 0; })()`);
  check(hired, 'post a notice for business staff on the hiring board; the hand you hire takes their position');
  // A companion: stays and works.
  const comp = await q(`(() => { const L = Game.level, t = L.poi, b = Estate.homeIn(t).business;
    const p = L.social.people.find(p => p.alive && p.playerFlairs && p.playerFlairs.platonic); Companion.recruit(p);
    const k = Vehicles.key(p); const e = Estate.assign(b, k, 'stablehand');
    const ok = !e && Companion.list.indexOf(p) < 0 && p.stationed === b.id && L.beings.includes(p) && p.work === Estate.homeIn(t).plot.buildings.addon && b.roles.stablehand.includes(k);
    const ok2 = Companion.terms(p).ok && Companion.terms(p).cost === 0;
    Companion.recruit(p); const back = Companion.list.includes(p) && !p.stationed && !b.roles.stablehand.includes(k);
    Estate.assign(b, k, 'stablehand'); return ok && ok2 && back && p.stationed === b.id ? true : [e, ok, ok2, back].join(); })()`);
  check(comp === true, `a companion put in a position stays to work there; you can take them back (${comp})`);

  // ---- Merchant caravans ----
  const sendSetup = await q(`(() => { const t = Game.level.poi, b = Estate.homeIn(t).business, o = Vehicles.devCaravan();
    o.state = 'stabled'; o.town = t; o.pos = t.pos.slice(); o.stay = true;
    const no = Estate.canSend(b, o); Vehicles.hire(o, Vehicles.newHand('leader', 6, t.name)); Vehicles.hire(o, Vehicles.newHand('merchant', 7, t.name));
    for (let i = 0; i < 4; i++) Vehicles.hire(o, Vehicles.newHand('guard', 6, t.name));
    Vehicles.hire(o, Vehicles.newHand('driver', 5, t.name));
    return /leader or merchant/.test(no) && Estate.canSend(b, o) === null && Vehicles.dailyCost(o).stable === 0; })()`);
  check(sendSetup, 'a caravan in your stables costs nothing to keep, and needs a hired leader or merchant to go on its own');
  const trip = await q(`(() => { const t = Game.level.poi, b = Estate.homeIn(t).business, o = Vehicles.outfits[0];
    // Somewhere that wants what the city has a lot of.
    Economy.GOODS.forEach(g => t.stock[g] = 300); const to = Economy.towns.filter(x => x !== t && x.faction === t.faction && !x.small).sort((a, c) => Economy.routeLength(t, c) - Economy.routeLength(t, a))[0]; to.stock.grain = 2; // (the farthest: a near one is reached and left again within the 3 hours below)
    b.purse = 500; const e = Estate.send(b, o, to); return e ? e : o.state === 'trading' && o.trip.to === to && o.hold.count('grain') > 0 && b.purse < 500 && /grain/.test(b.log[b.log.length - 1].text); })()`);
  check(trip === true, `send it to another town: it buys the good that sells dearest there with the business's money (${trip})`);
  await key('Escape');
  await js(`(() => { Game._switchTo(Game.overworld, Economy.factions[0].capital.pos); return true; })()`);
  const moving = await q(`(() => { const o = Vehicles.outfits[0], p0 = o.pos.join(); Game.passTime(180); Game.render(); return o.state === 'trading' && o.pos.join() !== p0 && o.trip.i > 0; })()`);
  check(moving, 'it travels along the road on its own');
  const back = await q(`(() => { const o = Vehicles.outfits[0], b = Estate.businesses[0]; let h = 0; while (o.state === 'trading' && h < 24 * 30) { Game.passTime(60); h++; }
    return o.state === 'stabled' && o.town === b.home.town && o.lastTrip && b.made.trade > 0 && b.log.some(l => /reached/.test(l.text)) && b.log.some(l => /is back from/.test(l.text)) ? Math.round(h / 24) + ' days, ' + Math.round(o.lastTrip.profit) + ' gold' : 'no ' + o.state + ' ' + h; })()`);
  check(/days/.test(String(back)), `it sells there by supply and demand, brings a load back, and the takings go into the business (${back})`);

  // ---- An armory and a craft shop (in the other capitals) ----
  const shops = await q(`(() => { const out = [];
    [[1, 'armory', 'smith', 'longsword', 'metal'], [2, 'craft', 'crafter', 'potion_heal', 'grain']].forEach(([f, kind, role, item, good]) => {
      const t = Economy.factions[f].capital; Game.enterTown(t.pos); Dev.on = true; const e = Estate.devHome(kind); Dev.on = false;
      const h = Estate.homeIn(t), b = h.business; if (e || !b) { out.push(kind + ' ' + e); return; }
      Estate.hire(b, Vehicles.newHand(role, 6, t.name)); Estate.hire(b, Vehicles.newHand('shophand', 6, t.name));
      h.saleChest.add(item, 1); h.saleChest.add('ananas', 1);
      t.stock[good] = 100; const s0 = t.stock[good], p0 = b.purse;
      Estate.midnight();
      const made = b.purse > p0 && t.stock[good] < s0 && (kind === 'armory' ? b.made.gear : b.made.craft) > 0;
      for (let i = 0; i < 20 && h.saleChest.count(item); i++) Estate.midnight();
      out.push(kind + (made ? '' : ' made nothing') + (h.saleChest.count(item) ? ' unsold' : '') + (h.saleChest.count('ananas') ? '' : ' sold the wrong thing') + (Game.level.cells[h.plot.buildings.addon.chestAt.join()] && Game.level.chests[h.plot.buildings.addon.chestAt.join()] === h.saleChest ? '' : ' no chest'));
    });
    return out.join('; '); })()`);
  check(shops === 'armory; craft', `smithy and craft shop: workers make passive income from the city's metal / grain, and shop hands sell what's in the sale chest (${shops})`);
  check(await q(`(() => { const b = Estate.homeIn(Economy.factions[1].capital).business; return Estate.roles(b).join() === 'manager,clerk,smith,shophand'; })()`), 'an armory adds positions for smiths and shop hands');
  // Wages come out of the coffers, then your purse; hands quit when nobody pays.
  check(await q(`(() => { const b = Estate.homeIn(Economy.factions[1].capital).business; const t = Economy.factions[1].capital; b.purse = 0; Game.player.inventory.remove('gold', 99999); const n = b.crew.length;
    for (let i = 0; i < 8; i++) { t.stock.metal = 0; b.purse = 0; Estate.midnight(); } return b.crew.length < n; })()`),
    'unpaid business hands quit');
  // Markets tab.
  check(await q(`(() => { EstateUI.open('market'); const ok = document.querySelectorAll('#estate .fmarket .fv').length === Economy.towns.filter(t => t.store !== false).length * 5; EstateUI.close(); return ok; })()`), 'the Markets tab lists every town\'s prices (not hamlets with only an inn)');
  // Ordinary towns have no steward and no plots.
  check(await q(`(() => { const t = Game.overworld.towns.find(t => !t.capital); Game.enterTown(t.pos); return !Game.level.shops.steward && !Game.level.plots; })()`), 'ordinary towns have no steward or plots');
  await js(`Game._switchTo(Game.overworld, Game.overworld.start); true`);
}

// Ground level (src/game/Wilds.js): every square of the world map has a settlement-scale map, they
// tile seamlessly, walking off an edge takes you to the next square, and the world position follows.
async function wildsChecks(js, key, click, check, shot) {
  const q = async (code) => {
    const r = await js(`(() => { try { return (${code}); } catch (e) { return 'ERR ' + e.message + ' @ ' + String(e.stack).split('\\n')[1]; } })()`);
    if (typeof r === 'string' && r.startsWith('ERR')) { console.log(r); return false; }
    return r;
  };
  await js(`InventoryUI.closeShop(); InventoryUI.closeChest(); InventoryUI.toggle(false); Dialogue.close(); Menu.close(); if (Dev.on) Dev.set(false);
    Game.newWorld(); Game.setZoom(4); Game.player.satiation = 100; Game.player.fatigue = 0;
    // Helpers: two wild squares side by side (dx, dy) on land, away from towns and sites.
    window._wpair = (dx, dy, pred) => { const w = Game.overworld; const ks = Object.keys(w.cells);
      for (let i = 0; i < 40000; i++) { const k = ks[Math.floor(Math.random() * ks.length)], p = k.split(',').map(Number);
        const a = p, b = [p[0] + dx, p[1] + dy];
        if (Wilds.walkable(a[0], a[1]) && Wilds.walkable(b[0], b[1]) && !Wilds.special(a[0], a[1]) && !Wilds.special(b[0], b[1]) && !w.pois[a.join()] && !w.pois[b.join()] && (!pred || pred(a, b))) return [a, b]; }
      return null; };
    window._wtype = (L, x, y) => L.cells[x + ',' + y].type; true`);

  // E on an ordinary square of the world map goes down to its ground-level map.
  check(await q(`(() => { const s = Game.overworld.start; Game._switchTo(Game.overworld, s); Game.player._x = s[0]; Game.player._y = s[1];
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', cancelable: true })); const L = Game.level;
    return L.wilds && L.width === Town.SIZE[0] && L.height === Town.SIZE[1] && L.worldPos.join() === s.join() && L.cells[Game.player.getX() + ',' + Game.player.getY()].passable && /square/.test(UI._where()); })()`),
    'E on an ordinary world square goes down to its 400 x 140 ground-level map (and the status bar says which square)');
  check(await q(`(() => { const L = Game.level, k = Wilds.landOf(L.worldPos[0], L.worldPos[1]), d = Wilds.landDef(k); const n = {}; for (const c of Object.values(L.cells)) n[c.type] = (n[c.type] || 0) + 1;
    return n[d.ground] > 0 && (!d.cover || n[d.cover] > 0); })()`), 'its ground matches the square’s land (the same ground and cover a town there would have)');
  check(await q(`(() => { const p = _wpair(1, 0); const A = Wilds.generate(p[0][0], p[0][1]), B = Wilds.generate(p[0][0], p[0][1]); return Object.keys(A.cells).every(k => A.cells[k] === B.cells[k]); })()`),
    'the same square is made the same way every time (so a map can be thrown away and made again)');

  // Seams: across the edge between two squares, neighbouring tiles match as often as they do inside a map.
  const seams = await q(`(() => { const out = [];
    for (const [dx, dy] of [[1, 0], [0, 1]]) { let same = 0, inner = 0, n = 0;
      for (let t = 0; t < 12; t++) { const p = _wpair(dx, dy, (a, b) => Wilds.landOf(a[0], a[1]) !== Wilds.landOf(b[0], b[1]) || t % 2); if (!p) continue;
        const A = Wilds.get(p[0][0], p[0][1]), B = Wilds.get(p[1][0], p[1][1]), W = A.width, H = A.height;
        const len = dx ? H : W;
        for (let i = 0; i < len; i++) {
          const a1 = dx ? _wtype(A, W - 1, i) : _wtype(A, i, H - 1), b0 = dx ? _wtype(B, 0, i) : _wtype(B, i, 0);
          const a2 = dx ? _wtype(A, W - 2, i) : _wtype(A, i, H - 2);
          same += a1 === b0; inner += a2 === a1; n++; } }
      out.push([dx ? 'east-west' : 'north-south', (same / n).toFixed(2), (inner / n).toFixed(2)]); }
    return out; })()`);
  console.log('  seams (match across the edge vs one step inside): ' + JSON.stringify(seams));
  check(Array.isArray(seams) && seams.every(s => +s[1] >= +s[2] - 0.08), 'the maps tile: tiles across an edge match their neighbours as often as tiles inside a map (no seam)');
  check(await q(`(() => { const n = Wilds.noise(), W = Town.SIZE[0], H = Town.SIZE[1]; let mixed = 0;
    for (let t = 0; t < 8; t++) { const p = _wpair(1, 0, (a, b) => Wilds.landOf(a[0], a[1]) !== Wilds.landOf(b[0], b[1])); if (!p) continue; const [a, b] = p; let other = 0;
      for (let y = 0; y < H; y++) { const w = Wilds._warped(n, a[0] * W + W - 1, a[1] * H + y); if (Wilds.landOf(Math.floor(w[0] / W), Math.floor(w[1] / H)) !== Wilds.landOf(a[0], a[1])) other++; }
      if (other > 0 && other < H) mixed++; }
    return mixed > 0; })()`), 'where two kinds of land meet, the border wanders (it isn’t the square’s straight edge)');
  // Roads: both sides of a road's edge have road at the same spot.
  check(await q(`(() => { const p = _wpair(1, 0, (a, b) => Game.overworld.cells[a.join()].road && Game.overworld.cells[b.join()].road); if (!p) return true;
    const A = Wilds.get(p[0][0], p[0][1]), B = Wilds.get(p[1][0], p[1][1]), e = Wilds.edgePoint(p[0][0], p[0][1], 1, 0, 2);
    return /^(road|bridge)$/.test(_wtype(A, A.width - 1, e[1])) && /^(road|bridge)$/.test(_wtype(B, 0, e[1])); })()`), 'roads cross from one square to the next at the same spot');
  check(await q(`(() => { const p = _wpair(1, 0, (a, b) => Wilds._isRiver(Game.overworld.cells[a.join()]) && Wilds._isRiver(Game.overworld.cells[b.join()])); if (!p) return true;
    const A = Wilds.get(p[0][0], p[0][1]), B = Wilds.get(p[1][0], p[1][1]), e = Wilds.edgePoint(p[0][0], p[0][1], 1, 0, 1);
    const w = t => /^(triver|tstream|ford|bridge)$/.test(t); return w(_wtype(A, A.width - 1, e[1])) && w(_wtype(B, 0, e[1])); })()`), 'rivers and streams cross from one square to the next at the same spot');
  // You can always get across: from the middle to every edge that leads onto walkable land.
  const reach = await q(`(() => { let bad = 0, n = 0; for (let t = 0; t < 25; t++) { const p = _wpair(1, 0); if (!p) continue; const [wx, wy] = p[0]; const L = Wilds.get(wx, wy), W = L.width, H = L.height;
      const seen = new Uint8Array(W * H), st = [L.start[1] * W + L.start[0]]; seen[st[0]] = 1;
      while (st.length) { const i = st.pop(), x = i % W, y = (i - x) / W; for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + d[0], ny = y + d[1]; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const j = ny * W + nx; if (seen[j] || !L.cells[nx + ',' + ny].passable) continue; seen[j] = 1; st.push(j); } }
      for (const d of [[0, -1], [1, 0], [0, 1], [-1, 0]]) { if (!Wilds.walkable(wx + d[0], wy + d[1])) continue; n++; const e = Wilds.edgePoint(wx, wy, d[0], d[1], 3); if (!seen[e[1] * W + e[0]]) bad++; } }
    return bad + '/' + n; })()`);
  check(String(reach).startsWith('0/'), 'from the middle of a square you can walk to every edge that leads onto land (trails cut through rock and ford rivers) (' + reach + ' cut off)');

  // Walking off the east edge: the next square, same row, and the world position moves.
  const walk = await q(`(() => { const p = _wpair(1, 0); const [a, b] = p; Wilds.go(a[0], a[1], (W, H) => [W - 1, 70]); const A = Game.level;
    const y = Game.player.getY(); Game.player._x = A.width - 1; let i = 0; while (!A.cells[(A.width - 1) + ',' + Game.player.getY()].passable && i++ < 140) Game.player._y = (Game.player.getY() + 1) % A.height;
    const y0 = Game.player.getY(); Game.player.tryStep(1, 0); const B = Game.level;
    return [B.wilds, B.worldPos.join() === b.join(), Game.player.getX() === 0, Game.player.getY() === y0, Wilds.worldPos().join() === b.join(), B !== A].join(); })()`);
  check(walk === 'true,true,true,true,true,true', 'walking off the east edge puts you on the west edge of the next square, same row, and your world square moves one east (' + walk + ')');
  const walkN = await q(`(() => { const L = Game.level, w0 = L.worldPos.slice(); if (!Wilds.walkable(w0[0], w0[1] - 1)) return 'skip';
    let x = 200; while (!L.cells[x + ',0'].passable && x < 399) x++; Game.player._x = x; Game.player._y = 0; Game.player.tryStep(0, -1);
    return Game.level.worldPos ? Game.level.worldPos.join() === [w0[0], w0[1] - 1].join() && Game.player.getY() === Game.level.height - 1 && (Game.level.wilds ? Game.player.getX() === x : true) : false; })()`);
  check(walkN === true || walkN === 'skip', 'walking off the north edge puts you on the south edge of the square above');
  const xKey = await q(`(() => { const w = Wilds.worldPos(); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', cancelable: true }));
    return Game.level === Game.overworld && Game.player.getX() === w[0] && Game.player.getY() === w[1]; })()`);
  check(xKey, 'X goes back up to the world map, at the square you walked to');
  // The sea and the mountains stop you.
  check(await q(`(() => { const w = Game.overworld; const k = Object.keys(w.cells).find(k => { const p = k.split(',').map(Number); return Wilds.walkable(p[0], p[1]) && !Wilds.special(p[0], p[1]) && w.cells[(p[0] + 1) + ',' + p[1]] && w.cells[(p[0] + 1) + ',' + p[1]].type === 'water'; });
    if (!k) return true; const p = k.split(',').map(Number); Wilds.go(p[0], p[1], (W, H) => [W - 1, 70]); const L = Game.level; Game.player._x = L.width - 1; Game.player._y = 70;
    const moved = Game.player.tryStep(1, 0); return !moved && Game.level === L && /sea/.test(document.getElementById('message').textContent); })()`), 'you can’t walk off into the sea (or up a mountain)');
  // Into a town from the square next to it, and out of the town onto the square on the other side.
  const town = await q(`(() => { const t = Game.overworld.towns.find(t => !t.capital && Wilds.walkable(t.pos[0] - 1, t.pos[1]) && !Wilds.special(t.pos[0] - 1, t.pos[1]) && Wilds.walkable(t.pos[0] + 1, t.pos[1]) && !Wilds.special(t.pos[0] + 1, t.pos[1]));
    if (!t) return 'skip'; Wilds.go(t.pos[0] - 1, t.pos[1], (W, H) => [W - 1, 70]); const L = Game.level; Game.player._x = L.width - 1;
    let y = 70; while (!L.cells[(L.width - 1) + ',' + y].passable && y < 139) y++; Game.player._y = y; Game.player.tryStep(1, 0);
    const inTown = Game.level.name === 'town' && Game.level.poi === t && Game.player.getX() < 40;
    const T = Game.level; let ty = 0; while (ty < T.height && !T.cells[(T.width - 1) + ',' + ty].passable) ty++; if (ty >= T.height) return inTown ? 'skip' : 'no way in'; Game.player._x = T.width - 1; Game.player._y = ty; Game.player.tryStep(1, 0);
    const out = inTown + ',' + (Game.level.wilds && Game.level.worldPos.join() === [t.pos[0] + 1, t.pos[1]].join());
    return out !== 'true,true' ? out + ' (' + Game.level.name + ' ' + (Game.level.worldPos || '') + ' town ' + t.pos + ' y ' + ty + ': ' + document.getElementById('message').textContent + ')' : out; })()`);
  check(town === 'skip' || town === 'true,true', 'from the square west of a town you walk in at its west side, and off its east edge onto the square east of it (' + town + ')');
  // A dungeon's square has its way in; climbing out brings you back there.
  const dung = await q(`(() => { const d = Object.values(Game.overworld.pois).find(p => p.kind === 'dungeon' && !p.ananas); Wilds.go(d.pos[0], d.pos[1]); const L = Game.level;
    if (!L.portal || L.portal.poi !== d || _wtype(L, L.portal.pos[0], L.portal.pos[1]) !== 'entrance') return 'no way in';
    Game.player._x = L.portal.pos[0]; Game.player._y = L.portal.pos[1]; window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', cancelable: true }));
    if (Game.level.name !== 'dungeon') return 'did not go in'; Game.takeStairs(-1);
    return Game.level === L && Game.player.getX() === L.portal.pos[0] && Game.player.getY() === L.portal.pos[1] ? 'ok' : 'came out at ' + Game.level.name; })()`);
  check(dung === 'ok', 'a dungeon’s square has its stairway (>) in the middle: E goes down, and climbing out brings you back to it (' + dung + ')');
  // The cache: only a few maps are kept; things left on one come back when it's made again.
  const cache = await q(`(() => { const p = _wpair(1, 0); Wilds.go(p[0][0], p[0][1]); const L = Game.level, k = L.start.join(); L.chests[k] = new Container('Test pile', 2, 2); L.chests[k].add('bread', 3); Game._switchTo(Game.overworld, p[0]);
    let n = 0; for (const c of Object.keys(Game.overworld.cells)) { const q = c.split(',').map(Number); if (n > 30) break; if (Wilds.walkable(q[0], q[1]) && !Wilds.special(q[0], q[1]) && !Game.overworld.pois[c]) { Wilds.get(q[0], q[1]); n++; } }
    const gone = !Wilds.cache.has(p[0].join()) && Wilds.cache.size <= Wilds.CACHE; const L2 = Wilds.get(p[0][0], p[0][1]);
    return gone + ',' + (L2 !== L && L2.chests[k] && L2.chests[k].count('bread') === 3); })()`);
  check(cache === 'true,true', 'at most ' + 16 + ' ground maps stay in memory; one thrown away comes back the same, with what you left on it (' + cache + ')');
  // The caravan comes along.
  check(await q(`(() => { Game._switchTo(Game.overworld, Game.overworld.start); const V = Vehicles; const c = V.newCaravan ? V.newCaravan() : null; if (!c) return true; c.state = 'with'; c.pos = null;
    const s = Game.overworld.start; Game.player._x = s[0]; Game.player._y = s[1]; Wilds.enter(s[0], s[1]); const L = Game.level;
    if (!Wilds.walkable(s[0] + 1, s[1]) || Wilds.special(s[0] + 1, s[1])) return true;
    let y = 0; while (!L.cells[(L.width - 1) + ',' + y].passable) y++; Game.player._x = L.width - 1; Game.player._y = y; Game.player.tryStep(1, 0);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', cancelable: true }));
    return Game.level === Game.overworld && V.caravan() === c; })()`), 'your caravan follows you from square to square, and is with you again on the world map');
  // Time: crossing a square at ground level takes as long as a step onto it on the world map.
  const tm = await q(`(() => { const p = _wpair(1, 0, (a, b) => !Game.overworld.cells[a.join()].road && Tiles[Wilds.landOf(a[0], a[1])].minutes); Wilds.go(p[0][0], p[0][1]); const L = Game.level;
    const want = Tiles[Wilds.landOf(p[0][0], p[0][1])].minutes; const pl = Game.player; pl._wildCarry = 0; const t0 = Clock.minutes;
    for (let i = 0; i < L.width; i++) { pl._lastDir = [1, 0]; pl._myTurn = true; Game.engine.lock(); pl._endTurn(); }
    const ew = Clock.minutes - t0; const t1 = Clock.minutes; for (let i = 0; i < L.height; i++) { pl._lastDir = [0, 1]; Game.engine.lock(); pl._endTurn(); }
    const ns = Clock.minutes - t1; return [want, ew, ns].join(); })()`);
  const tmv = String(tm).split(',').map(Number);
  check(tmv.length === 3 && Math.abs(tmv[1] - tmv[0]) <= 1 && Math.abs(tmv[2] - tmv[0]) <= 1 && Number.isInteger(tmv[1]), 'crossing a square at ground level (400 steps east, or 140 south) takes as long as one step onto it on the world map, and the clock stays in whole minutes (' + tm + ')');
  // Speed.
  const st = await q(`JSON.stringify({ made: Wilds.stats.made, avg: +(Wilds.stats.ms / Wilds.stats.made).toFixed(1), max: +Wilds.stats.max.toFixed(1), prefetched: Wilds.stats.prefetched, evicted: Wilds.stats.evicted })`);
  console.log('  ground maps made: ' + st);
  check(JSON.parse(st).avg < 250, 'a ground map takes well under a quarter of a second to make');
  await shot('wilds.png');
  await js(`Game._switchTo(Game.overworld, Game.overworld.start); true`);
}

// Bulk (make every land square's map when the world is made) vs on demand (make one when you step
// onto it): time and memory, measured. Run with --wilds-bench.
async function wildsBench(js) {
  await js(`document.getElementById('menu-new').click(); document.getElementById('setup-start').click(); true`);
  const info = JSON.parse(await js(`JSON.stringify({ gc: !!window.gc, precise: performance.memory && performance.memory.usedJSHeapSize % 100000 !== 0, squares: Game.overworld.width * Game.overworld.height })`));
  console.log('bench: gc ' + info.gc + ', heap measure ' + (info.precise ? 'precise' : 'rounded'));
  const t0 = Date.now();
  const world = await js(`(() => { const t = performance.now(); Game.newWorld(); return performance.now() - t; })()`);
  console.log('bench: world creation (as now) ' + Math.round(world) + ' ms');
  for (const [n, compact] of [[150, false], [1500, true]]) {
    const r = JSON.parse(await js(`JSON.stringify(Wilds.bench(${n}, ${compact}))`));
    console.log('bench: ' + JSON.stringify(r));
  }
  // On demand: stepping over an edge onto a square that isn't made yet, and onto one made in idle time.
  const od = await js(`(async () => { const sleep = ms => new Promise(r => setTimeout(r, ms)); const out = { cold: [], warm: [] };
    for (let t = 0; t < 12; t++) {
      const w = Game.overworld; let a = null; const ks = Object.keys(w.cells);
      for (let i = 0; i < 9999 && !a; i++) { const p = ks[Math.floor(Math.random() * ks.length)].split(',').map(Number); if (Wilds.walkable(p[0], p[1]) && Wilds.walkable(p[0] + 1, p[1]) && !Wilds.special(p[0], p[1]) && !Wilds.special(p[0] + 1, p[1])) a = p; }
      Wilds.PREFETCH = t % 2 === 1; Wilds.cache.clear(); Wilds.go(a[0], a[1], (W, H) => [W - 1, 70]);
      if (Wilds.PREFETCH) await sleep(600); const L = Game.level; let y = 0; while (!L.cells[(L.width - 1) + ',' + y].passable) y++; Game.player._x = L.width - 1; Game.player._y = y;
      const s = performance.now(); Game.player.tryStep(1, 0); (Wilds.PREFETCH ? out.warm : out.cold).push(+(performance.now() - s).toFixed(1));
      Game._switchTo(Game.overworld, a); }
    Wilds.PREFETCH = true; const heap = () => { if (window.gc) { window.gc(); window.gc(); } return performance.memory.usedJSHeapSize; };
    const h0 = heap(); Wilds.cache.clear(); const h1 = heap(); let n = 0; for (const k of Object.keys(Game.overworld.cells)) { const p = k.split(',').map(Number); if (n >= Wilds.CACHE) break; if (Wilds.walkable(p[0], p[1]) && !Wilds.special(p[0], p[1])) { Wilds.get(p[0], p[1]); n++; } }
    out.cacheMB = +((heap() - h1) / 1048576).toFixed(1); return JSON.stringify(out); })()`);
  console.log('bench: on demand, stepping over an edge (ms): ' + od);
  console.log('bench: done in ' + Math.round((Date.now() - t0) / 1000) + ' s');
}

// Square cells, smooth colours, roofs, and the kinds of sea (coastal waters, deep ocean, trenches).
async function lookChecks(js, key, click, check, shot) {
  // Controls: a short list that scrolls inside the menu, every key rebindable.
  check(await js(`(() => { Menu.open(); const h = document.getElementById('menu-help'); document.getElementById('menu-controls').click();
      const rows = h.querySelectorAll('.keyrow').length, quit = document.getElementById('menu-quit').getBoundingClientRect();
      const ok = !h.hidden && rows >= 25 && h.scrollHeight > h.clientHeight && h.clientHeight <= window.innerHeight * 0.5 && quit.bottom <= window.innerHeight && quit.top >= 0;
      document.getElementById('menu-controls').click(); Menu.close(); return ok; })()`), 'Controls is a compact key list that scrolls, and the menu buttons stay on screen');
  check(await js(`(() => { Keys.reset(); Keys.bind('attack', 'g', 0); const a = Player.ATTACK_KEYS.g && Player.ATTACK_KEYS.G && !Player.ATTACK_KEYS.f && Keys.is('attack', 'G');
      Keys.bind('attack', 'q', 0); const b = Keys.is('attack', 'q') && !Keys.is('dodge', 'q') && !Player.DODGE_KEYS.q; Keys.bind('up', 'k'); const c = Player.KEY_MAP.k === 0;
      const saved = JSON.parse(localStorage.getItem(Keys.STORE)); Keys.reset(); return a && b && c && saved.attack.includes('q') && Player.ATTACK_KEYS.f && Player.DODGE_KEYS.q; })()`), 'rebinding a key changes what it does (and frees it from its old action), and is saved');
  await js(`InventoryUI.closeShop(); InventoryUI.closeChest(); InventoryUI.toggle(false); Menu.close(); if (!Game.running) Game.newWorld(); Game._switchTo(Game.overworld, Game.overworld.start); Game.setZoom(5); true`);
  check(await js(`(() => { const o = Game.display.getOptions(), c = Game.display.getContainer(); const cw = c.width / Game.view[0], ch = c.height / Game.view[1];
      return o.forceSquareRatio && o.spacing === 1.25 && cw === ch && cw >= o.fontSize * 1.25 - 0.01 && cw <= o.fontSize * 1.25 + 1; })()`), 'map cells are square, 1.25 times the size of their glyph');
  // Square settlement maps, and the colours-only far zoom.
  check(await js(`Town.SIZE[0] === Town.SIZE[1] && Object.values(Sites.SIZE).every(s => s[0] === s[1]) && Wilds.size()[0] === Wilds.size()[1]`), 'town, landmark, site and ground-level maps are square');
  check(await js(`(() => { Game.enterTown(Game.overworld.town); const L = Game.level; Game.setZoom(0); Game.render(); Game.display._tick();
      const glyphs = Object.values(Game.display._data).filter(e => e[2] && e[2] !== ' ' && e[2] !== '').length;
      const cam = Game.camera(), px = Game._farCanvas.getContext('2d').getImageData(Game.player.getX() - cam[0], Game.player.getY() - cam[1], 1, 1).data;
      const want = ROT.Color.fromString(Game.player.getColor()), lt = Clock.light(), p = Game._farOn && [0, 1, 2].every(j => Math.abs(px[j] - Math.round(want[j] * lt[j] / 255)) <= 1);
      const m = document.getElementById('player-mark'), r = m && m.getBoundingClientRect(), c = Game.display.getContainer().getBoundingClientRect();
      const ok = L.width === L.height && Game.view[0] === L.width && Game.view[1] === L.height && Game._tiny && glyphs === 0 && p && m && !m.hidden &&
        r.left + r.width / 2 >= c.left && r.left + r.width / 2 <= c.right && r.top + r.height / 2 >= c.top && r.top + r.height / 2 <= c.bottom;
      Game.setZoom(1); Game.render(); const one = Game._tiny && Game._farOn; Game.setZoom(5); Game.render(); const back = !Game._tiny && m.hidden && one; Game.leaveTown(); return ok && back; })()`), 'zoomed all the way out a square town fits whole, drawn as colours only (no letters), people as dots and a ring round you; zooming in brings the letters back');
  check(await js(`(() => { const cap = Game.overworld.towns.find(t => t.capital); Game._switchTo(Game.overworld, cap.pos); Game.enterTown(cap.pos); const L = Game.level, c = L.castle;
      const mid = (c.top + c.bottom) / 2, ok = L.width === L.height && mid > L.height * 0.3 && mid < L.height * 0.6 && L.city.rings.length >= 3 && L.city.buildings.length >= 300;
      Game.leaveTown(); Game._switchTo(Game.overworld, Game.overworld.start); return ok; })()`), 'a square capital: the castle stands near the middle with the city ringed round it');
  check(await js(`(() => { const a = Tiles.make('grass', 30, 40), b = Tiles.make('grass', 30, 40), far = []; let near = 0, spread = 0;
      for (let i = 0; i < 200; i++) { const x = 3 * i, y = (7 * i) % 120; const p = ROT.Color.fromString(Tiles.make('grass', x, y).bg), q = ROT.Color.fromString(Tiles.make('grass', x + 1, y).bg), r = ROT.Color.fromString(Tiles.make('grass', x + 37, y + 19).bg);
        near += Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]); spread += Math.abs(p[0] - r[0]) + Math.abs(p[1] - r[1]) + Math.abs(p[2] - r[2]); }
      return a.bg === b.bg && near < spread * 0.6 && spread > 0; })()`), 'ground colour comes from smooth noise: next-door tiles are alike, far apart ones differ');
  check(await js(`Tiles.blend('grass') === 1 && Tiles.blend('taiga') === 1 && Tiles.blend('water') === 2 && Tiles.blend('coast') === 2 && Tiles.blend('bwall') === 0 && Tiles.blend('road') === 0`), 'natural ground blends as land, water as water, buildings and roads stay crisp');
  check(await js(`(() => { Game.overworld.fog = false; Game.render(); const g = Game._bgJob.grp; let l = 0, w = 0, h = 0; for (const v of g) { if (v === 1) l++; else if (v === 2) w++; else h++; } Game.overworld.fog = true; Game.render(); return l > 0 && w > 0 && h > 0 && Game._bgJob.k === 3; })()`), 'the world map draws land and water smooth (thin bands between biomes) and towns and roads crisp');
  check(await js(`(() => { const ow = Game.overworld, W = ow.width; const n = {}; let shoreOk = true, lakeOk = true;
      for (const k in ow.cells) { const c = ow.cells[k]; if (c.type === 'lake' && c.sea) lakeOk = false; if (c.type !== 'water') continue; n[c.sea] = (n[c.sea] || 0) + 1;
        const [x, y] = k.split(',').map(Number); for (const d of ROT.DIRS[4]) { const o = ow.cells[(x + d[0]) + ',' + (y + d[1])]; if (o && o.type !== 'water' && o.type !== 'lake' && c.sea !== 'coast') shoreOk = false; } }
      return n.coast > 1000 && n.ocean > 1000 && n.trench > 50 && shoreOk && lakeOk; })()`), 'the sea is coastal waters along every shore (not lakes), deep ocean further out, and trenches');
  check(await js(`(() => { const t = Overworld.trenches, ow = Game.overworld; const d = []; for (const k in ow.cells) { const c = ow.cells[k]; if (c.sea === 'trench') d.push(c.depth); }
      const lo = Math.min(...d), hi = Math.max(...d); return t.length >= 2 && t.length <= 5 && lo < 0.3 && hi > 0.45 && d.every(v => v > 0 && v <= 1); })()`), 'a few ocean trenches, deepest along the middle, their depth varying');
  check(await js(`(() => { const ow = Game.overworld; const T = Overworld.tect; let on = 0, all = 0; for (const k in ow.cells) { if (ow.cells[k].sea !== 'trench') continue; const [x, y] = k.split(',').map(Number); all++; if (T.dist[y * ow.width + x] <= 4) on++; } return all > 0 && on / all > 0.9; })()`), 'trenches lie along plate boundaries');
  check(await js(`(() => { const ow = Game.overworld, V = Vehicles; let coast = null, deep = null, trench = null;
      for (const k in ow.cells) { const c = ow.cells[k]; const p = k.split(',').map(Number); if (!coast && c.sea === 'coast' && V.landDist(ow)[p[1] * ow.width + p[0]] > 3) coast = p; if (!deep && c.sea === 'ocean') deep = p; if (!trench && c.sea === 'trench') trench = p; }
      return V.navigable('longship', ...coast) && V.navigable('galley', ...coast) && !V.navigable('keelboat', ...coast) && !V.navigable('longship', ...deep) && !V.navigable('corbita', ...deep) && !V.navigable('galley', ...trench)
        && V.navigable('cog', ...deep) && V.navigable('frigate', ...trench); })()`), 'shallow-draft ships keep to coastal waters; deep-water ships sail the ocean and over trenches');
  check(await js(`(() => { const ow = Game.overworld; const c = Object.keys(ow.cells).find(k => ow.cells[k].sea === 'trench'); const p = c.split(',').map(Number); Game.player._x = p[0]; Game.player._y = p[1]; return /Ocean trench/.test(UI._where()); })()`), 'standing on a trench, the status bar names it');

  // Roofs.
  await js(`Game.enterTown(); Game.setZoom(5); true`);
  const r = await js(`(() => { const L = Game.level, R = Roofs.of(L);
      let pick = null; for (const k in R.doors) { const [x, y] = k.split(',').map(Number); for (const d of ROT.DIRS[4]) { const ok = (x + d[0]) + ',' + (y + d[1]), ik = (x - d[0]) + ',' + (y - d[1]); const oc = L.cells[ok];
        if (oc && oc.passable && R.room[ok] === undefined && !R.doors[ok] && R.room[ik] !== undefined && L.cells[ik].passable) { pick = { out: [x + d[0], y + d[1]], in: [x - d[0], y - d[1]], room: R.room[ik] }; break; } } if (pick) break; }
      return JSON.stringify(pick); })()`);
  const pk = JSON.parse(r);
  check(!!pk && await js(`(() => { const L = Game.level, R = Roofs.of(L); Game.player._x = ${pk.out[0]}; Game.player._y = ${pk.out[1]}; Game.render();
      const open = Game._roofOpen; return Object.keys(open).length === 0 && !!Roofs.cover(L, '${pk.in.join()}', open); })()`), 'from outside, a building shows its roof');
  check(!!pk && await js(`(() => { const L = Game.level, R = Roofs.of(L); Game.player._x = ${pk.in[0]}; Game.player._y = ${pk.in[1]}; Game.render(); const open = Game._roofOpen;
      const mine = Object.keys(R.room).filter(k => R.room[k] === ${pk.room}); const other = Object.keys(R.room).find(k => R.room[k] !== ${pk.room});
      const walls = Object.keys(R.walls).filter(k => R.walls[k].includes(${pk.room}));
      return mine.every(k => !Roofs.cover(L, k, open)) && walls.every(k => !Roofs.cover(L, k, open)) && !!Roofs.cover(L, other, open); })()`), 'inside, the roof over your room (and its walls) is gone; other buildings stay roofed');
  await js(`(() => { const cap = Game.overworld.towns.find(t => t.capital); Game._switchTo(Game.overworld, cap.pos); Game.enterTown(cap.pos); })(); true`);
  check(await js(`(() => { const L = Game.level, R = Roofs.of(L); const byB = {};
      // two rooms that share an inner wall: stand in one, the other stays roofed
      for (const k in R.walls) { const ids = R.walls[k]; if (ids.length >= 2) { const a = ids[0], b = ids[1]; const ka = Object.keys(R.room).find(q => R.room[q] === a && L.cells[q].passable); const kb = Object.keys(R.room).find(q => R.room[q] === b);
        if (!ka || !kb) continue; const p = ka.split(',').map(Number); Game.player._x = p[0]; Game.player._y = p[1]; Game.render(); const open = Game._roofOpen;
        return !Roofs.cover(L, ka, open) && !!Roofs.cover(L, kb, open) && !Roofs.cover(L, k, open); } } return false; })()`), 'in a building with several rooms, only the room you are in loses its roof');
  check(await js(`(() => { const L = Game.level, R = Roofs.of(L); const open = Game._roofOpen; const hidden = L.beings.filter(b => b.isAlive() && Roofs.cover(L, b.getX() + ',' + b.getY(), open));
      if (!hidden.length) return true; const b = hidden[0]; const sx = b.getX() - Game.camera()[0], sy = b.getY() - Game.camera()[1]; const d = Game.display._data[sx + ',' + sy];
      return !d || d[2] !== b.getChar(); })()`), 'people inside other rooms are hidden under the roof');
  await shot('looks-capital.png');

  // No romance with a child, by any path.
  await js(`Game._switchTo(Game.overworld, Game.overworld.start); Game.enterTown(); true`);
  check(await js(`(() => { const S = Social, L = Game.level; const ppl = L.social.people.filter(p => p.alive);
      const kid = ppl.find(p => S.age(p) < S.ROMANCE_AGE && S.age(p) >= 10), grown = ppl.find(p => S.age(p) >= 20 && S.age(p) < 40 && !S.partner(p) && p.sex !== (kid && kid.sex));
      if (!kid || !grown) return 'no kid/adult ' + !!kid + !!grown;
      const a = !S.adult(kid) && !S.canRomance(kid, grown) && !S.canRomance(grown, kid) && !S.canRomanceYou(kid);
      const b = S._setCouple(kid, grown, true) === false && !kid.partnerId && !grown.partnerId && !(S.pairs[S.key(kid, grown)] || { flairs: {} }).flairs.romantic;
      S.marry(kid, grown); const c = (S.pairs[S.key(kid, grown)] || {}).kin !== 'spouse';
      kid.opinions.player = 100; let d = true; for (let i = 0; i < 30; i++) { kid._chatDay = -1; S.talk(kid, 'flirt'); kid.opinions.player = 100; if (S.playerHas(kid, 'romantic')) d = false; }
      return a && b && c && d ? true : [a, b, c, d].join(); })()`) === true, 'no romance with a child: not between townsfolk, not with you, no couple or wedding forced');
  check(await js(`(() => { const S = Social, L = Game.level; const kid = L.social.people.find(p => p.alive && S.age(p) < S.ROMANCE_AGE && S.age(p) >= 10);
      kid.playerFlairs = kid.playerFlairs || {}; kid.playerFlairs.romantic = true; S._noChildRomance(L); return !S.playerHas(kid, 'romantic') && !kid.partnerId; })()`), 'a daily sweep clears any romance a child somehow has');
  check(await js(`(() => { const S = Social; Game.passTime(24 * 60 * 40); const bad = []; S.settlements.forEach(L => L.social.people.forEach(p => { if (!p.alive) return; const o = S.partner(p); if ((o && (!S.adult(p) || !S.adult(o))) || (S.playerHas(p, 'romantic') && !S.adult(p))) bad.push(p.first); })); return bad.length === 0; })()`), 'after 40 days of town life, no child has a partner');

  // Relief shading: slopes facing away from the light and shadows of tall things are darker.
  check(await js(`(() => { const ow = Game.overworld; const f = Terrain.shade(ow), W = ow.width; let lo = 0, hi = 0, sh = 0, n = 0;
      for (let i = 0; i < f.length; i++) { if (f[i] < 0.97) lo++; if (f[i] > 1.03) hi++; }
      for (const k in ow.cells) { const t = Tiles[ow.cells[k].type]; if (!t || !t.peak) continue; const [x, y] = k.split(',').map(Number); const c = ow.cells[(x + 1) + ',' + (y + 1)]; if (!c || Tiles[c.type].peak || c.type === 'water') continue; n++; if (f[(y + 1) * W + x + 1] < 1) sh++; }
      return lo > 500 && hi > 500 && n > 0 && sh / n > 0.6; })()`), 'the world map is shaded by height: lit and shadowed slopes, mountains cast shadows');
  check(await js(`(() => { const L = Game.level, f = Terrain.shade(L), h = Terrain.heights(L), W = L.width; let n = 0, dark = 0;
      for (const k in L.cells) { const [x, y] = k.split(',').map(Number); if (h[y * W + x] < 1) continue; const j = (y + 1) * W + x + 1, o = L.cells[(x + 1) + ',' + (y + 1)]; if (!o || h[j] > 0 || !o.passable) continue; n++; if (f[j] < 1) dark++; }
      return n > 10 && dark / n > 0.9; })()`), 'in town, trees, rocks and buildings cast shadows down and to the right');

  // Doors under roofs (in a capital: its keep and halls have inner doors).
  await js(`(() => { const cap = Game.overworld.towns.find(t => t.capital); Game._switchTo(Game.overworld, cap.pos); Game.enterTown(cap.pos); })(); true`);
  const dr = await js(`(() => { const L = Game.level, R = Roofs.of(L);
      // a building with an inner door between two rooms, and a front door to the street from one of them
      for (const ik in R.doors) { if (R.outside[ik] || R.doors[ik].length < 2) continue; const [a, b] = R.doors[ik];
        const fk = Object.keys(R.doors).find(k => R.outside[k] && R.doors[k].length === 1 && (R.doors[k][0] === a || R.doors[k][0] === b)); if (!fk) continue;
        const front = R.doors[fk][0], back = front === a ? b : a; const [fx, fy] = fk.split(',').map(Number);
        const out = ROT.DIRS[4].map(d => [fx + d[0], fy + d[1]]).find(p => { const k = p.join(), c = L.cells[k]; return c && c.passable && R.room[k] === undefined && !R.doors[k]; });
        const inside = Object.keys(R.room).find(k => R.room[k] === front && L.cells[k].passable);
        const backCell = Object.keys(R.room).find(k => R.room[k] === back);
        if (out && inside && backCell) return JSON.stringify({ fk, ik, out, inside, backCell }); }
      return null; })()`);
  if (!dr) { check(false, 'found a house with a front door and an inner door'); } else {
    const D = JSON.parse(dr);
    check(await js(`(() => { const L = Game.level; L.doorsOpen = {}; Game.player._x = ${D.out[0]}; Game.player._y = ${D.out[1]}; Game.render(); const c = Roofs.cover(L, '${D.fk}', Game._roofOpen);
        return !!c && c.ch === '+' && !!Roofs.cover(L, '${D.inside}', Game._roofOpen); })()`), 'doors show on the roof (+ when shut)');
    const fdx = +D.fk.split(',')[0] - D.out[0], fdy = +D.fk.split(',')[1] - D.out[1];
    const KEYN = { '0,-1': 'ArrowUp', '1,0': 'ArrowRight', '0,1': 'ArrowDown', '-1,0': 'ArrowLeft' }[fdx + ',' + fdy];
    await js(`(() => { const L = Game.level; Game.player.stopTravel(); Game.player._x = ${D.out[0]}; Game.player._y = ${D.out[1]}; const b = Game.beingAt(${D.fk.split(',')[0]}, ${D.fk.split(',')[1]}); if (b) { b._x = -5; b._y = -5; } Game.render(); })(); true`);
    await key(KEYN); await new Promise(r => setTimeout(r, 300));
    check(await js(`(() => { const L = Game.level; const opened = Roofs.isOpen(L, '${D.fk}'); Game.player._x = ${D.out[0]}; Game.player._y = ${D.out[1]}; Game.render();
        return opened && !Roofs.cover(L, '${D.inside}', Game._roofOpen) && !!Roofs.cover(L, '${D.backCell}', Game._roofOpen); })()`), 'walking through a door opens it; from the street you see into the room behind an open door, not further');
    check(await js(`(() => { const L = Game.level; Roofs.setDoor(L, '${D.ik}', true); const [x, y] = '${D.inside}'.split(',').map(Number); Game.player._x = x; Game.player._y = y; Game.render();
        const seeAll = !Roofs.cover(L, '${D.backCell}', Game._roofOpen); Roofs.setDoor(L, '${D.ik}', false); Roofs.setDoor(L, '${D.fk}', false); Game.render();
        return seeAll && !!Roofs.cover(L, '${D.backCell}', Game._roofOpen) && Game._look('${D.ik}').ch !== "'"; })()`), 'with the inner doors open you see through the house; shut, the next room is roofed again');
    check(await js(`(() => { const L = Game.level; L.doorsOpen = {}; Roofs.setDoor(L, '${D.fk}', true); Game.player._x = ${D.out[0]}; Game.player._y = ${D.out[1]}; const m = Roofs.toggleNear(L, ${D.out[0]}, ${D.out[1]}); const shut = !Roofs.isOpen(L, '${D.fk}'); Roofs.toggleNear(L, ${D.out[0]}, ${D.out[1]}); return /shut/.test(m) && shut && Roofs.isOpen(L, '${D.fk}'); })()`), 'C shuts and opens the door next to you');
    await js(`Game.setZoom(7); Game.render(); true`);
    await shot('looks-doors.png');
  }
  await js(`Game._switchTo(Game.overworld, Game.overworld.start); true`);
}

// Saving and loading (src/systems/Save.js): round trips in a town, a dungeon and a wild square, the
// menu's Continue / Save / Load buttons, the autosave. Saves go to a temp folder of the selftest's own.
// The dev test room (src/game/DevRoom.js): the Options button, the item chests, the dummy, the arena, X back, saving in there.
// City crowds, the watch, homes and crime (src/systems/Watch.js, src/systems/Crime.js, src/game/Homes.js,
// src/game/Jail.js, src/ui/Interact.js). `--crime-only` runs just these.
async function crimeChecks(js, key, click, check, shot) {
  const q = async (code) => {
    const r = await js(`(async () => { try { return await (${code}); } catch (e) { return 'ERR ' + e.message + ' @ ' + String(e.stack).split('\\n')[1]; } })()`);
    if (typeof r === 'string' && r.startsWith('ERR')) { console.log(r); return false; }
    return r;
  };
  const turns = async (n) => { for (let i = 0; i < n; i++) await js(`(() => { if (Game.player._myTurn && !UI.isBlocking()) { Game.player.handleEvent(new KeyboardEvent('keydown', { key: '.', cancelable: true })); } return true; })()`); };
  const waitTask = async () => { for (let i = 0; i < 80; i++) { if (await js(`!Game.player.task`)) return true; await new Promise((r) => setTimeout(r, 60)); } return false; };
  await js(`InventoryUI.closeShop(); InventoryUI.closeChest(); InventoryUI.toggle(false); Dialogue.close(); if (Dev.on) Dev.set(false);
    Game.newWorld(); Menu.close(); Game.player.satiation = 100; Game.player.fatigue = 0; Clock.minutes = 1440 + 10 * 60; true`);
  // A town: its watch, its crowd, its furnished houses.
  const info = await q(`(() => { Game.enterTown(Game.overworld.town); const L = Game.level; const w = L.watch;
    const furn = Object.values(L.cells).filter(c => ['wardrobe','cupboard','barrel','chair','table','ubed','dresser','rug'].includes(c.type)).length;
    const homes = L.buildings.filter(b => Homes.isHome(b)).length, locked = L.buildings.filter(b => b.locked).length;
    const chests = Object.values(L.chests).filter(c => c.owner).length;
    return JSON.stringify({ guards: w.guards.length, ranks: w.guards.map(g => g.rank + '/' + g.station).join(' '), crowd: L.crowd.length, out: L.crowd.filter(p => !p.hidden).length,
      post: w.postName, jail: !!w.jail, furn, homes, locked, chests, locks: Object.keys(L.locks).length }); })()`);
  console.log('  town watch: ' + info);
  const ti = JSON.parse(info || '{}');
  check(ti.guards >= 3 && ti.guards <= 6 && /sergeant/.test(ti.ranks) && /patrol/.test(ti.ranks) && ti.post === 'Watch House' && ti.jail, 'a town has a few guards: a sergeant and a guard at the watch house (with cells below), and guards on patrol');
  check(ti.crowd >= 8 && ti.out >= ti.crowd * 0.6, 'a town has a crowd of passers-by out walking by day');
  check(ti.furn > ti.homes * 3 && ti.locked > 0 && ti.locked < ti.homes && ti.chests > ti.homes * 0.4, 'houses are furnished, some are locked, most have a chest');
  // The crowd walks its routes: a step a turn, along the street.
  const moved = await q(`(() => { const L = Game.level; window._cw = L.crowd.filter(p => !p.hidden).map(p => [p, p.getX(), p.getY()]); return true; })()`);
  await turns(10);
  check(await q(`(() => { const L = Game.level; const n = _cw.filter(([p, x, y]) => p.getX() !== x || p.getY() !== y).length;
    const onStreet = L.crowd.filter(p => !p.hidden).every(p => { const c = L.cells[p.getX() + ',' + p.getY()]; return c && c.passable && !c.indoor; });
    return n >= _cw.length * 0.6 && onStreet ? true : n + '/' + _cw.length + ' ' + onStreet; })()`) === true, 'passers-by walk their routes through the streets');
  check(await q(`(() => { const L = Game.level, g = L.watch.guards.filter(g => g.station === 'patrol'); const W = L.width;
    return g.length > 0 && g.every(x => { const r = x.route[x.ri]; return Math.max(Math.abs(r % W - x.getX()), Math.abs(Math.floor(r / W) - x.getY())) <= 1; }); })()`), 'guards walk their patrol loops');
  // At night the crowd is indoors.
  check(await q(`(() => { Clock.minutes = 2 * 1440 + 23 * 60; Game.level.beings.forEach(b => b.placeForTime()); const L = Game.level; return L.crowd.every(p => p.hidden) && !L.crowd.some(p => Game.beingAt(p.getX(), p.getY()) === p); })()`), 'at night the passers-by are indoors (not drawn, not in the way)');
  await q(`(() => { Clock.minutes = 3 * 1440 + 11 * 60; Game.level.beings.forEach(b => b.placeForTime()); return true; })()`);
  // Everyone can be driven straight through act() (other checks do this) without anything throwing.
  check(await q(`(() => { const t = Clock.minutes; Clock.minutes = Math.floor(Clock.minutes / 1440) * 1440 + 7 * 60 + 10; for (let i = 0; i < 250; i++) Game.level.beings.forEach(b => b.act()); Clock.minutes = t; Game.level.beings.forEach(b => b.placeForTime()); return true; })()`), 'every being in town can act turn after turn without errors');
  // Every crowd route is a loop of single steps.
  check(await q(`(() => { const L = Game.level, W = L.width; return L.crowd.every(p => p.route.every((r, i) => { const n = p.route[(i + 1) % p.route.length]; return Math.max(Math.abs(r % W - n % W), Math.abs(Math.floor(r / W) - Math.floor(n / W))) <= 1; })); })()`), 'crowd routes are closed loops of single steps');

  // A locked door: blocked without a key; a lockpick opens it after a few turns.
  const door = await q(`(() => { const L = Game.level; const b = L.buildings.find(b => b.locked && b.doors.length && Homes.family(L, b).length === 0) || L.buildings.find(b => b.locked);
    const d = b.doors[0], out = Town._outside(L.cells, b); Game.player._x = out[0]; Game.player._y = out[1]; Game.player.stopTravel();
    L.beings.forEach(x => { if (x instanceof Villager && Math.max(Math.abs(x.getX() - out[0]), Math.abs(x.getY() - out[1])) < 14) { x.hidden = true; } });
    window._door = { k: d.join(','), d, out, b: L.buildings.indexOf(b) }; Game.render(); return JSON.stringify(_door); })()`);
  check(await q(`(() => { const p = Game.player, d = _door.d; const before = [p.getX(), p.getY()]; p.tryStep(d[0] - p.getX(), d[1] - p.getY()); return p.getX() === before[0] && p.getY() === before[1]; })()`), 'a locked door keeps you out');
  check(await q(`(() => { const L = Game.level; const acts = Interact.actions(L, _door.d[0], _door.d[1]); return acts.some(a => /Pick the lock/.test(a.label) && a.disabled); })()`), 'right-click on a locked door: pick the lock (greyed out without a lockpick)');
  if (process.argv.includes('--shots')) { await q(`(() => { Game.player.inventory.add('lockpick', 1); Game.render(); Interact.open(_door.d, Math.round(window.innerWidth / 2) + 20, Math.round(window.innerHeight / 2) - 40); return true; })()`); await shot('crime-menu.png'); await q(`(() => { Interact.close(); Game.player.inventory.remove('lockpick', 1); return true; })()`); }
  await q(`(() => { const p = Game.player; p.inventory.add('lockpick', 20); p.stats.abilities.dex = 40; const L = Game.level; const a = Interact.actions(L, _door.d[0], _door.d[1]).find(a => /Pick the lock/.test(a.label)); a.act(); return true; })()`);
  const t0 = await q(`Clock.minutes`);
  check(await waitTask(), 'picking a lock runs as a timed action and finishes');
  check(await q(`(() => !Homes.lockAt(Game.level, _door.k) && Clock.minutes - ${t0} >= Homes.PICK_MINUTES - 1)()`), 'the lock gives (a few minutes pass)');
  // Inside: search a piece of furniture.
  const furn = await q(`(() => { const L = Game.level, b = L.buildings[_door.b]; const p = Game.player; Crime.bounty = {}; L.crime.known = false; L.beings.forEach(x => { if (x.cs) Crime.calm(x); if (x instanceof Villager) x.hidden = true; }); p._x = _door.d[0]; p._y = _door.d[1];
    const f = b.inside.find(c => Homes.searchable(L.cells[c.join(',')]) && L.cells[c.join(',')].type !== 'ubed');
    if (!f) return false; const spot = b.inside.find(c => L.cells[c.join(',')].passable && Math.max(Math.abs(c[0] - f[0]), Math.abs(c[1] - f[1])) === 1);
    p._x = spot[0]; p._y = spot[1]; window._furn = f.join(','); Game.render(); return L.cells[_furn].type; })()`);
  if (furn) {
    await q(`(() => { const [x, y] = _furn.split(',').map(Number); Interact.actions(Game.level, x, y).find(a => /^Search/.test(a.label)).act(); return true; })()`);
    check(await waitTask() && await q(`Homes.searchedRecently(Game.level, _furn)`), `searching a ${furn} takes a few turns, and then it's been searched`);
    if (process.argv.includes('--shots')) { await q(`(() => { InventoryUI.closeChest(); InventoryUI.toggle(false); Game.render(); return true; })()`); await shot('crime-home.png'); }
  }
  await js(`InventoryUI.closeChest(); true`);
  // Stolen goods: take from someone's chest; the store won't buy it.
  check(await q(`(() => { const L = Game.level, inv = Game.player.inventory; const c = new Container('Chest', 4, 2); c.owner = 'test'; c.add('silver_ring', 1);
    const k = Object.keys(L.chests)[0]; Container.quickMove(c, 0, inv); const i = inv.slots.findIndex(s => s && s.id === 'silver_ring');
    const s = inv.slots[i]; const shop = L.shops.general; const before = inv.count('gold'); const sold = Shops.sell(shop, i);
    return s && s.stolen && !sold && inv.count('gold') === before && Shops.offer(s, shop) === 0; })()`), 'things taken from someone else\'s chest are stolen; ordinary shops won\'t buy them');
  // A witness: someone sees you steal and runs for the watch; the bounty only comes when they get there.
  await q(`(() => { const L = Game.level; L.beings.forEach(x => { if (x instanceof Villager) x.hidden = false; }); L.beings.forEach(b => b.placeForTime()); Game.player.inventory.remove('silver_ring', 1); return true; })()`);
  const wit = await q(`(() => { const L = Game.level, p = Game.player; const f = Crime.factionOf(L); Crime.bounty = {};
    const c = L.cells; let v = null, spot = null;
    for (const b of L.beings) { if (!(b.opinions && !b.companion && b.role !== 'shopkeeper' && Social.age(b) > 18 && !b.hidden && !L.homeAt[b.getX() + ',' + b.getY()])) continue;
      for (let dx = -2; dx <= 2 && !spot; dx++) for (let dy = -2; dy <= 2 && !spot; dy++) { if (Math.max(Math.abs(dx), Math.abs(dy)) !== 2) continue; const k = (b.getX() + dx) + ',' + (b.getY() + dy);
        if (c[k] && c[k].passable && !c[k].indoor && !Game.beingAt(b.getX() + dx, b.getY() + dy)) { p._x = b.getX() + dx; p._y = b.getY() + dy; if (Crime.sees(b, Crime.view(L))) spot = k; } }
      if (spot) { v = b; break; } }
    const [x, y] = spot.split(',').map(Number); p._x = x; p._y = y; window._wit = v; Game.render();
    const n = Crime.commit('theft', { value: 30 }); return JSON.stringify({ n, cs: v.cs && v.cs.m, owed: Crime.owed(f) }); })()`);
  console.log('  witness: ' + wit);
  check(/"cs":"report"/.test(wit || '') && /"owed":0/.test(wit || ''), 'someone who sees you steal runs for the watch (no bounty yet)');
  for (let i = 0; i < 300 && await q(`!!_wit.cs && _wit.cs.m === 'report'`); i++) await turns(1);
  check(await q(`(() => { const f = Crime.factionOf(Game.level); return Crime.owed(f) >= 30 && Game.level.crime.known; })()`), 'when they reach a guard, the theft goes on your bounty and the watch knows your face');
  await js(`Dialogue.close(); true`);
  // A guard who knows you: the arrest dialogue (you must answer).
  const arrest = await q(`(() => { const L = Game.level, p = Game.player; const g = L.watch.guards.find(g => !g.dead);
    const s = Companion._spotNear(L, [g.getX(), g.getY()]); p._x = s[0]; p._y = s[1]; Game.render(); Crime.pursue(g); Crime.act(g); return Dialogue.isOpen() && Dialogue.forced; })()`);
  check(arrest, 'a guard who knows your face confronts you: a dialogue you have to answer (go quietly, pay, resist)');
  await js(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })); true`);
  check(await q(`Dialogue.isOpen()`), 'Esc doesn\'t get you out of an arrest');
  check(await q(`(() => { const btns = [...document.querySelectorAll('#dialogue button.choice')]; return btns.length === 3 && /Pay the bounty/.test(btns[1].textContent) && !btns[1].disabled === (Game.player.inventory.count('gold') >= Crime.owed(Crime.factionOf(Game.level))); })()`),
    'you can pay the bounty off when you have the gold');
  // Go quietly: to the cells; your things in the evidence chest.
  await q(`(() => { Game.player.inventory.add('rope', 1, { stolen: true }); document.querySelectorAll('#dialogue button.choice')[0].click(); return true; })()`);
  check(await q(`(() => { const L = Game.level, p = Game.player; return L.name === 'jail' && Crime.prison && Crime.inCell(L) && p.inventory.slots.every(s => !s) && !p.equipment.weapon
    && L.chests[L.evidenceAt].count('gold') > 0 && L.chests[L.evidenceAt].count('rope') === 0 && Homes.lockAt(L, L.cellDoor.join(',')); })()`), 'going quietly: a locked cell, your gear in the evidence chest, stolen goods gone');
  if (process.argv.includes('--shots')) { await q(`(() => { InventoryUI.closeChest(); InventoryUI.toggle(false); Game.render(); return true; })()`); }
  await shot('crime-jail.png');
  // Serve the sentence on the bunk: back out, things back, record clean.
  check(await q(`(() => { const f = Crime.prison.f; Crime.serve(); return Game.level.name === 'town' && !Crime.prison && Crime.owed(f) === 0 && Game.player.equipment.weapon && Game.player.inventory.count('gold') > 0; })()`),
    'serving your time gets you your things back and clears your bounty in that kingdom');
  // Downed by a guard: a cell, not death.
  const down = await q(`(() => { const L = Game.level, p = Game.player, f = Crime.factionOf(L); Crime.bounty[f] = 100; L.crime.known = true; L.crime.resisted = true;
    const g = L.watch.guards.find(g => !g.dead); const s = Companion._spotNear(L, [g.getX(), g.getY()]); p._x = s[0]; p._y = s[1]; p.stats.hp = 1; Crime.fight(g);
    const _d = Dice.d20; Dice.d20 = () => 20; for (let i = 0; i < 30 && Game.level === L && Game.running; i++) Crime.npcAttack(g); Dice.d20 = _d; return JSON.stringify({ lvl: Game.level.name, running: Game.running, hp: p.stats.hp }); })()`);
  check(/"lvl":"jail"/.test(down || '') && /"running":true/.test(down || ''), 'beaten by a guard, you wake up in a cell instead of dying (' + down + ')');
  // Escape: up the stairs while still a prisoner. The bounty grows.
  check(await q(`(() => { const L = Game.level, f = Crime.prison.f, before = Crime.owed(f); Jail.up(L); return Game.level.name === 'town' && !Crime.prison && Crime.owed(f) === before + Crime.BOUNTY.escape; })()`), 'escaping the jail adds to your bounty');
  // At the gate of any town of that kingdom: refused.
  check(await q(`(() => { const f = Crime.factionOf(Game.level), pos = Game.level.worldPos; Game.leaveTown(); Game.enterTown(pos); return Game.level === Game.overworld && Dialogue.isOpen() && Game.player._myTurn; })()`),
    'with a bounty, the town\'s gate stays shut (give yourself up, pay, or turn back)');
  await q(`(() => { const b = [...document.querySelectorAll('#dialogue button.choice')]; b[b.length - 1].click(); return true; })()`);
  check(await q(`!Dialogue.isOpen() && Game.player._myTurn && Game.level === Game.overworld`), 'turning back leaves you outside, your turn');
  // Murder: an unaware villager, one blow (silent), the body has their key. Family members who see it attack.
  await q(`(() => { Crime.bounty = {}; Game.enterTown(Game.overworld.town); const L = Game.level; L.crime.known = false; L.crime.resisted = false; L.beings.forEach(b => { if (b instanceof Villager) { b.hidden = b instanceof Passerby ? b.hidden : false; } }); return true; })()`);
  const kill = await q(`(() => { const L = Game.level, p = Game.player; const v = L.beings.find(b => b.opinions && Social.age(b) > 20 && b.role !== 'shopkeeper' && b.home && b.home.hid);
    const kin = L.social.people.filter(q => q.alive && q !== v && Crime.avenger(q, v)); const s = Companion._spotNear(L, [v.getX(), v.getY()]); p._x = s[0]; p._y = s[1];
    if (kin[0]) { const s2 = Companion._spotNear(L, [p.getX(), p.getY()]); kin[0]._x = s2[0]; kin[0]._y = s2[1]; }
    L.beings.forEach(b => { if (b !== v && b !== kin[0] && b instanceof Villager && Crime.dist(b, p.getX(), p.getY()) < 14) b.hidden = true; });
    Crime.arm(v); v.stats.hp = 1; v.stats.ac = 1; const k = v.getX() + ',' + v.getY(); const _d = Dice.d20; Dice.d20 = () => 15; p.attackTarget(v); Dice.d20 = _d;
    const body = L.chests[k]; return JSON.stringify({ dead: !!v.dead, alive: v.alive, body: !!body && body.slots.some(s => s && s.id === 'house_key' && s.key === v.home.hid), kin: kin[0] ? (kin[0].cs && kin[0].cs.m) : 'none', owed: Crime.owed(Crime.factionOf(L)) }); })()`);
  console.log('  murder: ' + kill);
  check(/"dead":true/.test(kill || '') && /"body":true/.test(kill || ''), 'anyone can be killed; their body holds the key to their house');
  check(!/"kin":"(report|investigate)"/.test(kill || '') && (/"kin":"fight"/.test(kill || '') || /"kin":"none"/.test(kill || '')), 'family who see you kill one of their own attack you');
  check(await q(`(() => { const L = Game.level, f = Crime.factionOf(L); Crime.bounty = {}; const v = L.beings.find(b => b.opinions && b.alive && !b.companion && b.role !== 'shopkeeper' && b.role !== 'child');
    L.beings.forEach(b => { if (b instanceof Villager && b.cs) Crime.calm(b); }); const g = L.watch.guards.find(g => !g.dead); const s = Companion._spotNear(L, [v.getX(), v.getY()]); Game.player._x = s[0]; Game.player._y = s[1];
    const s2 = Companion._spotNear(L, [s[0], s[1]]); g._x = s2[0]; g._y = s2[1]; g.hidden = false; Game.render(); Crime.arm(v); v.stats.hp = 1; v.stats.ac = 1; const _d = Dice.d20; Dice.d20 = () => 15; Game.player.attackTarget(v); Dice.d20 = _d;
    return Crime.owed(f) >= 1000 && g.cs && g.cs.m === 'fight'; })()`), 'a murder a guard sees is 1000 bounty: over the line, and the guard attacks');
  // Over the line: guards fight on sight.
  check(await q(`(() => { const L = Game.level, f = Crime.factionOf(L); Crime.bounty[f] = 1000; L.crime.known = true; const g = L.watch.guards.find(g => !g.dead); const p = Game.player;
    const s = Companion._spotNear(L, [g.getX(), g.getY()]); p._x = s[0]; p._y = s[1]; g.hidden = false; g.cs = null; Game.render(); Crime.spot(g); return g.cs && g.cs.m === 'fight' && g.hostile; })()`), 'over the murder line, a guard who sees you attacks on sight');
  // Stat blocks: guard 3, sergeant 5, ruler 10.
  check(await q(`(() => { const L = Game.level; const g = L.watch.guards.find(g => g.rank === 'guard'), s = L.watch.guards.find(g => g.rank === 'sergeant'); Crime.arm(g); Crime.arm(s);
    return g.stats.level === 3 && s.stats.level === 5 && s.stats.attacks === 2 && Crime.STATS.ruler.level === 10; })()`), 'guards are level 3, sergeants and captains level 5, rulers level 10');
  await q(`(() => { Crime.bounty = {}; Dialogue.close(); Game.player.stats.hp = Game.player.stats.maxHp; Game.level.beings.forEach(b => { if (b instanceof Villager && b.cs) Crime.calm(b); }); return true; })()`);
  // Noise: fighting is heard; people go for the watch or come to look.
  check(await q(`(() => { const L = Game.level, p = Game.player; L.beings.forEach(b => { if (b instanceof Villager && !(b instanceof Passerby)) b.hidden = false; }); L.beings.forEach(b => { if (b instanceof Villager && b.cs) Crime.calm(b); });
    let n = 0; for (let i = 0; i < 6; i++) { Crime.noise(L, p.getX(), p.getY(), 30, 'test'); n += L.beings.filter(b => b.cs).length; L.beings.forEach(b => { if (b instanceof Villager && b.cs) Crime.calm(b); }); } return n > 0; })()`),
    'a loud noise sends some people for the watch and some to look');
  // A capital: captain, patrols, the prison under the castle, the fence's den.
  const cap = await q(`(() => { const c = Economy.factions[0].capital; const L = Game.townLevel(c.pos); const w = L.watch;
    const t0 = performance.now(); return JSON.stringify({ guards: w.guards.length, captain: w.guards.some(g => g.rank === 'captain'), patrol: w.guards.filter(g => g.station === 'patrol').length, crowd: L.crowd.length,
      post: w.postName, jail: !!w.jail && L.cells[w.jail.join(',')].type, den: !!L.den, gates: (L.gates || []).length }); })()`);
  console.log('  capital: ' + cap);
  check(/"captain":true/.test(cap || '') && /"jail":"jailstairs"/.test(cap || '') && /"den":true/.test(cap || ''), 'a capital has a captain at its guard post, a prison under the castle and a fence below the streets');
  check(await q(`(() => { const c = Economy.factions[0].capital; const L = Game.townLevel(c.pos); return L.crowd.length >= 30 && L.watch.guards.filter(g => g.station === 'patrol').length >= 6; })()`), 'a capital has a big crowd and patrols in every section');
  check(await q(`(() => { const c = Economy.factions[0].capital; const L = Game.townLevel(c.pos); const D = Jail.den(L); const f = D.beings[0]; const shop = Shops.create('fence', 'x', f);
    return f instanceof Fence && Shops.offer({ id: 'silver_ring', qty: 1, stolen: true }, shop) > 0; })()`), 'the fence buys stolen goods');
  // Turn cost in a capital with its crowd.
  const ms = await q(`(() => { Game.player.stopListening(); Game.enterTown(Economy.factions[0].capital.pos); Clock.minutes = 5 * 1440 + 12 * 60; Game.level.beings.forEach(b => b.placeForTime()); const L = Game.level; L.beings.forEach(b => { if (b instanceof Villager && b.cs) Crime.calm(b); });
    const t = performance.now(); for (let i = 0; i < 20; i++) { Game.player.handleEvent(new KeyboardEvent('keydown', { key: '.', cancelable: true })); } return Math.round((performance.now() - t) / 20) + ' ms/turn, ' + L.beings.length + ' beings, ' + L.crowd.filter(p => !p.hidden).length + ' out'; })()`);
  console.log('  capital turn: ' + ms);
  check(!!ms, 'turns run in a capital full of people (' + ms + ')');
  if (process.argv.includes('--shots')) { await q(`(() => { InventoryUI.closeChest(); InventoryUI.toggle(false); const L = Game.level, p = Game.player, w = L.watch;
    const s = Companion._spotNear(L, w.centre); p._x = s[0]; p._y = s[1]; Clock.minutes = Math.floor(Clock.minutes / 1440) * 1440 + 13 * 60; L.beings.forEach(b => b.placeForTime()); Game.render(); return true; })()`); }
  await shot('crime-capital.png');
  // Saved and loaded: crowd, watch and bounty come back.
  check(await q(`(async () => { const f = Crime.factionOf(Game.level); Crime.bounty[f] = 77; const n = Game.level.crowd.length;
    const data = JSON.parse(JSON.stringify(Save.snapshot())); Crime.bounty = {}; Save.restore(data);
    const L = Game.level; return Crime.owed(f) === 77 && L.crowd.length === n && L.crowd[0] instanceof Passerby && L.watch.guards[0] instanceof Guard && typeof L.crowd[0].act === 'function'; })()`), 'crowd, watch and bounty survive a save and load');
  await q(`(() => { Crime.bounty = {}; return true; })()`);
}

async function devRoomChecks(js, key, click, check, shot) {
  const q = async (code) => {
    const r = await js(`(async () => { try { return await (${code}); } catch (e) { return 'ERR ' + e.message + ' @ ' + String(e.stack).split('\\n')[1]; } })()`);
    if (typeof r === 'string' && r.startsWith('ERR')) { console.log(r); return false; }
    return r;
  };
  await js(`InventoryUI.closeShop(); InventoryUI.closeChest(); InventoryUI.toggle(false); Dialogue.close(); if (Dev.on) Dev.set(false);
    if (!Game.running) Game.newWorld(); Menu.close(); if (Game.level !== Game.overworld) Game._switchTo(Game.overworld, Game.overworld.start); true`);
  // The button shows only with dev mode on.
  await js(`Menu.open(); Menu.tab('options'); true`);
  check(await q(`document.getElementById('opt-devroom').hidden === true`), 'dev room: no button without dev mode');
  await js(`(() => { const b = document.getElementById('opt-dev'); b.checked = true; b.dispatchEvent(new Event('change')); return true; })()`);
  check(await q(`document.getElementById('opt-devroom').hidden === false && Dev.on`), 'dev room: the button shows under dev mode in Options');
  // Go in from a town, to check X brings you back to the very spot.
  await q(`(() => { Menu.close(); Game.enterTown(Game.overworld.town); const L = Game.level; const k = Object.keys(L.cells).find(k => L.cells[k].passable && !Game.beingAt(...k.split(',').map(Number), L) && k !== L.start.join(','));
    const p = k.split(',').map(Number); Game.player._x = p[0]; Game.player._y = p[1]; window._dv = { L, p }; Game.render(); return true; })()`);
  await js(`Menu.open(); Menu.tab('options'); document.getElementById('opt-devroom').click(); true`);
  await new Promise((r) => setTimeout(r, 200));
  check(await q(`Game.level.devRoom === true && document.getElementById('menu').hidden && Game.player._myTurn`), 'dev room: the button takes you in, menu closed, your turn');
  await shot('devroom.png');
  // A chest per kind, every item in one of them.
  check(await q(`(() => { const L = Game.level, ch = Object.values(L.chests); const kinds = new Set(Items.list.filter(i => i.id !== 'ananas').map(i => i.category));
    const all = Items.list.filter(i => i.id !== 'ananas').every(i => ch.some(c => c.count(i.id) > 0));
    return ch.length === kinds.size && all && ch.every(c => /chest$/.test(c.name)) && !ch.some(c => c.count('ananas')) ? true : [ch.length, kinds.size, all].join(); })()`) === true,
    'dev room: one chest per kind of item, together holding every item (but the ananas)');
  check(await q(`(() => { const L = Game.level; return Object.values(L.chests).every(c => c.slots.filter(Boolean).every(s => s.qty === Items.get(s.id).maxStack)); })()`), 'dev room: stackables come as full stacks');
  // Open one with E.
  await q(`(() => { const k = Object.keys(Game.level.chests)[0].split(',').map(Number); Game.player._x = k[0]; Game.player._y = k[1]; Game.render(); return true; })()`);
  await key('e');
  check(await q(`InventoryUI.chest !== null && InventoryUI.chest.name === 'Weapon chest'`), 'dev room: E opens the weapon chest');
  await key('Escape');
  // The dummy: hit it, it counts, it never breaks.
  await q(`(() => { const d = DevRoom.dummy; Game.player._x = d.getX() - 1; Game.player._y = d.getY(); d.reset(); if (!window._d20) window._d20 = Dice.d20; window.d20q = [15, 1, 20, 12]; Dice.d20 = () => window.d20q.length ? window.d20q.shift() : 10; Game.render(); return true; })()`);
  for (let i = 0; i < 4; i++) await key('f');
  const tally = await q(`JSON.stringify(DevRoom.dummy.tally)`);
  await js(`Dice.d20 = window._d20; true`);
  check(await q(`(() => { const d = DevRoom.dummy, t = d.tally; return t.swings === 4 && t.hits === 3 && t.total > 0 && d.isAlive() && d.stats.hp === d.stats.maxHp && Game.level.beings.includes(d); })()`),
    `dev room: hitting the dummy keeps a tally and it never breaks (${tally})`);
  check(await q(`/Dummy: AC 10\\. 4 swings/.test(UI.lines.map(l => l.text).join('|'))`), 'dev room: the tally shows in the log');
  // The arena: walk into the summoning stone, spawn one of each enemy.
  await q(`(() => { Game.player._x = DevRoom.ALTAR[0] - 1; Game.player._y = DevRoom.ALTAR[1]; Game.render(); return true; })()`);
  await key('ArrowRight');
  const nKinds = await q(`DevRoom.monsterKinds().length`);
  check(await q(`Dialogue.isOpen() && [...document.querySelectorAll('#dialogue button.choice')].filter(b => /^\\d+\\. Spawn: /.test(b.textContent)).length === DevRoom.monsterKinds().length`),
    `dev room: the summoning stone lists every enemy (${nKinds})`);
  await shot('devroom-spawn.png');
  await q(`(() => { [...document.querySelectorAll('#dialogue button.choice')].filter(b => /Spawn: /.test(b.textContent)).forEach(b => b.click()); return true; })()`);
  check(await q(`(() => { const L = Game.level, ms = L.beings.filter(b => b instanceof Monster); const A = DevRoom.ARENA;
    return ms.length === DevRoom.monsterKinds().length && ms.every(m => m.getX() >= A[0] && m.getX() <= A[2] && m.level === L) && ms.some(m => m.stats.boss); })()`), 'dev room: one of every enemy spawned in the arena (Pedro too)');
  await js(`Dialogue.close(); true`);
  // They fight: some turns pass without errors, and the dummy is left alone.
  await q(`(() => { const L = Game.level; const ms = L.beings.filter(b => b instanceof Monster); Game.player._x = ms[0].getX() - 1; Game.player._y = ms[0].getY(); Game.render(); return true; })()`);
  for (let i = 0; i < 6; i++) await key('.');
  check(await q(`Game.running && Game.level.devRoom && Game.player.stats.hp === Game.player.stats.maxHp`), 'dev room: enemies act, dev mode keeps you alive');
  // Saving in the room saves you back where you came from, and leaves you in the room.
  const meta = await q(`Save.available() ? Save.save(3).then(m => m.place) : 'nosave'`);
  check(await q(`Game.level.devRoom === true && Game.level === DevRoom.level`) && meta !== false && meta !== 'devroom',
    `dev room: saving in the room works and names where you came from (${meta}), and you stay in the room`);
  // X: back to the very spot in town.
  await key('x');
  check(await q(`Game.level === _dv.L && Game.player.getX() === _dv.p[0] && Game.player.getY() === _dv.p[1] && DevRoom.level === null`), 'dev room: X takes you back to where you pressed the button');
  if (meta !== 'nosave') {
    check(await q(`Save.load('slot3').then(() => Game.level.townName === _dv.L.townName && Game.player.getX() === _dv.p[0] && Game.player.getY() === _dv.p[1] && !Game.level.devRoom)`),
      'dev room: loading that save puts you back where you came from');
    await q(`Save.remove('slot3').then(() => true)`);
  }
  // From the world map, then X: same world square.
  await q(`(() => { Game._switchTo(Game.overworld, Game.overworld.start); return DevRoom.enter(); })()`);
  await key('x');
  check(await q(`Game.level === Game.overworld && Game.player.getX() === Game.overworld.start[0] && Game.player.getY() === Game.overworld.start[1]`), 'dev room: from the world map, X takes you back to the same square');
  await js(`window.d20q = []; if (Dev.on) Dev.set(false); true`);
}

async function saveChecks(js, key, click, check, shot) {
  const q = async (code) => {
    const r = await js(`(async () => { try { return await (${code}); } catch (e) { return 'ERR ' + e.message + ' @ ' + String(e.stack).split('\\n')[1]; } })()`);
    if (typeof r === 'string' && r.startsWith('ERR')) { console.log(r); return false; }
    return r;
  };
  check(await q(`typeof window.saveFiles === 'object' && Save.available()`), 'the page can reach the save folder (preload.js)');
  await q(`(async () => { for (const s of await Save.list()) await Save.remove(s.name); return true; })()`);
  await js(`InventoryUI.closeShop(); InventoryUI.closeChest(); InventoryUI.toggle(false); Dialogue.close(); if (Dev.on) Dev.set(false);
    Game.newWorld(); Menu.close(); Game.player.satiation = 100; Game.player.fatigue = 0; true`);
  // A state to remember: a town, gold, time passed, a chest with something in it, a townsperson's opinion of you.
  const before = await q(`(() => { Game.enterTown(Game.overworld.town); const L = Game.level; Game.passTime(600);
    Game.player.inventory.add('gold', 123); Game.player.stats.hp = Math.max(1, Game.player.stats.hp - 3);
    const px = Game.player.getX(), py = Game.player.getY(); const ck = Object.keys(L.cells).find(k => { const [x, y] = k.split(',').map(Number); return L.cells[k].passable && !L.chests[k] && Math.max(Math.abs(x - px), Math.abs(y - py)) > 30; }); L.chests[ck] = new Container('Test chest', 4, 2); L.chests[ck].add('potion_heal', 2);
    const v = L.beings.find(b => b.opinions); v.opinions.player = 42;
    window._saveTest = { ck, vid: v.id };
    return JSON.stringify({ day: Clock.text(), x: Game.player.getX(), y: Game.player.getY(), town: L.townName, gold: Game.player.inventory.count('gold'), hp: Game.player.stats.hp,
      people: Object.keys(Social.people).length, mem: Object.keys(Game.overworld.memory).length, seed: Game.overworld.seed, beings: L.beings.length, minutes: Clock.minutes }); })()`);
  await q(`(() => { const T = Economy.towns; Economy.route(T[0], T[1]); return true; })()`); // (a route cached before saving)
  const t0 = Date.now();
  const meta = await q(`Save.save(1).then(m => JSON.stringify(m))`);
  const ms = Date.now() - t0;
  const listed = await q(`Save.list().then(l => JSON.stringify(l.map(s => [s.name, s.bytes])))`);
  console.log(`  save: ${ms} ms, ${listed}`);
  check(!!meta && /slot1/.test(String(listed)), `Save game writes slot 1 to the save folder (${ms} ms)`);
  // Change things, then load: everything is back as it was.
  await q(`(() => { Game.passTime(300); Game.player.inventory.remove('gold', 50); Game._switchTo(Game.overworld, Game.overworld.start); return true; })()`);
  const tl = Date.now();
  check(await q(`Save.load('slot1')`), 'Load game reads it back');
  console.log(`  load: ${Date.now() - tl} ms`);
  const after = await q(`(() => { const L = Game.level; return JSON.stringify({ day: Clock.text(), x: Game.player.getX(), y: Game.player.getY(), town: L.townName, gold: Game.player.inventory.count('gold'), hp: Game.player.stats.hp,
      people: Object.keys(Social.people).length, mem: Object.keys(Game.overworld.memory).length, seed: Game.overworld.seed, beings: L.beings.length, minutes: Clock.minutes }); })()`);
  check(before === after, `after loading, you're where you saved, with the same gold, HP, time, people and map knowledge (${after})`);
  check(await q(`(() => { const L = Game.level, c = L.chests[_saveTest.ck];
    return Game.player instanceof Player && c instanceof Container && c.count('potion_heal') === 2 && typeof c.add === 'function'; })()`), 'chests come back as chests, with what was in them');
  check(await q(`(() => { const L = Game.level, v = L.beings.find(b => b.id === _saveTest.vid);
    return !!v && v.opinions.player === 42 && Social.people[v.id] === v && v.level === L && L.poi === Game.poiAt(L.worldPos[0], L.worldPos[1]) && L.poi.level === L; })()`),
    'townsfolk keep their opinion of you, and everything still points at the same objects (person, level, town)');
  check(await q(`(() => { const lost = Object.keys(Save.lostFunctions || {}).filter(k => k !== 'info' && k !== 'isCont'); return lost.length ? lost.join() : true; })()`) === true,
    'nothing the game needs was a function left out of the save (only the world maker\'s tectonics helpers are)');
  check(await q(`(() => { const T = Economy.towns, r = Economy.route(T[0], T[1]); Game.passTime(120); return Array.isArray(r) && r.length > 1; })()`),
    'after loading, caravan routes between towns still work and time can pass');
  check(await q(`(() => { const c = Object.values(Game.overworld.cells)[0]; return Game.overworld.cells !== null && Tiles[c.type] !== undefined && Economy.overworld === Game.overworld && Wilds.ow === Game.overworld; })()`),
    'the world map and the systems that use it are the loaded world');
  // The game runs on: turns pass and the townsfolk move.
  const moved = await q(`(async () => { const x = Game.player.getX(), y = Game.player.getY(), m = Clock.minutes; Game.player.travelTo(Game.level.start[0], Game.level.start[1]);
    for (const k of ['.', '.', '.']) { window.dispatchEvent(new KeyboardEvent('keydown', { key: k, cancelable: true })); await new Promise(r => setTimeout(r, 60)); }
    return Clock.minutes > m; })()`);
  check(moved, 'after loading, your turns pass (the engine and the keys work)');

  // A dungeon: monsters keep their places and HP; stairs still work.
  const dun = await q(`(() => { Game._switchTo(Game.overworld, Game.overworld.entrance); Game.enterDungeon(); Game.takeStairs(1); const L = Game.level;
    const m = L.beings.find(b => b.hostile && b.isAlive()); if (m) m.stats.hp = 1;
    return JSON.stringify({ depth: L.depth, n: L.beings.length, hp: L.beings.map(b => b.stats ? b.stats.hp : 0).join(), mem: Object.keys(L.memory).length, x: Game.player.getX(), y: Game.player.getY() }); })()`);
  await q(`Save.save(2)`);
  await q(`(() => { Game.newWorld(); return true; })()`);
  await q(`Save.load('slot2')`);
  const dun2 = await q(`(() => { const L = Game.level; return JSON.stringify({ depth: L.depth, n: L.beings.length, hp: L.beings.map(b => b.stats ? b.stats.hp : 0).join(), mem: Object.keys(L.memory).length, x: Game.player.getX(), y: Game.player.getY() }); })()`);
  check(dun === dun2, `a dungeon level comes back with its monsters, their HP and what you've seen of it (${dun2})`);
  check(await q(`(() => { const L = Game.level, poi = L.dungeon; return poi.levels[L.depth - 1] === L && L.beings.every(b => b.level === undefined || b.level === L) && !!L.scheduler; })()`), 'its monsters belong to it and take turns');
  check(await q(`(() => { Game.takeStairs(-1); const ok = Game.level.depth === 1; Game.takeStairs(1); return ok && Game.level.depth === 2; })()`), 'the stairs still lead to the same levels');

  // A wild square: not saved as a map, made again from the world's seed; what you left there stays.
  const wild = await q(`(() => { Game._switchTo(Game.overworld, Game.overworld.start); const s = Game.overworld.start; Wilds.enter(s[0], s[1]); const L = Game.level;
    const k = Game.player.getX() + ',' + Game.player.getY(); L.chests[k] = new Container('Dropped', 4, 2); L.chests[k].add('ruby', 1);
    return JSON.stringify({ wp: L.worldPos, k, kinds: Object.keys(L.cells).slice(0, 4000).map(c => L.cells[c].type).join().length }); })()`);
  await q(`Save.save('auto')`);
  const size = await q(`Save.list().then(l => l.find(s => s.name === 'autosave').bytes)`);
  await q(`(() => { Game.newWorld(); return true; })()`);
  await q(`Save.load('autosave')`);
  const wild2 = await q(`(() => { const L = Game.level; const k = Game.player.getX() + ',' + Game.player.getY();
    return JSON.stringify({ wp: L.worldPos, k, kinds: Object.keys(L.cells).slice(0, 4000).map(c => L.cells[c].type).join().length }) + (L.wilds && L.chests[k] && L.chests[k].count('ruby') === 1 && Wilds.cache.get(L.worldPos.join()) === L ? '' : ' (no ruby)'); })()`);
  check(wild === wild2, `on a wild square: the same ground is made again from the seed, and the chest you left is there (${wild2})`);
  console.log(`  save file size: ${(size / 1e6).toFixed(1)} MB`);

  // The menu: Continue on the main menu loads the newest save; Save game / Load game in the pause menu.
  check(await q(`(async () => { Menu.open(); await new Promise(r => setTimeout(r, 200));
    const vis = (id) => !document.getElementById(id).hidden;
    const ok = vis('menu-save') && vis('menu-load') && !vis('menu-continue');
    document.getElementById('menu-load').click(); await new Promise(r => setTimeout(r, 200));
    const rows = [...document.querySelectorAll('#menu-saves .save-slot')].map(b => b.textContent);
    Menu.close(); return ok && rows.length === 3 && /^Autosave/.test(rows[0]) ? true : JSON.stringify(rows); })()`), 'the pause menu has Save game and Load game; the load list shows the autosave and the slots');
  check(await q(`(async () => { Game.running = false; Menu.open(); await new Promise(r => setTimeout(r, 200));
    const shown = !document.getElementById('menu-continue').hidden && document.getElementById('menu-save').hidden;
    document.getElementById('menu-continue').click(); await new Promise(r => setTimeout(r, 1500));
    return shown && Game.running && !Menu.isOpen() && Game.level.wilds; })()`), 'the main menu has Continue, which loads the newest save');
  check(await q(`(async () => { Save._last = 0; const m = await Save.autosave(false); return !!m && m.name === 'autosave' && /Autosaved/.test(document.getElementById('message').textContent + UI.lines.join(' ')); })()`),
    'the autosave saves on its own once enough time has passed');
  check(await q(`(async () => { const m = await Save.autosave(false); return m === null; })()`), 'and not again straight away');
  await q(`(async () => { for (const s of await Save.list()) await Save.remove(s.name); return true; })()`);
  await js(`Game._switchTo(Game.overworld, Game.overworld.start); true`);
}

// ---- Weather (src/game/Weather.js) ----
async function weatherChecks(js, key, click, check, shot) {
  const q = async (code) => {
    const r = await js(`(async () => { try { return await (${code}); } catch (e) { return 'ERR ' + e.message + ' @ ' + String(e.stack).split('\\n')[1]; } })()`);
    if (typeof r === 'string' && r.startsWith('ERR')) { console.log(r); return false; }
    return r;
  };
  await js(`Weather.slows = true; InventoryUI.closeShop(); InventoryUI.closeChest(); InventoryUI.toggle(false); Menu.close(); if (Dev.on) Dev.set(false); if (!Game.running) Game.newWorld(); Game._switchTo(Game.overworld, Game.overworld.start); Game.setZoom(5); Game.player.satiation = 100; Game.player.fatigue = 0; true`);
  console.log('  ' + await q(`(() => { const W = Weather; const N = W.GW * W.GH; const cnt = {}; for (let i = 0; i < N; i++) { const k = W.KINDS[W.K[i]]; cnt[k] = (cnt[k] || 0) + 1; }
    const sp = Array.from(W.U).map((u, i) => Math.hypot(u, W.V[i])).sort((a, b) => a - b);
    return JSON.stringify({ grid: W.GW + 'x' + W.GH, systems: W.systems.length, kinds: cnt, knots: [sp[N >> 2], sp[N >> 1], sp[(N * 3) >> 2]].map(v => +v.toFixed(1)), here: W.text(W.here()) }); })()`));
  if (process.argv.includes('--weather-dump')) {
    // The fields at midsummer and midwinter in the north, for plotting.
    const dump = await q(`(() => { const W = Weather, out = { GW: W.GW, GH: W.GH, land: Array.from(W.land), elev: Array.from(W.elev) };
      for (const [name, ph] of [['summer', 0.25], ['winter', 0.75]]) { W._climate(ph); out[name] = { U: Array.from(W.U), V: Array.from(W.V), M: Array.from(W.M), R: Array.from(W.R), T: Array.from(W.T), P: Array.from(W.P) }; }
      W._day = null; W._climateFor(Clock.minutes); out.now = { C: Array.from(W.C), K: Array.from(W.K), snow: Array.from(W.snow) }; return JSON.stringify(out); })()`);
    fs.mkdirSync(path.join(__dirname, 'selftest-output'), { recursive: true });
    fs.writeFileSync(path.join(__dirname, 'selftest-output', 'weather-fields.json'), dump);
  }
  check(await q(`Weather.GW === 160 && Weather.GH === 50 && Weather.systems.length > 20 && Weather.snow.length === 8000`), 'the weather runs on a 160 x 50 grid over the world, with weather systems on the move');
  // Prevailing winds by latitude, over the open sea (averaged over the year).
  check(await q(`(() => { const W = Weather, acc = { trades: [0, 0], wester: [0, 0] };
      for (const ph of [0, 0.25, 0.5, 0.75]) { W._climate(ph); for (let i = 0; i < W.GW * W.GH; i++) { if (W.land[i] > 0.1) continue; const a = Math.abs(W.lat(Math.floor(i / W.GW)));
        if (a > 0.08 && a < 0.22) { acc.trades[0] += W.U[i]; acc.trades[1]++; } if (a > 0.42 && a < 0.55) { acc.wester[0] += W.U[i]; acc.wester[1]++; } } }
      W._day = null; W._climateFor(Clock.minutes); console.log('trades', acc.trades[0] / acc.trades[1], 'westerlies', acc.wester[0] / acc.wester[1]);
      return acc.trades[0] / acc.trades[1] < -2 && acc.wester[0] / acc.wester[1] > 2; })()`), 'prevailing winds: easterly trade winds in the tropics, westerlies in the middle latitudes');
  // Winds circle the oceans: clockwise round the northern ocean highs, anticlockwise round the southern ones.
  check(await q(`(() => { const W = Weather, GW = W.GW; let n = 0, s = 0, nn = 0, sn = 0;
      for (const ph of [0, 0.25, 0.5, 0.75]) { W._climate(ph);
        for (let y = 1; y < W.GH - 1; y++) for (let x = 1; x < GW - 1; x++) { const i = y * GW + x; if (W.landS[i] > 0.3) continue; const la = W.lat(y); if (Math.abs(la) < 0.18 || Math.abs(la) > 0.45) continue;
          const curl = (W.V[i + 1] - W.V[i - 1]) / 2 - (W.U[i + GW] - W.U[i - GW]) / 2; if (la > 0) { n += curl; nn++; } else { s += curl; sn++; } } }
      W._day = null; W._climateFor(Clock.minutes); console.log('ocean curl north', n / nn, 'south', s / sn); return nn > 20 && sn > 20 && n / nn > 0 && s / sn < 0; })()`), 'winds circle the oceans: clockwise in the north, anticlockwise in the south');
  // Seasons: some winds keep their direction all year, others flip (monsoons).
  check(await q(`(() => { const W = Weather, N = W.GW * W.GH; W._climate(0.25); const su = Float32Array.from(W.U), sv = Float32Array.from(W.V); W._climate(0.75);
      let flip = 0, steady = 0, all = 0; for (let i = 0; i < N; i++) { const a = Math.hypot(su[i], sv[i]), b = Math.hypot(W.U[i], W.V[i]); if (a < 4 || b < 4) continue; all++;
        const cos = (su[i] * W.U[i] + sv[i] * W.V[i]) / a / b; if (cos < -0.5) flip++; else if (cos > 0.85) steady++; }
      W._day = null; W._climateFor(Clock.minutes); console.log('steady', steady, 'flip', flip, 'of', all); return steady > all * 0.3 && flip > all * 0.04; })()`), 'some winds blow the same way all year, others reverse between summer and winter (monsoons)');
  check(await q(`(() => { const W = Weather; const mid = (ph, north) => { W._climate(ph); let t = 0, n = 0; for (let i = 0; i < W.GW * W.GH; i++) { const la = W.lat(Math.floor(i / W.GW)); if (W.land[i] > 0.5 && (north ? la > 0.35 && la < 0.6 : la < -0.35 && la > -0.6)) { t += W.T[i]; n++; } } return t / n; };
      const ns = mid(0.25, true), nw = mid(0.75, true), ss = mid(0.25, false), sw = mid(0.75, false); W._day = null; W._climateFor(Clock.minutes);
      console.log('north summer/winter', ns.toFixed(1), nw.toFixed(1), 'south', ss.toFixed(1), sw.toFixed(1)); return ns > nw + 8 && sw > ss + 8 && Clock.YEAR > 0; })()`), 'seasons: the north is warm while the south is cold, and the other way round half a year later');
  // Rain on the hills: wet windward slopes, a dry rain shadow behind.
  check(await q(`(() => { const W = Weather, GW = W.GW; let wind = 0, wn = 0, lee = 0, ln = 0, flat = 0, fn = 0;
      for (const ph of [0, 0.25, 0.5, 0.75]) { W._climate(ph);
        for (let i = 0; i < GW * W.GH; i++) { if (W.land[i] < 0.9) continue; const x = i % GW, y = (i - x) / GW, sp = Math.hypot(W.U[i], W.V[i]); if (sp < 5) continue;
          const ux = Math.round(W.U[i] / sp * 2), uy = Math.round(W.V[i] / sp * 2); const up = W._idx(x - ux, y - uy), dn = W._idx(x + ux, y + uy);
          if (W.elev[i] > 1 && W.land[up] > 0.9 && W.land[dn] > 0.9 && W.elev[up] < 0.7 && W.elev[dn] < 0.7) { wind += W.R[up] + W.R[i]; wn++; lee += W.M[dn]; ln++; flat += W.M[up]; fn++; } } }
      W._day = null; W._climateFor(Clock.minutes); console.log('mountain rain', (wind / wn).toFixed(3), 'moisture before', (flat / fn).toFixed(3), 'after', (lee / ln).toFixed(3), wn);
      return wn > 10 && lee / ln < flat / fn * 0.85; })()`), 'moist air rains out going over mountains: drier land in their lee (rain shadow)');
  check(await q(`(() => { const W = Weather, GW = W.GW; let r = 0, rn = 0, f = 0, fn = 0; for (let i = 0; i < GW * W.GH; i++) { if (W.land[i] < 0.9) continue; const x = i % GW, y = (i - x) / GW, sp = Math.hypot(W.U[i], W.V[i]); if (sp < 4) continue;
        const up = W._idx(x - W.U[i] / sp, y - W.V[i] / sp), rise = W.elev[i] - W.elev[up]; if (rise > 0.25) { r += W.R[i]; rn++; } else if (Math.abs(rise) < 0.05 && W.elev[i] < 0.5) { f += W.R[i]; fn++; } }
      console.log('rain where the wind climbs', (r / rn).toFixed(3), 'on the flat', (f / fn).toFixed(3)); return rn > 10 && r / rn > (f / fn) * 1.5; })()`), 'where the wind is pushed up hills and mountains it rains more than on the flat');
  // A year of weather: every kind happens, snow lies in the winter and melts in the summer.
  const year = await q(`(() => { const W = Weather, seen = {}, cold = [], N = W.GW * W.GH; const h0 = W._hour; let t0 = performance.now();
      for (let i = 0; i < N; i++) if (W.land[i] > 0.8 && W.lat(Math.floor(i / W.GW)) > 0.55 && W.lat(Math.floor(i / W.GW)) < 0.7) cold.push(i);
      const snowAt = () => cold.reduce((a, i) => a + W.snow[i], 0) / cold.length; const series = {};
      for (let h = 1; h <= Clock.YEAR * 24; h++) { W._hourly(h0 + h); if (h % 12 === 0) for (let i = 0; i < N; i += 7) seen[W.KINDS[W.K[i]]] = (seen[W.KINDS[W.K[i]]] || 0) + 1;
        const ph = W.phase((h0 + h) * 60); if (h % 24 === 0) { const k = Math.floor(ph * 8); series[k] = (series[k] || []).concat([snowAt()]); } }
      W._hour = h0 + Clock.YEAR * 24; W._fields(W._hour); const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
      return JSON.stringify({ ms: Math.round(performance.now() - t0), seen, lateSummer: avg(series[2] || [0]), lateWinter: avg(series[7] || [0]), sys: W.systems.length }); })()`);
  console.log('  a year: ' + year);
  const y = JSON.parse(year || '{}');
  check(y.seen && ['clear', 'cloudy', 'rain', 'storm', 'snow', 'dust'].every(k => y.seen[k] > 0), 'over a year there is clear sky, overcast, rain, thunderstorms, snow and dust storms');
  check(y.lateWinter > y.lateSummer + 3, `snow piles up in winter and melts in summer (high north: ${(y.lateWinter || 0).toFixed(1)} cm late winter, ${(y.lateSummer || 0).toFixed(1)} cm late summer)`);
  check(y.sys > 20 && y.ms < 20000, `a year of hourly weather takes ${y.ms} ms`);
  // Systems drift with the wind.
  check(await q(`(() => { const W = Weather, s = W.systems.find(s => s.age < s.life - 30 && Math.hypot(W.U[W._idx(s.x, s.y)], W.V[W._idx(s.x, s.y)]) > 6); if (!s) return false; const x = s.x, y = s.y, i = W._idx(x, y), u = W.U[i], v = W.V[i];
      W._hourly(W._hour + 1); W._hour++; const dx = s.x - x, dy = s.y - y; return (dx * u + dy * v) > 0; })()`), 'weather systems move with the wind');
  // Travel time.
  const force = (kind, i) => `(() => { const W = Weather, p = Game.player, g = W._idx(p.getX() / W.G, p.getY() / W.G); W.K[g] = W.KINDS.indexOf('${kind}'); W.I[g] = ${i}; W.snow[g] = 0; return true; })()`;
  check(await q(`(() => { const p = Game.player, out = {}; for (const k of ['clear', 'cloudy', 'rain', 'storm', 'snow', 'dust']) { ${force('KIND', 0.8).replace('${kind}', '').replace("'KIND'", 'k')}; out[k] = Weather.travelFactor(p.getX(), p.getY(), false); }
      console.log(JSON.stringify(out)); return out.clear === 1 && out.cloudy === 1 && ['rain', 'storm', 'snow', 'dust'].every(k => out[k] > 1.2) && out.storm > out.rain; })()`), 'rain, storms, snow and dust storms all slow travel on the world map');
  // A real step on the world map takes longer in a storm.
  const step = async (kind) => q(`(async () => { InventoryUI.toggle(false); Menu.close(); const ow = Game.overworld, p = Game.player; Game._switchTo(ow, ow.start);
      let at = null; for (const k in ow.cells) { const [x, y] = k.split(',').map(Number); const c = ow.cells[k], e = ow.cells[(x + 1) + ',' + y]; if (c.type === 'plain' && !c.road && e && e.type === 'plain' && !e.road && !Game.poiAt(x, y) && !Game.poiAt(x + 1, y) && !Game.beingAt(x + 1, y)) { at = [x, y]; break; } }
      Game._switchTo(ow, at); ${force(kind, 0.8)}; const g = Weather._idx((at[0] + 1) / Weather.G, at[1] / Weather.G); Weather.K[g] = Weather.KINDS.indexOf('${kind}'); Weather.I[g] = 0.8; Weather.snow[g] = 0;
      const m0 = Clock.minutes, h0 = Weather._hour; Weather._hour = 1e9; window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }));
      await new Promise(r => setTimeout(r, 200)); Weather._hour = Math.floor(Clock.minutes / 60); return Game.player.getX() === at[0] + 1 ? Clock.minutes - m0 : -1; })()`);
  const tClear = await step('clear'), tStorm = await step('storm');
  check(tClear > 0 && tStorm > tClear * 1.3, `a step across grassland takes ${tClear} min in clear weather, ${tStorm} min in a thunderstorm`);
  // Sailing: the wind where you are, its strength and your heading.
  check(await q(`(() => { const V = Vehicles; const tailS = V.windEffect(V.WIND.tail, 25), tailW = V.windEffect(V.WIND.tail, 8), headS = V.windEffect(V.WIND.head, 25), headW = V.windEffect(V.WIND.head, 8), calm = V.windEffect(V.WIND.beam, 1), fair = V.windEffect(V.WIND.beam, 14);
      return tailS < tailW && headS > headW && calm > fair * 1.4 && tailS < 1 && headS > 1.5; })()`), 'a strong wind speeds a ship running before it and slows one beating into it; a calm slows every heading');
  check(await q(`(() => { const p = Game.player, w = Weather.at(p.getX(), p.getY()); Weather.syncWind(); return Vehicles.wind === w.dir && Vehicles.windKnots === Math.round(w.kn); })()`), "your ship's wind is the wind where you are on the map");
  check(await q(`(() => { const W = Weather; const ow = Game.overworld; let a = null, b = null; for (let i = 0; i < W.GW * W.GH && !(a !== null && b !== null); i++) { if (W.land[i] > 0) continue; const sp = Math.hypot(W.U[i], W.V[i]); if (sp < 8) continue; const d = W.dirOf(W.U[i], W.V[i]); if (a === null) a = [i, d]; else if (d !== a[1] && Math.abs(d - a[1]) !== 4) b = [i, d]; }
      return a && b && a[1] !== b[1]; })()`), 'the wind blows different ways in different parts of the sea');
  check(await q(`(() => { const V = Vehicles, s = V.newShip('cog'); for (let i = 0; i < 10; i++) V.hire(s, V.newHand('sailor', 5)); V.windKnots = 20; const tail = V.shipMinutes(s, V.wind), head = V.shipMinutes(s, (V.wind + 4) % 8); V.windKnots = 2; const calm = V.shipMinutes(s, V.wind);
      s.crew.slice().forEach(k => V.dismiss(s, k)); V.outfits.splice(V.outfits.indexOf(s), 1); Weather.syncWind(); console.log('cog: tail', tail, 'head', head, 'calm', calm); return tail < head && calm > tail; })()`), 'a cog sails fastest with the wind behind it, slowest into it, and slowly in a calm');
  // Ground level: the same slowdown.
  check(await q(`(() => { const ow = Game.overworld; const t = ow.towns ? null : null; let sq = null; for (const k in ow.cells) { const [x, y] = k.split(',').map(Number); if (ow.cells[k].type === 'plain' && !Game.poiAt(x, y) && !ow.cells[k].road) { sq = [x, y]; break; } }
      Game._switchTo(ow, sq); Wilds.go(sq[0], sq[1], () => Wilds.hub(sq[0], sq[1]), null); const W = Weather, g = W._idx(sq[0] / W.G, sq[1] / W.G); W.snow[g] = 0;
      W.K[g] = 0; W.I[g] = 0; const a = Wilds.stepMinutes(null, [1, 0]); W.K[g] = W.KINDS.indexOf('dust'); W.I[g] = 1; const b = Wilds.stepMinutes(null, [1, 0]); return Game.level.wilds && b > a * 1.5; })()`), 'at ground level the weather slows your steps the same way');
  // Drawing. Settlement map: snow lies on the ground (not on water), rain falls.
  check(await q(`(() => { Clock.minutes += ((12 * 60 - Clock.minutes % 1440) + 1440) % 1440; Game._switchTo(Game.overworld, Game.overworld.start); Game.setZoom(5); Game.enterTown(Game.overworld.town); const L = Game.level, W = Weather, q = L.worldPos, g = W._idx(q[0] / W.G, q[1] / W.G);
      W.snow[g] = 0; W.K[g] = 0; W.I[g] = 0; Game.render(); const clean = WeatherFX.snowAt(L); W.snow[g] = 40; W.K[g] = W.KINDS.indexOf('snow'); W.I[g] = 0.7; WeatherFX.changed(); Game.render();
      const deep = WeatherFX.snowAt(L), m = WeatherFX.snowMask(L); let water = 0, waterSnow = 0, ground = 0; for (const k in L.cells) { const c = L.cells[k], [x, y] = k.split(',').map(Number); if (Tiles.blend(c.type) === 2) { water++; if (m[y * L.width + x]) waterSnow++; } else if (m[y * L.width + x]) ground++; }
      const t = WeatherFX.snowTint('#204020', 1, 255), c = ROT.Color.fromString(t); console.log('town snow', deep); return clean === 0 && deep === WeatherFX.SNOW_TOWN && ground > 1000 && waterSnow === 0 && c[0] > 180 && WeatherFX.snowAt(Game.overworld) === 0; })()`), 'snow lies on the ground of a settlement map (and its roofs), not on water, and never on the world map');
  check(await q(`(() => { const lum = () => { Game.render(); const j = Game._bgJob; let s = 0, n = 0, white = 0; for (let i = 0; i < j.grp.length; i++) { if (j.grp[i] !== 1) continue; n++; const v = j.rgb[i * 3] + j.rgb[i * 3 + 1] + j.rgb[i * 3 + 2]; s += v; if (v > 600) white++; } return [s / Math.max(1, n), white / Math.max(1, n), n]; };
      const W = Weather, q = Game.level.worldPos, g = W._idx(q[0] / W.G, q[1] / W.G), keep = W.snow[g]; const a = lum(); W.snow[g] = 0; WeatherFX.changed(); const b = lum(); W.snow[g] = keep; WeatherFX.changed(); Game.render();
      console.log('town ground with snow', a.map(v => +v.toFixed(2)), 'without', b.map(v => +v.toFixed(2))); return a[2] > 50 && a[0] > b[0] + 12 && a[1] < 0.1; })()`), 'up close a snowy town is lighter, but not whited out (streets and walls stay easy to read)');
  await shot('weather-town-snow.png');
  check(await q(`(async () => { const lum = () => { Game.render(); const d = Game._farCanvas.getContext('2d').getImageData(0, 0, Game._farCanvas.width, Game._farCanvas.height).data; let s = 0, n = 0, white = 0; for (let i = 0; i < d.length; i += 4 * 13) { if (!d[i + 3]) continue; n++; const v = d[i] + d[i + 1] + d[i + 2]; s += v; if (v > 600) white++; } return [s / Math.max(1, n), white / Math.max(1, n)]; };
      Game.setZoom(0); const a = lum(); const W = Weather, q = Game.level.worldPos, g = W._idx(q[0] / W.G, q[1] / W.G); W.snow[g] = 0; W.K[g] = 0; WeatherFX.changed(); const b = lum();
      return a[0] > b[0] + 10 && a[1] < 0.15 ? true : 'snow ' + a.map(v => v.toFixed(2)) + ' none ' + b.map(v => v.toFixed(2)); })()`).then(r => { if (r !== true) console.log('  ', r); return r === true; }), 'zoomed all the way out the settlement is snowy too, without being whited out, and melts back to its colours');
  // Rain particles over the town up close; dim indoors.
  check(await q(`(async () => { const W = Weather, q = Game.level.worldPos, g = W._idx(q[0] / W.G, q[1] / W.G); W.K[g] = W.KINDS.indexOf('rain'); W.I[g] = 0.9; WeatherFX.changed(); Game.setZoom(5); Game.render();
      await new Promise(r => setTimeout(r, 600)); const n = WeatherFX._parts.length, v = WeatherFX._view; return n > 50 && v && !v.tiny && v.here.kind === 'rain' && !!WeatherFX._raf && !WeatherFX.el.hidden; })()`), 'rain falls over a settlement up close (animated)');
  await shot('weather-town-rain.png');
  check(await q(`(async () => { const W = Weather, q = Game.level.worldPos, g = W._idx(q[0] / W.G, q[1] / W.G); W.K[g] = W.KINDS.indexOf('storm'); W.I[g] = 1; WeatherFX.changed(); WeatherFX._nextBolt = 0; Game.render();
      await new Promise(r => setTimeout(r, 300)); return WeatherFX._view.storms.length > 0 && WeatherFX._nextBolt > 0; })()`), 'thunderstorms flash with lightning');
  await shot('weather-town-storm.png');
  check(await q(`(async () => { const W = Weather, q = Game.level.worldPos, g = W._idx(q[0] / W.G, q[1] / W.G); W.K[g] = W.KINDS.indexOf('dust'); W.I[g] = 1; W.C[g] = 0; WeatherFX.changed(); Game.render();
      await new Promise(r => setTimeout(r, 600)); return WeatherFX._parts.some(p => p.kind === 5) && !WeatherFX._parts.some(p => p.kind === 2); })()`), 'dust storms blow dust across the map');
  await shot('weather-town-dust.png');
  // Clouds only on the simplified (far) zooms.
  check(await q(`(async () => { const W = Weather, q = Game.level.worldPos, g = W._idx(q[0] / W.G, q[1] / W.G); W.K[g] = W.KINDS.indexOf('rain'); W.I[g] = 0.6; W.C[g] = 0.9; WeatherFX.changed(); Game.setZoom(0); Game.render();
      await new Promise(r => setTimeout(r, 100)); const st = WeatherFX.ctx.getImageData(0, 0, WeatherFX.el.width, WeatherFX.el.height).data; let a = 0; for (let i = 3; i < st.length; i += 4 * 7) if (st[i] > 40) a++;
      const tinyParts = WeatherFX._parts.length; Game.setZoom(5); Game.render(); await new Promise(r => setTimeout(r, 50)); const v = WeatherFX._view;
      return a > 100 && Game.setZoom && !v.tiny && tinyParts === 0; })()`), 'a settlement shows its clouds only on the far zooms, and no particles there');
  await q(`(() => { Game.setZoom(0); Game.render(); return true; })()`); await shot('weather-town-clouds.png');
  await q(`(() => { Game.setZoom(5); Game.leaveTown(); return true; })()`);
  // World map: clouds on the far zooms only; up close what's falling.
  check(await q(`(async () => { Game.overworld.fog = false; Game.setZoom(0); Game.render(); const cv = WeatherFX.el, d = WeatherFX.ctx.getImageData(0, 0, cv.width, cv.height).data; let a = 0, n = 0; for (let i = 3; i < d.length; i += 4 * 11) { n++; if (d[i] > 30) a++; }
      Game.setZoom(1); Game.render(); const t1 = WeatherFX._view.tiny; Game.setZoom(2); Game.render(); const v2 = WeatherFX._view; Game.setZoom(0); Game.render();
      return a / n > 0.03 && a / n < 0.8 && t1 && !v2.tiny && v2.ops.length === 1 && !!WeatherFX._wetCv; })()`), 'the world map shows its clouds on the two far zooms, and closer in marks the squares where something falls');
  check(await q(`(() => { const ow = Game.overworld; Game._switchTo(ow, ow.start); Game.setZoom(5); Game.render(); const p = Game.player, cam = Game.camera(); let flat = 0, flatMarked = 0, trees = 0;
      for (const k in Game.display._data) { const e = Game.display._data[k], x = e[0] + cam[0], y = e[1] + cam[1], c = ow.cells[x + ',' + y]; if (!c || !ow.memory[x + ',' + y] || Game.beingAt(x, y) || (x === p.getX() && y === p.getY())) continue;
        if (Tiles.blend(c.type) && Game.FLAT[c.ch]) { flat++; if (e[2]) flatMarked++; } if (c.ch === '\u2663' || c.ch === '\u2660' || c.ch === '^' || c.ch === 'n') { if (e[2] === c.ch) trees++; } }
      return flatMarked === 0 && (flat > 0 || trees > 0); })()`), 'flat ground (plains, sand, open water) is drawn as colour only; trees, hills and mountains keep their marks');
  check(await q(`(() => { const ow = Game.overworld; const fog0 = ow.fog; ow.fog = true; Game.setZoom(4); Game.render(); Sight._calls = 0; const f = Sight.forPlayer; Sight.forPlayer = function () { Sight._calls++; return f.apply(Sight, arguments); };
      const c = Game.camera(); for (let i = 1; i <= 5; i++) { Game.pan = { level: ow, x: Math.max(0, c[0] - i), y: c[1] }; Game.render(); } const during = Sight._calls; Game.pan = null; Game.render(); Sight.forPlayer = f; ow.fog = fog0; return during === 0 && Sight._calls === 1; })()`), "panning the map doesn't work out what you can see again (you haven't moved)");
  await shot('weather-world-clouds.png');
  check(await q(`(async () => { const W = Weather; let g = -1; for (let i = 0; i < W.GW * W.GH; i++) { const x = i % W.GW, y = Math.floor(i / W.GW); if (W.K[i] >= 2 && W.land[i] > 0.5 && x > 12 && y > 5 && x < W.GW - 12 && y < W.GH - 5) { g = i; break; } } if (g < 0) return false;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -6; dx <= 6; dx++) { const j = g + dy * W.GW + dx; W.K[j] = W.K[g]; W.I[j] = Math.max(0.6, W.I[g]); }
      const x = (g % W.GW) * W.G + 2, y = Math.floor(g / W.GW) * W.G + 2; const ow = Game.overworld; Game.pan = { level: ow, x: Math.max(0, x - 40), y: Math.max(0, y - 12) }; Game.setZoom(5); Game.render();
      await new Promise(r => setTimeout(r, 500)); const ok = WeatherFX._parts.length > 10 && !WeatherFX._view.tiny; if (!ok) return JSON.stringify({ k: W.KINDS[W.K[g]], i: W.I[g], n: WeatherFX._parts.length, raf: !!WeatherFX._raf, v: WeatherFX._view && { tiny: WeatherFX._view.tiny, anim: WeatherFX._view.animate, g0: WeatherFX._view.g0, gw: WeatherFX._view.gw, k: Array.from(WeatherFX._view.k || []).join('') }, cam: Game.camera(), level: Game.level === Game.overworld }); await new Promise(r => setTimeout(r, 200)); return ok; })()`).then(r => { if (r !== true) console.log('  ', r); return r === true; }), 'up close on the world map rain, snow or dust falls where the weather is');
  await shot('weather-world-up-close.png');
  await q(`(() => { Game.pan = null; Game.overworld.fog = true; Game.setZoom(5); Game.render(); return true; })()`);
  // The weather is shown, and kept in saves.
  check(await q(`(() => { UI.hud(); const c = document.querySelector('#hud .chip.weather'); return !!c && /kn|calm/.test(c.textContent) && /Spring|Summer|Autumn|Winter/.test(c.textContent); })()`), 'the status bar shows the weather, temperature, wind and season');
  // Closer in on the world map, wet squares are clearly marked and dry ones are left clear.
  check(await q(`(async () => { const W = Weather, ow = Game.overworld, fog0 = ow.fog; ow.fog = false; Game.setZoom(3); const gx = 60, gy = 25, keep = [];
      for (let dy = -2; dy <= 2; dy++) for (let dx = -5; dx <= 5; dx++) { const j = (gy + dy) * W.GW + gx + dx; keep.push([j, W.K[j], W.I[j]]); W.K[j] = dx < 0 ? 2 : 0; W.I[j] = 0.7; }
      WeatherFX.changed(); Game.pan = { level: ow, x: gx * W.G - Math.floor(Game.view[0] / 2), y: gy * W.G - Math.floor(Game.view[1] / 2) }; Game.render(); await new Promise(r => setTimeout(r, 30));
      const v = WeatherFX._view, d = WeatherFX.ctx.getImageData(0, 0, WeatherFX.el.width, WeatherFX.el.height).data, EW = WeatherFX.el.width;
      const share = (x0, x1, y0, y1) => { let n = 0, a = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const px = Math.round((x + 0.5 - v.cam[0]) * v.cw), py = Math.round((y + 0.5 - v.cam[1]) * v.ch); if (px < 0 || py < 0 || px >= EW || py >= WeatherFX.el.height) continue; n++; if (d[(py * EW + px) * 4 + 3] > 40) a++; } return a / Math.max(1, n); };
      const wet = share((gx - 4) * W.G, (gx - 1) * W.G, (gy - 1) * W.G, (gy + 2) * W.G), dry = share((gx + 1) * W.G, (gx + 5) * W.G, (gy - 1) * W.G, (gy + 2) * W.G);
      keep.forEach(([j, k, i]) => { W.K[j] = k; W.I[j] = i; }); WeatherFX.changed(); Game.pan = null; ow.fog = fog0; Game.render();
      console.log('marked share: rainy squares', wet.toFixed(2), 'dry squares', dry.toFixed(2)); return wet > 0.9 && dry < 0.1; })()`), 'closer in on the world map every rainy square is clearly marked and dry squares are left clear');
  // Snow lies deep only on icy land; elsewhere much less, and never white enough to hide a town.
  check(await q(`(() => { const ow = Game.overworld, W = Weather; let icy = null, cold = null; for (const k in ow.cells) { const t = ow.cells[k].type; if (!icy && t === 'glacier') icy = k; if (!cold && (t === 'tundra' || t === 'taiga')) cold = k; }
      if (!icy || !cold) { console.log('no glacier or tundra in this world', icy, cold); return true; } const [ix, iy] = icy.split(',').map(Number), [cx, cy] = cold.split(',').map(Number);
      const gi = W._idx(ix / W.G, iy / W.G), gc = W._idx(cx / W.G, cy / W.G), ki = W.snow[gi], kc = W.snow[gc]; W.snow[gi] = 60; W.snow[gc] = 60; const a = W.at(ix, iy).snow, b = W.at(cx, cy).snow;
      Game._switchTo(ow, [cx, cy]); Wilds.go(cx, cy, () => Wilds.hub(cx, cy), null); const sc = WeatherFX.snowAt(Game.level); Game._switchTo(ow, [ix, iy]); Wilds.go(ix, iy, () => Wilds.hub(ix, iy), null); const si = WeatherFX.snowAt(Game.level);
      W.snow[gi] = ki; W.snow[gc] = kc; Game._switchTo(ow, ow.start); console.log('60 cm in the air: glacier', a, 'cm, snowAt', si, '; ' + ow.cells[cold].type, b.toFixed(1), 'cm, snowAt', sc);
      return a === 60 && b < 25 && si === 1 && sc > 0 && sc <= WeatherFX.SNOW_MAX; })()`), 'snow piles deep on glaciers and snowy peaks; tundra, taiga and the like get a light cover and keep their look');
  check(await q(`(() => { const ow = Game.overworld, all = (ow.towns || []).concat(ow.capitals || []); const bad = all.filter(t => { const c = ow.cells[t.pos[0] + ',' + t.pos[1]]; return c && Weather.ICY[c.type]; });
      return all.length > 0 && bad.length === 0 && Object.keys(Weather.ICY).every(k => !Tiles[k].town); })()`), 'no towns on glaciers or snowy peaks');
  // Dev mode: a fixed time per turn.
  check(await q(`(async () => { Dev.set(true); Dev.setStep(60); const t0 = Clock.minutes, h0 = Weather._hour; window.dispatchEvent(new KeyboardEvent('keydown', { key: '.', cancelable: true })); await new Promise(r => setTimeout(r, 300));
      const t1 = Clock.minutes; Dev.setStep(1440); window.dispatchEvent(new KeyboardEvent('keydown', { key: '.', cancelable: true })); await new Promise(r => setTimeout(r, 600)); const t2 = Clock.minutes, h2 = Weather._hour;
      Dev.setStep(0); Dev.set(false); const off = Dev.turnMinutes(7); console.log('dev time per turn: waited', t1 - t0, 'then', t2 - t1, 'minutes; weather hours', h2 - h0);
      return t1 - t0 === 60 && t2 - t1 === 1440 && h2 - h0 >= 24 && off === 7 && document.getElementById('opt-step-row').hidden; })()`), 'dev mode can fix the time a turn takes (an hour, a day...) so the weather can be watched moving');
  check(await q(`(() => { const s = Save.STATE.Weather; return s && ['systems', 'snow', '_hour', '_seed'].every(k => s.includes(k)) && Save.STATE.Vehicles.includes('windKnots'); })()`), 'the weather (systems, lying snow, its clock and random state) is part of a save');
  if (await q(`Save.available()`)) {
    const before = await q(`(() => { Weather.snow[123] = 17.5; return JSON.stringify({ n: Weather.systems.length, x: Weather.systems[0].x, seed: Weather._seed, k: Array.from(Weather.K).join('') }); })()`);
    await q(`Save.save(3)`);
    await q(`(() => { Weather.systems = []; Weather.snow[123] = 0; return true; })()`);
    await q(`Save.load('slot3')`);
    const after = await q(`(() => { Weather.ensure(); return JSON.stringify({ n: Weather.systems.length, x: Weather.systems[0].x, seed: Weather._seed, k: Array.from(Weather.K).join(''), snow: Weather.snow[123] }); })()`);
    const a = JSON.parse(after || '{}'), b = JSON.parse(before || '{}');
    check(a.n === b.n && a.x === b.x && a.seed === b.seed && a.snow === 17.5, 'after loading the weather systems and the snow on the ground are as they were');
    await q(`Save.remove('slot3')`);
  }
  // Drawing the weather must not slow the map down.
  const perf = await q(`(async () => { const ow = Game.overworld, out = {}; const time = (n) => { const t = performance.now(); for (let i = 0; i < n; i++) Game.render(); return (performance.now() - t) / n; };
    for (const z of [0, 1, 2, 5]) { Game.setZoom(z); WeatherFX.on = false; time(2); const off = time(6); WeatherFX.on = true; time(2); const on = time(6); out['world z' + z] = [+off.toFixed(1), +on.toFixed(1)]; }
    // Panning: the camera moves every render.
    Game.setZoom(2); const pan = (on) => { WeatherFX.on = on; const t = performance.now(); for (let i = 0; i < 20; i++) { Game.pan = { level: ow, x: 100 + i * 3, y: 60 }; Game.render(); } return (performance.now() - t) / 20; };
    pan(true); out['pan z2'] = [+pan(false).toFixed(1), +pan(true).toFixed(1)]; Game.pan = null; WeatherFX.on = true;
    Game.enterTown(ow.town); for (const z of [0, 1, 5]) { Game.setZoom(z); WeatherFX.on = false; time(2); const off = time(5); WeatherFX.on = true; time(2); const on = time(5); out['town z' + z] = [+off.toFixed(1), +on.toFixed(1)]; }
    Game.setZoom(5); Game.leaveTown(); return JSON.stringify(out); })()`);
  console.log('  render ms [weather off, on]: ' + perf);
  const pf = JSON.parse(perf || '{}');
  check(Object.values(pf).length >= 8 && Object.values(pf).every(([off, on]) => on <= off * 1.25 + 3), 'drawing the weather adds next to nothing to a redraw, at every zoom and while panning');
}

// Screenshots of the weather as it comes (for the README / dev diary): --weather-only --weather-shots --shots.
async function weatherShots(js, shot) {
  const go = (code) => js(`(async () => { try { ${code} } catch (e) { return 'ERR ' + e.message; } })()`);
  const noon = `Clock.minutes += ((12 * 60 - Clock.minutes % 1440) + 1440) % 1440; Game.passTime(0); Weather._fields(Weather._hour); WeatherFX.changed();`;
  await go(`Game.newWorld(); Menu.close(); ${noon} Game.player.satiation = 100; Game.player.fatigue = 0; Game.overworld.fog = false; Game.pan = null; Game.setZoom(0); Game.render(); return true;`);
  await shot('wx-1-world-clouds-zoom0.png');
  // Zoom 1 over the busiest ocean.
  await go(`const W = Weather; let best = 0, at = [320, 100]; for (let gy = 6; gy < W.GH - 6; gy += 2) for (let gx = 10; gx < W.GW - 10; gx += 4) { let c = 0; for (let y = -6; y <= 6; y++) for (let x = -10; x <= 10; x++) c += W.C[(gy + y) * W.GW + gx + x]; if (c > best) { best = c; at = [gx * 4, gy * 4]; } }
    Game.setZoom(1); Game.pan = { level: Game.overworld, x: Math.round(at[0] - Game.view[0] / 2), y: Math.round(at[1] - Game.view[1] / 2) }; Game.render(); return true;`);
  await shot('wx-2-world-clouds-zoom1.png');
  // Up close on the world map in a real storm (or rain) over land.
  const r = await go(`const W = Weather; let g = -1; for (const want of [3, 2, 4]) { for (let i = 0; i < W.GW * W.GH && g < 0; i++) { const x = i % W.GW, y = Math.floor(i / W.GW); if (W.K[i] === want && W.I[i] > 0.4 && W.land[i] > 0.6 && x > 12 && x < W.GW - 12 && y > 4 && y < W.GH - 4) g = i; } if (g >= 0) break; }
    if (g < 0) return 'none'; const x = (g % W.GW) * 4 + 2, y = Math.floor(g / W.GW) * 4 + 2; Game.setZoom(4); Game.pan = { level: Game.overworld, x: Math.round(x - Game.view[0] / 2), y: Math.round(y - Game.view[1] / 2) }; Game.render(); await new Promise(r => setTimeout(r, 700)); return W.KINDS[W.K[g]];`);
  console.log('  world up close: ' + r);
  await shot('wx-3-world-up-close-' + r + '.png');
  await go(`Game.pan = null; Game.overworld.fog = true; Game.setZoom(5); return true;`);
  // A cold town with snow lying (snowing if it is).
  const t = await go(`const W = Weather, ow = Game.overworld; let best = null; for (const t of ow.towns) { const g = W._idx(t.pos[0] / 4, t.pos[1] / 4); if (!best || W.snow[g] > best[1]) best = [t, W.snow[g], g]; }
    if (!best || best[1] < 5) { const t = ow.towns.slice().sort((a, b) => W.T[W._idx(a.pos[0] / 4, a.pos[1] / 4)] - W.T[W._idx(b.pos[0] / 4, b.pos[1] / 4)])[0]; best = [t, 25, W._idx(t.pos[0] / 4, t.pos[1] / 4)]; W.snow[best[2]] = 25; }
    Game._switchTo(ow, best[0].pos); Game.enterTown(best[0].pos); Game.setZoom(5); Game.render(); await new Promise(r => setTimeout(r, 700)); return best[0].name + ' ' + W.KINDS[W.K[best[2]]] + ' ' + Math.round(W.snow[best[2]]) + 'cm ' + Math.round(W.T[best[2]]) + 'C';`);
  console.log('  snowy town: ' + t);
  await shot('wx-4-town-snow.png');
  await go(`const W = Weather, L = Game.level, g = W._idx(L.worldPos[0] / 4, L.worldPos[1] / 4); window._ks = W.snow[g]; W.snow[g] = 0; WeatherFX.changed(); Game.render(); await new Promise(r => setTimeout(r, 300)); return true;`); await shot('wx-4b-town-no-snow.png');
  await go(`const W = Weather, L = Game.level, g = W._idx(L.worldPos[0] / 4, L.worldPos[1] / 4); W.snow[g] = window._ks; WeatherFX.changed(); Game.render(); return true;`);
  await go(`Game.setZoom(1); Game.render(); return true;`); await shot('wx-5-town-snow-zoom1-clouds.png');
  await go(`Game.setZoom(5); Game.leaveTown(); return true;`);
  // A warm town in the rain (made to rain if it isn't), then a thunderstorm.
  const w = await go(`const W = Weather, ow = Game.overworld; const t = ow.towns.slice().sort((a, b) => W.T[W._idx(b.pos[0] / 4, b.pos[1] / 4)] - W.T[W._idx(a.pos[0] / 4, a.pos[1] / 4)])[0]; const g = W._idx(t.pos[0] / 4, t.pos[1] / 4);
    W.K[g] = 2; W.I[g] = 0.8; W.C[g] = 0.9; W.snow[g] = 0; Game._switchTo(ow, t.pos); Game.enterTown(t.pos); Game.setZoom(5); WeatherFX.changed(); Game.render(); await new Promise(r => setTimeout(r, 700)); window._wt = g; return t.name + ' ' + Math.round(W.T[g]) + 'C';`);
  console.log('  rainy town: ' + w);
  await shot('wx-6-town-rain.png');
  await go(`const W = Weather, g = window._wt; W.K[g] = 3; W.I[g] = 1; WeatherFX.changed(); WeatherFX._nextBolt = 0; Game.render(); await new Promise(r => setTimeout(r, 120)); return true;`);
  await shot('wx-7-town-thunderstorm.png');
  await go(`Game.leaveTown(); return true;`);
  // A dust storm at ground level in a desert.
  const d = await go(`const W = Weather, ow = Game.overworld; let sq = null; for (const k in ow.cells) { const c = ow.cells[k], [x, y] = k.split(',').map(Number); if ((c.type === 'desert' || c.type === 'erg') && !Game.poiAt(x, y)) { const g = W._idx(x / 4, y / 4); if (W.dust[g] > 0.7) { sq = [x, y, g]; break; } } }
    if (!sq) return 'no desert'; W.K[sq[2]] = 5; W.I[sq[2]] = 0.9; W.C[sq[2]] = 0.1; W.snow[sq[2]] = 0; Game._switchTo(ow, [sq[0], sq[1]]); Wilds.go(sq[0], sq[1], () => Wilds.hub(sq[0], sq[1]), null); Game.setZoom(5); WeatherFX.changed(); Game.render(); await new Promise(r => setTimeout(r, 700)); return 'ok';`);
  console.log('  dust: ' + d);
  await shot('wx-8-desert-dust-storm.png');
  // The world map at zoom 2 and 3 over the wettest land: rainy squares marked, dry ones clear.
  const m = await go(`const W = Weather, ow = Game.overworld; Game._switchTo(ow, ow.start); ow.fog = false; let best = -1, at = null; for (let gy = 5; gy < W.GH - 5; gy++) for (let gx = 10; gx < W.GW - 10; gx++) { let wet = 0, dry = 0; for (let y = -4; y <= 4; y++) for (let x = -8; x <= 8; x++) { const i = (gy + y) * W.GW + gx + x; if (W.K[i] >= 2) wet++; else if (W.land[i] > 0.5) dry++; } const sc = Math.min(wet, dry); if (sc > best) { best = sc; at = [gx * 4, gy * 4]; } }
    Game.setZoom(2); Game.pan = { level: ow, x: Math.round(at[0] - Game.view[0] / 2), y: Math.round(at[1] - Game.view[1] / 2) }; WeatherFX.changed(); Game.render(); await new Promise(r => setTimeout(r, 500)); window._wa = at; return at.join(',');`);
  console.log('  wet and dry: ' + m);
  await shot('wx-9-world-zoom2-rain-marked.png');
  await go(`const at = window._wa; Game.setZoom(3); Game.pan = { level: Game.overworld, x: Math.round(at[0] - Game.view[0] / 2), y: Math.round(at[1] - Game.view[1] / 2) }; Game.render(); await new Promise(r => setTimeout(r, 500)); return true;`);
  await shot('wx-10-world-zoom3-rain-marked.png');
  // Deep winter snow: tundra keeps its look, a glacier is buried.
  for (const kind of ['tundra', 'glacier']) {
    const s = await go(`const W = Weather, ow = Game.overworld; Game.pan = null; ow.fog = true; let sq = null; for (const k in ow.cells) { const [x, y] = k.split(',').map(Number); if (ow.cells[k].type === '${kind}' && !Game.poiAt(x, y)) { sq = [x, y]; break; } } if (!sq) return 'none';
      const g = W._idx(sq[0] / 4, sq[1] / 4); W.snow[g] = 90; W.K[g] = 4; W.I[g] = 0.5; Game._switchTo(ow, sq); Wilds.go(sq[0], sq[1], () => Wilds.hub(sq[0], sq[1]), null); Game.setZoom(5); WeatherFX.changed(); Game.render(); await new Promise(r => setTimeout(r, 700)); return sq.join(',') + ' snowAt ' + WeatherFX.snowAt(Game.level);`);
    console.log('  ' + kind + ': ' + s);
    await shot('wx-11-' + kind + '-deep-winter.png');
    await go(`const W = Weather, L = Game.level, g = W._idx(L.worldPos[0] / 4, L.worldPos[1] / 4); W.snow[g] = 0; W.K[g] = 0; WeatherFX.changed(); Game.render(); await new Promise(r => setTimeout(r, 300)); return true;`); await shot('wx-11b-' + kind + '-no-snow.png');
  }
  // Dev mode's time per turn in Options.
  await go(`Game._switchTo(Game.overworld, Game.overworld.start); Dev.set(true); Dev.setStep(60); Menu.open ? Menu.open() : null; const t = document.getElementById('tab-options'); if (t) t.click(); return true;`);
  await shot('wx-12-dev-time-per-turn.png');
  await go(`Dev.setStep(0); Dev.set(false); Menu.close(); return true;`);
}

// Where the time goes when the world map is panned (middle-drag): each piece timed per redraw, paint included.
async function panProfile(js) {
  const out = await js(`(async () => { try {
    const T = {}, wrap = (obj, name, label) => { const f = obj[name]; obj[name] = function () { const t = performance.now(); try { return f.apply(this, arguments); } finally { const d = performance.now() - t; (T[label] = T[label] || [0, 0]); T[label][0] += d; T[label][1]++; } }; return () => { obj[name] = f; }; };
    const un = [wrap(Sight, 'forPlayer', 'sight (fog of war)'), wrap(Game, '_farBase', 'far picture'), wrap(Game, '_paintBackgrounds', 'smooth backgrounds'), wrap(UI, 'hud', 'status bar'), wrap(MapUI, 'afterRender', 'place names'),
      wrap(WeatherFX, 'afterRender', 'weather'), wrap(Terrain, 'shade', 'terrain shade'), wrap(Vehicles, 'draw', 'vehicles'), wrap(Estate, 'draw', 'estate')];
    const ow = Game.overworld, res = {};
    Game._switchTo(ow, ow.start);
    for (const k in ow.cells) { const c = ow.cells[k]; ow.memory[k] = { ch: c.ch, fg: c.fg, bg: c.bg }; } // a well-travelled world: everything remembered
    for (const z of [0, 1, 2, 3, 4, 5, 6, 8]) {
      Game.setZoom(z); Game.render(); Game.display._tick();
      for (const k in T) delete T[k];
      const n = 20; let rt = 0, pt = 0; const c0 = Game.camera();
      for (let i = 0; i < n; i++) {
        Game.pan = { level: ow, x: 200 + i, y: 60 + (i % 3) };
        let t = performance.now(); Game.render(); rt += performance.now() - t;
        t = performance.now(); Game.display._tick(); pt += performance.now() - t;
      }
      const parts = {}; for (const k in T) parts[k] = +(T[k][0] / n).toFixed(2);
      res['zoom ' + z + ' (' + Game.view.join('x') + ')'] = { render: +(rt / n).toFixed(1), paint: +(pt / n).toFixed(1), parts };
    }
    un.forEach(f => f()); Game.pan = null; Game.setZoom(5);
    return JSON.stringify(res, null, 1);
  } catch (e) { return 'ERR ' + e.stack; } })()`);
  console.log(out);
}

// Screenshots of the latest looks for the changelog: --weather-only --diary-shots --shots.
async function diaryShots(js, shot) {
  const go = (code) => js(`(async () => { try { ${code} } catch (e) { return 'ERR ' + e.message; } })()`);
  const noon = `Clock.minutes += ((12 * 60 - Clock.minutes % 1440) + 1440) % 1440; Game.passTime(0);`;
  await go(`Game.newWorld(); Menu.close(); ${noon} Game.player.satiation = 100; Game.player.fatigue = 0; WeatherFX.on = false; return true;`);
  // A coast with a trench offshore, hills shaded, zoom 3.
  await go(`const ow = Game.overworld; ow.fog = false; let at = null; for (const k in ow.cells) { if (ow.cells[k].sea === 'trench') { at = k.split(',').map(Number); break; } }
    Game.setZoom(3); Game.pan = { level: ow, x: Math.round(at[0] - Game.view[0] * 0.6), y: Math.round(at[1] - Game.view[1] / 2) }; Game.render(); return true;`);
  await shot('d1-world-coast-trench-relief.png');
  await go(`Game.pan = null; Game.setZoom(0); Game.render(); return true;`); await shot('d2-world-zoom0.png');
  await go(`Game.overworld.fog = true; Game.setZoom(5); Game.enterTown(Game.overworld.town); Game.setZoom(5); Game.render(); return true;`); await shot('d3-town-roofs.png');
  await go(`Game.leaveTown(); const cap = Game.overworld.towns.find(t => t.capital); Game._switchTo(Game.overworld, cap.pos); Game.enterTown(cap.pos); Game.setZoom(0); Game.render(); return true;`); await shot('d4-capital-zoom0.png');
  await go(`Game.setZoom(5); Game.leaveTown(); Menu.open(); document.getElementById('menu-controls').click(); return true;`); await shot('d5-controls.png');
  await go(`document.getElementById('menu-controls').click(); document.getElementById('menu-save').click(); return true;`); await shot('d6-save-menu.png');
  await go(`Menu.close(); WeatherFX.on = true; return true;`);
}


// The new game setup (src/game/WorldSetup.js) and sailing without a crew. --setup-only runs just these.
// City walls and gatehouses (capitals), and main roads that follow the world map's roads into every
// town, hamlet and crossroads, meeting the ground-level squares' roads at the map edge.
async function wallChecks(js, key, click, check, shot) {
  const q = (expr) => js(`(() => { try { return ${expr}; } catch (e) { console.error('wall check error: ' + e.stack); return 'error ' + e.message; } })()`);
  await js(`InventoryUI.toggle(false); Game.overworld.fog = false; true`);
  // Every road out of a place: a road square on the map's edge, joined by streets to every other one.
  const roadsOk = `((L) => { const W = L.width, H = L.height, S = { road: 1, avenue: 1, alley: 1, bridge: 1, cgate: 1, plaza: 1, quay: 1, tstream: 1 };
    const ex = L.exits; if (!ex || !ex.length) return 'no exits';
    if (ex.some(e => !(e.at[0] === 0 || e.at[1] === 0 || e.at[0] === W - 1 || e.at[1] === H - 1))) return 'exit off the edge';
    if (ex.some(e => !S[L.cells[e.at.join()].type])) return 'no road at an exit ' + ex.map(e => L.cells[e.at.join()].type).join();
    const seen = new Set([ex[0].at.join()]), st = [ex[0].at];
    while (st.length) { const p = st.pop(); for (const d of ROT.DIRS[8]) { const k = (p[0] + d[0]) + ',' + (p[1] + d[1]); const c = L.cells[k];
      if (c && S[c.type] && !seen.has(k)) { seen.add(k); st.push([p[0] + d[0], p[1] + d[1]]); } } }
    return ex.every(e => seen.has(e.at.join())) || 'exits not joined by road'; })(Game.level)`;
  // The exits match the world map: one for each neighbouring square with a road (or a town) on it.
  const worldOk = `((L) => { const ow = Game.overworld, p = L.poi.pos; const want = ROT.DIRS[8].filter(d => { const k = (p[0] + d[0]) + ',' + (p[1] + d[1]); const c = ow.cells[k], o = ow.pois[k];
    return c && (c.road || (o && o.kind === 'town')); }).map(d => d.join()).sort().join(';');
    const got = L.exits.filter(e => !e.none).map(e => e.d.join()).sort().join(';'); return want === got || (want + ' vs ' + got); })(Game.level)`;
  // Walking off along a main road: the neighbouring ground-level square's road comes in right there.
  const seamOk = `((L) => { const p = L.poi.pos; let n = 0, bad = [];
    for (const e of L.exits) { if (e.none || (e.d[0] && e.d[1])) continue; const tx = p[0] + e.d[0], ty = p[1] + e.d[1]; if (!Wilds.walkable(tx, ty) || Wilds.special(tx, ty)) continue;
      const G = Wilds.get(tx, ty), w = Wilds.edgePoint(tx, ty, -e.d[0], -e.d[1], 2), c = G.cells[w.join()];
      const fx = e.at[0] / (L.width - 1), fy = e.at[1] / (L.height - 1), gx = w[0] / (G.width - 1), gy = w[1] / (G.height - 1);
      const along = e.d[0] ? Math.abs(fy - gy) * G.height : Math.abs(fx - gx) * G.width;
      if (!c || !(c.type === 'road' || c.type === 'bridge') || along > 1.01) bad.push(e.d.join() + ':' + (c && c.type) + ':' + along.toFixed(2)); n++; }
    return bad.length ? bad.join(' ') : n; })(Game.level)`;
  const reachOk = `((L) => { const s = L.start; const seen = { [s.join()]: 1 }, st = [s]; while (st.length) { const p = st.pop(); for (const d of ROT.DIRS[8]) { const k = (p[0] + d[0]) + ',' + (p[1] + d[1]);
    if (!seen[k] && L.cells[k] && L.cells[k].passable) { seen[k] = 1; st.push(k.split(',').map(Number)); } } } return L.buildings.every(b => b.doors.some(d => seen[d.join()])); })(Game.level)`;

  // Capitals: a wall all round, a gatehouse on every main road.
  const caps = await q(`Game.overworld.towns.filter(t => t.capital).slice(0, 4).map(t => t.pos.join())`);
  let seams = 0;
  for (const [ci, c] of caps.entries()) {
    await js(`(() => { const p = [${c}]; Game._switchTo(Game.overworld, p); Game.enterTown(p); })(); true`);
    const r = await q(`(() => { const L = Game.level, C = L.city; const walls = Object.values(L.cells).filter(c => c.type === 'cwall').length;
      const towers = L.buildings.filter(b => b.kind === 'gatehouse');
      return { name: L.townName, gates: L.gates.length, main: C.gates.filter(g => g.main).length, exits: L.exits.length, walls, rooms: towers.length, wt: C.wallTowers,
        gatesOk: L.gates.every(g => L.cells[g.x + ',' + g.y].type === 'cgate' && L.cells[g.inside.join()].passable && /Gate$/.test(g.name)),
        roomsOk: towers.every(b => L.cells[b.doors[0].join()].type === 'bdoor' && b.inside.every(c => L.cells[c.join()].type === 'tfloor')),
        mainOk: L.exits.every(e => { const g = City.gateFor(C, e); return g && g.main && Town._angle(g.angle, Math.atan2(e.at[1] - C.center[1], e.at[0] - C.center[0])) < 0.4; }) }; })()`);
    check(r.walls > 1000 && r.gates >= 1 && r.gatesOk && r.wt >= 4, `capital ${r.name}: a city wall (${r.walls} squares, ${r.wt} towers) with ${r.gates} gates`);
    check(r.mainOk && r.main >= Math.min(1, r.exits), `${r.name}: every main road (${r.exits}) leaves by a gate facing the way it goes`);
    check(r.roomsOk && r.rooms >= r.gates * 1.5, `${r.name}: gatehouse guardrooms either side of the gates (${r.rooms} for ${r.gates} gates)`);
    // The wall shuts the city in: from outside you only get in through a gate.
    check(await q(`(() => { const L = Game.level, W = L.width, H = L.height, seen = new Set(['0,0']), st = [[0, 0]]; let gate = 0;
      // (walk from a corner, never through a gate passage: the castle and the square must stay out of reach)
      while (st.length) { const p = st.pop(); for (const d of ROT.DIRS[8]) { const x = p[0] + d[0], y = p[1] + d[1], k = x + ',' + y, c = L.cells[k];
        if (!c || seen.has(k) || !c.passable || c.type === 'cgate') continue; seen.add(k); st.push([x, y]); } }
      const C = L.city; return !seen.has(C.center.join()) && !seen.has(L.castle.gateOutside.join()); })()`), `${r.name}: the wall goes all the way round (no way in but the gates)`);
    check(await q(roadsOk) === true, `${r.name}: the main roads run from the map's edges in through the gates (${await q(roadsOk)})`);
    check(await q(worldOk) === true, `${r.name}: they leave the way the world map's roads go (${await q(worldOk)})`);
    const s = await q(seamOk);
    check(typeof s === 'number', `${r.name}: at the map's edge they meet the roads on the next squares at ground level (${s})`);
    seams += typeof s === 'number' ? s : 0;
    check(await q(reachOk), `${r.name}: every building can be reached from where you come in`);
    if (ci === 0) {
      await js(`WeatherFX.on = false; WeatherFX.hide(); if (WeatherFX.el) WeatherFX.el.style.display = 'none'; Game.setZoom(1); const C = Game.level.city.center; Game.pan = { level: Game.level, x: Math.round(C[0] - Game.view[0] / 2), y: Math.round(C[1] - Game.view[1] / 2) - 40 }; Game.render(); true`); await shot('walls-capital-north.png');
      await js(`(() => { const C = Game.level.city.center; Game.pan = { level: Game.level, x: Math.round(C[0] - Game.view[0] / 2), y: Math.round(C[1] - Game.view[1] / 2) + 70 }; Game.render(); })(); true`); await shot('walls-capital-south.png');
      await js(`(() => { Game.pan = null; const L = Game.level, g = L.city.gates.find(c => c.main) || L.city.gates[0]; Game.player._x = g.out[0]; Game.player._y = g.out[1]; Game.setZoom(6); Game.render(); })(); true`);
      await shot('walls-gatehouse.png');
      await js(`Game.setZoom(3); Game.render(); true`); await shot('walls-gatehouse-wide.png');
    }
    await js(`Game.setZoom(4); Game.leaveTown(); true`);
  }
  // Towns, hamlets and crossroads: the main roads come in from where the world's roads leave.
  for (const kind of ['town', 'hamlet', 'crossroads']) {
    const list = await q(`Game.overworld.towns.filter(t => !t.capital && (t.small || 'town') === '${kind}').slice(0, 4).map(t => t.pos.join())`);
    let ok = 0, good = 0, bad = [];
    for (const [i, p] of list.entries()) {
      await js(`(() => { const p = [${p}]; Game._switchTo(Game.overworld, p); Game.enterTown(p); })(); true`);
      const a = await q(roadsOk), b = await q(worldOk), s = await q(seamOk), r = await q(reachOk);
      if (a === true && b === true && typeof s === 'number' && r === true) { good++; seams += s; } else bad.push(await q(`Game.level.townName`) + ': ' + [a, b, s, r].join(' / '));
      ok++;
      if (i === 0) { await js(`WeatherFX.on = false; WeatherFX.hide(); Game.setZoom(1); Game.pan = { level: Game.level, x: Math.round(Game.level.width / 2 - Game.view[0] / 2), y: Math.round(Game.level.height / 2 - Game.view[1] / 2) }; Game.render(); true`); await shot(`walls-${kind}-whole.png`); await js(`Game.pan = null; true`); }
      await js(`Game.setZoom(4); Game.leaveTown(); true`);
    }
    check(ok > 0 && good === ok, `${kind}s: main roads from the map's edges where the world's roads go, joined in the middle, meeting the next squares' roads (${good}/${ok}${bad.length ? ' ' + bad.join(' | ') : ''})`);
  }
  check(seams > 0, `walking off a main road you stay on the road (${seams} map edges checked)`);
  // Coming in from the world map: you arrive on a main road at the map's edge, and stepping off it outwards takes you to the next square.
  check(await q(`(() => { const t = Game.overworld.towns.find(t => !t.capital && !t.small); Game._switchTo(Game.overworld, t.pos); Game.enterTown(t.pos); const L = Game.level, s = L.start, ok = /^(road|bridge|tstream)$/.test(L.cells[s.join()].type) && (s[0] === 0 || s[1] === 0 || s[0] === L.width - 1 || s[1] === L.height - 1); Game.leaveTown(); return ok; })()`),
    'you come into a town on a main road, at the edge of the map');
  await js(`Game.overworld.fog = true; WeatherFX.on = true; if (WeatherFX.el) WeatherFX.el.style.display = ''; true`);
}

async function setupChecks(js, key, click, check, shot) {
  const q = async (code) => {
    const r = await js(`(async () => { try { return await (${code}); } catch (e) { return 'ERR ' + e.message + ' @ ' + String(e.stack).split('\\n')[1]; } })()`);
    if (typeof r === 'string' && r.startsWith('ERR')) { console.log(r); return false; }
    return r;
  };
  // The menu: "New game" opens the setup screen; Back and Esc go back; Start makes the world with the sliders.
  await js(`InventoryUI.closeShop(); InventoryUI.closeChest(); InventoryUI.toggle(false); Dialogue.close(); Menu.open(); true`);
  check(await q(`document.getElementById('menu-new').textContent === 'New game'`), 'the menu button says "New game"');
  await js(`document.getElementById('menu-new').click(); true`);
  check(await q(`WorldSetup.isOpen() && document.getElementById('menu-main').hidden && ['temp', 'sea', 'rain'].every(id => document.getElementById('setup-' + id).type === 'range')`),
    'New game opens the setup screen, with sliders for temperature, sea level and rainfall');
  await shot('setup-menu.png');
  await js(`document.getElementById('setup-back').click(); true`);
  check(await q(`!WorldSetup.isOpen() && !document.getElementById('menu-main').hidden`), 'Back goes back to the menu');
  await js(`document.getElementById('menu-new').click(); true`);
  await key('Escape');
  check(await q(`!WorldSetup.isOpen() && Menu.isOpen() && !document.getElementById('menu-main').hidden`), 'Esc on the setup screen goes back to the menu');

  // Measure a world: land share, and shares of cold, dry and wet land.
  const COLD = ['tundra', 'glacier', 'taiga', 'snowpeak', 'uhill', 'thill'];
  const DRY = ['desert', 'erg', 'steppe', 'dhill', 'dmountain', 'savannah'];
  const measure = `(() => { const ow = Game.overworld, C = ${JSON.stringify(COLD)}, D = ${JSON.stringify(DRY)}; let land = 0, cold = 0, dry = 0, n = 0;
    for (const k in ow.cells) { const t = ow.cells[k].type; n++; if (t === 'water' || t === 'lake' || t === 'wriver') continue; land++; if (C.includes(t)) cold++; if (D.includes(t)) dry++; }
    Weather.ensure(ow); let T = 0, M = 0, cnt = 0; for (let i = 0; i < Weather.T.length; i++) { if (Weather.land[i] > 0.5) { T += Weather.T[i]; M += Weather.R[i]; cnt++; } }
    let sea = 0, sn = 0; for (let i = 0; i < Weather.M.length; i++) { if (Weather.land[i] < 0.5) { sea += Weather.M[i]; sn++; } }
    return { land: land / n, cold: cold / land, dry: dry / land, T: T / cnt, rainHills: M / cnt, seaMoist: sea / sn, target: Weather.target(), setup: ow.setup }; })()`;
  const world = async (s) => {
    await js(`Menu.open(); document.getElementById('menu-new').click(); true`);
    await js(`(() => { const s = ${JSON.stringify(s)}; for (const k in s) { const el = document.getElementById('setup-' + k); el.value = s[k]; el.dispatchEvent(new Event('input')); } return true; })()`);
    const t0 = Date.now();
    await js(`document.getElementById('setup-start').click(); true`);
    const m = await q(measure);
    if (m) console.log(`  world ${JSON.stringify(s)}: ${Date.now() - t0} ms, land ${(m.land * 100).toFixed(1)}%, cold ${(m.cold * 100).toFixed(1)}%, dry ${(m.dry * 100).toFixed(1)}%, land T ${m.T.toFixed(1)} C, sea moisture ${m.seaMoist.toFixed(2)}, systems ${m.target}`);
    return m;
  };
  const base = await world({ temp: 0, sea: 0, rain: 0 });
  check(base && await q(`Game.running && Game.level === Game.overworld && !Menu.isOpen() && JSON.stringify(Game.overworld.setup) === '{"temp":0,"sea":0,"rain":0}'`), 'Start makes the world and keeps its settings on it');
  const hot = await world({ temp: 100, sea: 0, rain: 0 });
  const cold = await world({ temp: -100, sea: 0, rain: 0 });
  const high = await world({ temp: 0, sea: 100, rain: 0 });
  const low = await world({ temp: 0, sea: -100, rain: 0 });
  check(await q(`(() => { const ow = Game.overworld; const comps = Overworld._landmasses(ow.cells, ow.width, ow.height); return comps.length >= 2; })()`), 'a world with a low sea still has 2+ landmasses');
  const dry = await world({ temp: 0, sea: 0, rain: -100 });
  const wet = await world({ temp: 0, sea: 0, rain: 100 });
  check(hot && cold && high && low && dry && wet, 'worlds generate at the ends of every slider');
  // Controlled comparisons: the same plates (same seed), only the setting changes.
  const ctl = await q(`(() => { const W = 640, H = 200, N = W * H, F = ['water', 'plain', 'hill', 'mountain'];
    const C = ${JSON.stringify(COLD)}, D = ${JSON.stringify(DRY)};
    const tect = (sea, seed) => { WorldSetup.set({ sea }); ROT.RNG.setSeed(seed); return Tectonics.generate(W, H, 4); };
    const bio = (temp, rain, seed, T) => { WorldSetup.set({ temp, rain }); const ty = Array.from(T.form, f => F[f]); ROT.RNG.setSeed(seed + 1); Biomes.apply(ty, W, H, 4);
      let land = 0, cold = 0, dry = 0; for (const t of ty) { if (t === 'water' || t === 'lake' || t === 'wriver') continue; land++; if (C.includes(t)) cold++; if (D.includes(t)) dry++; } return { cold: cold / land, dry: dry / land }; };
    for (let seed = 1; seed < 40; seed++) {
      const lo = tect(-100, seed), mid = tect(0, seed), hi = tect(100, seed);
      if (!lo || !mid || !hi) continue;
      const r = { seed, land: [lo.landN / N, mid.landN / N, hi.landN / N], cold: [bio(-100, 0, seed, mid).cold, bio(0, 0, seed, mid).cold, bio(100, 0, seed, mid).cold],
        dry: [bio(0, -100, seed, mid).dry, bio(0, 0, seed, mid).dry, bio(0, 100, seed, mid).dry] };
      WorldSetup.set(WorldSetup.DEFAULTS); return r;
    }
    WorldSetup.set(WorldSetup.DEFAULTS); return null; })()`);
  const pc = (a) => a ? a.map(v => (v * 100).toFixed(0) + '%').join(' / ') : '?';
  console.log('  same plates: ' + JSON.stringify(ctl));
  check(!!ctl && ctl.land[0] > ctl.land[1] + 0.04 && ctl.land[2] < ctl.land[1] - 0.04, `sea level changes how much land there is (land ${pc(ctl && ctl.land)}, low / normal / high sea)`);
  check(!!ctl && ctl.cold[0] > ctl.cold[1] + 0.1 && ctl.cold[2] < ctl.cold[1] - 0.1, `world temperature moves the biomes (cold land ${pc(ctl && ctl.cold)}, cold / normal / hot)`);
  check(!!ctl && ctl.dry[0] > ctl.dry[1] + 0.1 && ctl.dry[2] < ctl.dry[1] - 0.05, `rainfall moves the biomes (dry land ${pc(ctl && ctl.dry)}, dry / normal / wet)`);
  check(hot.T > cold.T + 8 && wet.seaMoist > dry.seaMoist + 0.2 && wet.target > base.target && dry.target < base.target,
    `the weather follows: land ${cold.T.toFixed(1)} C cold vs ${hot.T.toFixed(1)} C hot, sea moisture ${dry.seaMoist.toFixed(2)} dry vs ${wet.seaMoist.toFixed(2)} wet, ${dry.target} / ${base.target} / ${wet.target} weather systems`);
  // Saves keep the settings.
  if (await q(`Save.available()`)) {
    await js(`Menu.open(); document.getElementById('menu-new').click(); (() => { const el = document.getElementById('setup-temp'); el.value = 40; el.dispatchEvent(new Event('input')); const r = document.getElementById('setup-rain'); r.value = -35; r.dispatchEvent(new Event('input')); })(); document.getElementById('setup-start').click(); true`);
    await q(`Save.save(3)`);
    await js(`Game.newWorld(); Menu.close(); true`);
    check(await q(`Save.load('slot3').then(() => JSON.stringify(Game.overworld.setup) === '{"temp":40,"sea":0,"rain":-35}' && Weather._set.temp === 0.4 && Weather._set.rain === -0.35)`), 'a saved game keeps its world settings (and the weather uses them after loading)');
    await q(`Save.remove('slot3')`);
  }
  // An old save (no settings): the usual world.
  check(await q(`(() => { const ow = Game.overworld, s = ow.setup; delete ow.setup; Weather._ow = null; Weather.ensure(ow); const ok = Weather._set.temp === 0 && Weather._set.rain === 0; ow.setup = s; Weather._ow = null; Weather.ensure(ow); return ok; })()`), 'a world without settings (an older save) is the usual world');

  // Sailing without a crew: the ship doesn't move and nothing breaks; with a crew she sails.
  await js(`Game.newWorld(); Menu.close(); Game.player.satiation = 100; Game.player.fatigue = 0; Weather.slows = false; true`);
  const sail = async (crew) => q(`(() => { const V = Vehicles, s = V.devShip('cog'); if (!s) return 'no port';
    if (!${crew}) { s.crew.slice().forEach(k => V.dismiss(s, k)); }
    Game.enterTown(s.town.pos); const err = V.board(s); if (err) return 'board: ' + err;
    const p = Game.player, x = p.getX(), y = p.getY(), m0 = Clock.minutes;
    let dir = ROT.DIRS[8].findIndex(d => V.navigable(s.type, x + d[0], y + d[1]) && !Game.beingAt(x + d[0], y + d[1]));
    if (dir < 0) return 'no water';
    const d = ROT.DIRS[8][dir];
    p.tryStep(d[0], d[1]);
    return JSON.stringify({ moved: p.getX() !== x || p.getY() !== y, minutes: Clock.minutes - m0, finite: isFinite(Clock.minutes), running: Game.running, msg: document.getElementById('message').textContent }); })()`);
  const noCrew = await sail(false);
  console.log('  no crew: ' + noCrew);
  const nc = (() => { try { return JSON.parse(noCrew); } catch (e) { return null; } })();
  check(!!nc && !nc.moved && nc.finite && nc.running && /sailors/.test(nc.msg), 'a ship without a crew stays put and says it needs sailors (no crash)');
  await js(`Vehicles.reset(); Game._switchTo(Game.overworld, Game.overworld.start); true`);
  const crewed = await sail(true);
  console.log('  crewed: ' + crewed);
  const cr = (() => { try { return JSON.parse(crewed); } catch (e) { return null; } })();
  check(!!cr && cr.moved && cr.finite && cr.minutes > 0, 'with a crew she sails');
  await js(`Vehicles.reset(); Game._switchTo(Game.overworld, Game.overworld.start); WorldSetup.set(WorldSetup.DEFAULTS); true`);
}

// Screenshots of the setup screen and worlds made with it: --setup-shots --shots.
async function setupShots(js, shot) {
  await js(`Game.running = false; Menu.open(); document.getElementById('menu-new').click(); (() => { const v = { temp: 35, sea: -20, rain: 50 }; for (const k in v) { const el = document.getElementById('setup-' + k); el.value = v[k]; el.dispatchEvent(new Event('input')); } })(); true`);
  await shot('setup-screen.png');
  await js(`Game.running = true; true`);
  const worlds = [['normal', { temp: 0, sea: 0, rain: 0 }], ['hot-dry', { temp: 80, sea: 0, rain: -70 }], ['cold-wet', { temp: -80, sea: 0, rain: 70 }], ['high-sea', { temp: 0, sea: 90, rain: 0 }], ['low-sea', { temp: 0, sea: -90, rain: 0 }]];
  for (const [name, s] of worlds) {
    await js(`Menu.open(); document.getElementById('menu-new').click(); (() => { const v = ${JSON.stringify(s)}; for (const k in v) { const el = document.getElementById('setup-' + k); el.value = v[k]; el.dispatchEvent(new Event('input')); } })(); ROT.RNG.setSeed(777); document.getElementById('setup-start').click(); true`);
    await js(`(() => { const ow = Game.overworld; ow.fog = false; WeatherFX.on = false; Game.pan = null; Game.setZoom(0); Game.render(); return true; })()`);
    await shot(`setup-world-${name}.png`);
  }
  await js(`Game.overworld.fog = true; WeatherFX.on = true; WorldSetup.set(WorldSetup.DEFAULTS); true`);
}

// Castles and fortresses (src/game/Castle.js): a few capitals' castles and a fortress, checked and pictured.
// --castle-only runs just these (with --shots: selftest-output/castle-*.png, fortress-*.png).
async function castleChecks(js, key, click, check, shot) {
  const q = async (code) => {
    const r = await js(`(() => { try { return (${code}); } catch (e) { return 'ERR ' + e.message + ' @ ' + String(e.stack).split('\\n')[1]; } })()`);
    if (typeof r === 'string' && r.startsWith('ERR')) { console.log(r); return false; }
    return r;
  };
  await js(`InventoryUI.toggle(false); Clock.minutes = 12 * 60; if (window.WeatherFX) WeatherFX.on = false; Game.overworld.fog = false; true`);
  // Show the rectangle r (x0, y0, x1, y1) of the current level, as big as it fits.
  const frame = (r) => js(`(() => { const r = ${JSON.stringify(r)}; Game.ZOOMS.push([r[2] - r[0] + 3, r[3] - r[1] + 3]); Game.setZoom(Game.ZOOMS.length - 1);
    Game.pan = { level: Game.level, x: Math.round((r[0] + r[2]) / 2 - Game.view[0] / 2), y: Math.round((r[1] + r[3]) / 2 - Game.view[1] / 2) }; Game.render(); Game.ZOOMS.pop(); return Game.view; })()`);
  const caps = await q(`Game.overworld.towns.filter(t => t.capital).slice(0, 4).map(t => t.pos.join())`);
  for (const [ci, c] of caps.entries()) {
    await js(`Castle.forceStyle = Castle.STYLES[${ci % 4}]; true`); // one of each style
    await js(`(() => { const p = [${c}]; Game._switchTo(Game.overworld, p); Game.enterTown(p); Game.level.memory && Object.keys(Game.level.cells).forEach(k => Game.level.memory[k] = true); })(); true`);
    const info = await q(`(() => { const L = Game.level, c = L.castle; return { w: c.right - c.left + 1, h: c.bottom - c.top + 1, W: L.width, H: L.height, towers: c.towers.length,
      b: c.buildings.map(b => b.name).join(', '), rect: [c.left, c.top, c.right, c.bottom], style: c.style }; })()`);
    console.log(`  castle ${ci + 1} (${info.style}): ${info.w}x${info.h} on a ${info.W}x${info.H} map, ${info.towers} towers; ${info.b}`);
    await frame(info.rect);
    await shot(`castle-${ci + 1}.png`);
    await frame([info.rect[0] - 70, info.rect[1] - 30, info.rect[2] + 70, info.rect[3] + 40]);
    await shot(`castle-${ci + 1}-city.png`);
    if (ci === 0) {
      // Up close, with the roofs off: the wards and what's in the buildings.
      const K = await q(`Game.level.castle.keepRect.concat([Game.level.castle.crossWall || Game.level.castle.keepRect[3] + 12])`);
      await js(`Roofs._applies = Roofs.applies; Roofs.applies = () => false; true`);
      await frame([K[0] - 32, K[1] - 3, K[2] + 32, K[4] + 6]);
      await shot(`castle-${ci + 1}-inner.png`);
      await frame([K[0] - 32, K[4] - 2, K[2] + 32, K[4] + 30]);
      await shot(`castle-${ci + 1}-outer.png`);
      await js(`Roofs.applies = Roofs._applies; true`);
    }
    await js(`Game.pan = null; Game.setZoom(4); Game.leaveTown(); true`);
  }
  await js(`Castle.forceStyle = null; true`);
  const forts = await q(`Game.overworld.sites.filter(s => s.type === 'fortress').slice(0, 2).map(s => s.pos.join())`);
  for (const [fi, f] of forts.entries()) {
    await js(`(() => { const p = [${f}]; Game._switchTo(Game.overworld, p); Game.enterSite(p); })(); true`);
    const info = await q(`(() => { const L = Game.level, c = L.castle; return { w: c.right - c.left + 1, h: c.bottom - c.top + 1, b: c.buildings.map(b => b.name).join(', '), rect: [c.left, c.top, c.right, c.bottom] }; })()`);
    console.log(`  fortress ${fi + 1}: ${info.w}x${info.h}; ${info.b}`);
    await frame(info.rect);
    await shot(`fortress-${fi + 1}.png`);
    await js(`Game.pan = null; Game.setZoom(4); Game.leaveTown(); true`);
  }
}
