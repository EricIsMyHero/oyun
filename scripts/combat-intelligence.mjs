// Headless, deterministic Arena experiments. Run with Node 24.
import fs from 'node:fs';
import path from 'node:path';
import {parseArgs} from 'node:util';
import {pathToFileURL} from 'node:url';
import {buildCatalog} from '../arena/js/catalog.mjs';
import {ArenaEngine} from '../arena/js/engine.mjs';
import {resolveDeckCard} from '../arena/js/ascension.mjs';
import {ARENAS} from '../arena/js/map.mjs';

const read=file=>JSON.parse(fs.readFileSync(new URL('../'+file,import.meta.url)));
const raw=fs.readdirSync(new URL('../rarity/',import.meta.url)).sort()
  .filter(f=>f.endsWith('.json')).flatMap(f=>read('rarity/'+f));
const spells=read('data/spells.json');
const catalogs=new Map();
function catalog(level){
  if(!catalogs.has(level))catalogs.set(level,buildCatalog(raw,spells,level));
  return catalogs.get(level);
}
const ready=catalog(0).cards.filter(c=>c.ready);
const ids=ready.map(c=>c.id).sort();
const maps=Object.keys(ARENAS);
const members=team=>team.split('+');

export function config(args){
  const options=Object.fromEntries(['teams','maps','levels','runs','seed','seconds','out','form','shard'].map(key=>[key,{type:'string'}]));
  options.probe={type:'boolean'};
  options.plan={type:'boolean'};
  const {values:v}=parseArgs({args,options});
  const teams=v.teams==='all'?ids:(v.teams??'hammies,scrapy,nitrox,nortex,venomora,henry').split(',');
  const arenas=v.maps?v.maps.split(','):maps;
  const levels=(v.levels??'0').split(',').map(n=>n===''?NaN:Number(n));
  const runs=Number(v.runs??2),seconds=Number(v.seconds??60),seed=Number(v.seed??1),form=Number(v.form??1);
  const shard=(v.shard??'1/1').split('/').map(Number);
  const unique=list=>new Set(list).size===list.length;
  if(teams.length<2||!unique(teams))throw Error('Choose at least two distinct teams.');
  for(const team of teams){
    const list=members(team);
    if(list.length>2||!unique(list)||list.some(id=>!ids.includes(id)))throw Error('Invalid or locked team: '+team);
  }
  if(!unique(arenas)||arenas.some(id=>!maps.includes(id)))throw Error('Available maps: '+maps.join(','));
  if(!unique(levels)||levels.some(n=>!Number.isInteger(n)||n<0||n>4)||v.probe&&v.levels)throw Error('Choose levels 0–4 or --probe.');
  if(!Number.isSafeInteger(runs)||runs<2||runs%2)throw Error('Use a positive even run count for mirrored trials.');
  if(!Number.isInteger(seconds)||seconds<1||seconds>420||!Number.isSafeInteger(seed)||seed<1||seed>0xffffffff||![1,2].includes(form))throw Error('Invalid seconds, seed or form.');
  if(shard.length!==2||!shard.every(Number.isSafeInteger)||shard[0]<1||shard[0]>shard[1])throw Error('Expected --shard i/n (one-based).');
  return {teams,arenas,levels,runs,seconds,seed,form,shard,probe:!!v.probe,plan:!!v.plan,out:v.out??'output/combat'};
}

export function* fixtures(c){
  let pair=0;
  for(const [i,a] of c.teams.entries())for(const b of c.teams.slice(i+1)){
    const index=pair++;
    if(index%c.shard[1]!==c.shard[0]-1)continue;
    const sides=c.probe?[[3,3],[4,3],[3,4]]:c.levels.map(l=>[l,l]);
    for(let k=0;k<c.runs/2;k++){
      const arenaId=c.arenas[(index+k)%c.arenas.length];
      const seed=((c.seed+Math.imul(index,2654435761)+k)>>>0)||1;
      for(const [left,right] of sides)for(const flip of [false,true]){
        yield {a,b,left,right,arenaId,seed,flip};
      }
    }
  }
}

function loadout(team,form){
  const list=members(team);
  const partners=list.flatMap(id=>catalog(0).byId.get(id).raw.ascension?.partnerIds??[]);
  const deck=[...list,...ids.filter(id=>!list.includes(id)&&!partners.includes(id)&&!catalog(0).byId.get(id).choiceRequired)].slice(0,8);
  return {deck,hand:deck.slice(0,4),queue:deck.slice(4),formChoices:Object.fromEntries(list.map(id=>[id,'type'+form]))};
}

export function fight(f,c){
  const {a,b,left,right,arenaId,seed,flip}=f;
  const teams=flip?[b,a]:[a,b];
  const levels=flip?[right,left]:[left,right];
  const decks=teams.map(t=>loadout(t,c.form));
  const e=new ArenaEngine({...catalog(Math.min(left,right)),...decks[0],spellDeck:['healing-light'],arenaId,seed,bot:false});
  // Both sides use normal paid deployment. Resolve the root and all its forms
  // at the chosen level, including when opposing teams share a card.
  for(let side=0;side<2;side++)Object.assign(e.teams[side],decks[side]);
  e.cardFor=(side,id)=>resolveDeckCard(catalog(levels[side]).byId,id,decks[side].deck,decks[side].formChoices);
  const lane=arenaId==='verdant'||arenaId==='prison'?1:0;
  const pending=teams.map(members);
  const spent=()=>e.teams.map(t=>t.spentMana);
  let result='draw',reason='timeout';
  for(let step=0;step<c.seconds*4;step++){
    for(const side of [0,1]){
      const id=pending[side][0];
      if(!id||e.teams[side].mana<e.cardFor(side,id).stats.mana)continue;
      const slot=e.teams[side].hand.indexOf(id);
      for(const d of [6,5,4,3,2]){
        if(e.deploy(side,slot,e.pointOnRoute(lane,side,d)).ok){pending[side].shift();break;}
      }
    }
    e.step(.25);
    if(e.state.phase==='ended'){result=e.state.winner;reason='castle';break;}
    if(pending.some(p=>p.length))continue;
    const alive=[0,1].map(side=>e.units.some(u=>u.side===side&&u.alive)||e.state.spawnStreams.some(s=>s.side===side));
    if(!alive.every(Boolean)&&!e.state.projectiles.length){
      result=alive[0]===alive[1]?'draw':alive.indexOf(true);
      reason='elimination';break;
    }
  }
  if(pending.some(p=>p.length)&&reason==='timeout')throw Error('Incomplete deployment: '+JSON.stringify(f)+'; increase --seconds.');
  const hp=e.castles.map(t=>t.hp);
  if(reason==='timeout'&&Math.abs(hp[0]-hp[1])>1e-6)result=hp[0]>hp[1]?0:1;
  return {...f,winner:result==='draw'?null:teams[result],reason,time:+e.time.toFixed(3),
    mana:flip?spent().reverse():spent(),castleHp:flip?hp.reverse():hp};
}

const round=x=>Math.round(x*100)/100;

export function analyze(){
  const rows=new Map(),outcomes={};
  let battles=0;
  function record(team,level,game,key,value){
    const id=JSON.stringify([team,level,key,value]);
    if(!rows.has(id))rows.set(id,{team,level,[key]:value,games:0,wins:0,draws:0,losses:0});
    const row=rows.get(id);
    row.games++;
    if(game.winner===null)row.draws++;
    else if(game.winner===team)row.wins++;
    else row.losses++;
  }
  function add(game){
    battles++;
    outcomes[game.reason]=(outcomes[game.reason]||0)+1;
    const {a,b,left,right,arenaId}=game;
    for(const [team,level,enemy,other] of [[a,left,b,right],[b,right,a,left]]){
      // A probe scores only the upgraded side against the unchanged control.
      if(level<other)continue;
      record(team,level,game,'scope','all');
      record(team,level,game,'arena',arenaId);
      record(team,level,game,'opponent',enemy);
    }
  }
  function report(){
    const all=[...rows.values()].map(r=>({...r,winPct:round(100*r.wins/r.games),
      scorePct:round(100*(r.wins+r.draws/2)/r.games)}));
    const matchups=all.filter(r=>r.opponent);
    const standings=all.filter(r=>r.scope).map(r=>{
      const power=members(r.team).reduce((n,id)=>n+catalog(0).byId.get(id).power,0);
      const counters=matchups.filter(m=>m.team===r.team&&m.level===r.level&&m.losses>m.wins)
        .sort((a,b)=>a.scorePct-b.scorePct).slice(0,3).map(m=>m.opponent);
      return {...r,power,counters};
    }).sort((a,b)=>a.level-b.level||b.scorePct-a.scorePct||a.team.localeCompare(b.team));
    for(const row of standings){
      const peers=standings.filter(r=>r.level===row.level);
      row.powerRank=1+peers.filter(r=>r.power>row.power).length;
      row.resultRank=1+peers.filter(r=>r.scorePct>row.scorePct).length;
      const previous=standings.find(r=>r.team===row.team&&r.level===row.level-1);
      if(previous)row.deltaPoints=round(row.scorePct-previous.scorePct);
    }
    return {battles,outcomes,standings,byMap:all.filter(r=>r.arena),matchups};
  }
  return {add,report};
}

function markdown(r){
  const lines=['# Arena · Combat Intelligence','',
    r.battles+' encounters · '+r.settings.seconds+'s limit · '+r.settings.arenas.join(', '),'',
    r.settings.probe?'Fourth-star effect against fixed three-star opposition.':'Both sides use the same star level.',
    'Score counts draws as half a win. Delta shows score change in percentage points from the previous level. Lower ranks are better. Counter candidates depend on this sample.','',
    '| Team | Stars | W / D / L | Win % | Score % | Delta | Power | Power rank | Result rank | Counter candidates |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|---|'];
  for(const s of r.standings)lines.push('| '+[s.team,s.level,[s.wins,s.draws,s.losses].join(' / '),s.winPct,s.scorePct,s.deltaPoints??'—',s.power,s.powerRank,s.resultRank,s.counters.join(', ')||'—'].join(' | ')+' |');
  return lines.join('\n')+'\n';
}

function saveReport(out,settings,data){
  const report={settings,...data.report()};
  fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2)+'\n');
  fs.writeFileSync(path.join(out,'report.md'),markdown(report));
}

// Rebuild global rankings from complete, non-overlapping shard logs.
async function merge(out,dirs){
  if(!out||!dirs.length)throw Error('Usage: merge OUTPUT SHARD_DIR ...');
  const data=analyze();
  let combined;
  const seen=new Set();
  for(const dir of dirs){
    const c=JSON.parse(fs.readFileSync(path.join(dir,'settings.json')));
    const [index,count]=c.shard;
    const settings={...c,shard:[1,1]};
    combined??=settings;
    if(count!==dirs.length||seen.has(index)||index<1||index>count||JSON.stringify(combined)!==JSON.stringify(settings))
      throw Error('Incompatible or duplicate shard: '+dir);
    seen.add(index);
    const expected=fixtures(c);
    const file=await fs.promises.open(path.join(dir,'battles.jsonl'));
    try{
      for await(const line of file.readLines()){
        const battle=JSON.parse(line),f=expected.next().value;
        if(!f||Object.keys(f).some(k=>battle[k]!==f[k])||![null,f.a,f.b].includes(battle.winner))
          throw Error('Invalid trial in '+dir);
        data.add(battle);
      }
      if(!expected.next().done)throw Error('Incomplete shard: '+dir);
    }finally{await file.close();}
  }
  fs.mkdirSync(path.dirname(out),{recursive:true});
  fs.mkdirSync(out);
  saveReport(out,combined,data);
}

function main(c){
  const pairs=c.teams.length*(c.teams.length-1)/2;
  const n=Math.ceil((pairs-c.shard[0]+1)/c.shard[1]);
  const total=n*c.runs*(c.probe?3:c.levels.length);
  if(!total)throw Error('Empty shard');
  console.log(n+' pairings · '+total+' battles');
  if(c.plan)return;
  const {out,plan,...settings}=c;
  fs.mkdirSync(out,{recursive:true});
  const destination=name=>path.join(out,name);
  const data=analyze();
  const start=performance.now();
  let count=0,buffer='';
  // Exclusive creation prevents concurrent runs from mixing their samples.
  const fd=fs.openSync(destination('battles.jsonl'),'wx');
  try{
    fs.writeFileSync(destination('settings.json'),JSON.stringify(settings,null,2));
    for(const f of fixtures(c)){
      const game=fight(f,c);
      data.add(game);
      buffer+=JSON.stringify(game)+'\n';
      if(++count%100===0){
        fs.writeFileSync(fd,buffer);
        buffer='';
        if(count%1000===0)console.log(count+'/'+total);
      }
    }
    fs.writeFileSync(fd,buffer);
  }finally{fs.closeSync(fd);}
  saveReport(out,settings,data);
  console.log('Completed '+count+' battles in '+round((performance.now()-start)/1000)+'s · '+out);
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const args=process.argv.slice(2);
  if(args[0]==='merge')await merge(args[1],args.slice(2));
  else main(config(args));
}
