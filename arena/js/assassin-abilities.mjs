import { distance } from './map.mjs';
import { RULES } from './rules.mjs';
import { hasStatus } from './statuses.mjs';
import { visibilitySources } from './vision.mjs';

const EPS = 1e-7;
export const targetOrder = (ctx, u, radius, compare, sources = visibilitySources(ctx.state,u.side)) => ctx.near(u, radius, target =>
  !target.isBuilding && !target.healthless && ctx._legalTarget(u,target,sources)
).sort((a, b) => compare(a, b) || a.id.localeCompare(b.id));

function backlineTarget(ctx, u, radius, sources, withinRadius = () => true) {
  const backline = target => target.def.class === 'Support' || ctx._profile(target).attackType === 'ranged';
  const compare = (a,b) => Number(backline(b)) - Number(backline(a)) || distance(u,a) - distance(u,b);
  return targetOrder(ctx,u,radius,compare,sources).find(withinRadius);
}

export function landingPoint(ctx, u, destination, onLandingSide = () => true) {
  const road = ctx.closestRoute(destination);
  const clear = point => onLandingSide(point) && ctx.isWalkable(point) &&
    !ctx.castles.concat(ctx.units).some(other => other !== u && other.alive &&
      !other.banished && !other.engulfedBy && (other.isBuilding || other.def?.combat?.movementType !== 'flying') &&
      distance(point, other) < u.radius + other.radius);
  const candidates = [destination, road];
  for (const offset of [.35, .7, 1.05]) {
    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4;
      candidates.push({x:road.x + Math.cos(angle) * offset,y:road.y + Math.sin(angle) * offset});
    }
  }
  return candidates.find(clear);
}

export function blink(ctx, u, destination, onLandingSide, effect='portal') {
  const landing = landingPoint(ctx,u,destination,onLandingSide);
  if (!landing) return false;
  if(effect==='portal')ctx.fx(effect,u.x,u.y,{side:u.side,color:'#c7a6ff',duration:.5});
  u.x = landing.x;
  u.y = landing.y;
  u.lane = ctx.closestRoute(u).lane;
  u.route = ctx.routeFor(u.lane,u.side);
  u.targetId = null;
  delete u.memory.navigation;
  delete u.memory.leavingCourtyard;
  ctx._resetWaypoint(u);
  ctx.fx(effect,u.x,u.y,{side:u.side,color:'#c7a6ff',duration:.65});
  return true;
}

function riftStrikes(ctx, u, state, config) {
  if (ctx.time + EPS < state.next) return;
  const target = ctx.units.find(unit => unit.id === state.targetId);
  if (!target || !ctx.canTarget(u, target) || distance(u,target) > config.radius + target.radius) {
    state.remaining = 0;
    return;
  }
  ctx.damage(u,target,config.damage,{kind:'ability'});
  ctx.fx('slash',u.x,u.y,{side:u.side,dx:target.x-u.x,dy:target.y-u.y,radius:distance(u,target),duration:.20});
  state.remaining--;
  state.next += config.interval;
  if (!target.alive) state.remaining = 0;
}

export const ASSASSIN_ABILITIES = {
  'shadow-thief': {
    crossLanePursuit:true,
    spawn(ctx,u) {
      u.memory.shadowOpening = true;
      ctx.status(u,'invisible',u.def.raw.mechanicStats.stealth,0,u,{openingStealth:true,persistsOnDamage:true});
    },
    holdAttack(ctx,u) {
      return u.statuses.some(s => s.kind === 'invisible' && s.openingStealth && s.until > ctx.time + EPS);
    },
    target(ctx,u,sources) {
      if (u.memory.shadowOpening) {
        const visible = targetOrder(ctx,u,Infinity,(a,b) => distance(u,b)-distance(u,a),sources);
        if (visible.length) return visible[0];
      }
      return backlineTarget(ctx,u,ctx.statValue(u,'vision')/1000,sources);
    },
    attack(ctx,u,target,hit) {
      if (!u.memory.shadowOpening) return;
      hit.critical = true;
      hit.criticalMultiplier = u.def.raw.mechanicStats.openingCritical;
      hit.shadowOpening = true;
    },
    hit(ctx,u,target,result,hit) {
      if (hit.shadowOpening) u.memory.shadowOpening = false;
    },
  },
  'venom-needle': {
    damaged(ctx,u,source,result) {
      if(u.def.starLevel!==4||u.hp<=0)return;
      const before=u.memory.needleLoss||0;
      const loss=before+result.healthDamage/ctx.maxHealth(u);
      u.memory.needleLoss=loss;
      if(Math.floor((loss+1e-8)*5)>Math.floor((before+1e-8)*5)){
        ctx.status(u,'untargetable',2,0,u);
      }
    },
    crossLanePursuit:true,
    target(ctx,u,sources) {
      return backlineTarget(ctx,u,ctx.statValue(u,'vision')/1000,sources);
    },
    hit(ctx,u,target,result,hit) {
      if (hit.kind !== 'attack' || hit.secondary || target.isBuilding || !target.alive ||
          result.healthDamage <= 0 || target.shield > 0) return;
      const config = u.def.raw.mechanicStats;
      const existing = target.statuses.filter(s => s.kind === 'poison' &&
        s.venomNeedle && s.sourceId === u.id && s.until > ctx.time + EPS);
      const poison = ctx.status(target,'poison',config.duration,0,u,{
        interval:1,amount:config.damagePerSecond,stack:true,venomNeedle:true,movementSlow:false,
      });
      if (!poison) return;
      ctx.status(target,'statReduction',config.duration,config.attackSlow,u,{stat:'attackSpeed',percent:true});
      const combo = u.memory.venomNeedle;
      const count = combo?.targetId === target.id && existing.length ? combo.count + 1 : 1;
      u.memory.venomNeedle = {targetId:target.id,count:count === config.hits ? 0 : count};
      if (count !== config.hits) return;
      const burst = [...existing,poison];
      const remaining = burst.reduce((sum,s) =>
        sum + Math.max(0,1 + Math.floor((s.until - s.nextTick + EPS) / s.interval)) * s.amount,0);
      target.statuses = target.statuses.filter(s => !burst.includes(s));
      ctx.damage(u,target,remaining,{kind:'dot',secondary:true});
      ctx.fx('poison',target.x,target.y,{side:u.side,radius:.65,duration:.55});
    },
    targetChanged(ctx,u) {
      u.memory.venomNeedle = null;
    },
  },
  'rift-stalker': {
    crossLanePursuit:true,
    spawn(ctx,u) {
      const {delay} = u.def.raw.mechanicStats;
      u.memory.rift = {at:ctx.time+delay, origin:{x:u.x,y:u.y}};
    },
    holdsPosition(ctx,u) {
      const state = u.memory.rift;
      return state && (state.remaining > 0 ||
        (!state.used && ctx.time + EPS >= state.at-u.def.raw.mechanicStats.windup && ctx.time < state.at-EPS));
    },
    target(ctx,u,sources) {
      return backlineTarget(ctx,u,ctx.statValue(u,'vision')/1000,sources);
    },
    tick(ctx,u) {
      const state = u.memory.rift;
      if (!state) return;
      const config = u.def.raw.mechanicStats;
      if (!state.used && !state.signaled && ctx.time + EPS >= state.at-config.windup) {
        state.signaled = true;
        ctx.fx('portal',u.x,u.y,{side:u.side,color:'#ccb1ff',duration:config.windup});
      }
      if (['stun','root'].some(kind => hasStatus(u,kind,ctx.time))) {
        if (ctx.time + EPS >= state.at) {state.used = true;state.remaining = 0;}
        return;
      }
      if (!state.used && ctx.time + EPS >= state.at) {
        state.used = true;
        ctx.useAbility(u,() => {
          const destination = {x:ctx.map.width-state.origin.x,y:ctx.map.height-state.origin.y};
          if (!blink(ctx,u,destination)) return;
          const target = targetOrder(ctx,u,config.radius,(a,b) => a.hp-b.hp || distance(u,a)-distance(u,b))[0];
          if (target) Object.assign(state,{targetId:target.id,remaining:config.hits,next:ctx.time});
        });
      }
      if (state.remaining > 0) {
        riftStrikes(ctx,u,state,config);
        u.cooldown = Math.max(u.cooldown,ctx.attackInterval(u));
      }
    },
    unitDeath(ctx,u,dead,killer) {
      if (killer !== u) return;
      const {killBoost,killDuration} = u.def.raw.mechanicStats;
      ctx.status(u,'speedBonus',killDuration,killBoost,u);
    },
  },
  'blood-moth': {
    lifestealOnShield:true,
    spawn(ctx,u) {
      const {threshold,haste} = u.def.raw.mechanicStats;
      ctx.status(u,'berserk',Infinity,0,u,{threshold,attackSpeedBonus:haste});
    },
    target(ctx,u,sources) {
      return backlineTarget(ctx,u,ctx.statValue(u,'vision')/1000,sources);
    },
  },
  'mirror-phantom': {
    crossLanePursuit:true,
    spawnForms:[0],
    leadCompanions:true,
    spawn(ctx,u) {
      u.memory.nextMirrorShift = ctx.time + u.def.raw.mechanicStats.flankInterval;
    },
    target(ctx,u,sources) {
      const flanked = ctx.units.find(t => t.id === u.memory.flanked);
      if (flanked && ctx._legalTarget(u,flanked,sources) && distance(u,flanked) <= ctx.statValue(u,'vision')/1000) return flanked;
      return backlineTarget(ctx,u,ctx.statValue(u,'vision')/1000,sources);
    },
    tick(ctx,u) {
      if (ctx.time + EPS < u.memory.nextMirrorShift || ['stun','root'].some(kind => hasStatus(u,kind,ctx.time))) return;
      const {flankRadius,flankInterval} = u.def.raw.mechanicStats;
      const target = backlineTarget(ctx,u,flankRadius,undefined,t => distance(u,t) <= flankRadius + EPS);
      if (!target) return;
      const castle = ctx.castles[1-u.side],length = distance(target,castle);
      const dx = length > EPS ? (castle.x-target.x)/length : u.side ? -1 : 1;
      const dy = length > EPS ? (castle.y-target.y)/length : 0;
      const offset = u.radius + target.radius + .15;
      ctx.useAbility(u,() => {
        const behind = point => (point.x-target.x)*dx+(point.y-target.y)*dy>0;
        if (blink(ctx,u,{x:target.x+dx*offset,y:target.y+dy*offset},behind)) {
          u.memory.nextMirrorShift = ctx.time + flankInterval;
          u.memory.flanked = target.id;
        }
      });
    },
  },
  'mirror-phantom/reflection': {
    tick(ctx,u) {
      if (ctx.time+EPS < (u.memory.nextLure ?? 0)) return;
      u.memory.nextLure = ctx.time+.2;
      const {lureRadius} = u.def.raw.mechanicStats;
      ctx.status(u,'taunt',.3,0,u,{radius:lureRadius});
      for (const castle of ctx.castles) {
        if (ctx.canTarget(u,castle) && distance(castle,u) <= RULES.castleRange)
          ctx.status(castle,'taunted',.3,0,u,{scheduled:true});
      }
    },
    death(ctx,u) {
      const {burstRadius,stun} = u.def.raw.mechanicStats;
      ctx.statusMany(ctx.near(u,burstRadius,target => !target.isBuilding && ctx.isEnemy(u,target)),
        'stun',stun,0,u,{area:true});
      ctx.fx('explosion',u.x,u.y,{side:u.side,radius:burstRadius,color:'#cfb2ff',duration:.65});
    },
  },
};
