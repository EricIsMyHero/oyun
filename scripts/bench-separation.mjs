// Run from the project root. Medians measure only the separation pass.
import {createScanner} from '../arena/js/separation.mjs';
import {ArenaEngine} from '../arena/js/engine.mjs';
import {buildCatalog} from '../arena/js/catalog.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const catalog=buildCatalog(fs.readdirSync('rarity').flatMap(f=>JSON.parse(fs.readFileSync('rarity/'+f))),JSON.parse(fs.readFileSync('data/spells.json')));
const deck=['hammies','scrapy','nitrox','nortex','venomora','henry','ben','soldier'];
const wasm=new WebAssembly.Module(fs.readFileSync('arena/js/separation.wasm'));
const rust=createScanner(wasm);
assert.ok(rust);
console.log('units   JS µs   Rust µs');
for(const n of [32,64,128,256]){
  const e=new ArenaEngine({...catalog,deck,spellDeck:['healing-light'],bot:false,seed:7,arenaId:'verdant'});
  for(let i=0;i<n;i++){
    const p={x:4+i%32,y:3+Math.floor(i/32)*3};
    e.spawn(catalog.byId.get('hammies'),i%2,p,1,{count:1,positions:[p]});
  }
  assert.equal(e.units.length,n);
  const samples=[[],[]];
  for(let i=0;i<28;i++){
    e.scanner=i%2?rust:null;
    const start=performance.now();
    for(let j=0;j<100;j++)e._separation();
    if(i>=6)samples[i%2].push((performance.now()-start)*10);
  }
  console.log(n,...samples.map(times=>times.sort((a,b)=>a-b)[5].toFixed(2)));
}
