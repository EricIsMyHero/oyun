const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const { plans, rewards, tiers } = require('../data/manapass.json');

test('each Mana Pass plan has exactly the requested rewards across tiers 1–100', () => {
  assert.deepEqual(Object.keys(plans), ['silver', 'gold', 'diamond']);
  assert.deepEqual(tiers.map(level => level.tier), Array.from({ length: 100 }, (_, i) => i + 1));

  const counts = Object.fromEntries(Object.keys(plans).map(plan => [plan, {}]));
  for (const level of tiers) {
    for (const plan of Object.keys(plans)) {
      const [key, qty] = level[plan];
      assert.ok(rewards[key] && Number.isSafeInteger(qty) && qty > 0, `${plan}: tier ${level.tier}`);
      counts[plan][key] = (counts[plan][key] || 0) + qty;
    }
  }

  const expected = {
    gold: [1500, 1500, 1500],
    'card-piece': [3000, 3000, 3000],
    'card-shard': [50, 60, 80],
    'ruby-piece': [50, 50, 50],
    'dungeon-key': [5, 5, 5],
    'tower-gear-piece': [20, 30, 50],
    'power-up-piece': [3, 5, 7],
    'mundane-chest': [5, 3, 0],
    'familiar-chest': [2, 3, 0],
    'arcane-chest': [1, 2, 0],
    'relic-chest': [0, 1, 3],
    'ascendant-chest': [0, 0, 2],
    'apex-chest': [0, 0, 2],
    'emergent-chest': [0, 0, 1],
    'ethereal-chest': [0, 0, 1],
    'mana-shard': [2, 3, 5],
  };

  for (const [item, quantities] of Object.entries(expected)) {
    assert.deepEqual(Object.values(counts).map(total => total[item] ?? 0), quantities, item);
  }

  for (const key of new Set(Object.values(counts).flatMap(Object.keys))) {
    assert.ok(Object.hasOwn(expected, key) || rewards[key].kind, key);
  }

  function cosmetics(plan) {
    return Object.entries(counts[plan])
      .filter(([key]) => rewards[key].kind)
      .map(([key, qty]) => [key, qty]);
  }
  assert.deepEqual(cosmetics('silver'), []);
  assert.deepEqual(cosmetics('gold'), [['crimson-crown', 1], ['azure-core-border', 1]]);
  assert.deepEqual(cosmetics('diamond'), [
    ['mana-crackle', 1], ['void-coliseum', 1], ['stagnantias-chosen', 1], ['ethereal-shimmer', 1],
  ]);
});

test('old Mana Pass purchases keep their corresponding plan and shop subscription', () => {
  const shop = fs.readFileSync(path.join(root, 'js/modules/shop.js'), 'utf8');
  for (const [saved, expected] of [
    ['free', 'silver'], ['pass', 'gold'], ['plus', 'diamond'], ['gold', 'gold'], ['diamond', 'diamond'],
  ]) {
    const vmContext = vm.createContext({
      localStorage: { getItem: () => JSON.stringify({ pass: saved, subscriber: true, wallet: { ruby: 321 } }) },
      window: { addEventListener() {} },
    });
    vm.runInContext(shop, vmContext);
    assert.equal(vm.runInContext('ownedManaPass', vmContext), expected);
    assert.equal(vm.runInContext('shopCheckoutCents(599, true)', vmContext), 569);
    assert.equal(vm.runInContext('wallet.ruby', vmContext), 321);
  }
});

test('Mana Pass progress counts reached rewards from all displayed plans', () => {
  const elements = {};
  const context = vm.createContext({
    source: { plans, rewards, tiers },
    window: {},
    document: {
      getElementById(id) {
        return elements[id] ??= {};
      },
    },
    modalEscape: String,
  });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/modules/manapass.js'), 'utf8'), context);
  vm.runInContext("MP_DATA = source; currentPass = 'diamond';", context);

  const visible = "['silver', 'gold', 'diamond']";
  vm.runInContext(`renderTrack(2, ${visible}); renderCollectedRewards(2, ${visible});`, context);
  assert.match(elements['mp-totals-title'].textContent, /Səviyyə 2/);
  assert.deepEqual([...elements['mp-totals-grid'].innerHTML.matchAll(/data-qty="(\d+)"/g)]
    .map(match => Number(match[1])), [250, 320]);
  assert.equal((elements['mp-row-rewards'].innerHTML.match(/mp-check-sm/g) || []).length, 6);

  vm.runInContext(`renderCollectedRewards(30, ${visible});`, context);
  const cosmetics = elements['mp-cosmetics'].innerHTML;
  assert.match(cosmetics, /Mana Crackle/);
  assert.match(cosmetics, /Crimson Crown/);
  assert.doesNotMatch(cosmetics, /Void Coliseum/);

  vm.runInContext(`renderTrack(0, ${visible}); renderCollectedRewards(0, ${visible});`, context);
  assert.doesNotMatch(elements['mp-totals-grid'].innerHTML, /data-qty/);
  assert.doesNotMatch(elements['mp-row-rewards'].innerHTML, /mp-check-sm/);
  assert.equal(elements['mp-cosmetics-title'].hidden, true);
});
