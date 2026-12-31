/* Restore explicitly superseded labels for checks against historical snapshots. */
const audit=require('../data/card-role-audit.json');
const records=new Map(audit.records.map(row=>[row.key,row]));
const previousStories=require('./fixtures/pre-codex-lore.json');
const previousAbilityNames=require('./fixtures/pre-english-ability-names.json');
function visitDefinitions(card,key,apply){
 apply(card,key);
 card.forms?.forEach((form,i)=>visitDefinitions(form,key+'/forms/'+i,apply));
 for(const field of ['type1','type2','upgradedsecondForm'])if(card[field])visitDefinitions(card[field],key+'/'+field,apply);
}
// Import and role snapshots include the original lore, including missing story fields.
function restoreHistoricalStories(card){
 const out=structuredClone(card);
 visitDefinitions(out,card.id,(c,key)=>{
  if(Object.hasOwn(previousStories,key))c.story=previousStories[key];
  else delete c.story;
 });
 return out;
}
function restoreHistoricalRoles(card,key=card.id){
 const out=structuredClone(card);
 visitDefinitions(out,key,(c,path)=>{
  const row=records.get(path);if(!row)throw Error('Missing audited role history: '+path);
  for(const field of ['class','subclass']){if(Object.hasOwn(row.before,field))c[field]=row.before[field];else delete c[field];}
 });
 return out;
}
function restoreHistoricalAbilityNames(card){
 const out=structuredClone(card);
 visitDefinitions(out,card.id,(c,key)=>{
  if(!Object.hasOwn(previousAbilityNames,key))return;
  const name=previousAbilityNames[key];
  if(name===null)delete c.abilityName;
  else c.abilityName=name;
 });
 return out;
}
// Keep import and role-audit snapshots anchored to their original balance.
const previousLevels=require('./fixtures/pre-four-star-levels.json');
const preBalance={
 henry:{stats:{sps:'50',attackSpeed:'0.90s'}},
 venomora:{trait:'Atışları rəqibləri <b>2</b> saniyəlik <b>25%</b> yavaşladar',effects:[{type:'slow',percentage:25,duration:2}]},
 nightfang:{stats:{damage:'2',sps:'20',attackSpeed:'0.10s'},additionalStats:{range:'12000',criticalChance:'10%'}},
 maapp:{
  stats:{sps:'8',attackSpeed:'0.30s',mana:'4'},
  trait:'8% şansla rəqibin hasarını 2 saniyəlik -75% azaldar',
  effects:[{type:'stat-reduction',chance:15,duration:4,amount:90}],
  upgradedsecondForm:{
   stats:{sps:'12',attackSpeed:'0.30s'},
   trait:'10% şansla rəqibin hasarını 3 saniyəlik -80% azaldar',
  },
 },
 gloop:{stats:{damage:'10',sps:'10',attackSpeed:'1.00s'},additionalStats:{speed:'800'},showlevels:{level1:'+10% Hasar  |  10 » 11'}},
 'feral-wolf':{trait:'İlk <b>16</b> saniyə <b>+100%</b> Hız bonusu, ilk vuruşu ekstra <b>+30%</b> Hasar bonusu qazanar'},
 deadscope:{stats:{sps:'23.81'}},
 naar:{stats:{sps:'25.6'}},
};
const oldMundane=require('./fixtures/pre-mundane-balance.json');
function restoreMundane(card){
 const copy=structuredClone(card);
 visitDefinitions(copy,card.id,(form,key)=>{
  for(const [field,value] of Object.entries(oldMundane[key]||{})){
   if(['stats','additionalStats','combatStats'].includes(field))Object.assign(form[field],value);
   else form[field]=structuredClone(value);
  }
 });
 return copy;
}
function restorePreBalance(card){
 card=restoreMundane(card);
 const previous=preBalance[card.id];
 const restored=structuredClone(card);
 visitDefinitions(restored,card.id,(form,key)=>{
  if(Object.hasOwn(previousLevels,key))form.showlevels=structuredClone(previousLevels[key]);
  else delete form.showlevels;
 });
 if(!previous)return restored;
 function restore(form,fields){
  for(const [key,value] of Object.entries(fields)){
   if(value&&typeof value==='object'&&!Array.isArray(value))restore(form[key],value);
   else form[key]=value;
  }
 }
 restore(restored,previous);
 return restored;
}
const rebalancedPower={nightfang:336,maapp:410,'maapp/upgradedsecondForm':428,"hammies":262,"b-b":316,"scrapy":345,"nitrox":324,"nortex":312,"gloop":463,"henry":303,"venomora":322,"blocker":375,"fen":362,"ben":319,"freak":360,"freak/forms/0":297,"nightprowler":371,"twins":395,"bethe":322,"snaykies":335,"soldier":300,"bees":339,"hailey":385,"angels":385,"boomix":347,"phewphew":325,"chrono-mage":367,"aegis-guard":322,"ironjaw":339,"m-manager":378,"srail":342,"cryon":417,"cow":322,"trainer":299,"burglar":305,"stormblade":393,"erica":372,"venom-needle":359};
const previousGroups={gloop:'ancients',venomora:'the-nether-flux',witch:'',plauge:'',toxic:'the-nether-flux'};
// These cards and their forms had blank factions in the workbook snapshots.
const previouslyUnaffiliated = new Set([
 'burglar', 'erica', 'dr-golbert', 'indi', 'punchman', 'bro',
 'tooni', 'spinata', 'leader', 'hostess', 'mystic-magician', 'kitsune',
 'mertel', 'nancy', 'veronica', 'captain-vane', 'spiritcaller', 'bolt',
 'cloud', 'esma', 'legendary-warrior', 'lily', 'radglic', 'atlas',
 'great-stan', 'marcy', 'shield-maiden', 'shockwave', 'huang-chen', 'servant',
 'survivor', 'little-princess', 'three-wise-monkeys', 'dragon'
]);
function restorePreFaction(card){
 if(previouslyUnaffiliated.has(card.id)){
  const copy=structuredClone(card);
  visitDefinitions(copy,card.id,form=>{form.group='';});
  return copy;
 }
 if(!Object.hasOwn(previousGroups,card.id))return card;
 return {...card,group:previousGroups[card.id]};
}
module.exports={restoreMundane,restoreHistoricalStories,restoreHistoricalRoles,restoreHistoricalAbilityNames,restorePreBalance,restorePreFaction,rebalancedPower};
