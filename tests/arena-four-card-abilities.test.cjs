const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const rarity = path.join(__dirname, '../rarity');
const cards = fs.readdirSync(rarity).filter(file => file.endsWith('.json'))
  .flatMap(file => JSON.parse(fs.readFileSync(path.join(rarity, file))));
const spells = require('../data/spells.json');
const modules = Promise.all([
  import('../arena/js/catalog.mjs'), import('../arena/js/engine.mjs'),
  import('../arena/js/statuses.mjs'), import('../arena/js/visuals.mjs'),
]);

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} != ${expected}`);

async function fixture() {
  const [{ buildCatalog }, { ArenaEngine }, statuses, visuals] = await modules;
  const catalog = buildCatalog(cards, spells);
  const engine = new ArenaEngine({
    cards: catalog.cards, spells: catalog.spells, spellDeck: ['healing-light'],
    deck: ['hammies', 'b-b', 'hailey', 'nyra', 'scrapy', 'ben', 'bethe', 'soldier'], bot: false,
  });
  engine.random = () => .99;
  for (const castle of engine.castles) castle.cooldown = Infinity;
  function spawn(id, x = 15, y = 14, side = 0) {
    const position = { x, y };
    const def = structuredClone(catalog.byId.get(id));
    const [unit] = engine.spawn(def, side, position, 1, { count: 1, positions: [position] });
    Object.assign(unit.stats, { dodge: 0, shieldrecovery: 0, healrecovery: 0, damageminimiser: 0 });
    unit.shield = 0;
    unit.cooldown = Infinity;
    return unit;
  }
  function dummy(x = 16, y = 14) {
    const unit = spawn('hammies', x, y, 1);
    unit.def.id = 'fixture-target';
    unit.def.combat.attackType = 'none';
    Object.assign(unit.stats, { health: 1000, speed: 0 });
    unit.hp = unit.maxHp = 1000;
    return unit;
  }
  function clocks(unit, overrides) {
    unit.memory.nativeClocks = { dash: Infinity, stance: Infinity, rain: Infinity, curse: Infinity,
      rush: Infinity, roar: Infinity, swords: Infinity, spin: Infinity, ultimate: Infinity, ...overrides };
  }
  return { engine, catalog, spawn, dummy, clocks, ...statuses, ...visuals };
}

test('Soldier deploys a single unit and fires 15 individual 6-damage rounds before a 2s reload', async () => {
  const { engine: e, catalog, spawn, dummy, clocks, presentedStatuses } = await fixture();
  const def = catalog.byId.get('soldier');
  assert.deepEqual([def.raw.stats.number, def.stats.number, def.attack.count, def.attack.damage, def.attack.interval], ['15', 1, 15, 6, .5]);
  const u = spawn('soldier'), target = dummy(17);
  clocks(u, {});
  for (let round = 0; round < 15; round++) {
    e.state.time = round * .5;
    e._fire(u, target);
    near(u.cooldown, round === 14 ? 2 : .5);
  }
  assert.equal(e.state.projectiles.length, 15);
  assert.ok(e.state.projectiles.every(shot => shot.hit.damage === 6));
  assert.equal(u.memory.ammo, 0);
  assert.equal(presentedStatuses(u, 7).find(effect => effect.kind === 'reloading').until, 9);
  e.state.time = 8.999;
  e._fire(u, target);
  assert.equal(u.shots, 15);
  e.state.time = 9;
  e._fire(u, target);
  assert.equal(u.memory.ammo, 14);
  assert.equal(u.shots, 16);
});

test('Soldier refreshes and caps Rhythm, dashes, locks stance and uses full charge for a max-HP bomb', async () => {
  const { engine: e, spawn, dummy, clocks, statusMagnitude, nativeCharge } = await fixture();
  const u = spawn('soldier'), target = dummy();
  for (let i = 0; i < 30; i++) e._resolveHit(u, target, { kind: 'attack', damage: 6 });
  assert.equal(statusMagnitude(u, 'combatRhythm', e.time), 25);
  near(e.attackInterval(u), .4);
  e.state.time = .8;
  e._resolveHit(u, target, { kind: 'attack', damage: 6 });
  assert.equal(statusMagnitude(u, 'combatRhythm', 1.1), 25);
  assert.equal(statusMagnitude(u, 'combatRhythm', 1.8), 0);
  target.x = 22;
  clocks(u, { dash: 5 });
  e.state.time = 5;
  const before = { x: u.x, y: u.y };
  const dash = e.clipWalkableSegment(before, { x: before.x + 2, y: before.y });
  e._hook('tick', u, 5);
  near(u.x, dash.x);
  assert.ok(u.x > before.x);
  target.x = u.x + 1;
  clocks(u, { stance: 15, ultimate: 26 });
  e.state.time = 15;
  e._hook('tick', u, 0);
  near(e.attackInterval(u), .5 / 1.5);
  const x = u.x;
  e._move(u, target, .5);
  assert.equal(u.x, x);
  e.state.time = 26;
  u.memory.charge = 0;
  const hp = target.hp;
  e._hook('tick', u, 25);
  assert.equal(target.hp, hp);
  e._hook('tick', u, 1);
  near(target.hp, hp - 184);
  assert.equal(nativeCharge(u, e.time).value, 0);
});

test('Nyra gains charge only from movement, doubles one normal shot and fires four triple shots', async () => {
  const { engine: e, spawn, dummy, clocks } = await fixture();
  const u = spawn('nyra'), target = dummy(17);
  clocks(u, { ultimate: 15 });
  e._move(u, u, 5);
  assert.equal(u.memory.wanderCharge, undefined);
  for (let i = 0; i < 5; i++) e._move(u, { x: u.x + 1, y: u.y }, 1);
  assert.equal(u.memory.wanderCharge, 100);
  target.x = u.x + 2;
  e._fire(u, target);
  assert.equal(e.state.projectiles.at(-1).hit.damage, 36);
  assert.equal(u.memory.wanderCharge, 0);
  e.state.projectiles.length = 0;
  e.state.time = 15;
  e._hook('tick', u, 15);
  for (let i = 0; i < 5; i++) e._fire(u, target);
  assert.equal(e.state.projectiles.length, 13);
  assert.equal(e.state.projectiles.filter(shot => shot.hit.secondary).length, 8);
  assert.ok(e.state.projectiles.every(shot => shot.hit.damage === 18));
  assert.equal(u.memory.extraVolleys, 0);
});

test('Nyra rain delivers exactly three area hits and Curse boosts damage from other sources', async () => {
  const { engine: e, spawn, dummy, clocks, hasStatus } = await fixture();
  const u = spawn('nyra'), target = dummy(), outside = dummy(18.5);
  clocks(u, { rain: 8, curse: 12 });
  e.state.time = 8;
  e._hook('tick', u, 0);
  for (const time of [8.45, 8.9, 9.35, 9.8]) {
    e.state.time = time;
    e._fields();
  }
  assert.equal(target.hp, 973);
  assert.equal(outside.hp, 1000);
  e.state.time = 12;
  e._hook('tick', u, 0);
  e._projectiles(.3);
  assert.ok(hasStatus(target, 'curse', 12));
  near(e.damage(null, target, 20).total, 25);
  e.state.time = 16;
  near(e.damage(null, target, 20).total, 20);
});

test('B-B uses a strict health threshold, spends Rush on a 33-damage hit, slows and stuns', async () => {
  const { engine: e, spawn, dummy, clocks, statusMagnitude, hasStatus, presentedStatuses } = await fixture();
  const u = spawn('b-b'), target = dummy(), ally = spawn('nyra', 15, 13.5);
  u.hp = 240;
  assert.equal(e.damage(target, u, 10).total, 10);
  near(e.damage(target, u, 10).total, 9);
  assert.ok(presentedStatuses(u, e.time).some(effect => effect.kind === 'ironWill'));
  clocks(u, { rush: 5, roar: 7, ultimate: 15 });
  e.state.time = 5;
  e._hook('tick', u, 5);
  assert.equal(statusMagnitude(u, 'bulwarkRush', e.time), 1);
  e._fire(u, target);
  near(target.hp, 967);
  assert.equal(statusMagnitude(u, 'bulwarkRush', e.time), 0);
  e.state.time = 7;
  e._hook('tick', u, 2);
  near(statusMagnitude(target, 'movementSlow', 9.9), .3);
  assert.equal(statusMagnitude(target, 'movementSlow', 10), 0);
  assert.equal(statusMagnitude(ally, 'movementSlow', 9), 0);
  target.x = 17;
  e.state.time = 15;
  e._hook('tick', u, 8);
  near(target.hp, 917);
  assert.ok(e.isWalkable(u));
  assert.ok(hasStatus(target, 'stun', 15.9));
  assert.ok(!hasStatus(target, 'stun', 16));
});

test('Hailey boomerangs hit once per sword per leg and block basic attacks until return', async () => {
  const { engine: e, spawn, dummy, clocks } = await fixture();
  const u = spawn('hailey'), target = dummy();
  clocks(u, { swords: 10 });
  e.state.time = 10;
  e._hook('tick', u, 0);
  assert.equal(e.state.projectiles.length, 2);
  assert.ok(e.hasReturningVolley(u));
  e._fire(u, target);
  assert.equal(u.shots, 0);
  for (let i = 0; i < 40 && e.hasReturningVolley(u); i++) e._projectiles(.05);
  assert.equal(e.hasReturningVolley(u), false);
  assert.equal(target.hp, 904);
  e._fire(u, target);
  assert.equal(u.shots, 1);
});

test('Hailey spin hits ten times, caps and expires Rhythm, and gains 10s control immunity', async () => {
  const { engine: e, spawn, dummy, clocks, hasStatus } = await fixture();
  const u = spawn('hailey'), target = dummy();
  clocks(u, { spin: 8, ultimate: 20 });
  e.state.time = 8;
  e._hook('tick', u, 0);
  for (let i = 1; i <= 11; i++) {
    e.state.time = 8 + i * .24;
    e._hook('tick', u, 0);
  }
  assert.equal(target.hp, 940);
  assert.equal(e.statValue(u, 'criticalChance'), 25);
  for (let i = 0; i < 10; i++) e._resolveHit(u, target, { kind: 'attack', damage: 1 });
  assert.equal(e.statValue(u, 'criticalChance'), 30);
  e.state.time += 3;
  assert.equal(e.statValue(u, 'criticalChance'), 15);
  e.state.time = 20;
  e.status(u, 'movementSlow', 5, .5, target);
  e._hook('tick', u, 20);
  assert.ok(hasStatus(u, 'controlImmune', 29.9));
  assert.ok(!hasStatus(u, 'movementSlow', 20));
  assert.equal(e.status(u, 'stun', 1, 0, target), null);
  assert.ok(e.status(u, 'curse', 4, .25, target));
  near(e.attackInterval(u), 1.2);
  e.state.time = 30;
  assert.ok(e.status(u, 'stun', 1, 0, target));
});
