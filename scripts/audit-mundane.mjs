// Read-only comparison of displayed destinations with Arena's upgrade sequence.
// Equal numbers alone cannot prove that the same stat or passive was selected.
import {readFileSync} from 'node:fs';
import {starStats} from '../arena/js/stars.mjs';

const roots=JSON.parse(readFileSync(new URL('../rarity/mundane.json',import.meta.url),'utf8'));
const cards=roots.flatMap(c=>[c,...(c.forms||[])]);
const normalize=text=>text.trim().replace(/^([0-9.]+)/,number=>String(Number(number)));
let affected=0, differences=0;
for(const card of cards){
  const issues=[];
  for(const [index,upgrade] of starStats(card).entries()){
    const level='level'+(index+1);
    const text=card.showlevels?.[level]||'';
    let target=text.split('»')[1];
    if(card.id==="srail"&&level==="level2"&&!target?.trim().endsWith("x"))target=(parseFloat(target)/100).toFixed(3)+"x";
    if(!target||normalize(target)!==normalize(upgrade.after)){
      issues.push('  '+level+'  '+text+'  /  Arena '+upgrade.key+' '+upgrade.after);
    }
  }
  if(issues.length){
    affected++;
    differences+=issues.length;
    console.log(card.id+'\n'+issues.join('\n'));
  }
}
console.log(affected+'/'+cards.length+' definitions with different targets or missing values, '+differences+' mismatches.');
if(differences)process.exitCode=1;
