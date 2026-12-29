// Shared by the Codex data export and Arena. Each entry is one upgrade,
// evaluated against the authored form, never against another match's stats.
const labels = {
  health:'Can', shield:'Qalxan', damage:'Hasar', attackSpeed:'Hücum intervalı',
  speed:'Hərəkət sürəti', dodge:'Yayınma şansı', criticalChance:'Kritik vuruş şansı',
  damageminimiser:'Hasarın azaldılması', flexibility:'Çeviklik', life:'Ömür',
};

function upgrade(card,key,amount) {
  const group = key in card.stats ? 'stats' : 'additionalStats';
  const raw = card[group][key];
  const points = ['dodge','criticalChance','damageminimiser','flexibility'].includes(key);
  const base = parseFloat(raw) || 0;
  const value = points ? base + amount : +(base*(1+amount/100)).toFixed(key==='attackSpeed'?3:2);
  const suffix = points ? '%' : ['life','attackSpeed'].includes(key) ? 's' : '';
  const after = value + suffix;
  const text = labels[key]+' '+(amount>0?'+':'')+amount+(points?' faiz bəndi':'%')+'  |  '+base+suffix+' » '+after;
  return {key,after,value,text};
}

// Mundane's displayed endpoints include hand rounding and flat additions.
const mundaneKeys = {
  health:'health', can:'health', shield:'shield', qalxan:'shield', damage:'damage', hasar:'damage',
  'attack speed':'attackSpeed', 'attack speeed':'attackSpeed', delay:'delay', number:'number',
  'attack width':'attackWidth', speed:'speed', 'hərəkət sürəti':'speed', range:'range',
  'critical chance':'criticalChance', 'critic damage':'criticDamage', 'dodge chance':'dodge',
  'lifesteal chance':'lifestealChance', lifesteal:'lifesteal', 'life steal':'lifesteal',
  'damage reduction':'damageminimiser', 'hasarın azaldılması':'damageminimiser',
  'critic damage reduction':'criticdamageminimiser', flexibility:'flexibility', life:'life',
  'heal bonus':'healBonus', 'heal recovery':'healrecovery', 'shield recovery':'shieldrecovery',
};
const authored = card => card.rarity==='Mundane' && card.showlevels;
function mundaneUpgrade(card,level){
  const text=card.showlevels['level'+level];
  const label=text.split(/[+|]/)[0].trim().toLowerCase();
  // Stormblade starts with 10% chance and already heals 25% of damage.
  const key=card.id==='stormblade'&&label==='life steal'?'lifestealChance':mundaneKeys[label];
  let after=text.split('»')[1]?.trim();
  if(!key||!Number.isFinite(parseFloat(after)))throw Error('Invalid Mundane upgrade '+card.name+' '+text);
  // Srail's authoring uses percentage points (313.2%), combat uses a multiplier.
  if(key==='criticDamage'&&!after.endsWith('x'))after=Number((parseFloat(after)/100).toFixed(6))+'x';
  return {key,after,value:parseFloat(after),text};
}

export function starStats(card) {
  if(authored(card))return [1,2,3].map(level=>mundaneUpgrade(card,level));
  const s=card.stats, a=card.additionalStats;
  const up=(key,n)=>upgrade(card,key,n);
  const role=card.class;
  if(card.id==='gloop')return [up('damage',10),up('speed',8),up('life',20)];
  if(!parseFloat(s.health))return [up('damage',15),up('attackSpeed',-8),up('speed',10)];
  const durable=role==='Tank'||role==='Support';
  const shooter=role==='Marksman'||role==='Mage';
  const simpleDamage=/^\d+(\.\d+)?$/.test(s.damage)&&+s.damage>0&&!['kai','tribe','lyra'].includes(card.id);
  const first=durable&&+s.shield>0 ? up('shield',15)
    : shooter&&simpleDamage ? up('damage',10) : up('health',card.id==='hammies'?16:10);
  const second=first.key!=='health' ? up('health',8)
    : +s.shield>0 ? up('shield',12)
    : simpleDamage ? up('damage',10)
    : parseFloat(a.speed)>0 ? up('speed',8) : up('dodge',5);
  const third=durable ? up('damageminimiser',5)
    : shooter&&parseFloat(a.criticalChance)>0&&parseFloat(a.criticalChance)<=95&&parseFloat(a.criticDamage)>1 ? up('criticalChance',5)
    : role==='Assassin'&&!(parseFloat(a.dodge)>65) ? up('dodge',5)
    : second.key!=='speed'&&parseFloat(a.speed)>0 ? up('speed',10) : up('flexibility',10);
  return [first,second,third];
}

const specific={
  hammies:'Sürət bonusu aktiv olduğu müddətdə hər Hammie-nin ilk vuruşu +50% hasar verər.',
  scrapy:'Hər 10 saniyədən sonra ilk atışının mənzili 50% artar.',
  nitrox:'Öldükdə son dəfə 360° dönərək mənzilindəki rəqiblərə 42 hasar verər.',
  nortex:'Hər güllə rəqib kartı 3 saniyəlik 2% yavaşladar. Təsirlər 30%-ə qədər toplanar.',
  venomora:'Zəhərin hər hasar vuruşu kritik ola bilər.',
  henry:'Heyvanlara qarşı əlavə hasar 40%-dən 60%-ə yüksələr.',
};

// The first matching specialty selects the fourth star. Cards without basic
// attacks use deployment or defensive triggers rather than unreachable hits.
const passives={
  recovery:['Canı ilk dəfə yarıya düşdükdə 4 saniyə ərzində hər saniyə maksimum canının 3%-ni bərpa edər.',{
    damaged(ctx,u){
      if(!u.alive||u.memory.starRecovery||u.hp>ctx.maxHealth(u)/2)return;
      u.memory.starRecovery=true;
      ctx.status(u,'regen',4,ctx.maxHealth(u)*.03,u);
    },
  }],
  riposte:['Yaxın döyüş hücumlarından 15% az hasar alar.',{
    incoming(ctx,u,t,hit){
      if(hit.kind==='attack'&&hit.combat?.attackType==='melee')hit.damage*=.85;
    },
  }],
  ward:['Döyüşə girəndə 3 xana daxilindəki digər müttəfiqlər 6 saniyəlik sehrlərdən 25% az hasar alar.',{
    spawn(ctx,u){for(const t of friends(ctx,u))ctx.status(t,'spellProtection',6,.25,u);},
  }],
  scorch:['Hər üçüncü uğurlu vuruş rəqib kartı 3 saniyə yandırar və saniyədə 3 hasar verər.',{
    hit(ctx,u,t,r){
      if(r.total>0&&!t.isCastle&&!t.isBuilding&&u.hits%3===0)ctx.status(t,'burn',3,3,u);
    },
  }],
  opening:['Canı 80%-dən çox olan hədəflərə 20% əlavə hasar verər.',{
    attack(ctx,u,t,hit){if(t.hp>ctx.maxHealth(t)*.8)hit.damage*=1.2;},
  }],
  guard:['İlk 5 saniyədə 20% daha az hasar alar.',{
    spawn(ctx,u){ctx.status(u,'protection',5,.2,u);},
  }],
  rally:['Döyüşə girəndə 3 xana daxilindəki digər müttəfiqlərin hasarını 5 saniyəlik 15% artırar.',{
    spawn(ctx,u){for(const t of friends(ctx,u))ctx.status(t,'damageBonus',5,.15,u);},
  }],
  shelter:['Döyüşə girəndə 3 xana daxilindəki digər müttəfiqlər 5 saniyəlik 15% daha az hasar alar.',{
    spawn(ctx,u){for(const t of friends(ctx,u))ctx.status(t,'protection',5,.15,u);},
  }],
  sprint:['İlk 6 saniyədə hərəkət sürəti 25% artar.',{
    spawn(ctx,u){ctx.status(u,'speedBonus',6,.25,u);},
  }],
  lastStand:['Canı 40%-dən aşağı olduqda 15% daha az hasar alar.',{
    incoming(ctx,u,t,hit){if(u.hp<ctx.maxHealth(u)*.4)hit.damage*=.85;},
  }],
  armor:['Qalxanı aktiv olduğu müddətdə 12% daha az hasar alar.',{
    incoming(ctx,u,t,hit){if(u.shield>0)hit.damage*=.88;},
  }],
  retaliation:['Öldükdə 2 xana daxilindəki rəqibləri 3 saniyəlik 25% yavaşladar.',{
    death(ctx,u){for(const t of ctx.near(u,2,t=>ctx.isEnemy(u,t)))ctx.status(t,'slow',3,.25,u);},
  }],
  execute:['Canı 30%-dən az olan hədəflərə 30% əlavə hasar verər.',{
    attack(ctx,u,t,hit){if(t.hp<ctx.maxHealth(t)*.3)hit.damage*=1.3;},
  }],
  ambush:['İlk hücumu 35% əlavə hasar verər.',{
    attack(ctx,u,t,hit){if(u.shots===1)hit.damage*=1.35;},
  }],
  shatter:['Qalxanı olan hədəflərə 25% əlavə hasar verər.',{
    attack(ctx,u,t,hit){if(t.shield>0)hit.damage*=1.25;},
  }],
  volley:['Hər üçüncü hücum 25% əlavə hasar verər.',{
    attack(ctx,u,t,hit){if(u.shots%3===0)hit.damage*=1.25;},
  }],
  rage:['Canı yarıdan az olduqda hücumları 20% əlavə hasar verər.',{
    attack(ctx,u,t,hit){if(u.hp<ctx.maxHealth(u)*.5)hit.damage*=1.2;},
  }],
  frost:['Hər üçüncü uğurlu vuruş rəqib kartı 2 saniyəlik 20% yavaşladar.',{
    hit(ctx,u,t,r){if(r.total>0&&!t.isCastle&&!t.isBuilding){
      u.memory.starHits=(u.memory.starHits||0)+1;
      if(u.memory.starHits%3===0)ctx.status(t,'slow',2,.2,u);
    }},
  }],
  drain:['Uğurlu vuruşların verdiyi hasarın 8%-i qədər can bərpa edər.',{
    hit(ctx,u,t,r){if(u.alive&&r.total>0)ctx.heal(u,r.total*.08,u);},
  }],
  haste:['Döyüşə girdikdən sonra ilk 6 saniyədə hücum sürəti 20% artar.',{
    spawn(ctx,u){ctx.status(u,'attackHaste',6,.2,u);},
  }],
};
function friends(ctx,u){return ctx.near(u,3,t=>t!==u&&t.side===u.side&&!t.isBuilding);}
function passiveKey(card){
  const role=card.class,sub=card.subclass;
  if(role==='Support')return ['Healer','Guardian','Shieldbearer'].includes(sub)?'shelter':'rally';
  if(['chicken','sushu','dumpsy'].includes(card.id))return 'sprint';
  if(role==='Tank'){
    if(sub==='Regenerator')return 'recovery';
    if(sub==='Commander')return 'rally';
    if(sub==='Protector')return 'ward';
    if(sub==='Juggernaut')return 'lastStand';
    if(sub==='Anchor')return 'riposte';
    if(sub==='Igniter')return 'scorch';
    return +card.stats.shield>0?'armor':'guard';
  }
  if(!parseFloat(card.stats.health))return 'haste';
  if(role==='Specialist'||!parseFloat(card.stats.damage))return ['Swarm','Saboteur','Trapper'].includes(sub)?'retaliation':'guard';
  if(['Igniter','Elementalist'].includes(sub))return 'scorch';
  if(['Artillery','Sharpshooter','Tracker','Ambusher'].includes(sub))return 'opening';
  if(['Brawler','Duelist'].includes(sub))return 'riposte';
  if(['Reborn','Regenerator','Survivor'].includes(sub))return 'recovery';
  if(['Vampire','Siphon','Harvester'].includes(sub))return 'drain';
  if(['Piercer','Breaker','Slayer'].includes(sub))return 'shatter';
  if(['Executioner','Pursuer','Sniper'].includes(sub))return 'execute';
  if(role==='Assassin')return 'ambush';
  if(['Burst','Flurry','Swarm','Overclocker'].includes(sub))return 'haste';
  if(['Controller','Debuffer','Poisoner'].includes(sub))return 'frost';
  if(role==='Fighter')return ['Charger','Skirmisher'].includes(sub)?'sprint':'rage';
  return 'volley';
}

export function starDescriptions(card){
  if(authored(card))return {...card.showlevels};
  if(card.isDual){
    const a=starDescriptions(card.type1),b=starDescriptions(card.type2);
    return Object.fromEntries(Object.keys(a).map(key=>[key,a[key]===b[key]?a[key]:
      'I: '+a[key].replace('  |  ',' · ')+' / II: '+b[key].replace('  |  ',' · ')]));
  }
  const [one,two,three]=starStats(card);
  return {level1:one.text,level2:two.text,level3:three.text,level4:specific[card.id]??passives[passiveKey(card)][0]};
}

export function applyStars(def,level){
  def.starLevel=level;
  if(!level||def.raw.isDual)return;
  if(level===4&&!authored(def.raw)&&!specific[def.raw.id])def.starPassive=passiveKey(def.raw);
  def.starValues={};
  for(const {key,after,value} of starStats(def.raw).slice(0,level)){
    def.starValues[key]=after;
    def.stats[key]=value;
    if(key==='attackWidth'&&def.combat)def.combat.attackWidth=value;
    if(key==='delay')def.attack.delay=value;
    if(key==='damage')def.attack.damage=def.stats.damage;
    if(key==='attackSpeed')def.attack.interval=def.stats.attackSpeed;
  }
}

export function starHook(u,name){
  if(u.def?.starPassive&&!u.passiveDisabled&&!u.def.passiveDisabled){
    return passives[u.def.starPassive][1][name];
  }
}
