const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const cards = fs.readdirSync(path.join(__dirname,'../rarity')).filter(name => name.endsWith('.json'))
  .flatMap(name => require('../rarity/' + name));
const spells = require('../data/spells.json');
const groups = require('../data/groups.json');
const modules = Promise.all([import('../arena/js/engine.mjs'),import('../arena/js/catalog.mjs')]);
const catalogPromise = modules.then(([, { buildCatalog }]) => buildCatalog(cards,spells));
const assassinIds = ['shadow-thief','venom-needle','rift-stalker','blood-moth','mirror-phantom'];
const close = (value,expected) => assert.ok(Math.abs(value-expected) < 1e-7,`${value} != ${expected}`);
const pt = (x,y=14) => ({x,y});

async function fixture(arenaId='verdant') {
  const [{ArenaEngine}] = await modules;
  const catalog = await catalogPromise;
  const e = new ArenaEngine({cards:catalog.cards,spells:catalog.spells,bot:false,arenaId,
    deck:['mirror-phantom',...assassinIds.slice(0,4),'hammies','gloop','soldier'],spellDeck:['healing-light']});
  const fireCastles = e._castles.bind(e);
  e._castles = () => {};
  const spawn = (id,side,point) => {
    const card = structuredClone(catalog.byId.get(id));
    card.stats.criticalChance = 0;
    return e.spawn(card,side,point,e.closestRoute(point).lane,{count:1});
  };
  const dummy = (point,{side=1,health=300,shield=0,attackType='melee',movementType='ground',role='Fighter',building=false}={}) => {
    const card = structuredClone(catalog.byId.get('hammies'));
    card.id = 'assassin-fixture';
    card.class = role;
    Object.assign(card.stats,{health,shield,speed:0,damage:0,vision:8000,attackSpeed:1,dodge:0,healrecovery:0,shieldrecovery:0,flexibility:0});
    Object.assign(card.combat,{attackType,movementType,groundEffectImmune:movementType==='flying'});
    const [u] = e.spawn(card,side,point,e.closestRoute(point).lane,{count:1});
    u.isBuilding = building;
    u.cooldown = Infinity;
    return u;
  };
  return {e,catalog,spawn,dummy,fireCastles};
}

test('all five low-cost assassins and the unselectable reflection are authored and battle-ready',async () => {
  const {catalog} = await fixture();
  const expected = [
    ['Familiar',4,'The Silent Brotherhood'],['Mundane',3,'Emerald Mire Clan'],
    ['Arcane',5,'Keepers of the Fractured Rift'],['Familiar',4,'Crimson Moon Cult'],['Apex',8,'Conclave of Illusions'],
  ];
  for (const [i,id] of assassinIds.entries()) {
    const card = catalog.byId.get(id);
    const [rarity,mana,group] = expected[i];
    assert.equal(card.ready,true,card.reasons.join(' '));
    assert.deepEqual([card.rarity,card.stats.mana,card.class],[rarity,mana,'Assassin']);
    assert.ok(groups.some(faction => faction.name === group && faction.members.includes(card.name)));
    assert.match(card.raw.story,/\b(?:and|the|in)\b/);
    assert.ok(card.raw.localizedName);
  }
  assert.equal(catalog.byId.get('mirror-phantom/reflection').ready,true);
  assert.ok(!catalog.cards.some(card => card.id === 'mirror-phantom/reflection'));
});

test('each new root gains at least 25% health and rounds up to the next multiple of five',async () => {
  const {catalog} = await fixture();
  const original=[52,70,93,78,126];
  const expected=[65,90,120,100,160];
  for(const [i,id] of assassinIds.entries()){
    const health=catalog.byId.get(id).stats.health;
    assert.equal(health,expected[i],id);
    assert.ok(health%5===0&&health>=original[i]*1.25&&health-5<original[i]*1.25,id);
  }
});

test('Shadow Thief ignores buildings and fog when choosing its farthest visible opponent',async () => {
  const {e,spawn,dummy} = await fixture();
  const [thief] = spawn('shadow-thief',0,pt(12));
  dummy(pt(13),{building:true});
  dummy(pt(14));
  const far = dummy(pt(18),{attackType:'ranged'});
  dummy(pt(26),{attackType:'ranged'});
  assert.equal(e._target(thief),far);
  assert.equal(e.canTarget(far,thief),false);
  e.damage(null,thief,5,{kind:'spell'});
  assert.equal(e.canTarget(far,thief),false);
  e.step(2.49);
  assert.equal(e.canTarget(far,thief),false);
  assert.equal(thief.hits,0);
  e.step(.02);
  assert.equal(e.canTarget(far,thief),true);
  assert.ok(thief.x>12);
});

test('Shadow Thief retains the 2.2x opener through a dodge and spends it exactly once',async () => {
  const {e,spawn,dummy} = await fixture();
  const [thief] = spawn('shadow-thief',0,pt(16));
  const foe = dummy(pt(16.9));
  thief.cooldown = Infinity;
  e._fire(thief,foe);
  assert.equal(foe.hp,300);
  e.step(2.5);
  foe.stats.dodge = 70;
  e.random = () => 0;
  e._fire(thief,foe);
  assert.equal(foe.hp,300);
  assert.equal(thief.memory.shadowOpening,true);
  e.random = () => .99;
  e._fire(thief,foe);
  close(foe.hp,249.4);
  e._fire(thief,foe);
  close(foe.hp,226.4);
});

test('Shadow Thief takes a walkable route past the castle to reach a target on another lane',async () => {
  const {e,spawn,dummy} = await fixture();
  const [thief] = spawn('shadow-thief',0,pt(7));
  const foe = dummy(pt(6,8),{attackType:'ranged'});
  assert.equal(e._target(thief),foe);
  for (let tick=0;tick<180;tick++) {
    e.step(1/30);
    assert.ok(e.isWalkable(thief), 'pursuit stays on the map roads and courtyards');
    assert.ok(Math.hypot(thief.x-4,thief.y-14) >= e.castles[0].radius+thief.radius);
  }
  assert.ok(foe.hp<300,'the assassin reached the unit in the adjacent lane');
});

test('Venom Needle prefers backline units and detonates only its remaining poison on hit three',async () => {
  const {e,spawn,dummy} = await fixture();
  const [needle] = spawn('venom-needle',0,pt(16));
  dummy(pt(16.8));
  const foe = dummy(pt(17),{role:'Support'});
  assert.equal(e._target(needle),foe);
  needle.cooldown = Infinity;
  const hit = () => e._resolveHit(needle,foe,{kind:'attack',damage:11});
  e._hook('targetChanged',needle,foe);
  needle.targetId = foe.id;
  hit();
  close(e.attackInterval(foe),1.25);
  e.step(1);
  close(foe.hp,286);
  hit();
  e.status(foe,'poison',5,0,null,{amount:1,interval:5,stack:true});
  hit();
  close(foe.hp,240);
  assert.equal(foe.statuses.filter(s => s.kind === 'poison').length,1);
  assert.ok(foe.statuses.some(s => s.kind === 'statReduction'));
});

test('Venom Needle cannot poison a shield or a Predominant target, and a target switch resets the chain',async () => {
  const {e,spawn,dummy} = await fixture();
  const [needle] = spawn('venom-needle',0,pt(16));
  const shielded = dummy(pt(17),{shield:80}), first = dummy(pt(17.5)), second = dummy(pt(18));
  const hit = target => e._resolveHit(needle,target,{kind:'attack',damage:11});
  hit(shielded);
  assert.equal(shielded.statuses.length,0);
  e.status(second,'predominance',3);
  hit(second);
  assert.equal(second.statuses.length,1);
  hit(first); hit(first);
  e._hook('targetChanged',needle,second);
  hit(first);
  assert.equal(first.statuses.filter(s => s.kind === 'poison').length,3);
  assert.equal(first.hp,267);
});

test('Rift Stalker telegraphs for half a second, mirrors the deployment and stabs the weakest target three times',async () => {
  const {e,spawn,dummy} = await fixture();
  const [rift] = spawn('rift-stalker',0,pt(10));
  const fragile = dummy(pt(34.2),{health:50});
  const healthy = dummy(pt(33.9),{health:90});
  e.step(.5);
  const windupPosition = rift.x;
  assert.ok(e._holding(rift));
  assert.ok(e.state.effects.some(effect => effect.type === 'portal'));
  assert.equal(e.canTarget(healthy,rift),false,'the enemies are outside team vision');
  e.step(.4);
  close(rift.x,windupPosition);
  e.step(.1);
  close(rift.x,33);
  assert.equal(fragile.hp,33);
  e.step(.17);
  assert.equal(fragile.hp,16);
  e.step(.15);
  assert.equal(fragile.alive,false);
  assert.equal(healthy.hp,90);
  const boost = rift.statuses.find(s => s.kind === 'speedBonus');
  close(boost.magnitude,.35);
  assert.ok(boost.until > e.time+1.4);
});

test('Rift Stalker remains targetable in the windup and never lands inside a structure',async () => {
  const {e,spawn,dummy} = await fixture();
  const [rift] = spawn('rift-stalker',0,pt(10));
  const blocker = dummy(pt(33),{building:true});
  const observer = dummy(pt(13));
  e.step(.5);
  assert.equal(e.canTarget(observer,rift),true);
  assert.ok(e.damage(observer,rift,5,{kind:'attack'}).total>0);
  e.step(.5);
  assert.ok(e.isWalkable(rift));
  assert.ok(Math.hypot(rift.x-blocker.x,rift.y-blocker.y)>=rift.radius+blocker.radius);
});

test('Blood Moth hits only ranged or flying units, drains 40% through shields and doubles haste below 30%',async () => {
  const {e,spawn,dummy} = await fixture();
  const [moth] = spawn('blood-moth',0,pt(16));
  const frontline = dummy(pt(16.7));
  const ranged = dummy(pt(17),{attackType:'ranged',shield:50});
  const flyer = dummy(pt(17.4),{movementType:'flying'});
  const building = dummy(pt(18),{building:true,attackType:'ranged'});
  assert.ok(!e.canTarget(moth,frontline));
  assert.ok(!e.canTarget(moth,building));
  assert.ok(e.canTarget(moth,ranged));
  assert.ok(e.canTarget(moth,flyer));
  assert.ok(!e._canHit(moth,e.castles[1]));
  assert.equal(e._target(moth),ranged);
  moth.hp = moth.maxHp*.3;
  close(e.attackInterval(moth),.9);
  moth.hp = 25;
  close(e.attackInterval(moth),.45);
  e._fire(moth,ranged);
  close(moth.hp,32.6);
  close(e.attackInterval(moth),.9);
});

test('Mirror Phantom pays for one body and one decoy, flanks once and stuns on decoy death',async () => {
  const {e,dummy} = await fixture();
  const index = e.teams[0].hand.indexOf('mirror-phantom');
  const team = e.teams[0];
  const {ok,units} = e.deploy(0,index,pt(10));
  assert.equal(ok,true);
  assert.equal(team.mana,4);
  assert.equal(units.length,2);
  const [body,clone] = units;
  body.stats.criticalChance = 0;
  const foe = dummy(pt(12),{attackType:'ranged'});
  e.step(.05);
  assert.ok(body.x>foe.x);
  assert.equal(body.memory.flanked,foe.id);
  assert.equal(clone.attacks,0);
  close(foe.hp,267.5);
  assert.equal(e.tauntTarget(foe),clone);
  clone.x=foe.x+.3;clone.y=foe.y;
  e.damage(foe,clone,1000,{kind:'attack'});
  e._drainDeaths();
  assert.equal(clone.alive,false);
  close(foe.statuses.find(s => s.kind === 'stun').until-e.time,1);
  assert.equal(e.tauntTarget(foe),null);
});

test('a citadel shoots the Mirror Reflection over a closer eligible target',async () => {
  const {e,spawn,fireCastles} = await fixture();
  const [body,clone] = spawn('mirror-phantom',0,pt(34));
  e.step(.05);
  assert.ok(Math.hypot(body.x-39,body.y-14)<Math.hypot(clone.x-39,clone.y-14));
  fireCastles(.1);
  assert.equal(e.state.projectiles.find(p => p.source===e.castles[1]).targetId,clone.id);
});
