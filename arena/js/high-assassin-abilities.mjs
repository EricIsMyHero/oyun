import { blink, landingPoint, targetOrder } from './assassin-abilities.mjs';
import { distance } from './map.mjs';
import { RULES } from './rules.mjs';
import { hasStatus } from './statuses.mjs';
import { isArenaNight, inArenaShadow } from './environment.mjs';

const EPS=1e-7;
const crowdControl=['stun','root','silence','airborne','imprisonment','frozen','fear','vortexPull'];
const unitTarget=target=>!target.isBuilding&&!target.isCastle&&!target.healthless;
const ownedKill=(u,dead,killer)=>killer===u&&unitTarget(dead);
const lowest=(a,b)=>a.hp-b.hp;

function behind(ctx,u,target){
  const castle=ctx.castles[1-u.side];
  const length=distance(castle,target);
  const dx=length>EPS?(castle.x-target.x)/length:u.side?-1:1;
  const dy=length>EPS?(castle.y-target.y)/length:0;
  const offset=u.radius+target.radius+.15;
  return [{x:target.x+dx*offset,y:target.y+dy*offset},
    point=>(point.x-target.x)*dx+(point.y-target.y)*dy>0];
}

function splitShade(ctx,u){
  const cfg=u.def.raw.mechanicStats,echoDef=u.def.forms[0];
  const center=(ctx.map.bases[0].x+ctx.map.bases[1].x)/2;
  const targets=targetOrder(ctx,u,Infinity,(a,b)=>b.stats.mana-a.stats.mana)
    .filter(t=>(t.x-center)*(u.side?-1:1)>0&&!hasStatus(t,'predominance',ctx.time));
  const originalHealth=u.hp;
  const saved={...u.stats};
  const pairs=[];
  const field={kind:'chaos-merge',id:'chaos-'+u.id,side:u.side,rootId:u.id,def:u.def,deployment:u.deploymentNumber,
    groupId:u.groupId,until:ctx.time+cfg.duration,nextHit:ctx.time+echoDef.stats.attackSpeed,saved,originalHealth,pairs};
  field.x=u.x;field.y=u.y;
  for(const target of targets){
    if(pairs.length>=cfg.maxShades)break;
    const [point,valid]=behind(ctx,u,target);
    const landing=landingPoint(ctx,u,point,valid);
    if(!landing)continue;
    const part=pairs.length?ctx.spawn(echoDef,u.side,landing,ctx.closestRoute(landing).lane,
      {count:1,groupId:u.groupId,positions:[landing]})[0]:u;
    if(!part)continue;
    const prison=ctx.status(target,'imprisonment',cfg.duration,0,part,{chaosPrison:part.id,scheduled:true});
    if(!prison){if(part!==u)ctx.vanishUnit(part);continue;}
    prison.until=field.until;
    if(part===u){
      blink(ctx,u,landing,valid);
      const {health,damage,attackSpeed,range,vision}=echoDef.stats;
      Object.assign(u.stats,{health,damage,attackSpeed,range,vision});
      u.maxHp=health;
      u.hp=health*originalHealth/saved.health;
    }
    part.memory.shadeTarget=target.id;
    pairs.push({shade:part,target});
    ctx.fx('status',target.x,target.y,{side:target.side,unitId:target.id,statusKind:'imprisonment',duration:.5});
  }
  if(pairs.length)ctx.state.fields.push(field);
}

const waitForShadeMerge=(ctx,u)=>!!u.memory.shadeTarget;

function harvestCap(ctx,u){
  const {initialCap,maxCap}=u.def.raw.mechanicStats;
  const team=ctx.teams[u.side];
  const deploys=Math.max(u.deploymentNumber,team.cardDeployments[u.def.id]||1);
  return Math.min(maxCap,initialCap+deploys-1);
}

function applyHarvestStats(ctx,u){
  const {damagePerKill,hastePerKill}=u.def.raw.mechanicStats;
  const stacks=ctx.teams[u.side].harvestedSouls||0;
  u.memory.harvestedSouls=stacks;
  u.stats.damage=u.def.stats.damage*(1+stacks*damagePerKill);
  u.stats.attackSpeed=u.def.stats.attackSpeed/(1+stacks*hastePerKill);
}

function survivingShades(field){
  return field.pairs.map(({shade})=>shade).filter(u=>u.alive&&u.side===field.side&&
    !u.engulfedBy&&!u.banished&&!u.possessingId&&!u.parasitizingId&&!u.fusedInto);
}

function mergeShade(ctx,field,allies){
  for(const {shade,target} of field.pairs)target.statuses=target.statuses.filter(s=>s.chaosPrison!==shade.id);
  const survivor=allies.sort((a,b)=>b.hp-a.hp||a.id.localeCompare(b.id))[0];
  const anchor=survivor&&field.pairs.map(({target})=>target)
    .filter(target=>ctx.canTarget(survivor,target)).sort((a,b)=>b.hp-a.hp||a.id.localeCompare(b.id))[0];
  const shadeHealth=allies.reduce((sum,part)=>sum+part.hp,0);
  let body=allies.find(part=>part.id===field.rootId);
  for(const {shade} of field.pairs)if(shade!==body)ctx.vanishUnit(shade);
  if(!survivor)return;
  const origin={x:survivor.x,y:survivor.y};
  if(!body)[body]=ctx.spawn(field.def,field.side,origin,ctx.closestRoute(origin).lane,
    {count:1,groupId:field.groupId,deploymentNumber:field.deployment,chaosMerged:true});
  if(!body)return;
  const {blastPerShade,blastRadius,healthPerShade}=field.def.raw.mechanicStats;
  const healthFraction=shadeHealth/(field.pairs.length*field.def.forms[0].stats.health);
  const bonus=allies.length*healthPerShade;
  Object.assign(body.stats,field.saved,{health:field.saved.health+bonus});
  body.maxHp=body.stats.health;
  body.hp=Math.min(body.maxHp,field.saved.health*healthFraction);
  body.cooldown=Math.max(body.cooldown,body.stats.attackSpeed);
  delete body.memory.shadeTarget;
  if(anchor){
    const [point,valid]=behind(ctx,body,anchor);
    blink(ctx,body,point,valid);
  }else if(distance(body,origin)>.1)blink(ctx,body,origin);
  for(const enemy of ctx.near(body,blastRadius,t=>unitTarget(t)&&ctx.isEnemy(body,t)))
    ctx.damage(body,enemy,blastPerShade*allies.length,{kind:'ability',secondary:true,accuracyChecked:true});
  ctx.fx('explosion',body.x,body.y,{side:body.side,radius:blastRadius,color:'#d49aff',duration:.8});
}

function tickChaosField(ctx,field){
  const interval=field.def.forms[0].stats.attackSpeed;
  while(field.nextHit<=Math.min(ctx.time,field.until)+EPS){
    const allies=survivingShades(field);
    for(const {shade,target} of field.pairs){
      if(!allies.includes(shade)||!target.alive)continue;
      const result=ctx.damage(shade,target,shade.stats.damage,{kind:'ability',secondary:true,accuracyChecked:true,chaosPrison:shade.id});
      if(result.total>0)ctx.fx('slash',shade.x,shade.y,{side:shade.side,dx:target.x-shade.x,dy:target.y-shade.y,radius:distance(shade,target),duration:.24});
    }
    field.nextHit+=interval;
  }
  const allies=survivingShades(field);
  if(allies.length&&field.until>ctx.time+EPS)return;
  mergeShade(ctx,field,allies);
  field.until=ctx.time;
}

export function tickAssassinField(ctx,field,dt){
  if(field.kind==='chaos-merge'){
    tickChaosField(ctx,field);
    return true;
  }
  if(field.kind!=='black-hole')return false;
  const small=field.until>ctx.time+EPS?ctx.near(field,field.shape.radius,u=>
    unitTarget(u)&&u.side!==field.side&&u.def.combat.movementType==='ground'&&['very-light','light'].includes(u.def.combat.weight)
  ):[];
  ctx._pullFieldUnits(field,small,dt);
  return true;
}

export function crystalDeath(ctx,u){
  const mark=u.memory.crystalCage;
  if(!mark)return;
  const source={id:mark.sourceId,side:mark.side,stats:{},statuses:[]};
  const victims=ctx.near(u,mark.config.shardRadius,t=>unitTarget(t)&&t.side!==mark.side);
  ctx.statusMany(victims,'slow',mark.config.slowDuration,mark.config.slow,source,{scheduled:true});
  ctx.fx('explosion',u.x,u.y,{side:mark.side,radius:mark.config.shardRadius,color:'#8fe6c9',duration:.65});
}

const chaosShadeAbility={
  spawn(ctx,u,options){
    if(!options?.chaosMerged)splitShade(ctx,u);
  },
  holdsPosition:waitForShadeMerge,
};

export const HIGH_ASSASSIN_ABILITIES={
  'void-executioner':{
    spawn(ctx,u){
      const {pullRadius,pullDuration}=u.def.raw.mechanicStats;
      ctx.state.fields.push({kind:'black-hole',x:u.x,y:u.y,side:u.side,id:'black-hole-'+u.id,source:u,
        shape:{shape:'circle',radius:pullRadius},born:ctx.time,until:ctx.time+pullDuration});
    },
    target(ctx,u,sources){
      return targetOrder(ctx,u,ctx._range(u),(a,b)=>ctx.maxHealth(b)-ctx.maxHealth(a),sources)[0];
    },
    attack(ctx,u,target,hit){
      if(unitTarget(target))hit.damage+=target.hp*u.def.raw.mechanicStats.healthDamageFraction;
    },
    unitDeath(ctx,u,dead,killer){
      if(!ownedKill(u,dead,killer))return;
      ctx.cleanse(u,{all:true});
      ctx.status(u,'untouchable',u.def.raw.mechanicStats.invulnerability,0,u);
    },
  },
  'soul-harvester':{
    conditionalStats:['damage','attackSpeed'],
    spawn:applyHarvestStats,
    tick:applyHarvestStats,
    unitDeath(ctx,u,dead,killer){
      if(!ownedKill(u,dead,killer))return;
      const {dashRange}=u.def.raw.mechanicStats;
      const team=ctx.teams[u.side];
      team.harvestedSouls=Math.min(harvestCap(ctx,u),(team.harvestedSouls||0)+1);
      applyHarvestStats(ctx,u);
      if(crowdControl.some(kind=>hasStatus(u,kind,ctx.time)))return;
      const target=targetOrder(ctx,u,dashRange,lowest).find(t=>distance(u,t)<=dashRange+EPS);
      if(!target)return;
      const dx=u.x-target.x,dy=u.y-target.y,len=Math.hypot(dx,dy)||1;
      const gap=u.radius+target.radius+.10;
      const point={x:target.x+dx/len*gap,y:target.y+dy/len*gap};
      const path=ctx.clipWalkableSegment(u,point,.35);
      if(path.blocked)return;
      const start={x:u.x,y:u.y};
      if(!blink(ctx,u,point,p=>!ctx.clipWalkableSegment(start,p,.35).blocked&&distance(p,start)<=dashRange+EPS&&
          distance(p,target)<=ctx._attackReach(u)+target.radius+EPS,'leap'))return;
      ctx._fire(u,target);
    },
  },
  'blade-of-the-crimson-moon':{
    conditionalStats:['speed'],
    tick(ctx,u){
      const cfg=u.def.raw.mechanicStats;
      const shade=inArenaShadow(ctx.map,u)||isArenaNight(ctx.time);
      const progress=Math.min(cfg.maxDeploymentSpeed,u.deploymentNumber*cfg.speedPerDeployment);
      u.stats.speed=u.def.stats.speed*(1+progress+(shade?cfg.shadowSpeed:0));
    },
    statusApplied(ctx,u,status){
      if(crowdControl.includes(status.kind))u.memory.crimsonChain=0;
    },
    attack(ctx,u,target,hit){
      const cfg=u.def.raw.mechanicStats;
      if((u.memory.crimsonChain||0)+1!==cfg.attackCount)return;
      hit.crimsonSentence=true;
      hit.damage*=cfg.strikeMultiplier;
    },
    hit(ctx,u,target,result,hit){
      if(hit.kind!=='attack'||hit.secondary)return;
      const {attackCount}=u.def.raw.mechanicStats;
      u.memory.crimsonChain=((u.memory.crimsonChain||0)+1)%attackCount;
      if(!hit.crimsonSentence)return;
      ctx.fx('leap',u.x,u.y,{side:u.side,color:'#e5a1cb',duration:.45});
      if(!unitTarget(target))return;
      const {executeBelow,manaRefund}=u.def.raw.mechanicStats;
      if(!target.alive||target.hp>=ctx.maxHealth(target)*executeBelow)return;
      ctx.damage(u,target,target.hp+1,{kind:'ability',instantKill:true,secondary:true,accuracyChecked:true});
      if(!target.alive){
        const team=ctx.teams[u.side];
        team.mana=Math.min(ctx.manaCap(u.side),team.mana+manaRefund);
      }
    },
  },
  'chaos-shade':chaosShadeAbility,
  'chaos-shade/ascended':chaosShadeAbility,
  'chaos-shade/shade-echo':{holdsPosition:waitForShadeMerge},
  'chaos-shade/ascended/shade-echo':{holdsPosition:waitForShadeMerge},
  'crystal-venomancer':{
    attack(ctx,u,target,hit){
      if(u.memory.crystalOpened||!unitTarget(target))return;
      hit.crystalOpening=true;
      hit.shatterShield=target.shield>0;
      hit.breakArmor=!hit.shatterShield;
    },
    hit(ctx,u,target,result,hit){
      if(!hit.crystalOpening)return;
      const cfg=u.def.raw.mechanicStats;
      u.memory.crystalOpened=true;
      const mark={sourceId:u.id,side:u.side,config:cfg};
      if(!target.alive){target.memory.crystalCage=mark;return;}
      if(!ctx.status(target,'root',cfg.cageDuration,0,u))return;
      target.memory.crystalCage=mark;
      ctx.status(target,'curse',cfg.cageDuration,cfg.vulnerability,u,{scheduled:true});
      if(hit.breakArmor)ctx.status(target,'statReduction',cfg.cageDuration,1,u,{stat:'damageminimiser',percent:true,scheduled:true});
      ctx.fx('shield',target.x,target.y,{side:u.side,color:'#8fe6c9',duration:.6});
    },
  },
};
