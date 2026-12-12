const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const root=path.join(__dirname,'..');
const rawCards=fs.readdirSync(path.join(root,'rarity')).filter(f=>f.endsWith('.json')).flatMap(f=>JSON.parse(fs.readFileSync(path.join(root,'rarity',f))));
const rawSpells=JSON.parse(fs.readFileSync(path.join(root,'data/spells.json')));
const catalogModule=()=>import(pathToFileURL(path.join(root,'arena/js/catalog.mjs')).href);

test('arena catalog retains all source cards and spells without mutating their definitions',async()=>{
  const {buildCatalog}=await catalogModule();
  const before=JSON.stringify([rawCards,rawSpells]);
  const catalog=buildCatalog(rawCards,rawSpells);
  assert.equal(catalog.cards.length,186);
  assert.equal(catalog.spells.length,26);
  assert.ok(catalog.byId instanceof Map);
  for(const card of catalog.cards){
    assert.deepEqual(card.raw,rawCards.find(c=>c.id===card.id));
    assert.equal(typeof card.ready,'boolean');
    assert.ok(Array.isArray(card.reasons),card.id);
    if(!card.ready)assert.ok(card.reasons.length>0,card.id);
  }
  assert.equal(JSON.stringify([rawCards,rawSpells]),before);
  assert.ok(catalog.cards.filter(c=>c.ready).length>=8,'enough fully authored cards for a legal deck');
});

test('spell catalog exposes the four rarity tiers and only the specified Legendary spells',async()=>{
  const {buildCatalog}=await catalogModule();
  const {spells}=buildCatalog([],rawSpells);
  assert.deepEqual([...new Set(spells.map(spell=>spell.rarity))].sort(),['Common','Epic','Legendary','Mystic']);
  const namesIn=rarity=>spells.filter(spell=>spell.rarity===rarity).map(spell=>spell.name).sort();
  assert.deepEqual(namesIn('Legendary'),['Dark Orb','Dragon Nest','Giga Bomb',"Stagnantia's Wrath"]);
  assert.deepEqual(namesIn('Mystic'),['Obsidian Fortress','Spirit Of The Wild']);
  assert.ok(namesIn('Epic').includes('Arcane Shield'));
});

test('numeric combat data keeps source scale, seconds, Count and successive hits separate',async()=>{
  const {buildCatalog}=await catalogModule();
  const {byId}=buildCatalog(rawCards,rawSpells);
  const soldier=byId.get('soldier');
  assert.equal(soldier.ready,true);
  assert.equal(soldier.stats.number,1);
  assert.equal(soldier.stats.range,4000);
  assert.equal(soldier.stats.speed,1050);
  assert.deepEqual([soldier.attack.count,soldier.attack.damage,soldier.attack.interval,soldier.attack.delay],[15,3,.2,1.75]);
  const hammies=byId.get('hammies');
  assert.equal(hammies.stats.number,3);
  assert.equal(hammies.attack.count,1);
  assert.equal(byId.get('henry').combat.attackWidth,1200);
  assert.equal(byId.get('arcanyx').combat.attackDistance,500);
  assert.equal(byId.get('arcanyx').stats.range,2100);
  assert.equal(byId.get('lumina').stats.attackSpeed,1.85);
  assert.equal(byId.get('sunrise').stats.range,2000);
  assert.equal(byId.get('tribe').combat.attackDistance,750);
});

test('The Dreadful Swamp uses its faction ID in member artwork paths',async()=>{
  const {buildCatalog,slugify}=await catalogModule();
  const {byId}=buildCatalog(rawCards,rawSpells);
  const groups=require('../data/groups.json');
  const members=['gloop','venomora','witch','plauge','toxic'];
  const group=groups.find(g=>g.name==='The Dreadful Swamp');
  const groupId=slugify(group.name);
  assert.deepEqual(group.members,members.map(id=>byId.get(id).name));
  for(const id of members){
    const card=byId.get(id);
    assert.equal(card.group,groupId,id);
    assert.equal(new URL(card.image).pathname,`/${groupId}/${id}.jpg`,id);
    assert.deepEqual(groups.filter(g=>g.members.includes(card.name)),[group],id);
  }
});

test('every ready definition preserves all 24 numerical stat keys and explicit missing-data locks',async()=>{
  const {buildCatalog}=await catalogModule();
  const {STAT_KEYS}=await import(pathToFileURL(path.join(root,'arena/js/rules.mjs')).href);
  const catalog=buildCatalog(rawCards,rawSpells);
  for(const card of catalog.cards.filter(c=>c.ready)){
    for(const key of STAT_KEYS)assert.ok(Number.isFinite(card.stats[key]),`${card.id}:${key}`);
    assert.ok(card.stats.health>0,card.id);
    assert.ok(card.stats.number>=1,card.id);
    assert.ok(card.combat.attackType==='none'||Number.isFinite(card.combat.attackDistance),card.id);
  }
  assert.equal(catalog.byId.get('nightfang').ready,true);
  assert.deepEqual(catalog.byId.get('nightfang').reasons,[]);
});

test('source-native ability text, spell Charge and Energy remain independently available',async()=>{
  const {buildCatalog}=await catalogModule();
  const catalog=buildCatalog(rawCards,rawSpells);
  assert.equal(catalog.byId.get('venomora').raw.trait,rawCards.find(c=>c.id==='venomora').trait);
  const bomb=catalog.spells.find(s=>s.name==='Giga Bomb');
  assert.equal(bomb.charge,5);
  assert.equal(bomb.energy,10);
  const healing=catalog.spells.find(s=>s.name==='Healing Light');
  assert.equal(healing.charge,1);
  assert.equal(healing.energy,1);
  assert.ok(catalog.spells.some(s=>s.ready),'a legal spell loadout exists');
});

test('only explicitly authored ability-only attackers can omit a positive Attack Speed',async()=>{
  const {buildCatalog}=await catalogModule(),raw=structuredClone(rawCards);
  raw.find(c=>c.id==='albert').stats.attackSpeed='-';
  const catalog=buildCatalog(raw,rawSpells);
  assert.equal(catalog.byId.get('chicken').ready,true);
  assert.equal(catalog.byId.get('chicken').attack.interval,0);
  assert.equal(catalog.byId.get('albert').ready,false);
  assert.match(catalog.byId.get('albert').reasons.join(' '),/positive Attack Speed/);
});

test('Relic normalization preserves the authored geometry, transformations and source statistics',async()=>{
  const {buildCatalog}=await catalogModule(),{byId}=buildCatalog(rawCards,rawSpells);
  const ali=byId.get('ali');assert.equal(ali.stats.range,1250);assert.equal(ali.combat.attackDistance,4500);assert.equal(ali.combat.attackWidth,1500);
  assert.equal(ali.stats.damage,30);assert.equal(ali.stats.attackSpeed,1.25);assert.equal(ali.combat.attackAngle,null);assert.deepEqual(ali.type,['Human']);
  for(const id of ['stacy','aeralis']){const c=byId.get(id);assert.equal(c.combat.attackShape,'cone');assert.ok(c.combat.attackAngle>0);assert.equal(c.raw.combatStats.attackAngle,null,'derived angles never rewrite source data');}
  assert.equal(byId.get('avalith').combat.attackShape,'line');assert.equal(byId.get('avalith').combat.targets,'ground');
  assert.equal(byId.get('naar').combat.projectileEndEffect,'explode');assert.equal(byId.get('naar').combat.impactSize,'1 × 1 tiles');
  for(const id of ['sylviana/butterflies','malvaris/phantomis','dark-necromancer/bladeknight','dark-necromancer/stormbow','dark-necromancer/ironhide'])assert.deepEqual([byId.get(id).combat.attackWidth,byId.get(id).combat.attackDistance],[500,500],id);
  assert.equal(byId.get('format').combat.refreshStatsOnTransform,true);assert.equal(byId.get('format').raw.stats.damage,'-');
  assert.equal(byId.get('shine').combat.attackType,'melee');assert.equal(byId.get('shine').stats.damage,16);
});
