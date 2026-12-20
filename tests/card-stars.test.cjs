const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const cards=fs.readdirSync(path.join(__dirname,'../rarity')).filter(f=>f.endsWith('.json')).flatMap(f=>require('../rarity/'+f));
const spells=require('../data/spells.json');
const modules=Promise.all(['catalog','engine','stars','statuses'].map(name=>import('../arena/js/'+name+'.mjs')));
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' != '+b);

test('all cards and forms have four consistent cumulative upgrades',async()=>{
  const [{buildCatalog},,{starDescriptions,starStats}]=await modules;
  const levels=[0,1,2,3,4].map(n=>buildCatalog(cards,spells,n));
  assert.equal(cards.length,186);
  assert.equal(levels[0].forms.length,255);
  const base=['health','shield','damage','attackSpeed','delay','mana','number'];
  const additional=['speed','range','criticalChance','criticDamage','lifesteal','lifestealChance','dodge','vision'];
  const extra=['healBonus','healrecovery','shieldrecovery','criticdamageminimiser','damageminimiser','flexibility','shieldtakendamage','life'];
  for(const [i,{raw,id,ready}] of levels[0].forms.entries()){
    assert.deepEqual(raw.showlevels,starDescriptions(raw),id);
    assert.deepEqual(Object.keys(raw.showlevels),['level1','level2','level3','level4']);
    for(const v of Object.values(raw.showlevels))assert.ok(v&&v!=='-'&&!/undefined|NaN/.test(v),id);
    if(raw.isDual)continue;
    const plan=starStats(raw);
    for(let j=0;j<3;j++){
      const {key,after}=plan[j];
      const old=levels[j].forms[i].stats, next=levels[j+1].forms[i].stats;
      assert.ok([base,base.concat(additional),additional.concat(extra)][j].includes(key),id);
      assert.deepEqual(Object.keys(old).filter(k=>old[k]!==next[k]),[key],id);
      assert.equal(next[key],parseFloat(after));
      assert.ok(key==='attackSpeed'?next[key]<old[key]:next[key]>old[key],id);
    }
    assert.deepEqual(levels[4].forms[i].stats,levels[3].forms[i].stats,id);
    assert.equal(levels[4].forms[i].ready,ready,id);
  }
});

async function game(level=4){
  const [{buildCatalog},{ArenaEngine},,{statusMagnitude}]=await modules;
  const catalog=buildCatalog(cards,spells,level);
  const deck=['hammies','scrapy','nitrox','nortex','venomora','henry','ben','soldier'];
  const e=new ArenaEngine({...catalog,deck,spellDeck:['healing-light'],bot:false,seed:1});
  e.random=()=>.8;
  function spawn(id,side=0,x=15){
    const p={x,y:14};
    return e.spawn(catalog.byId.get(id),side,p,1,{count:1,positions:[p]})[0];
  }
  function target(x=15.3,side=1){
    const t=spawn('hammies',side,x);
    t.hp=t.maxHp=t.stats.health=1000;
    t.stats.dodge=0;
    return t;
  }
  return {e,spawn,target,statusMagnitude};
}

test('Hammies opening strike is per unit and requires the speed bonus',async()=>{
  const {e,spawn,target}=await game();
  const a=spawn('hammies'),b=spawn('hammies'),c=spawn('hammies'),t=target();
  e._fire(a,t);e._fire(a,t);e._fire(b,t);
  close(1000-t.hp,4*a.stats.damage);
  e.state.time=12;
  e._fire(c,t);close(1000-t.hp,5*a.stats.damage);
});

test('Scrapy keeps the extended range until one projectile launches',async()=>{
  const {e,spawn,target}=await game();
  const u=spawn('scrapy'),t=target(18);
  close(e._range(u),2.5);
  e.state.time=10;close(e._range(u),3.75);
  e._fire(u,t);close(e.state.projectiles[0].range,3.75);
  close(e._range(u),2.5);
  e.state.time=20;close(e._range(u),3.75);
});

test('Nitrox death hits enemies around it once, leaving allies and distant enemies intact',async()=>{
  const {e,spawn,target}=await game();
  const u=spawn('nitrox'),units=[target(14),target(16),target(19),target(15.5,0)];
  e.damage(null,u,1000);e._drainDeaths();e._drainDeaths();
  assert.deepEqual(units.map(t=>t.hp),[958,958,1000,1000]);
});

test('Nortex slows by 2% per bullet up to 30%, with independent three-second expiry',async()=>{
  const {e,spawn,target,statusMagnitude}=await game();
  const u=spawn('nortex'),t=target();
  const slow=()=>statusMagnitude(t,'slow',e.time);
  const bullet=()=>e._resolveHit(u,t,{damage:1});
  bullet();close(slow(),.02);
  for(let i=0;i<15;i++)bullet();
  close(slow(),.3);
  e.state.time=1;bullet();
  e.state.time=3;close(slow(),.02);
  e.state.time=4;close(slow(),0);
});

test('Venomora poisons for four hits of two, critical only at four stars',async()=>{
  for(const level of [0,3,4]){
    const {e,spawn,target}=await game(level);
    const u=spawn('venomora'),t=target();
    assert.deepEqual([u.def.class,u.def.subclass],['Marksman','Poisoner']);
    u.stats.criticalChance=100;u.stats.criticDamage=2;
    e._resolveHit(u,t,{damage:1});
    assert.equal(t.statuses.filter(s=>s.kind==='slow').length,0);
    for(let i=1;i<=5;i++){
      e.state.time=i*.75;e._statuses(t,.75);
      close(t.hp,999-Math.min(4,i)*(level===4?4:2));
    }
    close(e.attackInterval(spawn('henry')),1.15);
  }
});

test('role passives augment native abilities only at level four',async()=>{
  for(const level of [3,4]){
    const {e,spawn,target,statusMagnitude}=await game(level);
    const u=spawn('soldier'),t=target(),henry=spawn('henry');
    close(statusMagnitude(u,'attackHaste',0),level===4?.2:0);
    e._fire(henry,t);
    close(1000-t.hp,henry.stats.damage*(level===4?1.6:1.4));
  }
});

test('Gloop ages over its full upgraded lifetime',async()=>{
  const {e,spawn}=await game(3);
  const u=spawn('gloop');
  e.state.time=60;e._lifeDecay(u);close(u.hp,u.maxHp/2);
  e.state.time=119;e._lifeDecay(u);assert.ok(u.alive);
  e.state.time=120;e._lifeDecay(u);assert.ok(!u.alive);
});
