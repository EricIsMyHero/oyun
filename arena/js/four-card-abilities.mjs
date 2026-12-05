import { addCharge } from './rules.mjs';
import { distance } from './map.mjs';
import { hasStatus, statusMagnitude } from './statuses.mjs';

const EPS=1e-7;
const tiles=points=>points/1000;
const config=u=>u.def.raw?.nativeAbilities;
const blocked=(ctx,u)=>['stun','frozen','airborne','imprisonment'].some(kind=>hasStatus(u,kind,ctx.time));
const rooted=(ctx,u)=>blocked(ctx,u)||hasStatus(u,'root',ctx.time)||hasStatus(u,'siegeStance',ctx.time);
const clock=(u,key,cd)=>u.memory.nativeClocks?.[key]??u.born+cd;
const ready=(ctx,u,key,cd)=>ctx.time+EPS>=clock(u,key,cd);
const spend=(ctx,u,key,cd)=>{(u.memory.nativeClocks||={})[key]=ctx.time+cd;};
const nativeTarget=(ctx,u,range)=>ctx.near(u,range,t=>!t.isBuilding&&ctx.canTarget(u,t))
  .sort((a,b)=>distance(u,a)-distance(u,b))[0];
const secondary={kind:'ability',secondary:true,accuracyChecked:true};
const charge=(ctx,u,spec,dt)=>addCharge(u,100*dt/spec.cooldown);
const ultimateReady=(ctx,u,spec)=>ready(ctx,u,'ultimate',spec.cooldown)&&(u.memory.charge||0)+EPS>=100;
const spendUltimate=(ctx,u,spec)=>{spend(ctx,u,'ultimate',spec.cooldown);u.memory.charge=0;};
const refreshRhythm=(ctx,u,key,spec)=>ctx.status(u,key,spec.window,
  Math.min(spec.max,statusMagnitude(u,key,ctx.time)+1),u,{scheduled:true});

function relocate(ctx,u,destination,color){
  const from={x:u.x,y:u.y},end=ctx.clipWalkableSegment(from,destination);
  if(distance(from,end)<=EPS)return false;
  u.x=end.x;u.y=end.y;ctx._resetWaypoint(u);
  ctx.fx('chain',u.x,u.y,{fromX:from.x,fromY:from.y,side:u.side,color,duration:.25});
  ctx.fx('leap',u.x,u.y,{side:u.side,color,duration:.4});
  return true;
}

export const FOUR_CARD_ABILITIES={
  soldier:{
    hit(ctx,u,t,result,hit){
      const spec=config(u);
      if(spec&&result.total>0&&hit?.kind==='attack'&&!hit.secondary)refreshRhythm(ctx,u,'combatRhythm',spec.rhythm);
    },
    tick(ctx,u,dt){
      const spec=config(u);if(!spec)return;
      charge(ctx,u,spec.ultimate,dt);
      if(blocked(ctx,u))return;
      const reach=ctx._range(u),target=nativeTarget(ctx,u,reach+tiles(spec.dash.distance));
      if(!target)return;
      const gap=distance(u,target);
      if(ultimateReady(ctx,u,spec.ultimate)&&gap<=reach+(target.radius||0)&&ctx.useAbility(u,()=>{
        ctx.damage(u,target,spec.ultimate.damage+spec.ultimate.healthFraction*ctx.maxHealth(target),secondary);
        ctx.fx('explosion',target.x,target.y,{side:u.side,radius:.8,color:'#ffba7c'});
      }))spendUltimate(ctx,u,spec.ultimate);
      if(!rooted(ctx,u)&&gap>reach&&ready(ctx,u,'dash',spec.dash.cooldown)){
        const length=Math.min(tiles(spec.dash.distance),gap);
        const end={x:u.x+(target.x-u.x)*length/gap,y:u.y+(target.y-u.y)*length/gap};
        if(ctx.useAbility(u,()=>{if(relocate(ctx,u,end,'#a9d8ff'))spend(ctx,u,'dash',spec.dash.cooldown);}))return;
      }
      if(gap<=reach+(target.radius||0)&&ready(ctx,u,'stance',spec.stance.cooldown)&&ctx.useAbility(u,()=>{
        ctx.status(u,'siegeStance',spec.stance.duration,spec.stance.haste,u,{scheduled:true});
        ctx.fx('buff',u.x,u.y,{side:u.side,color:'#eec587'});
      }))spend(ctx,u,'stance',spec.stance.cooldown);
    },
  },
  nyra:{
    move(ctx,u,from,to,dt){const spec=config(u);if(spec)addCharge(u,spec.wander.perSecond*dt,'wanderCharge');},
    attack(ctx,u,t,hit){
      const spec=config(u);if(!spec)return;
      if((u.memory.wanderCharge||0)+EPS>=100){
        hit.damage*=spec.wander.multiplier;u.memory.wanderCharge=0;hit.projectileColor='#ffe1a2';
      }
      if(u.memory.extraVolleys>0){
        u.memory.extraVolleys--;hit.extraArrows=spec.ultimate.extraArrows;hit.projectileKind='arrow';
      }
    },
    tick(ctx,u,dt){
      const spec=config(u);if(!spec)return;
      charge(ctx,u,spec.ultimate,dt);
      if(blocked(ctx,u))return;
      const range=ctx._range(u),target=nativeTarget(ctx,u,range);if(!target)return;
      if(ultimateReady(ctx,u,spec.ultimate)&&!u.memory.extraVolleys&&ctx.useAbility(u,()=>{
        u.memory.extraVolleys=spec.ultimate.shots;ctx.fx('buff',u.x,u.y,{side:u.side,color:'#ffdb92'});
      }))spendUltimate(ctx,u,spec.ultimate);
      if(ready(ctx,u,'rain',spec.rain.cooldown)&&ctx.useAbility(u,()=>{
        const {waves,interval,damage,radius}=spec.rain;
        ctx.state.fields.push({id:'rain-'+ ++ctx.serial,kind:'nyra-rain',x:target.x,y:target.y,side:u.side,
          source:u,shape:{shape:'circle',radius:tiles(radius)},born:ctx.time,until:ctx.time+(waves+1)*interval,
          left:waves,next:ctx.time+interval,interval,damage});
      }))spend(ctx,u,'rain',spec.rain.cooldown);
      if(ready(ctx,u,'curse',spec.curse.cooldown)&&ctx.abilityProjectile(u,target,0,{range,kind:'arrow',color:'#db9dff',
        statusOnContact:true,statusesOnHit:[{kind:'curse',duration:spec.curse.duration,magnitude:spec.curse.vulnerability}]})){
        spend(ctx,u,'curse',spec.curse.cooldown);
      }
    },
  },
  'b-b':{
    attack(ctx,u,t,hit){
      const rush=u.statuses.find(s=>s.kind==='bulwarkRush'&&s.until>ctx.time+EPS);
      if(!rush)return;
      hit.critical=true;u.statuses=u.statuses.filter(s=>s!==rush);
    },
    tick(ctx,u,dt){
      const spec=config(u);if(!spec)return;
      charge(ctx,u,spec.ultimate,dt);
      if(blocked(ctx,u))return;
      const target=nativeTarget(ctx,u,tiles(spec.ultimate.range));if(!target)return;
      if(!rooted(ctx,u)&&ultimateReady(ctx,u,spec.ultimate)){
        const gap=distance(u,target),travel=Math.max(0,gap-(u.radius+target.radius+.04));
        const end=gap>EPS?{x:u.x+(target.x-u.x)*travel/gap,y:u.y+(target.y-u.y)*travel/gap}:u;
        const landing=ctx.clipWalkableSegment(u,end);
        if(distance(landing,target)<=u.radius+target.radius+.2&&ctx.useAbility(u,()=>{
          relocate(ctx,u,landing,'#9cd7ff');
          ctx.damage(u,target,spec.ultimate.damage,secondary);
          ctx.status(target,'stun',spec.ultimate.stun,0,u,{scheduled:true});
          ctx.fx('wave',u.x,u.y,{side:u.side,radius:1.25,color:'#aed9ff'});
        }))spendUltimate(ctx,u,spec.ultimate);
      }
      if(ready(ctx,u,'rush',spec.rush.cooldown)&&ctx.useAbility(u,()=>ctx.status(u,'bulwarkRush',spec.rush.duration,spec.rush.speed,u,{scheduled:true})))spend(ctx,u,'rush',spec.rush.cooldown);
      const radius=tiles(spec.roar.radius),near=ctx.near(u,radius,t=>ctx.isEnemy(u,t)&&!t.isBuilding);
      if(near.length&&ready(ctx,u,'roar',spec.roar.cooldown)&&ctx.useAbility(u,()=>{
        for(const enemy of near)ctx.status(enemy,'movementSlow',spec.roar.duration,spec.roar.slow,u,{scheduled:true,area:true});
        ctx.fx('wave',u.x,u.y,{side:u.side,radius,color:'#98c6ed'});
      }))spend(ctx,u,'roar',spec.roar.cooldown);
    },
  },
  hailey:{
    hit(ctx,u,t,result,hit){
      const spec=config(u);
      if(spec&&result.total>0&&!hit?.secondary)refreshRhythm(ctx,u,'sharpRhythm',spec.rhythm);
    },
    abilityHit(ctx,u,t,result){
      const spec=config(u);
      if(spec&&result.total>0&&u.alive)refreshRhythm(ctx,u,'sharpRhythm',spec.rhythm);
    },
    tick(ctx,u,dt){
      const spec=config(u);if(!spec)return;
      charge(ctx,u,spec.ultimate,dt);
      const range=tiles(spec.swords.range),target=nativeTarget(ctx,u,range);
      if(target&&ultimateReady(ctx,u,spec.ultimate)&&ctx.useAbility(u,()=>{
        ctx.status(u,'controlImmune',spec.ultimate.duration,0,u,{scheduled:true});
        ctx.status(u,'attackHaste',spec.ultimate.duration,spec.ultimate.haste,u,{scheduled:true});
        ctx.status(u,'speedBonus',spec.ultimate.duration,spec.ultimate.speed,u,{scheduled:true});
        ctx.fx('buff',u.x,u.y,{side:u.side,color:'#ffda8d'});
      }))spendUltimate(ctx,u,spec.ultimate);
      if(blocked(ctx,u)){delete u.memory.swordSpin;return;}
      if(target&&ready(ctx,u,'swords',spec.swords.cooldown)&&!ctx.hasReturningVolley(u)&&ctx.useAbility(u,()=>{
        ctx.returningVolley(u,target,{range,spacing:tiles(spec.swords.spacing),damage:spec.swords.damage});
      }))spend(ctx,u,'swords',spec.swords.cooldown);
      const {hits,interval,damage,radius,cooldown}=spec.spin;
      const nearby=ctx.near(u,tiles(radius),t=>ctx._canHit(u,t));
      if(!u.memory.swordSpin&&nearby.length&&ready(ctx,u,'spin',cooldown)&&ctx.useAbility(u,()=>{
        u.memory.swordSpin={left:hits,next:ctx.time+interval};
        ctx.status(u,'swordSpin',hits*interval,0,u,{scheduled:true});
      }))spend(ctx,u,'spin',cooldown);
      const spin=u.memory.swordSpin;
      if(spin&&ctx.time+EPS>=spin.next){
        for(const enemy of nearby){
          const result=ctx.damage(u,enemy,damage,secondary);
          FOUR_CARD_ABILITIES.hailey.abilityHit(ctx,u,enemy,result);
        }
        ctx.fx('wave',u.x,u.y,{side:u.side,radius:tiles(radius),color:'#9cf3dd',duration:interval});
        spin.next+=interval;if(--spin.left<=0)delete u.memory.swordSpin;
      }
    },
  },
};
