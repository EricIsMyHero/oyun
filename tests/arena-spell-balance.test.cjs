const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const root=path.resolve(__dirname,'..');
const rawCards=fs.readdirSync(path.join(root,'rarity')).filter(name=>name.endsWith('.json'))
  .flatMap(name=>JSON.parse(fs.readFileSync(path.join(root,'rarity',name))));
const modules=Promise.all([import('../arena/js/catalog.mjs'),import('../arena/js/engine.mjs')]);
const spellData=require('../data/spells.json');
const near=(value,expected)=>assert.ok(Math.abs(value-expected)<1e-7,`${value} != ${expected}`);

async function fixture(){
  const [{buildCatalog},{ArenaEngine}]=await modules;
  const catalog=buildCatalog(rawCards,spellData);
  const e=new ArenaEngine({cards:catalog.cards,spells:catalog.spells,bot:false,
    deck:['hammies','b-b','scrapy','venomora','ben','freak','bethe','soldier'],spellDeck:['guard-post']});
  // Isolate spell attacks from automatic castle attacks and body separation.
  e._castles=()=>{};
  e._separation=()=>{};
  function unit(side,x,y,health=500,shield=0){
    const base=catalog.byId.get('ben');
    const def={...base,id:'spell-fixture',raw:{},forms:[],
      stats:{...base.stats,health,shield,dodge:0,damageminimiser:0,number:1,damage:0,vision:8000,speed:0},
      combat:{...base.combat,attackType:'none',movementType:'ground'}};
    return e.spawn(def,side,{x,y},1,{count:1,positions:[{x,y}]})[0];
  }
  function cast(id,point={x:20,y:14}){
    const spell=catalog.spellById.get(id);
    assert.equal(spell.ready,true,id);
    e.teams[0].spellIds=[id];
    e.teams[0].spellIndex=0;
    e.teams[0].energy=spell.energy;
    assert.equal(e.cast(0,point).ok,true,id);
  }
  return {e,unit,cast};
}

test('Lunar Mirrage only copies up to five nearby allies for 27 seconds',async()=>{
  const {e,unit,cast}=await fixture();
  for(let i=0;i<7;i++)unit(0,19+i*.22,14);
  const foe=unit(1,20,14);
  const castle=e.castles[1];castle.x=21;
  cast('lunar-mirrage');
  const copies=e.units.filter(u=>u.memory.illusion);
  assert.equal(copies.length,5);
  assert.ok(copies.every(u=>u.expiresAt===27));
  assert.equal(foe.hp,500);
  assert.equal(castle.hp,1000);
  e.step(27.05);
  assert.ok(copies.every(u=>!u.alive));
});

test('Serenity adds shield capacity and uses 25 for depleted or unshielded units',async()=>{
  const {e,unit,cast}=await fixture();
  const full=unit(0,20,14,500,100),partial=unit(0,21,14,500,100);
  const depleted=unit(0,22,14,500,100),empty=unit(0,19,14),foe=unit(1,20,14);
  partial.shield=30;depleted.shield=0;
  cast('shield-of-serenity');
  assert.deepEqual([full,partial,depleted,empty,foe].map(u=>[u.shield,e.maxShield(u)]),
    [[120,120],[50,120],[25,125],[25,25],[0,0]]);
});

test('Guard Post summons on the eight-second cadence, dispatches nearby fighters and caps at five',async()=>{
  const {e,unit,cast}=await fixture();
  cast('guard-post',{x:10,y:14});
  const post=e.units[0],fighters=()=>e.units.filter(u=>u.def.id==='guard-post/fighter');
  assert.equal(post.hp,400);
  assert.equal(post.expiresAt,100);
  e.step(7.99);assert.equal(fighters().length,0);
  e.step(.04);assert.equal(fighters().length,1);
  const fighter=fighters()[0],{health,damage,attackSpeed,range,vision}=fighter.stats;
  assert.deepEqual([health,damage,attackSpeed,range,vision],[60,8,1,1000,4000]);
  const x=fighter.x,foe=unit(1,x+4.1,14);
  assert.equal(e._target(fighter),null);
  foe.x=x+3.9;
  assert.equal(e._target(fighter),foe);
  e.step(.2);assert.ok(fighter.x>x);
  e.step(45);assert.equal(post.memory.fighterCount,5);
});

test('Watchtower marks on every fourth successful hit and increases incoming damage by 20%',async()=>{
  const {e,unit,cast}=await fixture();
  const target=unit(1,13,14);
  cast('watchtower',{x:10,y:14});
  const tower=e.units.find(u=>u.isBuilding);
  assert.deepEqual([tower.stats.range,tower.stats.vision,tower.stats.attackSpeed],[6000,8000,1.75]);
  for(let i=0;i<3;i++)e._resolveHit(tower,target,{kind:'attack',damage:10});
  assert.ok(!target.statuses.some(s=>s.kind==='marked'));
  e._resolveHit(tower,target,{kind:'attack',damage:10});
  const mark=target.statuses.find(s=>s.kind==='marked');
  near(mark.until,6);near(mark.magnitude,.2);
  near(e.damage(tower,target,50,{kind:'spell'}).total,60);
});

test('Mana Surge uses the current mana without spending it and deals 20% damage to castles',async()=>{
  const {e,unit,cast}=await fixture();
  const target=unit(1,20,14),outside=unit(1,22,14);
  const castle=e.castles[1];castle.x=22;
  unit(0,17,14);
  e.teams[0].mana=20;
  cast('mana-surge');
  near(target.hp,350);near(outside.hp,500);near(castle.hp,970);
  assert.equal(e.teams[0].mana,20);
});

test('Laser moves down a two-tile-wide line, hits once and uses the two alternative low-health triggers',async()=>{
  const {e,unit,cast}=await fixture();
  const nearHealthy=unit(1,18,14),half=unit(1,20,14,900),low=unit(1,21.5,14,350),outside=unit(1,20,16);
  half.hp=400;low.hp=190;
  const castle=e.castles[1];castle.x=23;
  unit(0,17,14);
  cast('laser');
  assert.equal(nearHealthy.hp,500);
  e.step(.12);
  assert.ok(nearHealthy.hp<500);
  assert.equal(low.hp,190);
  e.step(.5);
  near(nearHealthy.hp,325);near(half.hp,100);assert.equal(low.alive,false);
  near(outside.hp,500);near(castle.hp,925);
});

test('Dark Orb uses team vision at detonation to deal 250 or 25 castle damage',async()=>{
  for (const visible of [true,false]){
    const {e,unit,cast}=await fixture();
    const castle=e.castles[1],scout=unit(0,castle.x-4,castle.y);
    assert.equal(e.canSee(scout,castle),true);
    cast('dark-orb',{x:10,y:14});
    const orb=e.units.find(u=>u.buildingKind==='dark-orb');
    if(!visible)scout.x=20;
    assert.equal(e.canSee(scout,castle),visible);

    e.damage(null,orb,1000,{kind:'spell'});
    e._drainDeaths();
    near(castle.hp,visible?750:975);
  }
});

test('Giga Bomb scales each castle burn tick with current vision',async()=>{
  const {e,unit,cast}=await fixture();
  const castle=e.castles[1],scout=unit(0,20,castle.y);
  assert.equal(e.canSee(scout,castle),false);
  cast('giga-bomb',{x:castle.x,y:castle.y});
  near(castle.hp,972.5);
  e.step(1);
  near(castle.hp,972);

  scout.x=castle.x-4;
  e.step(1);
  near(castle.hp,967);

  scout.x=20;
  e.step(1);
  near(castle.hp,966.5);
  near(e.damage(scout,castle,10,{kind:'attack',secondary:true}).total,10);
});

test('Nightfall afflicts cards in its four-tile area until the curse expires even after leaving',async()=>{
  const {e,unit,cast}=await fixture();
  const target=unit(1,23.9,14),outside=unit(1,24.5,14),source=unit(0,21,14);
  cast('nightfall-curse');
  e.step(.05);
  near(target.hp,489.5);near(outside.hp,500);
  near(e.damage(source,target,20,{kind:'spell'}).total,30);
  target.x=25;
  e.step(.05);
  near(e.damage(source,target,20,{kind:'spell'}).total,30);
  e.step(6.3);
  near(e.damage(source,target,20,{kind:'spell'}).total,20);
});

test('Arcane Shield protects up to three nearby allies for ten seconds',async()=>{
  const {e,unit,cast}=await fixture();
  const allies=[20,20.2,20.4,20.8].map(x=>unit(0,x,14));
  const foe=unit(1,20,14);
  cast('arcane-shield');
  assert.deepEqual(allies.map(u=>u.statuses.some(s=>s.kind==='untouchable')),[true,true,true,false]);
  near(e.damage(foe,allies[0],50,{kind:'spell'}).total,0);
  e.step(10.05);near(e.damage(foe,allies[0],50,{kind:'spell'}).total,50);
});

test('Void Rift pulls for four seconds, blocks outgoing damage and applies the last tick and blast',async()=>{
  const {e,unit,cast}=await fixture();
  const target=unit(1,21.5,14,200),ally=unit(0,19,14),outside=unit(1,23,14);
  const castle=e.castles[1];castle.x=23;
  cast('void-rift');
  e.step(2.05);near(target.hp,190);assert.ok(target.x<21.5);
  near(e.damage(target,ally,50,{kind:'spell'}).total,0);
  e.step(2);
  near(target.hp,130);near(outside.hp,500);near(castle.hp,982);
  near(e.damage(target,ally,50,{kind:'spell'}).total,50);
});

test('Spirit suppresses regeneration, steal and crits of enemies for twelve seconds',async()=>{
  const {e,unit,cast}=await fixture();
  const enemy=unit(1,23.5,14),ally=unit(0,20,14);
  Object.assign(enemy.stats,{healrecovery:5,shieldrecovery:5,lifesteal:25,lifestealChance:50,criticalChance:50,criticDamage:2});
  enemy.hp=400;
  cast('spirit-of-the-wild');
  e.step(.05);
  for(const key of ['healrecovery','shieldrecovery','lifesteal','lifestealChance','criticalChance'])near(e.statValue(enemy,key),0);
  near(e.statValue(enemy,'criticDamage'),1);
  near(e.damage(enemy,ally,50,{kind:'attack',critical:true,secondary:true}).total,50);
  near(e.heal(enemy,30),0);
  assert.ok(!ally.statuses.some(s=>s.kind==='suppression'));
  e.step(12);near(e.statValue(enemy,'criticDamage'),2);
});

test("Stagnantia's Wrath swallows small units for free and waits one second before each of three blasts",async()=>{
  const {e,unit,cast}=await fixture();
  const castle=e.castles[1];castle.x=21.5;
  const small=unit(1,20,14,199);
  cast('stagnantias-wrath');
  e.step(.05);assert.equal(small.alive,false);
  let field=e.state.fields[0];assert.equal(field.explosions,0);assert.equal(field.blast,null);
  const bystander=unit(1,21.4,14,600);
  for(let i=1;i<=3;i++){
    const victim=unit(1,20.65,14,300,50);
    e.step(.05);assert.equal(victim.alive,false);
    near(bystander.hp,600-(i-1)*100);
    e.step(.8);near(bystander.hp,600-(i-1)*100);
    e.step(.23);near(bystander.hp,600-i*100);
    assert.equal(field.explosions,i);
  }
  assert.equal(e.state.fields.length,0);near(castle.hp,1000);
});
