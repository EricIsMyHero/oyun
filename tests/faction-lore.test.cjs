const assert = require('node:assert/strict');
const test = require('node:test');
const book = require('../data/chronicle.json');
const groups = require('../data/groups.json');

const worlds = new Map(book.worlds.map(w => [w.code, w.name]));

test('World addresses preserve leading zeroes and have unique names and codes', () => {
  assert.equal(worlds.size, book.worlds.length);
  assert.equal(new Set(worlds.values()).size, worlds.size);
  for (const { name, code } of book.worlds) {
    assert.equal(typeof code, 'string');
    assert.match(code, /^\d{8}$/, name);
    assert.ok(name.trim());
  }
  assert.equal(worlds.get(book.home), 'Stagnantia');
  const home = book.worlds.find(w => w.code === book.home);
  assert.equal(home.shortCode, '1026277');
  assert.equal(book.home, home.shortCode.padStart(8, '0'));
  assert.equal(book.year, 2467);
  assert.equal(book.chapters.at(-1).years, String(book.year));
});

test('Every faction has a distinct story and records each member exactly once', () => {
  assert.equal(new Set(groups.map(g => g.story)).size, groups.length);
  for (const group of groups) {
    const { name, members, story, description, arrivals } = group;
    assert.ok(description.length > 1 && description.length < 200, name);
    assert.ok(story.length >= 2500 && story.includes('\n\n'), name);
    assert.deepEqual(arrivals.flatMap(row => row.members).sort(), [...members].sort(), name);
    let lastYear = 0;
    for (const { year, world, via, members } of arrivals) {
      assert.ok(members.length > 0, name);
      assert.ok(Number.isInteger(year) && year >= lastYear && year <= book.year, name);
      assert.ok(worlds.has(world), name);
      if (via) assert.ok(worlds.has(via), name);
      assert.ok(story.includes(String(year)), name);
      lastYear = year;
    }
  }
});

test('The Last Academy came from four times on Veloria via four distinct worlds', () => {
  const { arrivals } = groups.find(g => g.name === 'The Last Academy');
  const journeys = arrivals.flatMap(row => row.journeys);
  assert.deepEqual(journeys.map(j => j.traveller).sort(), ['Artist', 'Cassandra', 'Mr. Ray', 'Mrs. Ray']);
  assert.equal(new Set(journeys.map(j => j.departureYear)).size, 4);
  assert.equal(new Set(journeys.map(j => j.wokeIn)).size, 4);
  for (const { world, year, journeys } of arrivals) {
    assert.equal(world, '12583639');
    for (const j of journeys) {
      assert.ok(worlds.has(j.wokeIn) && j.wokeIn !== world && j.wokeIn !== book.home);
      assert.ok(j.trialYear >= 2420 && j.trialYear < 2432 && j.trialYear < year);
    }
  }
});
