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
  const cfg=u.def.raw.mechanicStats;
  const center=(ctx.map.bases[0].x+ctx.map.bases[1].x)/2;
  const targets=targetOrder(ctx,u,Infinity,(a,b)=>b.stats.mana-a.stats.mana)
    .filter(t=>(t.x-center)*(u.side?-1:1)>0).slice(0,cfg.maxShades);
  const parts=[], assignments=[];
  for(const target of targets){
    const [point,valid]=behind(ctx,u,target);
    if(!parts.length){
      if(!blink(ctx,u,point,valid))continue;
      parts.push(u);
    }else{
      const landing=landingPoint(ctx,{radius:u.radius},point,valid);
      if(!landing)continue;
      const [echo]=ctx.spawn(u.def.forms[0],u.side,landing,ctx.closestRoute(landing).lane,
        {count:1,groupId:u.groupId,positions:[landing]});
      if(!echo)continue;
      parts.push(echo);
    }
    assignments.push(target.id);
  }
  if(!parts.length)return;
  const saved={health:u.stats.health,damage:u.stats.damage,attackSpeed:u.stats.attackSpeed};
  const hp=u.hp/parts.length,capacity=u.maxHp/parts.length;
  for(const [index,part] of parts.entries()){
    part.maxHp=capacity;
    part.hp=hp;
    Object.assign(part.stats,{health:capacity,damage:cfg.shadeDamage,attackSpeed:cfg.shadeInterval});
    part.memory.shadeTarget=assignments[index];
  }
  ctx.state.fields.push({kind:'chaos-merge',x:u.x,y:u.y,id:'chaos-'+u.id,born:ctx.time,until:ctx.time+cfg.duration,
    side:u.side,rootId:u.id,def:u.def,deployment:u.deploymentNumber,groupId:u.groupId,saved,
    members:parts.map(p=>p.id),targets:assignments});
}

function shadeTarget(ctx,u,sources){
  if(!u.memory.shadeTarget)return null;
  const target=ctx.units.find(t=>t.id===u.memory.shadeTarget);
  return ctx._legalTarget(u,target,sources)?target:null;
}
const waitForShadeTarget=(ctx,u)=>!!u.memory.shadeTarget&&!shadeTarget(ctx,u);

function applyHarvestStats(ctx,u){
  const {damagePerKill,hastePerKill}=u.def.raw.mechanicStats,stacks=u.memory.harvestedSouls||0;
  u.stats.damage=u.def.stats.damage*(1+stacks*damagePerKill);
  u.stats.attackSpeed=u.def.stats.attackSpeed/(1+stacks*hastePerKill);
}

function mergeShade(ctx,field){
  const parts=ctx.units.filter(u=>u.alive&&field.members.includes(u.id));
  const allies=parts.filter(u=>u.side===field.side&&!u.engulfedBy&&!u.banished&&!u.possessingId&&!u.parasitizingId&&!u.fusedInto);
  if(!allies.length){for(const part of parts)ctx.vanishUnit(part);return;}
  const survivor=allies.sort((a,b)=>b.hp-a.hp||a.id.localeCompare(b.id))[0];
  const health=allies.reduce((sum,part)=>sum+part.hp,0);
  const anchor=targetOrder(ctx,survivor,Infinity,(a,b)=>b.hp-a.hp)
    .find(t=>field.targets.includes(t.id));
  let body=allies.find(part=>part.id===field.rootId);
  const origin={x:survivor.x,y:survivor.y};
  for(const part of parts)if(part!==body)ctx.vanishUnit(part);
  if(!body)[body]=ctx.spawn(field.def,field.side,origin,ctx.closestRoute(origin).lane,
    {count:1,groupId:field.groupId,deploymentNumber:field.deployment,chaosMerged:true});
  if(!body)return;
  Object.assign(body.stats,field.saved);
  body.maxHp=field.saved.health;
  body.hp=Math.min(body.maxHp,health);
  delete body.memory.shadeTarget;
  if(anchor){
    const [point,valid]=behind(ctx,body,anchor);
    blink(ctx,body,point,valid);
  }else if(distance(body,origin)>.1)blink(ctx,body,origin);
  const {blastDamage,blastRadius}=field.def.raw.mechanicStats;
  for(const enemy of ctx.near(body,blastRadius,t=>unitTarget(t)&&ctx.isEnemy(body,t)))
    ctx.damage(body,enemy,blastDamage,{kind:'ability',secondary:true});
  ctx.fx('explosion',body.x,body.y,{side:body.side,radius:blastRadius,color:'#d49aff',duration:.8});
}

export function tickAssassinField(ctx,field,dt){
  if(field.kind==='chaos-merge'){
    if(field.until<=ctx.time+EPS)mergeShade(ctx,field);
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
    tick:applyHarvestStats,
    unitDeath(ctx,u,dead,killer){
      if(!ownedKill(u,dead,killer))return;
      const {initialCap,maxCap,dashRange}=u.def.raw.mechanicStats;
      u.memory.harvestedSouls=Math.min(maxCap,initialCap+u.deploymentNumber-1,(u.memory.harvestedSouls||0)+1);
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
    attackAttempt(ctx,u,target,hit){
      const cfg=u.def.raw.mechanicStats;
      u.memory.crimsonChain=((u.memory.crimsonChain||0)+1)%cfg.attackCount;
      if(u.memory.crimsonChain!==0)return;
      ctx.fx('leap',u.x,u.y,{side:u.side,color:'#e5a1cb',duration:.45});
      hit.crimsonSentence=true;
      hit.undodgeable=true;
      hit.damage*=cfg.strikeMultiplier;
    },
    hit(ctx,u,target,result,hit){
      if(!hit.crimsonSentence||!unitTarget(target))return;
      const {executeBelow,manaRefund}=u.def.raw.mechanicStats;
      if(target.hp>=ctx.maxHealth(target)*executeBelow)return;
      if(target.alive)ctx.damage(u,target,target.hp+1,{kind:'ability',instantKill:true,secondary:true,accuracyChecked:true});
      if(!target.alive){
        const team=ctx.teams[u.side];
        team.mana=Math.min(RULES.maxMana,team.mana+manaRefund);
      }
    },
  },
  'chaos-shade':{
    spawn(ctx,u,options){
      if(!options?.chaosMerged)splitShade(ctx,u);
    },
    target:shadeTarget,
    holdsPosition:waitForShadeTarget,
  },
  'chaos-shade/shade-echo':{target:shadeTarget,holdsPosition:waitForShadeTarget},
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
