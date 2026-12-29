const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const root = path.join(__dirname, '..');
const modalSource = fs.readFileSync(path.join(root, 'js/core/modal.js'), 'utf8');
const schema = modalSource.slice(modalSource.indexOf('const STAT_DEFS'), modalSource.indexOf('/* ════════════════════════════════════════════════════════\n   BUILDER HELPERS'));
const helpers = modalSource.slice(modalSource.indexOf('function modalEscape'), modalSource.indexOf('function buildAscendedBanner'));
const context = vm.createContext({ modalStatsPage:1, modalCardSection:'stats' });
vm.runInContext(schema + helpers, context);
const run = code => vm.runInContext(code, context);
const files = fs.readdirSync(path.join(root, 'rarity')).filter(f => f.endsWith('.json')).sort();
const cards = files.flatMap(f => JSON.parse(fs.readFileSync(path.join(root, 'rarity', f))));
function allForms(card) {
  return [card, ...(card.forms || []).flatMap(allForms), ...['type1','type2','upgradedsecondForm'].flatMap(k => card[k] ? allForms(card[k]) : [])];
}
const forms = cards.flatMap(allForms);
const {restoreHistoricalAbilityNames,restorePreBalance} = require('./card-role-history.cjs');
const originalCards = require('./fixtures/pre-book2-cards.json').order.map(id => cards.find(c => c.id === id));
const originalForms = originalCards.flatMap(allForms);

test('original cards retain complete combat profiles while the imported roster grows to 186 cards and 255 definitions', () => {
  assert.equal(cards.length, 186);
  assert.equal(forms.length, 255);
  assert.equal(originalForms.length, 193);
  for (const card of originalForms) {
    const p = card.combatStats;
    assert.ok(p, card.name);
    assert.ok(['melee','ranged','mixed','none'].includes(p.attackType), card.name);
    assert.equal(typeof p.multiTarget, 'boolean', card.name);
    assert.ok(['single','cone','circle','line','square','multi','none'].includes(p.attackShape), card.name);
    assert.ok(['ground','flying','hovering'].includes(p.movementType), card.name);
    assert.equal(p.groundEffectImmune, p.movementType !== 'ground', card.name);
    assert.ok(['very-light','light','medium','heavy','very-heavy'].includes(p.weight), card.name);
    assert.ok(['ground','air','both','none'].includes(p.targets), card.name);
    for (const key of ['attackWidth','attackDistance','attackAngle']) assert.ok(p[key] === null || Number.isFinite(p[key]) && p[key] >= 0, `${card.name}: ${key}`);
    if (p.multiTarget) assert.ok(p.maxTargets === null || p.maxTargets > 1, card.name);
    else assert.ok(p.maxTargets === 0 || p.maxTargets === 1, card.name);
    if (p.attackType === 'none') assert.equal(p.targets, 'none', card.name);
  }
});

test('every card and form has a complete, distinct English story', () => {
  const seen = new Set();
  for (const form of forms) {
    const story = form.story?.trim() || '';
    assert.ok(Array.from(story).length >= 2500, form.name);
    assert.ok(!seen.has(story), form.name);
    seen.add(story);
  }
});

test('burst damage is independent from simultaneous target count, including distinct dual forms', () => {
  assert.equal(cards.find(c => c.id === 'soldier').combatStats.maxTargets, 1);
  assert.equal(cards.find(c => c.id === 'tenta').combatStats.maxTargets, 5);
  assert.equal(cards.find(c => c.id === 'hailey').combatStats.attackAngle, 360);
  assert.equal(cards.find(c => c.id === 'hailey').combatStats.attackWidth, 1000);
  const ray = cards.find(c => c.id === 'mr-and-mrs-ray');
  assert.equal(ray.type1.combatStats.multiTarget, true);
  assert.equal(ray.type2.combatStats.multiTarget, false);
  assert.equal(ray.type1.forms[0].combatStats.multiTarget, true);
  assert.equal(ray.type2.forms[0].combatStats.multiTarget, false);
});

test('stat magnitude handles comma decimals, burst damage and missing or zero values', () => {
  assert.equal(run("modalStatMagnitude('0,80s')"), .8);
  assert.equal(run("modalStatMagnitude('2x6')"), 12);
  assert.equal(run("modalStatMagnitude('2 × 6')"), 12);
  assert.equal(run("modalStatMagnitude('1000/2500')"), 1000);
  assert.equal(run("modalStatMagnitude('0%')"), 0);
  for (const v of [null, undefined, '-', '—', '', 'unknown']) {
    context.value = v;
    assert.equal(run('modalStatMagnitude(value)'), null);
  }
});

test('crystals reward faster attacks and lower delay, mana cost and shield depletion', () => {
  for (const key of ['attackSpeed','delay','mana','shieldtakendamage']) {
    context.key = key;
    assert.ok(run('modalStatRating({key, max:100}, 1) >= modalStatRating({key, max:100}, 4)'));
  }
  assert.equal(run("modalStatRating({key:'health', max:1000}, 1000)"), 5);
  assert.equal(run("modalStatRating({key:'health', max:1000}, 0)"), 0);
  assert.equal(run("modalStatRating({key:'damage', max:200}, 300)"), 5);
  assert.equal(run("modalStatRating({key:'damage', max:200}, '—')"), null);
});

test('all 24 numeric stats remain visible with the requested first page pairing', () => {
  context.card = cards.find(c => c.id === 'nitrox');
  const html = run('buildModalStats(card)');
  const pages = html.split('<section class="modal-stat-page"').slice(1);
  const keys = str => [...str.matchAll(/data-stat="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(keys(pages[0]), ['health','shield','damage','sps','attackSpeed','delay','mana','number','range','speed','criticDamage','criticalChance','lifesteal','lifestealChance']);
  assert.equal(keys(pages[1]).length, 10);
  assert.equal(new Set(keys(html)).size, 24);
  assert.equal(pages.length, 3);
  assert.ok(!html.includes('stat-bar'));
  const sections = run("buildCardSections(card, 'Ability text', 'Lore text')");
  assert.match(sections, /card-section-levels/);
  assert.match(sections, /Level 1/);
  assert.match(sections, /card-section-lore/);
  assert.equal((sections.match(/data-card-section=/g) || []).length, 4);
});

test('missing data stays explicit, values are escaped, and a zero stat is never hidden', () => {
  const html = run("buildStatTiles(STAT_DEFS, {health:0, damage:'<script>boom</script>'})");
  assert.match(html, /modal-stat-value">0</);
  assert.match(html, /&lt;script&gt;/);
  assert.ok(!html.includes('<script>'));
  assert.equal((html.match(/data-stat=/g) || []).length, 8);
  assert.match(html, /No comparison data/);
});

test('conditional flight and splash damage display their activation rules', () => {
  context.card = cards.find(c => c.id === 'xii-josh');
  assert.match(run('buildCombatProfile(card)'), /10 saniyə uçar/);
  context.card = cards.find(c => c.id === 'voltriker');
  assert.match(run('buildCombatProfile(card)'), /Hər 4-cü vuruşda/);
  context.card = { stats:{}, combatStats:{}, type:['Unknown'] };
  assert.doesNotMatch(run('buildCombatProfile(card)'), /undefined|null/);
});


test('modal stat, profile and level renderers use inline icons without emoji', () => {
  context.card = cards.find(c => c.id === 'nitrox');
  for (const expr of ['buildModalStats(card)', 'buildCombatProfile(card)', 'buildStarLevels(card.showlevels)']) {
    const html = run(expr);
    assert.doesNotMatch(html, /\p{Extended_Pictographic}|\p{Emoji_Presentation}/u);
  }
  assert.match(run('buildModalStats(card)'), /<svg class="modal-icon"/);
});


test('ability descriptions, turn abilities and star upgrades preserve their historical content', () => {
  const content=originalCards.map(restorePreBalance).map(restoreHistoricalAbilityNames).flatMap(allForms).map(c=>[c.id??null,c.name,c.trait??null,c.abilityName??null,c.turns??null,c.showlevels??null]);
  assert.equal(crypto.createHash('sha256').update(JSON.stringify(content)).digest('hex'),
    '99c5bdb95faeacb15817df37a200e42af86d98463977e3d5705fcd68bc4c74cf');
});

test('every root and nested card definition has an English ability title', () => {
  for (const card of forms) assert.match(card.abilityName,/^[A-Za-z][A-Za-z0-9 ’'-]+$/,card.name);
  assert.equal(forms.find(c=>c.id==='shadow-thief').abilityName,'Shadow Ambush');
  assert.equal(forms.find(c=>c.id==='reflection').abilityName,'Decoy Target');
});

test('Henry projectile width and attack travel distance are independent of Range', () => {
  context.card=cards.find(c=>c.id==='henry');
  assert.equal(context.card.combatStats.attackWidth,1100);
  assert.equal(context.card.combatStats.attackDistance,1250);
  assert.equal(context.card.additionalStats.range,'1250');
  const html=run('buildCombatProfile(card)');
  assert.match(html,/Projectile Width/);
  assert.match(html,/1\.1 tiles/);
  assert.match(html,/Attack Distance/);
  assert.match(html,/1\.25 tiles/);
});

test('Arcanyx has an authored 500-point travel limit independent of Range', () => {
  context.card=structuredClone(cards.find(c=>c.id==='arcanyx'));
  assert.equal(context.card.combatStats.attackDistanceMatchesRange,false);
  assert.equal(context.card.additionalStats.range,'2100');
  assert.equal(run('modalAttackDistance(card)'),500);
  context.card.additionalStats.range='2600/4800';
  assert.equal(run('modalAttackDistance(card)'),500);
  assert.equal(context.card.combatStats.projectileEndEffect,'explode');
  const html=run('buildCombatProfile(card)');
  assert.match(html,/0\.5 tiles/);
  assert.match(html,/1\.5 × 1\.5 tiles/);
  assert.doesNotMatch(html,/Matches current Range/);
  assert.match(html,/Explodes/);
});

test('explicit opt-in can still resolve travel distance from the maximum Range variant', () => {
  context.card={additionalStats:{range:'2600/4800'},combatStats:{attackDistanceMatchesRange:true}};
  assert.equal(run('modalAttackDistance(card)'),4800);
  context.card.additionalStats.range='-';
  assert.equal(run('modalAttackDistance(card)'),null);
});

test('movement classifications match the provided hovering and flying rosters', () => {
  const key=c=>c.id || c.name.toLowerCase().replaceAll(' ','-');
  assert.deepEqual(forms.filter(c=>!c.isDual&&c.combatStats?.movementType==='hovering').map(key).sort(),
    ['cryon','tornado','astranova','whisper','fallen-angel','void-wraith','xii-josh','dracula'].sort());
  assert.deepEqual(forms.filter(c=>!c.isDual&&c.combatStats?.movementType==='flying').map(key).sort(),
    ['bees','angels','hornets','venom-fangs','bats','butterflies','phoenix','neon-droid','flock-of-ravens','dracula','eagle','blood-moth'].sort());
  assert.equal(run('MODAL_MOVEMENT.hovering.layer'),'ground');
  assert.equal(run('MODAL_MOVEMENT.hovering.groundEffectImmune'),true);
  assert.equal(run('MODAL_MOVEMENT.ground.groundEffectImmune'),false);
  assert.equal(run('MODAL_MOVEMENT.flying.layer'),'air');
});

test('new profile and stat labels are English while conditional ability text stays authored', () => {
  context.card=cards.find(c=>c.id==='cryon');
  const html=run('buildCombatProfile(card)');
  assert.match(html,/Hovering/);
  assert.match(html,/Ground Effect Immunity/);
  assert.doesNotMatch(html,/[ƏəıİşŞçÇğĞüÜöÖ]/);
  const stats=run('buildModalStats(card)');
  assert.match(stats,/Primary Stats/);
  assert.match(stats,/Recovery &amp; Defense|Recovery & Defense/);
  assert.doesNotMatch(stats,/[ƏəıİşŞçÇğĞüÜöÖ]/);
});


test('distance and speed display use 1,000 source points per tile without changing ratings', () => {
  assert.equal(run('modalDistance(5000)'), '5 tiles');
  assert.equal(run('modalDistance(500)'), '0.5 tiles');
  assert.equal(run('modalDistance(1000)'), '1 tile');
  assert.equal(run('modalDistance(1250)'), '1.25 tiles');
  assert.equal(run("modalStatDisplay('range', '1000/2500')"), '1 / 2.5 tiles');
  assert.equal(run("modalStatDisplay('speed', '5000')"), '5 tiles/s');
  assert.equal(run("modalStatDisplay('speed', '1150')"), '1.15 tiles/s');
  assert.equal(run("modalStatDisplay('speed', '1000')"), '1 tile/s');
  assert.equal(run("modalStatDisplay('range', '-')"), '—');
  assert.equal(run("modalStatDisplay('range', 0)"), '0 tiles');
  const html=run("buildStatTiles(ADD_STAT_DEFS.filter(d=>d.key==='speed'), {speed:5000})");
  assert.match(html,/5 tiles\/s/);
  assert.match(html,/Relative rating: 5\/5/);
  assert.equal(run("modalStatDisplay('health', 5000)"), 5000);
});

test('Range only appears as a stat on the first page', () => {
  context.card=cards.find(c=>c.id==='henry');
  const html=run('buildModalStats(card)');
  assert.equal((html.match(/data-stat="range"/g)||[]).length,1);
  assert.doesNotMatch(html,/data-profile="range"/);
});

test('single-target width defaults to 500 points while authored widths and non-attackers are preserved', () => {
  assert.equal(run("modalAttackWidth({combatStats:{multiTarget:false,attackType:'ranged',attackWidth:null}})"),500);
  assert.equal(run("modalAttackWidth({combatStats:{multiTarget:true,attackType:'ranged',attackWidth:null}})"),null);
  assert.equal(run("modalAttackWidth({combatStats:{multiTarget:false,attackType:'none',attackWidth:null}})"),null);
  assert.equal(run("modalAttackWidth({combatStats:{multiTarget:false,attackType:'melee',attackWidth:1200}})"),1200);
});

test('Mundane projectile geometry follows the requested values, including Mini Freaks', () => {
  const expected={
    hammies:[500,500], 'b-b':[500,500], scrapy:[500,500], nitrox:[500,2400], nortex:[500,500], gloop:[1000,500],
    venomora:[500,500], blocker:[500,500], fen:[1000,3600], ben:[500,500], freak:[500,500], nightprowler:[1250,1000],
    twins:[1100,2700], bethe:[1250,1250], snaykies:[500,500], soldier:[500,500], bees:[500,500], hailey:[1000,1100],
    angels:[500,500], boomix:[500,500], phewphew:[500,500], 'chrono-mage':[500,500], 'aegis-guard':[500,500],
    ironjaw:[500,500], 'm-manager':[1000,2950], srail:[1500,500], cryon:[500,2250],
  };
  for (const [id,dimensions] of Object.entries(expected)) {
    const p=cards.find(c=>c.id===id).combatStats;
    assert.deepEqual([p.attackWidth,p.attackDistance],dimensions,id);
  }
  const profile=id=>cards.find(c=>c.id===id).combatStats;
  for (const id of ['scrapy','fen']) assert.equal(profile(id).attackShape,'cone');
  for (const id of ['nitrox','ben']) assert.equal(profile(id).targets,'ground');
  for (const id of ['freak','ironjaw','m-manager']) assert.equal(profile(id).weight,'heavy');
  for (const id of ['nightprowler','bethe']) assert.equal(profile(id).attackAngle,75);
  assert.equal(profile('bethe').weight,'medium');
  const mini=cards.find(c=>c.id==='freak').forms.find(c=>c.name==='Mini Freaks').combatStats;
  assert.deepEqual([mini.attackWidth,mini.attackDistance,mini.weight],[500,500,'medium']);
  assert.deepEqual([profile('henry').attackWidth,profile('henry').attackDistance],[1100,1250]);
});


test('Familiar geometry and explicit weight, target and impact overrides match the request', () => {
  const familiar=originalCards.filter(c=>c.rarity==='Familiar');
  assert.equal(familiar.length,24);
  const geometry={warborn:[1000,500],trac:[1000,500],tornado:[750,1200],'shadow-reaper':[1500,1000]};
  const weights={frostshot:'heavy',warborn:'very-heavy',nyra:'light',trac:'heavy',dino:'very-heavy',tenta:'heavy',astranova:'light',cassandra:'light'};
  for (const card of familiar) {
    const p=card.combatStats;
    assert.deepEqual([p.attackWidth,p.attackDistance],geometry[card.id] || [500,500],card.id);
    if (weights[card.id]) assert.equal(p.weight,weights[card.id],card.id);
  }
  const profile=id=>familiar.find(c=>c.id===id).combatStats;
  assert.equal(profile('albert').targets,'both');
  assert.equal(profile('tenta').targets,'ground');
  assert.equal(profile('chicken').impactSize,'2 × 2 tiles');
  assert.equal(profile('chicken').projectileEndEffect,'explode');
  assert.equal(profile('tornado').impactSize,'0.75 × 0.75 tiles');
  assert.equal(profile('shadow-reaper').attackShape,'cone');
  assert.equal(profile('shadow-reaper').attackAngle,180);
  const mini=familiar.find(c=>c.id==='turtle').forms.find(c=>c.name==='Mini Turtles').combatStats;
  assert.deepEqual([mini.attackWidth,mini.attackDistance],[500,500]);
  assert.equal(mini.weight,'light'); // No weight change was requested for this form.
});

test('Kai repeats two single-target hits then one 360-degree area hit without changing the base profile', () => {
  context.card=cards.find(c=>c.id==='kai');
  const before=JSON.stringify(context.card.combatStats);
  for (let hit=1;hit<=9;hit++) {
    context.hit=hit;
    const step=run('modalAttackStep(card,hit)');
    const area=hit%3===0;
    assert.equal(step.attackShape,area?'circle':'single');
    assert.equal(step.attackAngle,area?360:null);
    assert.equal(step.multiTarget,area);
    assert.equal(step.maxTargets,area?null:1);
    assert.equal(step.attackWidth,500);
    assert.equal(step.attackDistance,500);
  }
  assert.equal(JSON.stringify(context.card.combatStats),before);
  assert.equal(run('modalAttackStep(card,0)'),null);
  const html=run('buildCombatProfile(card)');
  assert.match(html,/Conditional/);
  assert.match(html,/Single target \/ Single target \/ Circular/);
  assert.match(html,/lang="az" data-attack-sequence/);
  assert.match(html,/1: Tək hədəf · 2: Tək hədəf · 3: 360° sahə/);
});

test('Familiar impact dimensions remain in tiles while projectile widths use source points', () => {
  context.card=cards.find(c=>c.id==='tornado');
  const html=run('buildCombatProfile(card)');
  assert.match(html,/0\.75 tiles/);
  assert.match(html,/0\.75 × 0\.75 tiles/);
  assert.doesNotMatch(html,/0\.00075/);
  context.card=cards.find(c=>c.id==='chicken');
  assert.match(run('buildCombatProfile(card)'),/2 × 2 tiles/);
  assert.match(run('buildCombatProfile(card)'),/Explodes/);
});

test('named Arcane cards and forms use the requested geometry, layers, impacts and weights', () => {
  const arcane=JSON.parse(fs.readFileSync(path.join(root,'rarity/arcane.json')));
  const named=['arcanyx','leafshade','jestro','tphoenix','corsair-crew','ship-cannoneer','toxic','lumina','hell-boy','slasherx','sheriff','nurse','tribe','earthshakers','whisper','roguex','void-striker','sunrise','shellbyte','wong'];
  const geometry={'ship-cannoneer':[500,1600],lumina:[500,1500],slasherx:[1000,1000],tribe:[500,750],earthshakers:[1000,1000],'void-striker':[1000,1400],wong:[500,1000]};
  const card=id=>arcane.find(c=>c.id===id);
  const profile=id=>card(id).combatStats;
  for (const id of named) {
    const p=profile(id);
    assert.deepEqual([p.attackWidth,p.attackDistance],geometry[id]||[500,500],id);
    assert.equal(p.attackDistanceMatchesRange,false,id);
  }
  for (const [id,name] of [['jestro','Cratex'],['tphoenix','Phoenix'],['corsair-crew','Pirate Girls']]) {
    const p=card(id).forms.find(c=>c.name===name).combatStats;
    assert.deepEqual([p.attackWidth,p.attackDistance],[500,500],name);
  }
  for (const id of ['arcanyx','ship-cannoneer','sunrise']) assert.equal(profile(id).targets,'ground',id);
  assert.equal(profile('arcanyx').impactSize,'1.5 × 1.5 tiles');
  assert.equal(profile('tphoenix').impactSize,'1 × 1 tiles');
  assert.equal(profile('tphoenix').projectileEndEffect,'explode');
  const phoenix=card('tphoenix').forms.find(c=>c.name==='Phoenix').combatStats;
  assert.equal(phoenix.movementType,'flying');
  assert.equal(phoenix.groundEffectImmune,true);
  const egg=card('tphoenix').forms.find(c=>c.name==='Fire Egg').combatStats;
  assert.equal(egg.attackType,'none');
  assert.equal(egg.attackWidth,null);
  assert.equal(egg.attackDistance,null);
  for (const id of ['hell-boy','shellbyte']) assert.equal(profile(id).weight,'heavy',id);
  assert.equal(profile('whisper').weight,'very-light');
  assert.equal(profile('whisper').movementType,'hovering');
  assert.equal(profile('slasherx').attackAngle,90);
  assert.equal(profile('void-striker').attackAngle,75);
  assert.equal(profile('void-striker').attackShape,'cone');
  assert.deepEqual(card('void-striker').type,['Alien']);
});

test('Arcane balance overrides preserve the requested DPS and distinguish Range from travel distance', () => {
  const card=id=>cards.find(c=>c.id===id);
  const values=id=>{const c=card(id);return [c.stats.damage,c.stats.attackSpeed,c.stats.sps,c.additionalStats.range];};
  assert.deepEqual(values('lumina'),['56','1.85s','30','1500']);
  assert.deepEqual(values('sunrise'),['38','1.50s','25','2000']);
  assert.equal(card('toxic').additionalStats.range,'1050');
  assert.equal(card('void-striker').additionalStats.range,'1400');
  context.card=card('sunrise');
  assert.match(run('buildModalStats(card)'),/data-stat="range"[\s\S]*?2 tiles/);
  assert.equal(run('modalAttackDistance(card)'),500);
});

test('Relic roots and named summoned forms use their authored projectile widths and travel distances', () => {
  const relic=JSON.parse(fs.readFileSync(path.join(root,'rarity/relic.json'))).filter(c=>!c.sourceWorkbook);
  const geometry={stacy:[1000,2600],death:[500,500],sylviana:[500,500],malvaris:[500,500],etheris:[500,500],magma:[500,500],avalith:[1000,1750],far:[500,500],demotron:[500,500],format:[500,500],pyhsic:[500,500],naar:[500,500],lyra:[500,500],aeralis:[1000,2500],'dark-necromancer':[500,500],shine:[500,500],bloodraider:[1000,2000],'fallen-angel':[500,500],worms:[500,500],unara:[500,500],ali:[1500,4500],clara:[500,500],artist:[500,500]};
  assert.equal(Object.keys(geometry).length,relic.length);
  for(const [id,expected] of Object.entries(geometry)){
    const p=relic.find(c=>c.id===id).combatStats;
    assert.deepEqual([p.attackWidth,p.attackDistance],expected,id);assert.equal(p.attackDistanceMatchesRange,false,id);
  }
  for(const [id,names] of [['sylviana',['Butterflies']],['malvaris',['Phantomis']],['dark-necromancer',['Bladeknight','Stormbow','Ironhide']]]){
    const card=relic.find(c=>c.id===id);
    for(const name of names){const p=card.forms.find(c=>c.name===name).combatStats;assert.deepEqual([p.attackWidth,p.attackDistance],[500,500],name);}
  }
  const ravens=relic.find(c=>c.id==='artist').forms[0].combatStats;
  assert.equal(ravens.attackWidth,500);assert.equal(ravens.attackDistance,500);assert.equal(ravens.healthless,true);assert.equal(ravens.untargetable,true);assert.equal(ravens.movementType,'flying');
});

test('Relic cones, lines, single targets, attack layers and endpoint explosions remain distinct', () => {
  const card=id=>cards.find(c=>c.id===id),p=id=>card(id).combatStats;
  for(const id of ['stacy','aeralis']){assert.equal(p(id).attackShape,'cone');assert.equal(p(id).multiTarget,true);assert.equal(p(id).maxTargets,null);}
  assert.equal(p('avalith').attackShape,'line');assert.equal(p('avalith').targets,'ground');assert.equal(p('avalith').multiTarget,true);
  assert.equal(p('malvaris').attackShape,'single');assert.equal(p('malvaris').multiTarget,false);assert.equal(p('malvaris').maxTargets,1);assert.equal(p('malvaris').attackAngle,null);
  assert.equal(card('malvaris').stats.damage,'3x23','successive hits are not simultaneous targets');
  assert.equal(p('naar').projectileEndEffect,'explode');assert.equal(p('naar').impactSize,'1 × 1 tiles');assert.equal(p('naar').multiTargetCondition,undefined,'the basic endpoint explosion is not gated by the grenade ability');
  assert.equal(p('shine').attackType,'melee');assert.equal(p('shine').attackShape,'single');assert.equal(p('shine').maxTargets,1);assert.equal(p('shine').targets,'ground');
  assert.equal(p('fallen-angel').targets,'ground');assert.equal(p('fallen-angel').movementType,'hovering');assert.equal(p('fallen-angel').groundEffectImmune,true);
  assert.equal(card('sylviana').forms[0].combatStats.movementType,'flying');
  assert.deepEqual(card('far').type,['Alien']);
});

test('Ali keeps acquisition Range separate from line travel and Format identifies its base form', () => {
  const ali=cards.find(c=>c.id==='ali'),format=cards.find(c=>c.id==='format');
  assert.deepEqual([ali.stats.damage,ali.stats.attackSpeed,ali.stats.sps,ali.additionalStats.range],['30','1.25s','24','1250']);
  assert.deepEqual(ali.type,['Human']);assert.equal(ali.combatStats.attackShape,'line');assert.equal(ali.combatStats.attackAngle,null);
  context.card=ali;
  assert.match(run('buildModalStats(card)'),/data-stat="range"[\s\S]*?1.25 tiles/);
  const html=run('buildCombatProfile(card)');assert.match(html,/4.5 tiles/);assert.match(html,/1.5 tiles/);
  assert.match(html,/data-profile="attackAngle"[\s\S]*?<strong>—<\/strong>/);
  assert.equal(format.combatStats.refreshStatsOnTransform,true);
  assert.equal(format.stats.damage,'-');assert.equal(format.additionalStats.range,'-');
  context.card=format;assert.match(run('buildCombatProfile(card)'),/data-copy-stats-note/);
});

test('Ascendant geometry is authored in both partner forms and Avara exposes all four impact areas',()=>{
 for(const id of ['reacher','bastra','maapp','avara']){const root=cards.find(c=>c.id===id);assert.ok(root.ascension.partnerIds.length);for(const c of [root,root.upgradedsecondForm]){assert.equal(c.combatStats.attackWidth,id==='maapp'?5000:500);assert.equal(c.combatStats.attackDistance,id==='maapp'?5000:500);}}
 context.card=cards.find(c=>c.id==='reacher');assert.match(run('buildCombatProfile(card)'),/Melee &amp; ranged|Melee & ranged/);
 context.card=cards.find(c=>c.id==='avara');const html=run('buildCombatProfile(card)');assert.match(html,/2.5 × 5 tiles \/ — \/ — \/ 5 × 2.5 tiles/);
});


test('John Reynolds has the requested sweep geometry in both forms',()=>{
 const c=cards.find(c=>c.id==='john-reynolds');for(const form of[c,c.upgradedsecondForm]){assert.equal(form.combatStats.attackWidth,1000);assert.equal(form.combatStats.attackDistance,1250);assert.equal(form.combatStats.attackAngle,180);assert.equal(form.combatStats.attackShape,'cone');assert.equal(form.combatStats.multiTarget,true);}
});

test('Apex profiles render independent Range/travel, updated flight and whole-series R-1 ability in Codex',()=>{
  for(const id of ['r-1','stormblade','heartix','neon-droid','thief']){
    context.card=cards.find(c=>c.id===id);
    const html=run('buildCombatProfile(card)');assert.doesNotMatch(html,/undefined|NaN/);
  }
  const storm=cards.find(c=>c.id==='stormblade');assert.equal(storm.additionalStats.range,'1200');assert.equal(storm.combatStats.attackDistance,1200);
  const r1=cards.find(c=>c.id==='r-1');assert.match(r1.trait,/seriyasının bütün güllələri/);assert.doesNotMatch(r1.trait,/50%|İnsan/);
  const rotter=cards.find(c=>c.id==='rotlings').forms[0];assert.match(rotter.trait,/5 saniyə/);assert.match(rotter.trait,/25%/);assert.equal(rotter.stats.number,'3');assert.doesNotMatch(rotter.trait,/Zomboids|45 saniyə/);
  assert.equal(cards.find(c=>c.id==='neon-droid').combatStats.movementType,'flying');
});
