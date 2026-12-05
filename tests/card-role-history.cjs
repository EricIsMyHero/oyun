/* Restore only role labels explicitly superseded by the user-requested audit.
   Historical snapshots continue protecting every other field unchanged. */
const preNative=require('./fixtures/pre-native-rebalance.json');
const audit=require('../data/card-role-audit.json');
const records=new Map(audit.records.map(row=>[row.key,row]));
function restoreHistoricalRoles(card,key=card.id){
 const out=structuredClone(card);
 function visit(c,path){const row=records.get(path);if(!row)throw Error('Missing audited role history: '+path);for(const field of['class','subclass']){if(Object.hasOwn(row.before,field))c[field]=row.before[field];else delete c[field];}for(let i=0;i<(c.forms||[]).length;i++)visit(c.forms[i],path+'/forms/'+i);for(const field of['type1','type2','upgradedsecondForm'])if(c[field])visit(c[field],path+'/'+field);}
 visit(out,key);return out;
}
// Keep import and role-audit snapshots anchored to their original balance.
const preBalance={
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
function restorePreBalance(card){
 const previous=preBalance[card.id]??preNative[card.id];
 if(!previous)return card;
 const restored=structuredClone(card);
 function restore(form,fields){
  for(const [key,value] of Object.entries(fields)){
   if(value&&typeof value==='object'&&!Array.isArray(value))restore(form[key],value);
   else form[key]=value;
  }
 }
 restore(restored,previous);
 if(Object.hasOwn(preNative,card.id))delete restored.nativeAbilities;
 return restored;
}
const rebalancedPower={nightfang:336,maapp:410,'maapp/upgradedsecondForm':428,gloop:463,soldier:334,nyra:351,'b-b':327,hailey:336};
const previousGroups={gloop:'ancients',venomora:'the-nether-flux',witch:'',plauge:'',toxic:'the-nether-flux'};
function restorePreFaction(card){
 if(!Object.hasOwn(previousGroups,card.id))return card;
 return {...card,group:previousGroups[card.id]};
}
module.exports={restoreHistoricalRoles,restorePreBalance,restorePreFaction,rebalancedPower};
