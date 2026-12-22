// Ambient art lives below the gameplay layer. All motion is sampled from the
// match clock so a seek or paused frame needs no particle history.
import { SCENES, registrationMesh, scenePoint } from './scene-art.mjs';
import { waterContains } from './environment.mjs';
import { projectPoint } from './projection.mjs';

const {sin,cos,PI}=Math;
const motion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
const landmarks=new WeakMap();

// Art direction uses a 480-high tracing of each illustration. Apply the same
// piecewise affine correction as the terrain atlas, once per fixed landmark.
export function landscapePoint(scene,x,y){
  if(!landmarks.has(scene))landmarks.set(scene,new Map());
  const cache=landmarks.get(scene),key=x+','+y;
  if(cache.has(key))return cache.get(key);
  const k=scene.height/480;
  for(const [a,b,c] of registrationMesh(scene)){
    const dx=x*k-a.sx,dy=y*k-a.sy,bx=b.sx-a.sx,by=b.sy-a.sy,cx=c.sx-a.sx,cy=c.sy-a.sy;
    const det=bx*cy-by*cx,u=(dx*cy-dy*cx)/det,v=(dy*bx-dx*by)/det;
    if(u>=-1e-6&&v>=-1e-6&&u+v<=1.000001){
      const point=[(a.tx*(1-u-v)+b.tx*u+c.tx*v)/k,(a.ty*(1-u-v)+b.ty*u+c.ty*v)/k];
      cache.set(key,point);
      return point;
    }
  }
  return [x,y];
}

function oval(c,x,y,w,h,color,angle=0){
  c.fillStyle=color;c.beginPath();c.ellipse(x,y,w,h,angle,0,2*PI);c.fill();
}
function light(c,x,y,w,h,color){
  c.save();c.translate(x,y);c.scale(w,h);
  const g=c.createRadialGradient(0,0,0,0,0,1);
  g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');
  c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();
}
function line(c,x,y,X,Y,width,color){
  c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.stroke();
}
function ring(c,x,y,r,phase,color){
  c.save();c.globalAlpha*=sin(phase*PI);c.strokeStyle=color;c.lineWidth=.7;
  c.beginPath();c.ellipse(x,y,r*(.15+phase),r*(.06+.32*phase),0,0,2*PI);c.stroke();c.restore();
}

function falls({c,t,at,count},x,y,w,h){
  const [X,Y]=at(x,y),[left,top]=at(x-w/2,y-h),[right]=at(x+w/2,y-h);
  light(c,X,Y,w*1.35,11,'#89fffcb0');
  for(let i=0;i<count;i++){
    const p=(t*(1.1+.22*sin(i))+i*.618)%1,lane=.44*sin(i*23);
    const stream=q=>[left+(right-left)*(.5+lane)+(X-(left+right)/2+lane*w*.25)*q,top+(Y-top)*q*q];
    line(c,...stream(p*.82),...stream(p),.5+i%3*.35,'#ceffff88');
    const u=(p+.35)%1;
    oval(c,X+lane*w*(1+u),Y-22*u*(1-u),.95,.65,'#e7ffffcc');
  }
  for(let i=0;i<3;i++)ring(c,X,Y,w*.68,(t*.88+i/3)%1,'#deffffa8');
}

function forest(f){
  const {c,t,at,count}=f;
  falls(f,174,110,16,51);
  falls(f,345,215,10,19);
  for(const [x,y,h] of [[76,91,33],[259,92,58],[451,99,38],[183,285,42],[370,191,43],[533,233,49],[65,316,57],[423,406,49],[633,302,55],[294,432,38]]){
    const [X,Y]=at(x,y);
    c.save();c.translate(X,Y);
    const lean=sin(t*1.45+x*.021)*.046+sin(t*3+y)*.012;
    c.transform(1,0,lean,1,0,0);
    // Overlapping sprays of needles, shaded beneath the next whorl.
    for(let j=5;j>=0;j--){
      const z=-h+j*h*.125,w=h*(.065+j*.033),drop=h*.21;
      for(const side of [-1,1,0]){
        const reach=side||.15*sin(x+j);
        const tip=w*reach*(1+.13*sin(x+j*7+side)),end=z+drop*(side?1:1.26);
        const span=w*(side?.46:.58);
        c.fillStyle=side<0?'#102f28':side>0?'#3d5925':'#254720';
        c.beginPath();c.moveTo(0,z);
        c.quadraticCurveTo(tip*.56-span,end-drop*.18,tip-span,end-1);
        c.lineTo(tip-span*.54,end-2);c.lineTo(tip,end+1);
        c.lineTo(tip+span*.42,end-2);c.lineTo(tip+span,end-1);
        c.quadraticCurveTo(tip*.54+span,end-drop*.28,0,z);c.fill();
        c.fillStyle=side<0?'#1f462c':side>0?'#688536':'#426525';
        c.beginPath();c.moveTo(0,z);c.lineTo(tip+span*.78,end-2);
        c.lineTo(tip+span*.13,end-4);c.lineTo(tip,end-2);c.fill();
      }
    }
    c.restore();
  }
  for(const [x,y] of [[274,206],[443,280],[603,315]]){
    const [X,Y]=at(x,y);
    for(let j=0;j<3;j++){
      const b=X+j*15+5*sin(t*.38+j+x),w=[19,4,8][j];
      const g=c.createLinearGradient(b+103,Y-230,b,Y);
      g.addColorStop(0,'#fff3a400');g.addColorStop(.58,'#fff4a524');g.addColorStop(1,'#fff59900');
      c.fillStyle=g;c.beginPath();c.moveTo(b+104,Y-230);c.lineTo(b+104+w*.27,Y-230);
      c.lineTo(b+w,Y);c.lineTo(b-w,Y);c.fill();
    }
    light(c,X,Y-22,43,16,'#faff8835');
  }
  for(let i=0;i<count*2;i++){
    const p=(i*.618+t*(.09+.024*sin(i)))%1,a=i+t*2;
    const x=42+i*137%600+29*p+10*sin(a),y=30+i*83%318+p*105+3*cos(a);
    c.globalAlpha=sin(p*PI);
    oval(c,x-3,y+11*(1-p),2,.55,'#11291c79');
    oval(c,x,y,2.45,.28+Math.abs(cos(a*1.4)),i%2?'#c3d958':'#efb83f',sin(a)*1.15);
  }
  c.globalAlpha=1;
}

function cascade(f){
  const {c,t,at,count,surge}=f;
  falls(f,295,143,15,58);
  falls(f,14,396,19,70);
  for(const [x,y] of [[293,152],[241,177],[188,202],[143,229],[126,268],[81,296],[26,311]]){
    const [X,Y]=at(x,y);
    light(c,X,Y,32,12,surge?'#77ffffad':'#43ffe879');
    c.save();c.translate(X,Y);c.rotate(-.39);
    for(let i=0;i<count;i++){
      const u=(i*.618+t*(surge?.85:.43))%1,v=i*7%17-8;
      const a=21-42*u,b=v+sin(u*10+i)*1.3;
      c.globalAlpha=sin(u*PI)*.68;
      c.strokeStyle=i%2?'#adfff5':'#ecffff';c.lineWidth=i%3?.55:1.1;
      c.beginPath();c.moveTo(a,b);c.quadraticCurveTo(a-3,b+2*cos(t+i),a-6,b-.5);c.stroke();
    }
    c.restore();
  }
}

// Gravity in screen space. Hot fragments cool from white to copper in flight.
function sparks(c,x,y,t,n,spread){
  for(let i=0;i<n;i++){
    const u=(t+i*.618)%1,dx=sin(i*47)*spread,dy=spread*(.45+.9*Math.abs(cos(i*27)));
    const trajectory=q=>[x+dx*q,y+1.7*spread*q*q-dy*q];
    c.globalAlpha=1-u*u;
    line(c,...trajectory(Math.max(0,u-.055)),...trajectory(u),i%3?.8:1.3,u<.24?'#fff8c0':u<.56?'#ffb342':'#ff5a16');
  }
  c.globalAlpha=1;
}

function rift({c,t,at,count,active}){
  const [X,Y]=at(37,30);
  for(let i=0;i<6;i++){
    const p=(t*.36+i/6)%1;
    light(c,X+13*p+sin(i)*8,Y-40*p,12+23*p,8+14*p,'#382731b0');
  }
  light(c,X,Y,46,25,'#ff5216ba');
  oval(c,X,Y,13,4,'#671f17');oval(c,X,Y+1,11,2.7,'#ffb02a');
  oval(c,X,Y+1,8+2*sin(t*4),1.4,'#fff799');
  sparks(c,X,Y,t*1.25,count*2,26);
  for(const path of [
    [[45,35],[59,50],[65,85],[61,103],[33,135],[62,158],[68,180],[60,190],[115,222]],
    [[315,177],[283,191],[271,220],[245,224],[203,235]],
    [[115,266],[91,281],[57,292],[49,310]],
    [[204,267],[236,285],[271,302],[274,325]]
  ]){
    let offset=0;
    for(let j=1;j<path.length;j++){
      const [x,y]=at(...path[j-1]),[a,b]=at(...path[j]),d=Math.hypot(a-x,b-y);
      line(c,x,y,a,b,6,'#ff48054a');
      for(let i=(t*18-offset%10+10)%10;i<d;i+=10){
        const u=i/d,v=Math.min(1,(i+5)/d),h=sin(t*3+j+i)*1.5;
        line(c,x+(a-x)*u,y+(b-y)*u+h,x+(a-x)*v,y+(b-y)*v,.95,'#ffdf73cd');
      }
      offset+=d;
    }
  }
  for(const [x,y] of [[58,184],[270,221],[58,290],[267,300]]){
    const [a,b]=at(x,y);
    light(c,a,b,28,19,active?'#ff7815d9':'#ff4b0a89');
    sparks(c,a,b,t*.8+x,active?count:count/2,14);
    for(let i=0;i<count/2;i++){
      const p=(t*.2+i*.618)%1;
      c.globalAlpha=sin(PI*p);
      oval(c,a+14*sin(i*71+p*3),b-p*79,1,.6,'#ffbd51',-1);
    }
    c.globalAlpha=1;
  }
}

function marsh({c,t,at,count}){
  for(const [x,y] of [[90,118],[253,153],[51,222],[212,282],[65,345],[239,454]]){
    const [X,Y]=at(x,y);
    for(let j=0;j<4;j++){
      const drift=sin(t*.26+x+j*.42)*18;
      light(c,X+drift+j*19-32,Y+sin(j*4+t*.4)*6,47,6+j*2,'#abebdb27');
    }
    ring(c,X,Y+10,12,(t*.32+x*.17)%1,'#87cdbb87');
    for(let i=0;i<count/2;i++){
      const phase=i*34+x,a=phase+t*.71;
      const u=X+34*sin(a)+4*cos(t*2+i),v=Y+12*cos(a*2)+3*sin(t*1.9+i);
      c.globalAlpha=.12+.88*Math.pow(.5+.5*sin(t*2+phase),3);
      light(c,u,v,7,7,'#c5ff43da');oval(c,u,v,1,.88,'#fdffa4');
      oval(c,u+sin(a*9),Y+20-(v-Y)*.24,2.2,.5,'#bcff6590');
    }
    c.globalAlpha=1;
  }
}

function prison({c,t,at,count}){
  for(const x of [82,238])for(const y of [148,308]){
    const [X,Y]=at(x,y);
    c.save();c.translate(X,Y);
    const steel=c.createLinearGradient(0,-4,0,4);
    for(const [p,color] of [[0,'#af9981'],[.18,'#5e5a58'],[.52,'#373843'],[.8,'#23212a'],[1,'#0c0d19']])steel.addColorStop(p,color);
    c.fillStyle=steel;c.fillRect(-25,-4,50,8);
    for(let i=-22;i<=22;i+=11){
      oval(c,i,0,1.6,1.6,'#17121e');oval(c,i-.3,-.4,.95,.95,'#b99a73');
      line(c,i+2,1,i+6,-2,.42,'#9b82788a');
    }
    for(const side of [-1,1])for(let i=0;i<7;i++){
      const dx=side*21+sin(t*1.8+y)*i*.21,dy=5+3*i;
      c.beginPath();c.ellipse(dx,dy,i%2?.6:1.7,2.4,0,0,PI*2);
      c.strokeStyle='#0e101a';c.lineWidth=1.9;c.stroke();c.strokeStyle='#90796a';c.lineWidth=.8;c.stroke();
    }
    const p=(t*.34+x*.71+y*.13)%1;
    if(p<.36){
      light(c,10,3,19,17,'#ff8d32aa');
      sparks(c,10,3,p/.36,count,17);
    }
    for(let i=0;i<5;i++){
      const q=(p+i*.17)%1;
      c.globalAlpha=sin(PI*q);c.save();c.translate(-16+i*6+q*4,5+40*q*q);c.rotate(i+q*5);
      c.fillStyle='#201e28';c.fillRect(-2,-1,4,3);
      line(c,-2,-1,1,-1,.9,'#b6916c');c.restore();
    }
    c.restore();
  }
}

const painters={verdant:forest,waterfall:cascade,lava:rift,swamp:marsh,prison};
export function paintLandscape(c,map,view,time,state,visible,reduced=motion?.matches){
  const scene=SCENES[map.id],origin=scenePoint(map,view,scene,0,0);
  const end=scenePoint(map,view,scene,scene.width,scene.height);
  const w=480*scene.width/scene.height,t=reduced?0:time;
  c.save();
  c.translate(origin.x,origin.y);c.scale((end.x-origin.x)/w,(end.y-origin.y)/480);
  c.beginPath();c.rect(0,0,w,480);c.clip();c.lineCap='round';
  painters[map.id]({c,t,at:(x,y)=>landscapePoint(scene,x,y),count:view.width<600?8:14,
    active:state?.arena?.lavaActive,surge:state?.arena?.surge});
  c.restore();
  if(map.id!=='waterfall'||reduced)return;
  c.save();
  let budget=24;
  for(const unit of state?.units||[]){
    if(!unit.alive||unit.hp<=0||unit.isBuilding||unit.def?.combat?.movementType!=='ground'||
       !waterContains(map,unit)||!visible(unit)||
       unit.statuses?.some(s=>s.kind==='airborne'&&(s.until??Infinity)>time))continue;
    const {x,y}=projectPoint(view,unit);
    ring(c,x,y,view.scale*(unit.moving?.72:.47),(t*1.6+unit.x*.17)%1,'#ceffffba');
    if(!--budget)break;
  }
  c.restore();
}
