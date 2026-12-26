// Shared by the Arena and the Rewards portal on the same origin.
globalThis.Charms = (() => {
  const key = 'clash-a-mana.charms.v1';
  const rarities = ['Small','Medium','Grande','Mega'];
  const items = [];
  function add(type,tier,percent,uses) {
    const id = type+'-'+tier+'-'+uses;
    items.push({id,type,tier,percent,uses,slot:type==='loot'?'chest':'battle',rarity:rarities[tier]});
  }
  for(const type of ['gain','guard']){
    [0,0,1,1,2].forEach((tier,i)=>add(type,tier,5*(i+1),i+1));
    for(const uses of [1,2,3])add(type,3,type==='gain'?50:100,uses);
  }
  [2,3,5].forEach((uses,i)=>add('loot',i,10+i*5,uses));

  let fallback;
  function read(){
    let saved;
    try { saved=JSON.parse(localStorage.getItem(key)); } catch {}
    const data=fallback || saved || {};
    const stock={};
    for(const item of items){
      const n=data.stock?.[item.id];
      stock[item.id]=Number.isSafeInteger(n)&&n>=0?n:item.uses;
    }
    const active=slot=>items.find(i=>i.slot===slot&&i.id===data[slot]&&stock[i.id])?.id || null;
    return {stock,battle:active('battle'),chest:active('chest'),
      trophies:Number.isSafeInteger(data.trophies)?Math.max(0,data.trophies):0,
      matches:Number.isSafeInteger(data.matches)?Math.max(0,data.matches):0};
  }
  function save(data){
    try { localStorage.setItem(key,JSON.stringify(data)); fallback=null; }
    catch { fallback=data; }
  }
  function toggle(id){
    const data=read(),item=items.find(i=>i.id===id);
    if(!item||!data.stock[id])return;
    data[item.slot]=data[item.slot]===id?null:id;
    save(data);
  }
  function consume(data,id){
    const item=items.find(i=>i.id===id);
    if(!item||!data.stock[id])return null;
    if(!--data.stock[id]&&data[item.slot]===id)data[item.slot]=null;
    return item;
  }
  // Lock the chosen bonus at kickoff. Only a completed live game spends a use.
  function battle(winner,id){
    const data=read(),before=data.trophies;
    const item=consume(data,items.find(i=>i.slot==='battle'&&i.id===id)?.id);
    const base=winner===0?20:winner===1?-20:0;
    const applies=base>0?item?.type==='gain':base<0&&item?.type==='guard';
    const bonus=applies?Math.round(Math.abs(base)*item.percent/100):0;
    data.trophies=Math.max(0,before+base+bonus);
    let drop=null;
    if(++data.matches%3===0){
      drop=items[Math.floor(Math.random()*items.length)];
      data.stock[drop.id]+=drop.uses;
    }
    save(data);
    return {total:data.trophies,delta:data.trophies-before,item,remaining:data.stock[id],drop};
  }
  function chest(rewards){
    const data=read(),item=consume(data,data.chest),extra={};
    if(item){
      for(const resource of ['gold','cardPiece']){
        if(!rewards[resource])continue;
        extra[resource]=Math.round(rewards[resource]*item.percent/100);
        rewards[resource]+=extra[resource];
      }
      save(data);
    }
    return {item,extra,remaining:data.stock[item?.id]};
  }
  return {items,rarities,read,toggle,battle,chest,temporary:()=>!!fallback};
})();
