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
    const card = structuredClone(typeof id === 'string' ? catalog.byId.get(id) : id);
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
  const original=[52,70,93,78];
  const expected=[65,140,120,100];
  for(const [i,id] of assassinIds.slice(0,4).entries()){
    const health=catalog.byId.get(id).stats.health;
    assert.equal(health,expected[i],id);
    if(id==="venom-needle")continue; // Mundane now specifies 140 HP.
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

test('Mirror Reflection leads and lures while the main body flanks every 12 seconds',async () => {
  const {e,dummy} = await fixture();
  const index = e.teams[0].hand.indexOf('mirror-phantom');
  const {ok,units} = e.deploy(0,index,pt(10));
  assert.equal(ok,true);
  assert.equal(e.teams[0].mana,4);
  assert.equal(units.length,2);
  const [body,clone] = units;
  assert.ok(clone.x>body.x);
  assert.equal(body.stats.damage,16);
  assert.equal(body.hp,145);
  assert.equal(clone.hp,145);
  assert.equal(body.stats.speed,1350);
  assert.equal(clone.stats.speed,1350);
  body.stats.criticalChance=0;
  body.cooldown=Infinity;
  const foe=dummy(pt(12),{attackType:'ranged'});
  e.step(.05);
  assert.equal(body.memory.flanked,undefined);
  assert.equal(clone.attacks,0);
  assert.equal(e.tauntTarget(foe),clone);
  e.state.time=11.99;
  e._hook('tick',body,.05);
  assert.equal(body.memory.flanked,undefined);
  e.state.time=12;
  e._hook('tick',body,.05);
  assert.ok(body.x>foe.x);
  assert.equal(body.memory.flanked,foe.id);
  close(body.memory.nextMirrorShift,24);
  e._fire(body,foe);
  close(foe.hp,284);
  e.state.time=23.99;
  e._hook('tick',body,.05);
  close(body.memory.nextMirrorShift,24);
  e.state.time=24;
  e._hook('tick',body,.05);
  close(body.memory.nextMirrorShift,36);
  clone.x=foe.x+.3;clone.y=foe.y;
  e.damage(foe,clone,1000,{kind:'attack'});
  e._drainDeaths();
  assert.equal(clone.alive,false);
  close(foe.statuses.find(s=>s.kind==='stun').until-e.time,1.25);
  assert.equal(e.tauntTarget(foe),null);
});

test('a citadel shoots the Mirror Reflection over a closer eligible target',async () => {
  const {e,spawn,fireCastles} = await fixture();
  const [body,clone] = spawn('mirror-phantom',0,pt(34));
  e.step(.05);
  assert.ok(clone.x>body.x);
  const closer=spawn('soldier',0,pt(36))[0];
  assert.ok(closer.x>clone.x);
  fireCastles(.1);
  assert.equal(e.state.projectiles.find(p => p.source===e.castles[1]).targetId,clone.id);
});

test('five elite assassins are playable at the requested mana and use their existing factions',async () => {
  const {catalog} = await fixture();
  const entries=[
    ['void-executioner','Arcane',10,'Keepers of the Fractured Rift'],
    ['soul-harvester','Emergent',17,'The Silent Brotherhood'],
    ['blade-of-the-crimson-moon','Emergent',8,'Crimson Moon Cult'],
    ['chaos-shade','Ascendant',8,'Conclave of Illusions'],
    ['crystal-venomancer','Familiar',8,'Emerald Mire Clan'],
  ];
  for(const [id,rarity,mana,faction] of entries){
    const card=catalog.byId.get(id);
    assert.equal(card.ready,true,card.reasons.join(' '));
    assert.deepEqual([card.rarity,card.stats.mana,card.class],[rarity,mana,'Assassin']);
    assert.ok(groups.find(g=>g.name===faction).members.includes(card.name));
    assert.ok(card.raw.localizedName&&card.raw.abilityName&&card.raw.story);
  }
  assert.ok(catalog.byId.get('chaos-shade/shade-echo').ready);
});

test('Void Executioner pulls light enemies and adds 15% of current health before defense',async () => {
  const {e,spawn,dummy}=await fixture();
  const [hunter]=spawn('void-executioner',0,pt(16));
  const light=dummy(pt(17.8)),heavy=dummy(pt(18.4));
  light.def.combat.weight='light';
  heavy.def.combat.weight='heavy';
  hunter.cooldown=Infinity;
  e.step(.5);
  assert.ok(light.x<17.8);
  close(heavy.x,18.4);
  e.step(.5);
  assert.ok(!light.statuses.some(s=>s.kind==='vortexPull'));
  const target=dummy(pt(19),{health:400});
  target.hp=200;
  e._fire(hunter,target);
  close(target.hp,138);
});

test('Void Executioner cleanses on a verified kill and resists damage for two seconds',async () => {
  const {e,spawn,dummy}=await fixture();
  const [hunter]=spawn('void-executioner',0,pt(16));
  hunter.cooldown=Infinity;
  const target=dummy(pt(17),{health:20}),attacker=dummy(pt(18));
  e.status(hunter,'poison',5,0,attacker,{amount:1});
  e.status(hunter,'slow',5,.2,attacker);
  e._fire(hunter,target);
  e._drainDeaths();
  assert.ok(!hunter.statuses.some(s=>['poison','slow'].includes(s.kind)));
  close(hunter.statuses.find(s=>s.kind==='untouchable').until-e.time,2);
  assert.equal(e.damage(attacker,hunter,20).total,0);
  e.step(2);
  assert.ok(e.damage(attacker,hunter,20).total>0);
});

test('Soul Harvester picks the weakest enemy within 3.50 tiles and dashes into a boosted immediate hit',async () => {
  const {e,spawn,dummy}=await fixture();
  const [harvester]=spawn('soul-harvester',0,pt(16));
  const first=dummy(pt(16.8),{health:12}),weak=dummy(pt(18),{health:60});
  const strong=dummy(pt(17.7),{health:100}),outside=dummy(pt(19.6),{health:40});
  e._fire(harvester,first);
  e._drainDeaths();
  assert.equal(harvester.memory.harvestedSouls,1);
  assert.ok(harvester.x>16.8);
  close(weak.hp,33.6);
  close(strong.hp,100);
  close(outside.hp,40);
  close(harvester.cooldown,1.25/1.05);
  assert.ok(e.isWalkable(harvester));
});

test('Soul Harvester carries its stacks across death, with a deployment cap and separate teams',async () => {
  const {e,spawn,dummy}=await fixture();
  e.teams[0].cardDeployments['soul-harvester']=1;
  let [harvester]=spawn('soul-harvester',0,pt(10));
  assert.equal(harvester.hp,205);
  const kills=()=>{
    for(let i=0;i<12;i++){
      const target=dummy(pt(25),{health:1});
      e.damage(harvester,target,10,{kind:'ability'});
      e._drainDeaths();
    }
  };
  kills();
  assert.equal(harvester.memory.harvestedSouls,5);
  e.killUnit(harvester);
  e._drainDeaths();
  e.teams[0].cardDeployments['soul-harvester']=2;
  [harvester]=spawn('soul-harvester',0,pt(10));
  assert.equal(harvester.memory.harvestedSouls,5);
  close(harvester.stats.damage,36);
  close(harvester.stats.attackSpeed,1);
  const [opposingHarvester]=spawn('soul-harvester',1,pt(27));
  assert.equal(opposingHarvester.memory.harvestedSouls,0);
  kills();
  assert.equal(harvester.memory.harvestedSouls,6);
  e.teams[0].cardDeployments['soul-harvester']=12;
  kills();
  assert.equal(harvester.memory.harvestedSouls,10);
});

test('Crimson Blade empowers every second landed strike, refunds 2 mana on execution and resets on CC',async () => {
  const {e,spawn,dummy}=await fixture();
  const [blade]=spawn('blade-of-the-crimson-moon',0,pt(16));
  const target=dummy(pt(17),{health:60});
  e.teams[0].mana=8;
  e.random=()=>.99;
  e._fire(blade,target);
  close(target.hp,38);
  target.stats.dodge=70;
  e.random=()=>.05;
  e._fire(blade,target);
  close(target.hp,38);
  assert.equal(blade.memory.crimsonChain,1);
  e.random=()=>.99;
  e._fire(blade,target);
  assert.equal(target.alive,false);
  assert.equal(e.teams[0].mana,10);
  const next=dummy(pt(17),{health:250});
  e._fire(blade,next);
  assert.equal(blade.memory.crimsonChain,1);
  const stun=e.status(blade,'stun',1,0,next);
  assert.equal(blade.memory.crimsonChain,0);
  stun.until=e.time;
  e._fire(blade,next);
  close(next.hp,206);
  e._fire(blade,next);
  close(next.hp,178.5);
});

test('Crimson Blade gains deployment speed and the same 30% bonus in shadow or at night',async () => {
  const {e,spawn}=await fixture();
  const [blade]=spawn('blade-of-the-crimson-moon',0,pt(12,4));
  const base=blade.stats.speed;
  e._hook('tick',blade,.033);
  close(blade.stats.speed,base*1.32);
  blade.x=15;blade.y=14;
  e._hook('tick',blade,.033);
  close(blade.stats.speed,base*1.02);
  e.state.time=60;blade.deploymentNumber=24;
  e._hook('tick',blade,.033);
  close(blade.stats.speed,base*1.6);
});

test('Chaos Shade isolates the three highest-mana visible opponents and lands eight paired strikes',async () => {
  const {e,spawn,dummy}=await fixture();
  const higherHp=dummy(pt(24.2),{health:420}),mostMana=dummy(pt(22.8),{health:350});
  const third=dummy(pt(25.3),{health:180}),lower=dummy(pt(26.6),{health:700});
  const hidden=dummy(pt(31.5),{health:450}),ownHalf=dummy(pt(18),{health:500});
  higherHp.stats.mana=15;mostMana.stats.mana=18;third.stats.mana=13;
  lower.stats.mana=8;hidden.stats.mana=20;ownHalf.stats.mana=24;
  const [shade]=spawn('chaos-shade',0,pt(20));
  const parts=e.units.filter(u=>u.groupId===shade.groupId);
  assert.deepEqual(parts.map(u=>u.memory.shadeTarget),[mostMana.id,higherHp.id,third.id]);
  for(const part of parts){
    const assigned=e.units.find(u=>u.id===part.memory.shadeTarget);
    assert.ok(part.x>assigned.x);
    assert.equal(part.hp,75);
    assert.equal(part.stats.vision,4000);
    assert.equal(part.stats.range,1000);
    close(part.stats.attackSpeed,.5);
    assert.ok(assigned.statuses.some(s=>s.kind==='imprisonment'));
  }
  assert.equal(e.damage(null,higherHp,50,{kind:'spell'}).total,0);
  assert.equal(e.damage(higherHp,ownHalf,50,{kind:'ability',persistentField:true}).total,0);
  assert.equal(e.damage(shade,higherHp,50,{kind:'ability',chaosPrison:shade.id}).total,0);
  e.step(3.9);
  close(higherHp.hp,420-7*6);
  e.step(.1);
  assert.equal(e.units.filter(u=>u.groupId===shade.groupId).length,1);
  assert.ok(shade.x>higherHp.x);
  assert.ok(!higherHp.statuses.some(s=>s.kind==='imprisonment'));
  close(shade.maxHp,255);
  close(shade.hp,195);
  close(shade.stats.attackSpeed,1.1);
  close(higherHp.hp,420-8*6-75);
});

test('Chaos Shade reconstitutes once from surviving echoes and scales blast and maximum HP by survivors',async () => {
  const {e,spawn,dummy}=await fixture();
  const a=dummy(pt(23)),b=dummy(pt(25));
  a.stats.mana=7;b.stats.mana=9;
  const [shade]=spawn('chaos-shade',0,pt(20));
  assert.equal(e.units.filter(u=>u.groupId===shade.groupId).length,2);
  e.damage(null,shade,999,{kind:'spell'});
  e._drainDeaths();
  e.step(4);
  const merged=e.units.filter(u=>u.groupId===shade.groupId);
  assert.equal(merged.length,1);
  assert.equal(merged[0].def.id,'chaos-shade');
  close(merged[0].maxHp,215);
  close(merged[0].hp,97.5);
  close(a.hp,300-8*6-25);
  close(b.hp,300-25);
  assert.ok(!e.state.fields.some(f=>f.kind==='chaos-merge'));
});

test('Chaos Shade releases prisoners if no shade survives to merge',async () => {
  const {e,spawn,dummy}=await fixture();
  const prisoner=dummy(pt(23));
  const [shade]=spawn('chaos-shade',0,pt(20));
  assert.ok(prisoner.statuses.some(s=>s.kind==='imprisonment'));
  e.damage(null,shade,999,{kind:'spell'});
  e.step(.05);
  assert.ok(!prisoner.statuses.some(s=>s.kind==='imprisonment'));
  assert.ok(!e.state.fields.some(f=>f.kind==='chaos-merge'));
  assert.equal(e.damage(null,prisoner,20,{kind:'spell'}).total,20);
});

test('Chaos Shade ascends with Blood Moth and uses upgraded echo damage, blast radius and Health',async () => {
  const {e,spawn,dummy}=await fixture();
  e.teams[0].deck=['chaos-shade'];
  assert.equal(e.cardFor(0,'chaos-shade').stats.mana,8);
  e.teams[0].deck.push('blood-moth');
  const ascended=e.cardFor(0,'chaos-shade');
  assert.equal(ascended.stats.mana,10);
  assert.equal(ascended.stats.health,215);
  assert.equal(ascended.stats.damage,24);
  const anchor=dummy(pt(24),{health:400});
  anchor.stats.mana=9;
  const [shade]=spawn(ascended,0,pt(20));
  assert.equal(shade.hp,80);
  assert.equal(shade.stats.vision,4000);
  assert.equal(shade.stats.damage,7);
  e.step(4);
  close(anchor.hp,400-8*7-30);
  close(shade.maxHp,240);
  assert.equal(shade.stats.damage,24);
  close(e.state.effects.find(fx=>fx.type==='explosion').radius,2.75);
});

test('Crystal Venomancer shatters the entire shield, roots and amplifies damage from allies',async () => {
  const {e,spawn,dummy}=await fixture();
  const [venomancer]=spawn('crystal-venomancer',0,pt(16));
  const target=dummy(pt(17),{shield:180}),ally=dummy(pt(15),{side:0});
  e._fire(venomancer,target);
  close(target.shield,0);
  close(target.hp,276);
  close(target.statuses.find(s=>s.kind==='root').until-e.time,1.5);
  close(e.damage(ally,target,10).total,14);
  target.statuses=[];
  target.shield=180;
  e._fire(venomancer,target);
  assert.ok(target.shield>150);
  assert.ok(!target.statuses.length);
});

test('Crystal Venomancer breaks armor on its first unshielded hit and scatters shards after the caster dies',async () => {
  const {e,spawn,dummy}=await fixture();
  const [venomancer]=spawn('crystal-venomancer',0,pt(16));
  const target=dummy(pt(17)),bystander=dummy(pt(18.4)),outside=dummy(pt(20));
  target.stats.damageminimiser=70;
  e._fire(venomancer,target);
  close(target.hp,276);
  close(e.statValue(target,'damageminimiser'),0);
  e.damage(null,venomancer,900,{kind:'spell'});
  e.damage(null,target,800,{kind:'spell'});
  e._drainDeaths();
  close(bystander.statuses.find(s=>s.kind==='slow').magnitude,.3);
  assert.ok(!outside.statuses.some(s=>s.kind==='slow'));
});
