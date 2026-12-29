// Regenerate stored Codex descriptions after editing stats, roles or star rules.
import fs from 'node:fs';
import {starDescriptions} from '../arena/js/stars.mjs';

function refresh(card){
  card.showlevels=starDescriptions(card);
  for(const child of [...card.forms||[],card.type1,card.type2,card.upgradedsecondForm]){
    if(child)refresh(child);
  }
}
const directory=new URL('../rarity/',import.meta.url);
for(const file of fs.readdirSync(directory).filter(f=>f.endsWith('.json')&&f!=='mundane.json')){
  const path=new URL(file,directory);
  const cards=JSON.parse(fs.readFileSync(path));
  cards.forEach(refresh);
  fs.writeFileSync(path,JSON.stringify(cards,null,2)+'\n');
}
