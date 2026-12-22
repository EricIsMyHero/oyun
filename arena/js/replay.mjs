import {ArenaEngine} from './engine.mjs';
import {RULES} from './rules.mjs';

const tick=time=>Math.round(time/RULES.fixedStep);
const teams=['Azure','Crimson'];

// Keep the original catalog (including its star level) and random-map request.
// Forcing the resolved map at playback would skip the initial random draw.
export function recordMatch(options){
  const engine=new ArenaEngine(options);
  const rows=new Map(),actions=[],moments=[],mana=[];
  const milestones=[0,0];
  function row(side,name){
    const key=side+'|'+name;
    if(!rows.has(key))rows.set(key,{side,name,plays:0,damage:0,castle:0,kills:0,healing:0});
    return rows.get(key);
  }
  function actor(u){
    if(!u?.def||u.isCastle||u.isBuilding||u.isSpell)return null;
    return row(u.side,u.def.name);
  }
  function moment(text){moments.push({time:engine.time,text});}
  engine.recorder={
    action(side,kind,def,point,slot=null){
      actions.push({tick:tick(engine.time),side,kind,name:def.name,slot,x:point.x,y:point.y});
      if(kind==='deploy')row(side,def.name).plays++;
    },
    damage(source,target,result){
      const r=actor(source);
      if(r&&source.side!==target.side){
        r.damage+=result.total;
        if(target.isCastle)r.castle+=result.total;
      }
      if(target.isCastle){
        const stage=target.hp<=0?3:target.hp<=RULES.castleHealth/2?2:1;
        if(stage>milestones[target.side]){
          milestones[target.side]=stage;
          moment(teams[target.side]+' citadel '+['','first hit','below half health','destroyed'][stage]);
        }
      }
    },
    kill(killer,target){
      const r=actor(killer);
      if(r&&!target.isBuilding&&killer.side!==target.side)r.kills++;
    },
    heal(source,value){const r=actor(source);if(r)r.healing+=value;},
    event(type,text){if(['capture','overtime','result'].includes(type))moment(text);},
    sample(){
      if(tick(engine.time)%tick(1)===0||engine.state.phase==='ended')
        mana.push({time:engine.time,values:engine.teams.map(t=>t.mana)});
    },
    finish(){
      const stats=Array.from(rows.values(),r=>({...r,score:r.damage+r.castle+r.healing+25*r.kills}))
        .sort((a,b)=>b.score-a.score);
      return {options,actions,moments,mana,stats,mvp:stats.find(r=>r.score>0),
        duration:engine.time,winner:engine.state.winner,hp:engine.castles.map(t=>t.hp),
        totals:engine.teams.map(t=>({spent:t.spentMana,plays:t.deployed}))};
    },
  };
  engine.recorder.sample();
  return engine;
}

export class Playback {
  constructor(record){
    this.record=record;
    this.inputs=record.actions.filter(a=>a.side===0);
    this.end=tick(record.duration);
    this.speed=1;
    this.reset();
  }
  reset(){
    this.engine=new ArenaEngine(this.record.options);
    this.cursor=0;
    this.elapsed=0;
    this.position=0;
    this.target=0;
    this.commands();
  }
  commands(){
    while(this.inputs[this.cursor]?.tick===this.position){
      const a=this.inputs[this.cursor++];
      const point={x:a.x,y:a.y};
      const result=a.kind==='cast'?this.engine.cast(0,point):this.engine.deploy(0,a.slot,point);
      if(!result.ok)throw Error('Replay command could not be reproduced.');
    }
  }
  seek(seconds){
    const target=Math.min(this.end,Math.max(0,tick(seconds)));
    if(target<this.position)this.reset();
    this.target=target;
    this.elapsed=target*RULES.fixedStep;
  }
  get finished(){return this.position===this.end;}
  get seeking(){return this.position<this.target;}
  advance(dt,budget=Infinity){
    if(this.finished||this.engine.state.paused&&!this.seeking)return;
    const paused=this.engine.state.paused;
    if(paused)this.engine.setPaused(false);
    if(!this.seeking){
      this.elapsed+=dt*this.speed;
      this.target=Math.min(this.end,Math.floor(this.elapsed/RULES.fixedStep+1e-7));
    }
    // Bound work per animation frame during a long seek.
    const deadline=performance.now()+budget;
    while(this.seeking){
      this.engine.step(RULES.fixedStep);
      this.position++;
      this.commands();
      if(this.engine.state.phase==='ended'&&!this.finished)throw Error('Replay ended early.');
      if(performance.now()>=deadline)break;
    }
    if(paused)this.engine.setPaused(true);
    if(this.finished&&(this.engine.state.winner!==this.record.winner||
      this.engine.castles.some((c,i)=>c.hp!==this.record.hp[i])))throw Error('Replay result differs from recorded match.');
  }
}
