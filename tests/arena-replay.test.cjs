const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const modules=Promise.all([import('../arena/js/replay.mjs'),import('../arena/js/catalog.mjs')]);
async function fixture(){
  const [{recordMatch,Playback},{buildCatalog}]=await modules;
  const raw=fs.readdirSync(path.join(__dirname,'../rarity')).flatMap(f=>require('../rarity/'+f));
  const {cards,spells}=buildCatalog(raw,require('../data/spells.json'),4);
  const engine=recordMatch({cards,spells,deck:['hammies','scrapy','nitrox','nortex','venomora','henry','ben','soldier'],spellDeck:['healing-light'],seed:314,arenaId:'random',bot:true,botStyle:'adaptive'});
  return {engine,Playback};
}
test('fixed ticks replay real deployments, spell and adaptive bot, including a rewind',async()=>{
  const {engine:e,Playback}=await fixture();
  const play=i=>e.deploy(0,i,e.pointOnRoute(0,0,5));
  assert.equal(e.deploy(0,0,{x:-10,y:-20}).ok,false);
  assert.ok(play(0).ok);
  e.step(1.134);assert.ok(play(1).ok);
  e.step(3.21);assert.ok(play(2).ok);
  e.step(8);assert.ok(play(3).ok);
  assert.ok(e.cast(0,e.pointOnRoute(0,0,6)).ok);
  e.step(420);assert.equal(e.state.phase,"ended");
  const tape=e.recorder.finish();
  assert.equal(tape.actions.filter(a=>!a.side).length,5);
  assert.ok(tape.actions.some(a=>a.side===1));
  assert.equal(tape.mana.length,Math.ceil(e.time-1e-7)+1);
  assert.ok(tape.mvp.score>0);
  const replay=new Playback(tape);
  replay.speed=4;replay.advance(2);assert.equal(replay.position,240);
  replay.seek(1);replay.advance(0);assert.equal(replay.position,30);
  replay.engine.setPaused(true);replay.advance(10);assert.equal(replay.position,30);
  replay.engine.setPaused(false);replay.advance(500);
  assert.equal(replay.engine.seed,e.seed);
  assert.deepEqual(replay.engine.state,e.state);
});

test('MVP scoring counts actual health, healing, unit kills and citadel damage',async()=>{
  const {engine:e}=await fixture();
  const [u]=e.spawn(e.cards.get('henry'),0,{x:7,y:14},0);
  const [t]=e.spawn(e.cards.get('hammies'),1,{x:8,y:14},0,{count:1});
  const health=t.hp;
  e.damage(u,t,9999,{kind:'dot'});e._drainDeaths();
  e.damage(u,e.castles[1],100,{kind:'dot'});
  u.hp-=10;e.heal(u,50,u);
  const {mvp,moments}=e.recorder.finish();
  assert.equal(mvp.name,'Henry');
  assert.equal(mvp.healing,10);
  assert.equal(mvp.kills,1);
  assert.equal(mvp.score,health+200+25+10);
  assert.ok(moments.some(m=>m.text.includes('first hit')));
});

test('all playback rates advance by the expected fixed steps',async()=>{
  const {engine:e,Playback}=await fixture();
  e.step(6);
  const record=e.recorder.finish();
  for(const rate of [.25,.5,1,2,4]){
    const p=new Playback(record);
    p.speed=rate;p.advance(1);
    assert.equal(p.position,Math.floor(rate*30));
  }
});
