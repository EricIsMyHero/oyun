const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const wasm=new WebAssembly.Module(fs.readFileSync(path.join(root,'arena/js/separation.wasm')));

test('Rust and JS resolve the same ordered contacts, including coincident and immobile bodies',async()=>{
  const {createScanner}=await import('../arena/js/separation.mjs');
  const {ArenaEngine}=await import('../arena/js/engine.mjs');
  const {buildCatalog}=await import('../arena/js/catalog.mjs');
  const cards=fs.readdirSync(path.join(root,'rarity')).flatMap(file=>require('../rarity/'+file));
  const catalog=buildCatalog(cards,require('../data/spells.json'));
  const deck=catalog.cards.filter(c=>c.ready).slice(0,8).map(c=>c.id);
  const scanner=createScanner(wasm);
  assert.ok(scanner);
  for(const arenaId of ['verdant','waterfall','swamp','lava','prison']){
    const e=new ArenaEngine({...catalog,deck,spellDeck:['healing-light'],bot:false,arenaId,seed:7});
    for(let i=0;i<64;i++){
      const p=e.pointOnRoute(0,0,5+(i%28)*.23);
      const [u]=e.spawn(catalog.byId.get(i%3?'hammies':'blocker'),i%2,p,0,{count:1,positions:[p]});
      if(i%11===0)e.status(u,'root',5);
    }
    const positions=()=>e.units.map(u=>[u.x,u.y]);
    const original=positions();
    const run=backend=>{
      e.scanner=backend;
      return Array.from({length:8},()=>{e._separation();return positions();});
    };
    const expected=run(null);
    assert.notDeepEqual(expected[0],original);
    e.units.forEach((u,i)=>{[u.x,u.y]=original[i];});
    assert.deepEqual(run(scanner),expected,arenaId);
  }
});

test('Wasm scanner checks its bounds and isolates each match',async()=>{
  const {createScanner}=await import('../arena/js/separation.mjs');
  const a=createScanner(wasm),b=createScanner(wasm);
  a.write(0,{x:5,y:4,radius:.2});
  b.write(0,{x:0,y:0,radius:.2});
  assert.equal(a.next(2,0,1),0);
  assert.equal(b.next(2,0,1),1);
  assert.equal(b.next(b.limit+1,0,1),0);
  assert.equal(b.next(2,1,1),0);
  assert.equal(createScanner(null),null);
});
