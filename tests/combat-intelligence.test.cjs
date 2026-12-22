const test=require('node:test');
const assert=require('node:assert/strict');
const simulator=import('../scripts/combat-intelligence.mjs');

test('all ready cards generate 10,878 unordered pairs with reversed seats',async()=>{
  const {config,fixtures}=await simulator;
  const c=config(['--teams','all']);
  assert.equal(c.teams.length,148);
  const pairs=new Set(),schedule=fixtures(c);
  for(const first of schedule){
    assert.equal(first.flip,false);
    assert.deepEqual(schedule.next().value,{...first,flip:true});
    assert.ok(first.a<first.b);
    pairs.add(first.a+'/'+first.b);
  }
  assert.equal(pairs.size,10878);
  assert.throws(()=>config(['--runs','3']));
  assert.throws(()=>config(['--teams','hammies,dragon']));
  assert.throws(()=>config(['--levels','4','--probe']));
});

test('sharding preserves map rotation, seat order and seeds',async()=>{
  const {config,fixtures}=await simulator;
  const c=config(['--runs','10','--teams','hammies,scrapy,nitrox']);
  const games=[...fixtures(c)];
  assert.equal(games.length,30);
  assert.equal(new Set(games.slice(0,10).map(g=>g.arenaId)).size,5);
  const pieces=[1,2,3].flatMap(i=>[...fixtures({...c,shard:[i,3]})]);
  assert.deepEqual(pieces,games);
});

test('fourth-star probe keeps opponents fixed and accounts for draws separately',async()=>{
  const {config,fixtures,analyze}=await simulator;
  const c=config(['--teams','nitrox,henry','--probe']);
  const data=analyze();
  for(const f of fixtures(c))data.add({...f,reason:'elimination',winner:f.left===4?null:'henry'});
  const r=data.report();
  assert.equal(r.battles,6);
  const row=r.standings.find(s=>s.team==='nitrox'&&s.level===4);
  assert.deepEqual([row.games,row.winPct,row.draws,row.deltaPoints],[2,0,2,50]);
  assert.deepEqual(r.standings.find(s=>s.team==='nitrox'&&s.level===3).counters,['henry']);
  assert.equal(r.standings.find(s=>s.team==='henry'&&s.level===4).deltaPoints,0);
});

test('real Arena deployment pays for both cards and deterministic mirrored trials run',async()=>{
  const {config,fixtures,fight}=await simulator;
  const c=config(['--teams','hammies+scrapy,venomora+henry','--levels','4']);
  for(const f of fixtures(c)){
    const game=fight(f,c);
    assert.deepEqual(game.mana,[7,15]);
    assert.ok(game.time>0&&game.time<=60);
    assert.deepEqual(fight(f,c),game);
  }
});

test('CLI merges complete shards and rejects duplicates',t=>{
  const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
  const {execFileSync}=require('node:child_process');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'combat-test-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const run=(...args)=>execFileSync(process.execPath,[path.join(__dirname,'../scripts/combat-intelligence.mjs'),...args],{cwd:root,stdio:'pipe'});
  for(const i of [1,2])run('--teams','hammies,nitrox,henry','--shard',i+'/2','--out','part'+i);
  assert.throws(()=>run('merge','duplicate','part1','part1'),/duplicate shard/);
  run('merge','combined','part1','part2');
  const result=JSON.parse(fs.readFileSync(path.join(root,'combined/report.json')));
  assert.equal(result.battles,6);
  assert.ok(result.standings.every(row=>row.games===4));
});
