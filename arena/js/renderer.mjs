import { MAP, bindMap, courtyardFor, distance, projectSegment } from './map.mjs';
import { RULES, clamp, num } from './rules.mjs';
import { visibilitySources, isPointVisible, isEntityVisible } from './vision.mjs';
import { groundAffected, isArenaNight, waterContains } from './environment.mjs';
import { paintLandscape } from './landscape.mjs';
import { paintBiome, paintEnvironment } from './biomes.mjs';
import { projectPoint, projectDirection, unprojectPoint, transformWorld, atlasView } from './projection.mjs';
import { SCENES, STRUCTURES, LAVA_SURFACE, paintScene, paintStructure, paintPreviewBackdrop } from './scene-art.mjs';
import { ArenaCamera, CAMERA } from './camera.mjs';
import { groundedFlyer, statValue } from './statuses.mjs';
import { paintTree, paintRock, paintFern } from './art.mjs';
import { ICON_PATHS, statusBadges, statusVisual, fieldVisual, effectColor, nativeCharge } from './visuals.mjs';

const TEAM = ['#69d6ff', '#ff8068'];
const TEAL = '#89f4ed';
const terrainPoint=({x,y})=>({x:x*MAP.width/32,y:y*MAP.height/22});
const RIVER = [{x:11,y:-1},{x:11.8,y:3},{x:10.8,y:5.5},{x:13,y:8},{x:17,y:9},{x:17.5,y:12},{x:19,y:15},{x:20.6,y:19},{x:21.5,y:23}].map(terrainPoint);
const SHORE = [{x:-.2,y:7},{x:.7,y:2.7},{x:6,y:-.1},{x:14,y:-.65},{x:25,y:-.1},{x:30.8,y:1.5},{x:32.5,y:7},{x:32.2,y:16.7},{x:27.3,y:21.4},{x:20,y:22.2},{x:8,y:22.5},{x:.8,y:19.3},{x:-.6,y:13}].map(terrainPoint);

function seeded(seed=719) {
  return () => { seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296; };
}
function polygon(ctx, points, fill, stroke, width=1) {
  if (!points.length) return;
  ctx.beginPath(); ctx.moveTo(points[0].x,points[0].y);
  for (const p of points.slice(1)) ctx.lineTo(p.x,p.y);
  ctx.closePath();
  if(fill) { ctx.fillStyle=fill; ctx.fill(); }
  if(stroke) { ctx.lineWidth=width;ctx.strokeStyle=stroke;ctx.stroke(); }
}
function roundRect(ctx,x,y,w,h,r=4) {
  if (ctx.roundRect) { ctx.beginPath();ctx.roundRect(x,y,w,h,r); }
  else { ctx.beginPath();ctx.rect(x,y,w,h); }
}
function ellipse(ctx,x,y,rx,ry,fill,stroke=null,width=1) {
  ctx.beginPath();ctx.ellipse(x,y,Math.max(.01,rx),Math.max(.01,ry),0,0,Math.PI*2);
  if(fill) {ctx.fillStyle=fill;ctx.fill();}
  if(stroke) {ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();}
}
const glyphs=new Map();
function glyph(ctx,icon,x,y,size,color){
  const key=ICON_PATHS[icon]?icon:'curse';
  if(!glyphs.has(key))glyphs.set(key,new Path2D(ICON_PATHS[key]));
  ctx.save();ctx.translate(x-size/2,y-size/2);ctx.scale(size/20,size/20);
  ctx.strokeStyle=color;ctx.lineWidth=1.7;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke(glyphs.get(key));ctx.restore();
}
function pathLength(points) {
  let length=0;
  for(let i=1;i<points.length;i++)length+=distance(points[i-1],points[i]);
  return length;
}
function pathPoint(points, position) {
  let along=position;
  for(let i=1;i<points.length;i++) {
    const a=points[i-1],b=points[i],length=distance(a,b);
    if(along<=length) {
      const t=length?along/length:0;
      return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,dx:(b.x-a.x)/(length||1),dy:(b.y-a.y)/(length||1)};
    }
    along-=length;
  }
  return {...points.at(-1),dx:0,dy:1};
}
function riverDistance(p,river=RIVER) {
  return Math.min(...river.slice(1).map((b,i)=>projectSegment(p,river[i],b).distance));
}
function nearCourtyard(p,margin=0,map=MAP) {
  return map.bases.some((_,side)=>{
    const b=courtyardFor(side,map);
    return p.x>=b.minX-margin&&p.x<=b.maxX+margin&&p.y>=b.minY-margin&&p.y<=b.maxY+margin;
  });
}
function segmentCrossing(a,b,c,d) {
  const rx=b.x-a.x,ry=b.y-a.y,sx=d.x-c.x,sy=d.y-c.y;
  const denominator=rx*sy-ry*sx;
  if(Math.abs(denominator)<1e-8)return null;
  const t=((c.x-a.x)*sy-(c.y-a.y)*sx)/denominator;
  const u=((c.x-a.x)*ry-(c.y-a.y)*rx)/denominator;
  return t>=0&&t<=1&&u>=0&&u<=1?{x:a.x+t*rx,y:a.y+t*ry,angle:Math.atan2(ry,rx)}:null;
}

function paintFog(canvas,view,sources) {
  const {width,height,dpr,scale,ox,oy}=view;
  const w=Math.round(width*dpr),h=Math.round(height*dpr);
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  const ctx=canvas.getContext('2d');
  ctx.setTransform(1,0,0,1,0,0);ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;
  ctx.fillStyle='#020507';ctx.fillRect(0,0,w,h);
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.globalCompositeOperation='destination-out';
  transformWorld(ctx,view);
  for(const source of sources) {
    const clearEdge=Math.max(0,1-.65/source.radius);
    const gradient=ctx.createRadialGradient(source.x,source.y,0,source.x,source.y,source.radius);
    gradient.addColorStop(0,'#000');gradient.addColorStop(clearEdge,'#000');gradient.addColorStop(1,'#0000');
    ctx.beginPath();ctx.arc(source.x,source.y,source.radius,0,Math.PI*2);ctx.fillStyle=gradient;ctx.fill();
  }
}

/** Original illustrated isometric arena. All simulation geometry remains in tiles. */
export class ArenaRenderer {
  constructor(canvas) {
    this.canvas=canvas;
    this.ctx=canvas.getContext('2d',{alpha:false});
    this.background=document.createElement('canvas');
    this.fog=document.createElement('canvas');
    this.minimapFog=document.createElement('canvas');
    this.camera=new ArenaCamera();
    this.setMap(MAP);
    this.backgroundKey=null;
    this.fogKey=null;
    this.images=new Map();
    this.portraits=new Map();
    this.shotTimes=new Map();
    this.deploymentPreview=null;
    this.view={scale:1,ox:0,oy:0,width:1,height:1,dpr:1};
    this.lastState=null;
    this.lastUI={};
    this.destroyed=false;
    this.resize=this.resize.bind(this);
    this.resize();
    for(const scene of Object.values(SCENES))this.image(scene.url);
    this.image(LAVA_SURFACE);
    if(typeof ResizeObserver!=='undefined') {
      this.observer=new ResizeObserver(this.resize);
      this.observer.observe(canvas);
    }
    globalThis.addEventListener?.('resize',this.resize);
  }

  setMap(map) {
    this.map=map;Object.assign(this,bindMap(map));
    this.terrainPoint=({x,y})=>({x:x*map.width/32,y:y*map.height/22});
    this.river=map.river||RIVER.map(p=>({x:p.x*map.width/MAP.width,y:p.y*map.height/MAP.height}));
    this.shore=SHORE.map(p=>({x:p.x*map.width/MAP.width,y:p.y*map.height/MAP.height}));
    this.riverDistance=p=>riverDistance(p,this.river);
    this.nearCourtyard=(p,margin)=>nearCourtyard(p,margin,map);
    this.camera.setMap(map);this.backgroundKey=null;this.fogKey=null;this.minimapFogKey=null;
    if(this.view)this.syncCamera();
  }

  resize() {
    if(this.destroyed)return;
    const rect=this.canvas.getBoundingClientRect();
    const width=Math.max(1,Math.round(rect.width||this.canvas.clientWidth||960));
    const height=Math.max(1,Math.round(rect.height||this.canvas.clientHeight||600));
    const dpr=Math.min(2,globalThis.devicePixelRatio||1);
    if(this.view.width===width&&this.view.height===height&&this.view.dpr===dpr)return;
    this.camera.resize(width,height);
    this.view={...this.camera.view,dpr};
    this.canvas.width=Math.round(width*dpr);this.canvas.height=Math.round(height*dpr);
    this.fog.width=this.canvas.width;this.fog.height=this.canvas.height;this.fogKey=null;
    this.deploymentPreview=null;
    this.backgroundKey=null;
    this.ensureBackground();
  }

  syncCamera() {
    this.view={...this.camera.view,dpr:this.view.dpr};
    this.fogKey=null;
  }
  setBattleView(active) {
    this.camera.setActive(active);this.syncCamera();
    this.backgroundKey=null;
  }
  focusAt(point) {this.camera.focus(point);this.syncCamera();}
  home() {this.camera.home();this.syncCamera();}
  panBy(dx,dy) {this.camera.panBy(dx,dy);this.syncCamera();}
  zoomBy(factor,anchor) {this.camera.zoomBy(factor,anchor);this.syncCamera();}
  zoomStep(direction,anchor) {this.camera.zoomStep(direction,anchor);this.syncCamera();}

  ensureBackground() {
    // Paint the island once at the maximum camera scale, then move the cached
    // artwork beneath the viewport. Panning never regenerates the forest.
    const scale=this.camera.active?this.camera.baseScale*CAMERA.maxZoom:this.view.scale;
    const dpr=this.camera.active?1:this.view.dpr;
    const painted=!!this.image(SCENES[this.map.id].url);this.image(STRUCTURES);
    const key=`${this.map.id}:${scale}:${dpr}:${painted}`;
    if(this.backgroundKey===key)return;
    this.backgroundView=atlasView(this.map,scale,dpr);
    const {width,height}=this.backgroundView;
    this.background.width=Math.ceil(width*dpr);this.background.height=Math.ceil(height*dpr);
    const viewport=this.view;
    try {this.view=this.backgroundView;this.makeBackground();}
    finally {this.view=viewport;}
    this.backgroundKey=key;
  }

  drawTerrain(ctx,view) {
    // A stationary camera repeatedly samples the same large atlas. Cache only
    // the static pixels, never fog, combat overlays or animated landmarks.
    const mini=view!==this.view;
    const slot=mini?'miniTerrain':'mainTerrain';
    const {width,height,dpr,scale,ox,oy}=view;
    const w=Math.round(width*dpr),h=Math.round(height*dpr);
    if(!this.camera.active||this.view.width<600||w*h>2500000||!w||!h){
      this[slot]=null;
      return this.paintTerrain(ctx,view);
    }
    const key=[this.backgroundKey,w,h,scale,ox,oy,dpr].join(':');
    const cache=this[slot]??={canvas:document.createElement('canvas')};
    // Do not resample into an extra surface on each pan or zoom step.
    if(cache.requested!==key){
      cache.requested=key;
      return this.paintTerrain(ctx,view);
    }
    if(cache.key!==key){
      if(cache.canvas.width!==w||cache.canvas.height!==h){
        cache.canvas.width=w;cache.canvas.height=h;
      }
      const layer=cache.canvas.getContext('2d');
      layer.setTransform(dpr,0,0,dpr,0,0);
      this.paintTerrain(layer,view);
      cache.key=key;
    }
    ctx.save();ctx.setTransform(1,0,0,1,0,0);
    ctx.drawImage(cache.canvas,0,0);ctx.restore();
  }

  paintTerrain(ctx,view) {
    const atlas=this.backgroundView,ratio=view.scale/atlas.scale;
    ctx.fillStyle='#0a171b';ctx.fillRect(0,0,view.width,view.height);
    paintPreviewBackdrop(this,ctx,view);
    const x=view.ox-atlas.ox*ratio,y=view.oy-atlas.oy*ratio;
    const left=Math.max(0,x),top=Math.max(0,y),right=Math.min(view.width,x+atlas.width*ratio),bottom=Math.min(view.height,y+atlas.height*ratio);
    if(right>left&&bottom>top)ctx.drawImage(this.background,(left-x)/ratio*atlas.dpr,(top-y)/ratio*atlas.dpr,(right-left)/ratio*atlas.dpr,(bottom-top)/ratio*atlas.dpr,left,top,right-left,bottom-top);
  }

  /** Canvas-local CSS pixels. Use canvas rect offsets for page coordinates. */
  screenAt(x,y,z=0) {
    if(typeof x==='object') { z=y||0;y=x.y;x=x.x; }
    return projectPoint(this.view,{x,y},z);
  }

  worldAt(clientX,clientY) {
    const rect=this.canvas.getBoundingClientRect();
    return unprojectPoint(this.view,clientX-rect.left,clientY-rect.top);
  }

  destroy() {
    this.destroyed=true;
    this.observer?.disconnect();
    globalThis.removeEventListener?.('resize',this.resize);
    for(const img of this.images.values()){img.onload=null;img.onerror=null;}
    this.images.clear();this.shotTimes.clear();
    for(const portrait of this.portraits.values()){portrait.width=1;portrait.height=1;}
    this.portraits.clear();
    this.mainTerrain=this.miniTerrain=null;
    this.fog.width=1;this.fog.height=1;this.fogKey=null;
    if(this.backdrop){this.backdrop.width=1;this.backdrop.height=1;}
    this.background.width=1;this.background.height=1;this.minimapFog.width=1;this.minimapFog.height=1;
  }

  world(ctx,callback) {
    ctx.save();transformWorld(ctx,this.view);callback(ctx);ctx.restore();
  }

  worldLine(ctx,points,width,color,dash=null) {
    this.world(ctx,c=>{
      c.beginPath();c.moveTo(points[0].x,points[0].y);
      for(const p of points.slice(1))c.lineTo(p.x,p.y);
      c.lineCap='round';c.lineJoin='round';c.lineWidth=width;c.strokeStyle=color;
      if(dash)c.setLineDash(dash);
      c.stroke();
    });
  }

  image(url) {
    if(!url)return null;
    if(!this.images.has(url)) {
      const image=new Image();image.decoding='async';
      image.onload=()=>{image.loaded=true;};image.onerror=()=>{image.failed=true;};
      image.src=url;this.images.set(url,image);
    }
    const image=this.images.get(url);
    return image.loaded&&image.naturalWidth?image:null;
  }
  portrait(url) {
    if(this.portraits.has(url))return this.portraits.get(url);
    const image=this.image(url);if(!image)return null;
    const canvas=document.createElement('canvas');canvas.width=canvas.height=96;
    const crop=Math.min(image.naturalWidth,image.naturalHeight*.7);
    const context=canvas.getContext('2d');context.imageSmoothingQuality='high';
    context.drawImage(image,(image.naturalWidth-crop)/2,Math.max(0,image.naturalHeight*.11),crop,crop,0,0,96,96);
    this.portraits.set(url,canvas);return canvas;
  }

  makeBackground() {
    if(paintScene(this))return;
    if(this.map.theme!=='forest'){paintBiome(this);return;}
    const ctx=this.background.getContext('2d');
    const {width:w,height:h,scale:s,dpr}=this.view;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    const night=ctx.createLinearGradient(0,0,w,h);
    night.addColorStop(0,'#101f28');night.addColorStop(.5,'#1a3433');night.addColorStop(1,'#0a171f');
    ctx.fillStyle=night;ctx.fillRect(0,0,w,h);
    // A deep, soft forest surrounds the raised arena rather than a bare canvas.
    const glow=ctx.createRadialGradient(w*.47,h*.47,s*5,w*.5,h*.5,s*29);
    glow.addColorStop(0,'#4c755650');glow.addColorStop(1,'#10242300');
    ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);
    const random=seeded();
    for(let i=0;i<100;i++) {
      const p={x:random()*w,y:random()*h};
      ellipse(ctx,p.x,p.y,s*(.2+random()*.8),s*(.1+random()*.25),'#4b675417');
    }
    const shore=this.shore.map(p=>this.screenAt(p));
    ctx.save();ctx.shadowColor='#020a10';ctx.shadowBlur=s*2;ctx.shadowOffsetY=s*1.3;
    polygon(ctx,shore.map(p=>({x:p.x,y:p.y+s*2.2})),'#0b161c');ctx.restore();
    // Chipped cliff faces, with separate lit and shaded rock slabs.
    for(let i=0;i<shore.length;i++) {
      const a=shore[i],b=shore[(i+1)%shore.length],drop=s*(1.4+random()*1.5);
      const stone=ctx.createLinearGradient(a.x,a.y,a.x,a.y+drop);
      stone.addColorStop(0,'#718279');stone.addColorStop(.16,'#526d65');stone.addColorStop(.7,i%2?'#304f51':'#3d5c5c');stone.addColorStop(1,'#203c47');
      const face=[a,b,{x:b.x-s*.13,y:b.y+drop},{x:a.x+s*.2,y:a.y+drop+s*.4}];
      polygon(ctx,face,stone,'#1e3a3e',s*.035);
      ctx.save();polygon(ctx,face);ctx.clip();
      const facets=Math.max(3,Math.ceil(distance(a,b)/(s*.85)));
      for(let j=0;j<facets;j++) {
        const t=j/facets,next=(j+1)/facets,p={x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t},q={x:a.x+(b.x-a.x)*next,y:a.y+(b.y-a.y)*next};
        polygon(ctx,[p,q,{x:q.x+s*.13,y:q.y+drop*.62},{x:p.x-s*.18,y:p.y+drop}],j%3?'#0e354329':'#d5d5a61f');
        ctx.beginPath();ctx.moveTo(p.x,p.y+s*.06);ctx.lineTo(p.x+s*.15,p.y+drop*.32);ctx.lineTo(p.x-s*.1,p.y+drop*.65);ctx.lineTo(p.x+s*.1,p.y+drop*.94);
        ctx.strokeStyle='#132f3b77';ctx.lineWidth=s*.025;ctx.stroke();
        const moss=ctx.createLinearGradient(p.x,p.y,p.x,p.y+drop*.35);moss.addColorStop(0,'#71924b99');moss.addColorStop(1,'#50764c00');
        polygon(ctx,[p,{x:p.x+s*.27,y:p.y},{x:p.x+s*.12,y:p.y+drop*(.14+random()*.17)}],moss);
      }
      ctx.restore();
    }
    const grass=ctx.createLinearGradient(w*.2,h*.2,w*.8,h*.85);
    grass.addColorStop(0,'#426742');grass.addColorStop(.46,'#648144');grass.addColorStop(1,'#294e36');
    polygon(ctx,shore,grass,'#233e31',s*.22);
    ctx.save();polygon(ctx,shore);ctx.clip();
    for(let i=0;i<280;i++){
      const p=this.screenAt(random()*this.map.width,random()*this.map.height),radius=s*(.45+random()*1.4);
      const patch=ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,radius);
      patch.addColorStop(0,i%3?'#b4b75c24':'#092e2c40');patch.addColorStop(1,'#243b2000');
      ellipse(ctx,p.x,p.y,radius,radius*.55,patch);
    }
    for(let i=0;i<1800;i++) {
      const p=this.screenAt(random()*(this.map.width+1),random()*(this.map.height+1));
      const r=s*(.02+random()*.1);
      ellipse(ctx,p.x,p.y,r,r*.5,i%3?'#c3ca7e19':'#142e2920');
    }
    // Moss shelves give the cliff edge a soft, hand-painted lip.
    for(let i=0;i<shore.length;i++) {
      const a=shore[i],b=shore[(i+1)%shore.length];
      ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);
      ctx.strokeStyle='#8a9a593f';ctx.lineWidth=s*.32;ctx.stroke();
    }
    ctx.save();ctx.beginPath();ctx.rect(-w,-h,w*3,h*3);
    for(let side=0;side<2;side++) {
      const b=this.courtyardFor(side);
      const points=[this.screenAt(b.minX,b.minY),this.screenAt(b.maxX,b.minY),this.screenAt(b.maxX,b.maxY),this.screenAt(b.minX,b.maxY)];
      ctx.moveTo(points[0].x,points[0].y);for(const p of points.slice(1))ctx.lineTo(p.x,p.y);ctx.closePath();
    }
    ctx.clip('evenodd');
    this.worldLine(ctx,this.river,2.05,'#193d38');
    this.worldLine(ctx,this.river,1.82,'#446851');
    this.worldLine(ctx,this.river,1.55,'#1e6872');
    this.worldLine(ctx,this.river,1.17,'#2d96a0');
    this.worldLine(ctx,this.river,.65,'#56b9b99a');
    this.worldLine(ctx,this.river.map(p=>({x:p.x+.32,y:p.y-.18})),.13,'#b1ead48c');
    ctx.restore();
    const waterLength=pathLength(this.river);
    for(let d=.3;d<waterLength;d+=.65) {
      const p=pathPoint(this.river,d);
      if(this.nearCourtyard(p,.35))continue;
      const a=this.screenAt(p.x-.25,p.y-.09),b=this.screenAt(p.x+.2,p.y+.13);
      ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.lineWidth=s*.035;ctx.strokeStyle='#d7f7e982';ctx.stroke();
    }
    // Castle courts are playable paving, with their exact asymmetric clearances.
    for(let side=0;side<2;side++)this.courtyard(ctx,side);
    // Three paved routes share one consistent logical road footprint.
    for(const route of this.map.routes) {
      this.worldLine(ctx,route,this.map.roadWidth+.5,'#203f2e');
      this.worldLine(ctx,route,this.map.roadWidth+.22,'#596346');
      this.worldLine(ctx,route,this.map.roadWidth,'#817b5c');
      this.worldLine(ctx,route,this.map.roadWidth-.2,'#a49c78');
      const length=pathLength(route);
      for(let row=0;row<4;row++)for(let d=.18+(row%2)*.28;d<length;d+=.57+random()*.09) {
        const p=pathPoint(route,d),offset=(row-1.5)*.46+(random()-.5)*.08;
        const at=(along,across)=>this.screenAt(p.x+p.dx*along-p.dy*(offset+across),p.y+p.dy*along+p.dx*(offset+across));
        const stone=[at(-.24,-.18),at(.23,-.17),at(.25,.13),at(.17,.19),at(-.22,.18),at(-.26,.08)];
        const material=ctx.createLinearGradient(stone[0].x,stone[0].y,stone[3].x,stone[3].y+s*.12);
        material.addColorStop(0,['#c1b992','#b5b49a','#b5ad87','#d0c29b'][Math.floor(random()*4)]);material.addColorStop(1,'#8a8e70');
        polygon(ctx,stone,material,'#5c6b543d',s*.023);
        ctx.beginPath();ctx.moveTo(stone[0].x,stone[0].y);ctx.lineTo(stone[1].x,stone[1].y);ctx.strokeStyle='#e5dbb14d';ctx.lineWidth=s*.018;ctx.stroke();
        if(random()<.13){const moss=at(-.25,.1);ellipse(ctx,moss.x,moss.y,s*.09,s*.035,'#5b794e8c');}
      }
    }
    // Find crossings from the current road geometry, including the central S.
    const crossings=[];
    for(const route of this.map.routes)for(let i=1;i<route.length;i++)for(let j=1;j<this.river.length;j++) {
      const p=segmentCrossing(route[i-1],route[i],this.river[j-1],this.river[j]);
      if(p&&!this.nearCourtyard(p,.4)&&!crossings.some(b=>distance(p,b)<1.7))crossings.push(p);
    }
    for(const p of crossings)this.bridge(ctx,p,p.angle);
    const trees=[];
    for(let x=.25;x<this.map.width;x+=.95)for(let y=.1;y<this.map.height+.2;y+=1.05) {
      const p={x:x+(random()-.5)*.8,y:y+(random()-.5)*.85};
      if(this.closestRoute(p).distance<2.05||this.riverDistance(p)<1.35||this.nearCourtyard(p,.85)||this.map.nodes.some(b=>distance(p,b)<2.1))continue;
      if(random()<.21)continue;
      const top=this.screenAt(p);
      trees.push({...p,screen:top,height:s*(1.7+random()*1.6),tone:random(),lean:(random()-.5)*s*.2});
    }
    trees.sort((a,b)=>a.screen.y-b.screen.y);
    for(const tree of trees)this.tree(ctx,tree.screen.x,tree.screen.y,tree.height,tree.tone,tree.lean);
    // Boulders, tufts and wildflowers soften the ends of the roads.
    for(let i=0;i<170;i++) {
      const p={x:random()*this.map.width,y:random()*this.map.height},rd=this.closestRoute(p).distance;
      if(rd<1.3||rd>2.1||this.nearCourtyard(p,.4)||this.riverDistance(p)<.9)continue;
      const q=this.screenAt(p),r=s*(.1+random()*.22);
      if(i%3===0)this.rock(ctx,q.x,q.y,r);
      else if(i%7===0){
        const h=r*1.3;ctx.fillStyle='#d5c8a1';ctx.fillRect(q.x-r*.08,q.y-h,r*.16,h);
        ellipse(ctx,q.x,q.y-h,r*.56,r*.25,'#bd714c');ellipse(ctx,q.x-r*.2,q.y-h-r*.05,r*.07,r*.04,'#f4cda5');
      }else {
        paintFern(ctx,q.x,q.y,r*1.5,random());
        for(let t=-1;t<=1;t++) {
          ctx.beginPath();ctx.moveTo(q.x,q.y);ctx.lineTo(q.x+t*r*.55,q.y-r*(.6+random()));
          ctx.strokeStyle=i%7===0?'#d3b970':'#90a762';ctx.lineWidth=Math.max(.7,s*.04);ctx.stroke();
        }
      }
    }
    for(let d=1;d<waterLength;d+=1.6){
      const p=pathPoint(this.river,d);
      for(const side of [-1,1]){
        const v={x:p.x-p.dy*side*.95,y:p.y+p.dx*side*.95};
        if(this.nearCourtyard(v,.6)||this.closestRoute(v).distance<1.6)continue;
        const q=this.screenAt(v);this.rock(ctx,q.x,q.y,s*(.17+random()*.13));paintFern(ctx,q.x+s*.1,q.y,s*.25,random());
      }
    }
    ctx.restore();
    // Weathered outer stones trace the route's arena boundary.
    for(const originalEdge of [[{x:2.1,y:4.2},{x:8.2,y:1.4},{x:24,y:1.35},{x:29.7,y:4.4}],[{x:2.1,y:17.7},{x:8.3,y:20.7},{x:24.2,y:20.7},{x:30,y:17.6}]]) {
      const edge=originalEdge.map(this.terrainPoint);
      const length=pathLength(edge);
      for(let d=0;d<length;d+=.75) {
        const p=pathPoint(edge,d);
        this.block(ctx,p.x-.26,p.y-.2,.52,.4,.35,'#899582','#596b62','#a8af91');
      }
    }
    // A restrained vignette holds the landscape together without hiding roads.
    const vignette=ctx.createRadialGradient(w*.5,h*.47,s*(this.map.width+this.map.height)*.24,w*.5,h*.5,s*(this.map.width+this.map.height)*.6);
    vignette.addColorStop(0,'#07131c00');vignette.addColorStop(1,'#06131c88');
    ctx.fillStyle=vignette;ctx.fillRect(0,0,w,h);
  }

  courtyard(ctx,side) {
    const b=this.courtyardFor(side),base=this.map.bases[side],random=seeded(730+side);
    this.world(ctx,c=>{
      c.fillStyle='#6b7d6b';c.fillRect(b.minX-.08,b.minY-.08,b.maxX-b.minX+.16,b.maxY-b.minY+.16);
      c.fillStyle='#aeb095';c.fillRect(b.minX,b.minY,b.maxX-b.minX,b.maxY-b.minY);
      c.save();c.beginPath();c.rect(b.minX+.08,b.minY+.08,b.maxX-b.minX-.16,b.maxY-b.minY-.16);c.clip();
      let row=0;
      for(let y=b.minY;y<b.maxY;y+=.38,row++)for(let x=b.minX-.5+(row%2)*.32;x<b.maxX;x+=.65) {
        c.fillStyle=['#b9baa0','#b2b59b','#c0bea3','#a3ad94'][Math.floor(random()*4)];
        c.fillRect(x+.025,y+.025,.6,.33);
      }
      c.restore();c.strokeStyle=side===0?'#6ba3ac99':'#ba8b7899';c.lineWidth=.06;
      c.strokeRect(b.minX+.12,b.minY+.12,b.maxX-b.minX-.24,b.maxY-b.minY-.24);
      // The inlaid approach is flat paving, not an obstacle in the deployment court.
      const direction=side===0?1:-1,front=base.x+direction*((this.map.castleRadius||1.05)+1.4);
      c.beginPath();c.moveTo(front+direction*.26,base.y);c.lineTo(front-direction*.2,base.y-.23);c.lineTo(front-direction*.2,base.y+.23);c.closePath();
      c.fillStyle=side===0?'#5f92945c':'#b17b655c';c.fill();
    });
  }

  bridge(ctx,p,angle=0) {
    const s=this.view.scale;
    const cosine=Math.cos(angle),sine=Math.sin(angle);
    const at=(x,y,z=0)=>this.screenAt(p.x+x*cosine-y*sine,p.y+x*sine+y*cosine,z);
    const block=(x,y,w,d,h,left,right,top)=>{
      const points=[at(x,y),at(x+w,y),at(x+w,y+d),at(x,y+d)];
      const raised=[at(x,y,h),at(x+w,y,h),at(x+w,y+d,h),at(x,y+d,h)];
      const faces=points.map((point,i)=>({i,y:(point.y+points[(i+1)%4].y)/2})).sort((a,b)=>a.y-b.y);
      for(const face of faces) {
        const i=face.i,j=(i+1)%4;
        polygon(ctx,[points[i],points[j],raised[j],raised[i]],i%2?left:right,'#3c5a51',s*.045);
      }
      polygon(ctx,raised,top,'#65796b',s*.035);
    };
    for(let k=-2;k<=2;k++)block(k*.4-.18,-.95,.36,1.9,.12,'#9ba897','#6c817b','#bdc2a5');
    for(const side of [-1,1]) {
      for(let k=-2;k<=2;k++)block(k*.4-.16,side*1.06-.12,.32,.24,.42,'#a5ac96','#74877a','#d3ceb0');
      const a=at(-.95,side*1.05,.45),b=at(.95,side*1.05,.45);
      ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.strokeStyle='#d0ceb2';ctx.lineWidth=s*.11;ctx.stroke();
    }
  }

  tree(ctx,x,y,height,tone,lean=0) {
    paintTree(ctx,x,y,height,tone,lean);
  }

  rock(ctx,x,y,size) {
    paintRock(ctx,x,y,size);
  }

  block(ctx,x,y,w,d,h,left='#89958b',right='#667c75',top='#b9bba4',z=0) {
    const a=this.screenAt(x,y,z),b=this.screenAt(x+w,y,z),c=this.screenAt(x+w,y+d,z),e=this.screenAt(x,y+d,z);
    const ah=this.screenAt(x,y,z+h),bh=this.screenAt(x+w,y,z+h),ch=this.screenAt(x+w,y+d,z+h),eh=this.screenAt(x,y+d,z+h);
    const s=this.view.scale,line=Math.max(.45,s*.026);
    const material=(upper,lower,color)=>{const g=ctx.createLinearGradient(upper.x,upper.y,lower.x,lower.y);g.addColorStop(0,color);g.addColorStop(1,'#435e55');return g;};
    polygon(ctx,[a,e,eh,ah],material(ah,a,left),'#29493e',line);
    polygon(ctx,[e,c,ch,eh],material(ch,c,right),'#29493e',line);
    const cap=ctx.createLinearGradient(ah.x,ah.y,ch.x,ch.y+s*.2);cap.addColorStop(0,'#d4d3b5');cap.addColorStop(1,top);
    polygon(ctx,[ah,bh,ch,eh],cap,'#3c594b',line);
    ctx.beginPath();ctx.moveTo(ah.x,ah.y);ctx.lineTo(eh.x,eh.y);ctx.lineTo(ch.x,ch.y);ctx.strokeStyle='#eef0cf63';ctx.lineWidth=Math.max(.55,s*.025);ctx.stroke();
    if(h>.55&&w>=.5&&d>=.5){
      for(let row=.32;row<h-.1;row+=.34){
        const p=this.screenAt(x,y,z+row),q=this.screenAt(x,y+d,z+row),r=this.screenAt(x+w,y+d,z+row);
        ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.lineTo(r.x,r.y);ctx.strokeStyle='#183d3545';ctx.lineWidth=Math.max(.45,s*.018);ctx.stroke();
        const offset=(Math.round(row/.34)%2)*.24;
        for(let joint=.25+offset;joint<d;joint+=.5){const j=this.screenAt(x,y+joint,z+row),k=this.screenAt(x,y+joint,z+Math.min(h,row+.34));ctx.beginPath();ctx.moveTo(j.x,j.y);ctx.lineTo(k.x,k.y);ctx.stroke();}
        for(let joint=.25+offset;joint<w;joint+=.5){const j=this.screenAt(x+joint,y+d,z+row),k=this.screenAt(x+joint,y+d,z+Math.min(h,row+.34));ctx.beginPath();ctx.moveTo(j.x,j.y);ctx.lineTo(k.x,k.y);ctx.stroke();}
      }
    }
  }

  roof(ctx,x,y,w,d,z,height,color) {
    const corners=[this.screenAt(x,y,z),this.screenAt(x+w,y,z),this.screenAt(x+w,y+d,z),this.screenAt(x,y+d,z)];
    const tip=this.screenAt(x+w/2,y+d/2,z+height);
    const s=this.view.scale;
    for(let i=0;i<4;i++){
      const a=corners[i],b=corners[(i+1)%4],fill=ctx.createLinearGradient(tip.x,tip.y,a.x,a.y);
      fill.addColorStop(0,color[i%3]);fill.addColorStop(.7,color[(i+1)%3]);fill.addColorStop(1,'#294854');
      polygon(ctx,[a,b,tip],fill,'#243e42',s*.025);
      for(let row=1;row<7;row++){
        const t=row/7,pa={x:tip.x+(a.x-tip.x)*t,y:tip.y+(a.y-tip.y)*t},pb={x:tip.x+(b.x-tip.x)*t,y:tip.y+(b.y-tip.y)*t};
        ctx.beginPath();ctx.moveTo(pa.x,pa.y);ctx.lineTo(pb.x,pb.y);ctx.lineWidth=Math.max(.45,s*.02);ctx.strokeStyle=row%2?'#d2f6ed35':'#102f4659';ctx.stroke();
      }
    }
  }

  crystal(ctx,x,y,height,color,time=0) {
    const width=height*.37;
    ctx.save();ctx.shadowColor=color;ctx.shadowBlur=height*.38;
    polygon(ctx,[{x,y:y-height},{x:x+width,y:y-height*.52},{x,y},{x:x-width,y:y-height*.52}],color,'#d0ffff',Math.max(.6,height*.035));
    ctx.shadowBlur=0;
    polygon(ctx,[{x,y:y-height},{x,y:y-height*.49},{x:x-width,y:y-height*.52}],'#efffffad');
    polygon(ctx,[{x,y:y-height*.49},{x:x+width,y:y-height*.52},{x,y}],'#13485781');
    ctx.beginPath();ctx.moveTo(x,y-height);ctx.lineTo(x,y);ctx.strokeStyle='#d7ffff99';ctx.lineWidth=height*.025;ctx.stroke();
    const twinkle=(Math.sin(time*2.1)+1)*.5;
    ellipse(ctx,x-width*.27,y-height*.65,height*.06,height*.04,`rgba(240,255,250,${.45+twinkle*.4})`);
    ctx.restore();
  }

  castle(ctx,castle,side,time) {
    if(paintStructure(this,ctx,'castle',castle,side,time))return;
    const base=this.map.bases[side],s=this.view.scale,p=this.screenAt(base);
    const blue=side===0,color=TEAM[side];
    const artScale=(this.map.castleRadius||1.05)/1.65;
    ctx.save();ctx.translate(p.x,p.y);ctx.scale(artScale,artScale);ctx.translate(-p.x,-p.y);
    ellipse(ctx,p.x+s*.18,p.y+s*.25,s*3.15,s*1.25,'#142b2b5c');
    this.block(ctx,base.x-1.8,base.y-1.7,3.6,3.4,.28,'#7b8981','#526e69','#b5b9a0');
    this.block(ctx,base.x-1.55,base.y-1.5,3.1,.3,.86,'#8c998d','#6b8178','#c1c4a9',.28);
    this.block(ctx,base.x-1.55,base.y-1.5,.3,3.05,.86,'#8c998d','#6b8178','#c1c4a9',.28);
    this.block(ctx,base.x+1.25,base.y-1.5,.3,3.05,.86,'#8c998d','#6b8178','#c1c4a9',.28);
    this.block(ctx,base.x-1.55,base.y+1.25,3.1,.3,.86,'#8c998d','#6b8178','#c1c4a9',.28);
    // Dark portcullis, framed in warm cut stone.
    const gate=this.screenAt(base.x-.2,base.y+1.58);
    ctx.save();ctx.translate(gate.x,gate.y-s*.33);ctx.transform(1,-.5,0,1,0,0);
    ctx.fillStyle='#2d4544';roundRect(ctx,-s*.31,-s*.73,s*.62,s*.78,s*.22);ctx.fill();
    ctx.strokeStyle='#b0b79e';ctx.lineWidth=s*.11;ctx.stroke();
    for(let k=-1;k<=1;k++){ctx.fillStyle='#769190';ctx.fillRect(k*s*.13-s*.015,-s*.58,s*.035,s*.61);}
    ctx.restore();
    // The keep's colored roof and central crystal read instantly as a team base.
    this.block(ctx,base.x-.7,base.y-.8,1.4,1.35,1.9,blue?'#8fb3b7':'#bca68b',blue?'#5e8c99':'#9a786b','#c4c7a9',.28);
    this.roof(ctx,base.x-.88,base.y-.98,1.75,1.73,2.18,.87,blue?['#3597c1','#1b638c','#70c7d9']:['#d15d48','#91433e','#e8916d']);
    const crystal=this.screenAt(base.x+.25,base.y+.25,3.38);
    for(const window of [{x:-.36,y:.56,z:1.35},{x:.35,y:.56,z:1.35}]){
      const q=this.screenAt(base.x+window.x,base.y+window.y,window.z);
      const light=ctx.createRadialGradient(q.x,q.y,0,q.x,q.y,s*.28);light.addColorStop(0,'#ffe7a46e');light.addColorStop(1,'#ffd07400');
      ellipse(ctx,q.x,q.y,s*.3,s*.34,light);ctx.fillStyle='#172f39';roundRect(ctx,q.x-s*.085,q.y-s*.17,s*.17,s*.26,s*.065);ctx.fill();
      ctx.fillStyle='#fbd493';ctx.fillRect(q.x-s*.04,q.y-s*.12,s*.075,s*.16);
    }
    // Battlement towers and colored pennants.
    const towers=[[-1.5,-1.5],[1.03,-1.5],[-1.5,1.03],[1.03,1.03]].sort((a,b)=>(a[1]-a[0])-(b[1]-b[0]));
    for(const [dx,dy] of towers) {
      const x=base.x+dx,y=base.y+dy;
      this.block(ctx,x,y,.65,.65,1.65,'#9da89a','#738b81','#d1d0ae',.28);
      this.block(ctx,x-.08,y-.08,.82,.82,.2,'#798e84','#55776e',blue?'#61abc4':'#ca7d65',1.93);
      for(const a of [0,.48])for(const b of [0,.48])this.block(ctx,x+a-.05,y+b-.05,.26,.26,.29,'#bec3a6','#85998b','#d7d5b6',2.13);
      const slit=this.screenAt(x+.1,y+.66,1.14);
      ctx.fillStyle='#3a5853';ctx.fillRect(slit.x-s*.05,slit.y-s*.23,s*.09,s*.31);
    }
    const halo=ctx.createRadialGradient(crystal.x,crystal.y-s*.4,0,crystal.x,crystal.y-s*.4,s*2.2);
    halo.addColorStop(0,blue?'#5fdcff45':'#ff876c35');halo.addColorStop(1,'#82eaff00');
    ctx.fillStyle=halo;ctx.fillRect(crystal.x-s*2.3,crystal.y-s*2.6,s*4.6,s*4.6);
    this.crystal(ctx,crystal.x,crystal.y,s*1.37,color,time);
    ctx.save();ctx.globalAlpha=.25;ctx.strokeStyle=color;ctx.lineWidth=s*.025;
    for(let ring=0;ring<2;ring++){
      ctx.beginPath();ctx.ellipse(crystal.x,crystal.y-s*.5,s*(.65+ring*.22),s*(.2+ring*.05),0,time*.25+ring,time*.25+ring+Math.PI*1.4);ctx.stroke();
    }
    ctx.restore();
    for(const offset of [{x:-1.6,y:.2},{x:1.5,y:-.65}]) {
      const flag=this.screenAt(base.x+offset.x,base.y+offset.y,1.1);
      ctx.strokeStyle='#c9c6a3';ctx.lineWidth=s*.085;ctx.beginPath();ctx.moveTo(flag.x,flag.y);ctx.lineTo(flag.x,flag.y-s*1.55);ctx.stroke();
      const wave=Math.sin(time*2.5+side)*s*.06;
      polygon(ctx,[{x:flag.x,y:flag.y-s*1.5},{x:flag.x+s*.77,y:flag.y-s*1.32+wave},{x:flag.x+s*.72,y:flag.y-s*.83+wave},{x:flag.x,y:flag.y-s*1.01}],blue?'#388dc2':'#c84f49','#273f3e',s*.045);
    }
    this.torch(ctx,base.x-1.55,base.y+1.7,time);
    this.torch(ctx,base.x+1.7,base.y+.95,time+1.5);
    if(castle&&castle.hp<castle.maxHp*.4){
      for(let i=0;i<4;i++){
        const rise=(time*.3+i*.25)%1;
        ellipse(ctx,crystal.x+s*(.5+Math.sin(i+time)*.16),crystal.y-s*rise*1.4,s*(.15+rise*.35),s*(.2+rise*.35),`rgba(31,40,39,${(1-rise)*.4})`);
      }
    }
    ctx.restore();
    const hp=castle?.hp??RULES.castleHealth,max=castle?.maxHp??RULES.castleHealth;
    const labelY=p.y-s*5.32*artScale,width=clamp(s*4.8,64,106);
    ctx.save();ctx.textAlign='center';ctx.font=`600 ${clamp(s*.5,9,12)}px system-ui,sans-serif`;
    ctx.letterSpacing='1px';ctx.fillStyle='#e6ead3';ctx.shadowColor='#0b252a';ctx.shadowBlur=6;
    ctx.fillText(blue?'AZURE CORE':'CRIMSON CROWN',p.x,labelY-s*.37);ctx.shadowBlur=0;
    this.healthBar(ctx,p.x,labelY,width,clamp(hp/max,0,1),color,5);
    ctx.font=`600 ${clamp(s*.48,9,12)}px system-ui,sans-serif`;ctx.fillStyle='#f4f3dc';
    ctx.fillText(`${Math.ceil(Math.max(0,hp))}`,p.x,labelY+16);ctx.restore();
  }

  torch(ctx,x,y,time) {
    const p=this.screenAt(x,y),s=this.view.scale;
    this.block(ctx,x-.13,y-.13,.26,.26,.8,'#89917a','#5b7569','#c5b795');
    const flameY=p.y-s*.95,flicker=1+Math.sin(time*10+x)*.15;
    const glow=ctx.createRadialGradient(p.x,flameY,0,p.x,flameY,s*.8);
    glow.addColorStop(0,'#ffc56f45');glow.addColorStop(1,'#ff9e2700');ctx.fillStyle=glow;ctx.fillRect(p.x-s,flameY-s,s*2,s*2);
    polygon(ctx,[{x:p.x,y:flameY-s*.42*flicker},{x:p.x+s*.17,y:flameY-s*.07},{x:p.x+s*.1,y:flameY+s*.09},{x:p.x-s*.12,y:flameY+s*.07},{x:p.x-s*.17,y:flameY-s*.14}], '#ffba45');
    ellipse(ctx,p.x,flameY-s*.04,s*.07,s*.16,'#fff3b0');
  }

  node(ctx,node,time) {
    if(paintStructure(this,ctx,'node',node,node.owner,time))return;
    const s=this.view.scale,p=this.screenAt(node),owner=node.owner;
    const color=owner===0?TEAM[0]:owner===1?TEAM[1]:TEAL;
    const groundGlow=ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,s*2.1);
    groundGlow.addColorStop(0,color+'30');groundGlow.addColorStop(1,color+'00');ellipse(ctx,p.x,p.y,s*2.1,s*.85,groundGlow);
    ellipse(ctx,p.x,p.y+s*.16,s*1.2,s*.53,'#102a2b99');
    ellipse(ctx,p.x,p.y,s*1.16,s*.53,'#768c80','#314e4a',s*.085);
    ellipse(ctx,p.x,p.y-s*.09,s*.98,s*.41,'#a8b7a0','#4c7370',s*.07);
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6,r=s*1.05;
      ctx.beginPath();ctx.moveTo(p.x+Math.cos(a)*r*.87,p.y+Math.sin(a)*r*.43-s*.06);ctx.lineTo(p.x+Math.cos(a)*r,p.y+Math.sin(a)*r*.48-s*.06);ctx.strokeStyle=i%3?color+'8c':'#e4e8b5b3';ctx.lineWidth=s*.035;ctx.stroke();
    }
    const pulse=.7+Math.sin(time*2.4+node.x)*.3;
    ctx.save();ctx.globalAlpha=.35+pulse*.25;ctx.shadowBlur=s*.55;ctx.shadowColor=color;
    ellipse(ctx,p.x,p.y-s*.08,s*.91,s*.36,null,color,s*.075);ctx.restore();
    for(const d of [-1,1]) {
      ctx.beginPath();ctx.moveTo(p.x+d*s*.38,p.y-s*.3);ctx.quadraticCurveTo(p.x+d*s*.95,p.y-s*.4,p.x+d*s*.97,p.y+s*.27);
      ctx.strokeStyle='#314e52';ctx.lineWidth=s*.2;ctx.stroke();ctx.strokeStyle='#9eafa4';ctx.lineWidth=s*.11;ctx.stroke();
      ellipse(ctx,p.x+d*s*.97,p.y+s*.27,s*.19,s*.085,'#8a9d91','#345b58',s*.045);
    }
    const cylinderY=p.y-s*.33;
    const steel=ctx.createLinearGradient(p.x-s*.43,0,p.x+s*.43,0);steel.addColorStop(0,'#263f48');steel.addColorStop(.3,'#c0d4c5');steel.addColorStop(.55,'#72968e');steel.addColorStop(1,'#2e4f59');
    ctx.fillStyle=steel;ctx.fillRect(p.x-s*.43,cylinderY-s*.96,s*.86,s*.96);
    ellipse(ctx,p.x,cylinderY,s*.43,s*.15,'#6aa6aa','#31545c',s*.06);
    const fluid=ctx.createLinearGradient(p.x-s*.35,0,p.x+s*.35,0);
    fluid.addColorStop(0,'#145c77');fluid.addColorStop(.44,color);fluid.addColorStop(1,'#286879');
    ctx.fillStyle=fluid;ctx.fillRect(p.x-s*.34,cylinderY-s*.88,s*.68,s*.83);
    const liquidLight=ctx.createRadialGradient(p.x-s*.06,cylinderY-s*.47,0,p.x,cylinderY-s*.47,s*.4);
    liquidLight.addColorStop(0,'#e1ffffbb');liquidLight.addColorStop(1,color+'00');ctx.fillStyle=liquidLight;ctx.fillRect(p.x-s*.34,cylinderY-s*.88,s*.68,s*.83);
    for(const side of [-1,1]){
      ctx.fillStyle=steel;ctx.fillRect(p.x+side*s*.36-s*.025,cylinderY-s*.88,s*.05,s*.83);
      for(let i=0;i<3;i++)ellipse(ctx,p.x+side*s*.39,cylinderY-s*(.14+i*.28),s*.035,s*.035,'#e2dec1');
    }
    ctx.strokeStyle='#d2ffff91';ctx.lineWidth=s*.04;ctx.beginPath();ctx.moveTo(p.x-s*.19,cylinderY-s*.78);ctx.lineTo(p.x-s*.19,cylinderY-s*.15);ctx.stroke();
    for(let i=0;i<4;i++) {
      const cycle=(time*.35+i*.27)%1;
      ellipse(ctx,p.x+Math.sin(i*2.3)*s*.21,cylinderY-s*(.12+cycle*.68),s*.045,s*.055,'#e0fff8a0');
    }
    ellipse(ctx,p.x,cylinderY-s*.94,s*.49,s*.19,'#a7bcb1','#456970',s*.07);
    ellipse(ctx,p.x,cylinderY-s*1.02,s*.34,s*.12,color);
    const crystalY=cylinderY-s*1.1-Math.sin(time*2+node.y)*s*.045;
    this.crystal(ctx,p.x,crystalY,s*.91,color,time);
    for(let i=0;i<3;i++){
      const t=(time*.4+i*.32)%1,py=crystalY-s*(.2+t*.8),px=p.x+Math.sin(i*2+time*.7)*s*.3;
      ctx.save();ctx.globalAlpha=Math.sin(t*Math.PI)*.7;ctx.fillStyle='#d5fff0';ctx.fillRect(px,py,s*.025,s*.1);ctx.restore();
    }
    // A fine orbit and drifting motes distinguish ownership from decoration.
    for(let i=0;i<6;i++) {
      const angle=time*.6+i*Math.PI/3;
      const x=p.x+Math.cos(angle)*s*.85,y=p.y-s*.9+Math.sin(angle)*s*.35;
      ellipse(ctx,x,y,s*.035,s*.035,color);
    }
    const progress=clamp((node.progress||0)/RULES.captureTime,0,1);
    if(progress>0) {
      ctx.save();ctx.translate(p.x,p.y);ctx.scale(1,.45);ctx.beginPath();ctx.arc(0,0,s*1.27,-Math.PI/2,-Math.PI/2+Math.PI*2*progress);
      ctx.strokeStyle=TEAM[node.capturing]||color;ctx.lineWidth=s*.12;ctx.stroke();ctx.restore();
    }
    ctx.save();ctx.textAlign='center';ctx.font=`600 ${clamp(s*.45,8,10)}px system-ui,sans-serif`;
    ctx.fillStyle='#e5ead4';ctx.shadowColor='#143537';ctx.shadowBlur=4;
    const text=owner===0?'+2% BLUE':owner===1?'+2% RED':'CAPTURE';
    ctx.fillText(text,p.x,p.y+s*.98);ctx.restore();
  }

  healthBar(ctx,x,y,width,fraction,color,height=3) {
    ctx.fillStyle='#10252a';roundRect(ctx,x-width/2-1,y-1,width+2,height+2,2);ctx.fill();
    ctx.fillStyle='#384c49';ctx.fillRect(x-width/2,y,width,height);
    ctx.fillStyle=color;ctx.fillRect(x-width/2,y,width*clamp(fraction,0,1),height);
    ctx.fillStyle='#efffed6b';ctx.fillRect(x-width/2,y,width*clamp(fraction,0,1),1);
  }

  unit(ctx,u,state,ui,ghost=false) {
    const s=this.view.scale,side=u.side??0,color=TEAM[side];
    const movement=groundedFlyer(u,state?.time||0)?'ground':u.def?.combat?.movementType||u.def?.raw?.combatStats?.movementType||'ground';
    const time=state?.time||0,p=this.screenAt(u),selected=ui.selectedUnitId===u.id&&!ghost;
    const size=clamp(s*.86,12,34)*(u.isBuilding?1.2:u.rayFusion?1.15:1);
    const phase=String(u.id||'').split('').reduce((sum,c)=>sum+c.charCodeAt(0),0);
    const statuses=(u.statuses||[]).filter(st=>(st.until??Infinity)>time);
    if(state&&groundAffected(u,time)&&waterContains(this.map,u))statuses.push({kind:'movementSlow',magnitude:state.arena.surge ? .33 : .15,until:Infinity});
    const floating=(movement==='flying'?s*(.77+Math.sin(time*4+phase)*.06):movement==='hovering'?s*(.19+Math.sin(time*3+u.x)*.05):0)+(statuses.some(st=>st.kind==='airborne')?s*.9:0);
    const stride=u.moving?Math.sin(time*11+phase)*size*.045:0;
    const py=p.y-floating-Math.abs(stride)*.4,bodyY=py-size*.57;
    const shot=this.shotTimes.get(u.id);
    if(!shot||shot.shots!==u.shots)this.shotTimes.set(u.id,{shots:u.shots,time});
    const attackTime=this.shotTimes.get(u.id)?.time??-99;
    const attacking=time-attackTime<.18&&u.shots>0;
    const hidden=statuses.some(st=>['invisible','invisibility','stealth'].includes(st.kind));
    ctx.save();ctx.globalAlpha=ghost ? .58 : hidden ? .48 : 1;
    if(u.rayFusion&&!ghost){
      const color='#f4dca0';
      if(u.rayDash){
        const dash=u.rayDash;
        this.world(ctx,c=>{c.translate(dash.startX,dash.startY);c.rotate(Math.atan2(dash.dy,dash.dx));c.fillStyle=color+'18';c.strokeStyle=color+'a8';c.lineWidth=.04;c.beginPath();c.rect(0,-dash.width/2,dash.length,dash.width);c.fill();c.stroke();});
      }else this.world(ctx,c=>{c.beginPath();c.arc(u.x,u.y,statValue(u,'range',time)/1000,0,Math.PI*2);c.fillStyle=color+'12';c.fill();c.strokeStyle=color+'99';c.lineWidth=.035;c.setLineDash([.15,.1]);c.lineDashOffset=-time*.2;c.stroke();});
      ellipse(ctx,p.x,p.y,size*.8,size*.3,null,color+'a0',1.2);
      for(let i=0;i<2;i++){const a=time*2+i*Math.PI;ellipse(ctx,p.x+Math.cos(a)*size*.7,py-size*.45+Math.sin(a)*size*.27,size*.07,size*.07,color);}
    }
    for(const object of [...(u.memory?.dumpFixed||[]),...(u.memory?.dumpLoot||[])]){
      const orb=this.screenAt(u.x+(object.ox||0),u.y+(object.oy||0)),tint=({slow:'#94d6ec',poison:'#b5df78',burn:'#ffb875'})[object.element]||'#ddc59f';
      ctx.save();ctx.shadowColor=tint;ctx.shadowBlur=object.element?8:2;ctx.translate(orb.x,orb.y-s*.4);ctx.rotate(time*7+object.angle);
      polygon(ctx,[{x:-s*.13,y:0},{x:0,y:-s*.07},{x:s*.13,y:0},{x:0,y:s*.07}],tint,'#243c35',1);ctx.restore();
    }
    const shadow=ctx.createRadialGradient(p.x,p.y+s*.07,0,p.x,p.y+s*.07,size*.72);
    shadow.addColorStop(0,'#08201fb3');shadow.addColorStop(1,'#102c2b00');ellipse(ctx,p.x,p.y+s*.07,size*.74,size*.26,shadow);
    if(u.shield>0&&!ghost)ellipse(ctx,p.x,py-size*.36,size*.65,size*.71,null,'#9bddf53b',1);
    if(selected) {
      ellipse(ctx,p.x,p.y+s*.03,size*.75,size*.29,null,'#f4d27c',2);
      const range=statValue(u,'range',time)/1000;
      if(range>0)this.world(ctx,c=>{c.beginPath();c.arc(u.x,u.y,range,0,Math.PI*2);c.strokeStyle='#e4cc7a55';c.lineWidth=.035;c.setLineDash([.12,.13]);c.stroke();});
    }
    if(movement==='flying') {
      const flap=Math.sin(time*8+u.x)*size*.2;
      polygon(ctx,[{x:p.x-size*.25,y:bodyY},{x:p.x-size*.95,y:bodyY-size*.38+flap},{x:p.x-size*.75,y:bodyY+size*.22},{x:p.x,y:bodyY+size*.1}],side===0?'#8fbad1':'#c79d98','#30474a',1);
      polygon(ctx,[{x:p.x+size*.25,y:bodyY},{x:p.x+size*.95,y:bodyY-size*.38-flap},{x:p.x+size*.75,y:bodyY+size*.22},{x:p.x,y:bodyY+size*.1}],side===0?'#b3d5dc':'#d5b3a0','#30474a',1);
    }
    if(u.isBuilding) {
      this.block(ctx,u.x-.4,u.y-.4,.8,.8,.65,'#a9b5a1','#718e85','#d0ccb0');
      this.roof(ctx,u.x-.5,u.y-.5,1,1,.65,.4,side===0?['#317da1','#24566e','#6db2bd']:['#b6544f','#7c423e','#c68766']);
    } else if(u.def?.id==='gloop') {
      const pulse=1+Math.sin(time*3)*.06;
      ellipse(ctx,p.x,py-size*.15,size*.8*pulse,size*.42,'#345d3788','#8bd18c',1.5);
      ellipse(ctx,p.x-size*.2,py-size*.26,size*.32,size*.18,'#7dbd6c66');
    } else {
      // The weapon pose follows the authored attack type, not a universal blade.
      const armor=ctx.createLinearGradient(p.x-size*.35,bodyY,p.x+size*.4,py);
      armor.addColorStop(0,side===0?'#a7cbd3':'#d9ba98');armor.addColorStop(.4,side===0?'#4d8198':'#a85f55');armor.addColorStop(1,'#253e46');
      polygon(ctx,[{x:p.x-size*.36,y:bodyY+size*.07},{x:p.x+size*.31,y:bodyY+size*.03},{x:p.x+size*.46,y:py-size*.03},{x:p.x-size*.48,y:py}],armor,'#18373b',1);
      if(u.def?.combat?.attackType==='ranged') {
        const fx=u.facingX??(side===0?1:-1),fy=u.facingY||0;
        const aim=projectDirection(this.view,{x:fx,y:fy}),ax=aim.x,ay=aim.y;
        const recoil=attacking?.07:0;
        const grip={x:p.x+ax*size*(.24-recoil),y:py-size*.35+ay*size*.24};
        const tip={x:grip.x+ax*size*.65,y:grip.y+ay*size*.65};
        const bow=['hunter','js','skyhunter','fire-archer','nyra'].includes(u.def?.id),mage=['Mage','Support'].includes(u.def?.class);
        ctx.lineCap='round';ctx.strokeStyle='#243e47';ctx.lineWidth=size*.2;
        ctx.beginPath();ctx.moveTo(grip.x,grip.y);ctx.lineTo(tip.x,tip.y);ctx.stroke();
        ctx.strokeStyle='#aac5bc';ctx.lineWidth=Math.max(1,size*.075);ctx.stroke();
        ellipse(ctx,tip.x,tip.y,size*.075,size*.075,color);
        if(bow){
          const a={x:tip.x-ay*size*.38,y:tip.y+ax*size*.38},b={x:tip.x+ay*size*.38,y:tip.y-ax*size*.38};
          ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.quadraticCurveTo(tip.x+ax*size*.3,tip.y+ay*size*.3,b.x,b.y);ctx.strokeStyle='#c7ad73';ctx.lineWidth=size*.075;ctx.stroke();
          ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(grip.x,grip.y);ctx.lineTo(b.x,b.y);ctx.strokeStyle='#e8e4bb';ctx.lineWidth=.7;ctx.stroke();
        }else if(mage){
          ctx.save();ctx.shadowColor=color;ctx.shadowBlur=10;this.crystal(ctx,tip.x,tip.y+size*.08,size*.27,color,time);ctx.restore();
        }
        if(attacking) {
          const muzzle={x:tip.x+ax*size*.1,y:tip.y+ay*size*.1};
          ctx.save();ctx.shadowColor=color;ctx.shadowBlur=9;
          polygon(ctx,[{x:muzzle.x+ax*size*.23,y:muzzle.y+ay*size*.23},{x:muzzle.x-ay*size*.13,y:muzzle.y+ax*size*.13},{x:muzzle.x-ax*size*.1,y:muzzle.y-ay*size*.1},{x:muzzle.x+ay*size*.13,y:muzzle.y-ax*size*.13}],'#effff0',color,1);ctx.restore();
        }
      }else {
        ctx.strokeStyle='#d5c59c';ctx.lineWidth=Math.max(1,size*.1);
        const dir=side===0?1:-1;
        const tip={x:p.x+dir*size*(attacking?.98:.65),y:py-size*(attacking?.66:.85)};
        ctx.beginPath();ctx.moveTo(p.x+dir*size*.34,py-size*.22);ctx.lineTo(tip.x,tip.y);ctx.stroke();
        if(['lord','trac','earthshakers','warborn'].includes(u.def?.id)){
          ctx.fillStyle='#b3c0b2';roundRect(ctx,tip.x-size*.24,tip.y-size*.11,size*.48,size*.25,2);ctx.fill();ctx.strokeStyle='#57797a';ctx.lineWidth=1;ctx.stroke();
          ctx.fillStyle='#edddab';ctx.fillRect(tip.x-size*.24,tip.y-size*.1,size*.48,size*.045);
        }else{
          polygon(ctx,[{x:tip.x,y:tip.y-size*.16},{x:tip.x+dir*size*.085,y:tip.y+size*.18},{x:tip.x-dir*size*.055,y:tip.y+size*.12}],'#e2f0e8','#688b8e',.6);
        }
      }
      ctx.strokeStyle='#283f44';ctx.lineWidth=size*.15;ctx.beginPath();ctx.moveTo(p.x-size*.17,py-size*.08);ctx.lineTo(p.x-size*.2+stride,py+size*.1);ctx.moveTo(p.x+size*.15,py-size*.08);ctx.lineTo(p.x+size*.2-stride,py+size*.07);ctx.stroke();
    }
    const headY=bodyY-size*.2;
    ctx.save();
    const frame=[{x:p.x,y:headY-size*.55},{x:p.x+size*.48,y:headY-size*.24},{x:p.x+size*.42,y:headY+size*.34},{x:p.x,y:headY+size*.52},{x:p.x-size*.42,y:headY+size*.34},{x:p.x-size*.48,y:headY-size*.24}];
    const metal=ctx.createLinearGradient(p.x-size*.5,headY-size*.5,p.x+size*.5,headY+size*.5);
    metal.addColorStop(0,'#e4dcb8');metal.addColorStop(.4,color);metal.addColorStop(1,'#29474a');
    polygon(ctx,frame,'#243b40',metal,Math.max(1.4,size*.09));
    ctx.save();polygon(ctx,frame);ctx.clip();
    const image=this.portrait(u.def?.image||u.image);
    if(image) {
      ctx.drawImage(image,p.x-size*.51,headY-size*.57,size*1.02,size*1.08);
      const shade=ctx.createLinearGradient(0,headY-size*.5,0,headY+size*.5);shade.addColorStop(0,'#12323900');shade.addColorStop(1,'#10242a70');ctx.fillStyle=shade;ctx.fillRect(p.x-size*.6,headY-size*.6,size*1.2,size*1.2);
    } else {
      const gradient=ctx.createLinearGradient(p.x-size*.4,headY-size*.4,p.x+size*.4,headY+size*.4);
      gradient.addColorStop(0,side===0?'#659998':'#c18870');gradient.addColorStop(1,'#233b41');
      ctx.fillStyle=gradient;ctx.fillRect(p.x-size*.5,headY-size*.6,size,size*1.2);
      // A helmet silhouette is the intentional offline artwork fallback.
      ellipse(ctx,p.x,headY-size*.06,size*.22,size*.29,'#c9d0b4');
      ctx.fillStyle='#3c595c';ctx.fillRect(p.x-size*.23,headY-size*.12,size*.46,size*.09);
      ctx.fillStyle=color;ctx.fillRect(p.x-size*.15,headY-size*.085,size*.08,size*.035);ctx.fillRect(p.x+size*.06,headY-size*.085,size*.08,size*.035);
    }
    if(statuses.some(st=>st.kind==='frozen')){ctx.fillStyle='#a6e8ff66';ctx.fillRect(p.x-size*.6,headY-size*.6,size*1.2,size*1.2);}
    ctx.restore();polygon(ctx,frame,null,selected||this.blessingTargets?.has(u.id)?'#ffe0a1':metal,Math.max(1,size*.06));ctx.restore();
    if(statuses.some(st=>st.kind==='poison'||st.kind==='burn')){
      const statusColor=statuses.some(st=>st.kind==='burn')?'#ffbd78':'#bfdc76';
      for(let i=0;i<3;i++){const t=(time*.8+i*.31)%1;ctx.save();ctx.globalAlpha=(1-t)*.7;ellipse(ctx,p.x+Math.sin(i*3+time)*size*.4,py-size*(.3+t),size*.045,size*.07,statusColor);ctx.restore();}
    }
    if(movement==='hovering') {
      ctx.save();ctx.globalAlpha=.4;ellipse(ctx,p.x,p.y,size*.5,size*.17,null,color,1);ctx.restore();
    }
    if(!ghost) {
      const barY=headY-size*.78;
      const charge=nativeCharge(u,time);
      if(u.healthless)this.healthBar(ctx,p.x,barY,size*1.16,Math.max(0,u.expiresAt-time)/(u.expiresAt-u.born||1),'#c99ae6',3);
      else this.healthBar(ctx,p.x,barY,size*1.16,u.hp/((u.sharedVitalsId?u.effectiveMaxHp:statValue(u,'health',time,u.maxHp))||1),side===0?'#a0df8e':'#fa9b80',3);
      if(u.maxShield>0&&u.shield>0)this.healthBar(ctx,p.x,barY-4,size*1.16,u.shield/((u.sharedVitalsId?u.effectiveMaxShield:statValue(u,'shield',time,u.maxShield))||1),'#83ccf4',2);
      if(charge)this.chargeBar(ctx,charge,p.x,barY-11,size,time);
      if(u.possessedBy){
        const control=state?.units?.find(t=>t.id===u.possessedBy)?.whisperState;
        if(control)this.healthBar(ctx,p.x,barY+5,size*1.16,Math.max(0,control.until-time)/Math.max(.01,control.until-control.startedAt),'#cbb5ff',2);
      }
      const captiveCount=['gloop','tornado'].includes(u.def?.id)?(state?.units||[]).filter(t=>t.alive&&t.engulfedBy===u.id).length:0;
      if(captiveCount){
        ctx.fillStyle='#162d21';roundRect(ctx,p.x+size*.35,barY-17,24,14,4);ctx.fill();
        ctx.strokeStyle='#a8dc86';ctx.lineWidth=1;ctx.stroke();
        ctx.fillStyle='#d8f6be';ctx.textAlign='center';ctx.font='700 10px system-ui,sans-serif';ctx.fillText(String(captiveCount),p.x+size*.35+12,barY-7);
      }
      this.statusEffects(ctx,u,statuses,p,py,headY,size,time);
      this.statusIcons(ctx,statuses,p.x,barY-(charge?26:15),size,time,selected);
      if(selected) {
        ctx.textAlign='center';ctx.font='600 10px system-ui,sans-serif';ctx.shadowColor='#102c32';ctx.shadowBlur=4;ctx.fillStyle='#fff0c9';
        ctx.fillText(u.rayFusion?'Mr. & Mrs. Ray':u.def?.name||'Unit',p.x,py+17);ctx.shadowBlur=0;
      }
    }
    ctx.restore();
  }

  chargeBar(ctx,charge,x,y,size,time){
    const width=clamp(size*1.4,32,44),color=charge.ready||charge.active?'#ffdc88':charge.color;
    ctx.save();ctx.globalAlpha=1;
    roundRect(ctx,x-width/2,y-4.5,width,9,2.5);ctx.fillStyle='#091725ed';ctx.fill();
    ctx.save();ctx.clip();
    if(charge.ratio>0){
      const fill=ctx.createLinearGradient(x-width/2,0,x+width/2,0);fill.addColorStop(0,color+'44');fill.addColorStop(1,color+'c0');ctx.fillStyle=fill;ctx.fillRect(x-width/2,y-4.5,width*charge.ratio,9);
    }
    ctx.restore();ctx.strokeStyle=color+(charge.ready?'dd':'8c');ctx.lineWidth=.7;ctx.stroke();
    glyph(ctx,'charge',x-width/2-5,y,8,color);
    if(charge.ready||charge.active){ctx.shadowColor=color;ctx.shadowBlur=3+Math.sin(time*4)*1.5;}
    ctx.font='700 7.5px system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#f4f5e8';ctx.strokeStyle='#0d1b24';ctx.lineWidth=1.5;
    ctx.strokeText(charge.caption,x,y+.5);ctx.fillText(charge.caption,x,y+.5);ctx.restore();
  }

  blessingLinks(ctx,state,entityVisible){
    const targets=new Set(),time=state?.time||0,s=this.view.scale;
    for(const source of state?.units||[]){
      const channel=source.memory?.blessingChannel;if(!channel||source.def?.id!=='blesser'||source.passiveDisabled||source.def?.passiveDisabled||!entityVisible(source))continue;
      const target=state.units.find(t=>t.id===channel.targetId);if(!target||target.side!==source.side||distance(source,target)>12+(target.radius||0)+1e-7||!entityVisible(target))continue;
      targets.add(target.id);const a=this.screenAt(source),b=this.screenAt(target),ratio=clamp(channel.progress/3,0,1);
      ctx.save();ctx.strokeStyle='#f4dca055';ctx.lineWidth=3;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(a.x,a.y-s*.5);ctx.lineTo(b.x,b.y-s*.5);ctx.stroke();
      ctx.strokeStyle='#ffe9a6cc';ctx.lineWidth=1;ctx.stroke();
      for(let i=0;i<4;i++){const t=(time*.6+i*.25)%1;ellipse(ctx,a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t-s*.5,1.7,1.7,'#fff2c2');}
      this.world(ctx,c=>{c.beginPath();c.arc(target.x,target.y,.55,0,Math.PI*2);c.strokeStyle='#f4dca066';c.lineWidth=.04;c.stroke();c.beginPath();c.arc(target.x,target.y,.58,-Math.PI/2,-Math.PI/2+Math.max(.001,ratio)*Math.PI*2);c.strokeStyle='#ffe7a5';c.lineWidth=.08;c.stroke();});
      glyph(ctx,'blessing',b.x,b.y-s*.55,clamp(s*.45,12,20),'#ffe7a5');ctx.restore();
    }
    return targets;
  }

  statusIcons(ctx,statuses,x,y,size,time,selected=false){
    const badges=statusBadges(statuses,time).filter(b=>selected||b.priority<40),visible=badges.slice(0,3),extra=badges.length-visible.length;
    if(!badges.length)return;
    const diameter=clamp(size*.57,13,17),gap=3,count=visible.length+(extra>0?1:0),left=x-(count*(diameter+gap)-gap)/2;
    ctx.save();ctx.globalAlpha=1;
    for(let i=0;i<count;i++){
      const badge=visible[i],cx=left+i*(diameter+gap)+diameter/2,color=badge?.color||'#d9e3e5';
      ellipse(ctx,cx,y,diameter/2,diameter/2,'#0a1724ee',color,1.1);
      if(badge)glyph(ctx,badge.icon,cx,y,diameter*.74,color);
      else{ctx.font='700 8px system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=color;ctx.fillText(`+${extra}`,cx,y+.5);}
      if(badge?.count>1){
        const bx=cx+diameter*.36,by=y+diameter*.35;
        ellipse(ctx,bx,by,4.5,4.5,'#0b1920',color,.7);ctx.font='700 6px system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#f0f5ed';ctx.fillText(badge.count>9?'9+':String(badge.count),bx,by+.3);
      }
    }
    ctx.restore();
  }

  statusEffects(ctx,u,statuses,p,py,headY,size,time){
    const kinds=new Set(statuses.map(s=>s.kind));
    ctx.save();
    if(kinds.has('slow')||kinds.has('movementSlow')){
      this.world(ctx,c=>{c.translate(u.x,u.y);c.strokeStyle='#8edbffb0';c.lineWidth=.035;c.setLineDash([.14,.12]);c.lineDashOffset=-time*.22;c.beginPath();c.arc(0,0,.48,0,Math.PI*2);c.stroke();});
      for(let i=0;i<2;i++){const y=py-size*(.1+i*.2);ctx.beginPath();ctx.moveTo(p.x-size*.44,y-size*.06);ctx.lineTo(p.x-size*.57,y);ctx.lineTo(p.x-size*.44,y+size*.06);ctx.strokeStyle='#b4e8ffb0';ctx.lineWidth=1.1;ctx.stroke();}
    }
    if(kinds.has('frozen')){
      const bottom=py+size*.12,top=headY-size*.65;
      polygon(ctx,[{x:p.x-size*.58,y:bottom-size*.08},{x:p.x-size*.51,y:top+size*.22},{x:p.x-size*.16,y:top},{x:p.x+size*.38,y:top+size*.08},{x:p.x+size*.57,y:bottom-size*.15},{x:p.x+size*.2,y:bottom+size*.06}],'#b5ecff26','#c5f4ffc9',1.25);
      ctx.beginPath();ctx.moveTo(p.x-size*.16,top);ctx.lineTo(p.x+size*.08,bottom);ctx.moveTo(p.x-size*.51,top+size*.22);ctx.lineTo(p.x+size*.57,bottom-size*.15);ctx.strokeStyle='#efffff88';ctx.lineWidth=.7;ctx.stroke();
      for(let i=0;i<3;i++){const a=time*.3+i*2.1;glyph(ctx,'frost',p.x+Math.cos(a)*size*.75,headY+Math.sin(a)*size*.45,size*.23,'#c8f5ffbd');}
    }
    if(kinds.has('stun'))for(let i=0;i<3;i++){
      const angle=time*2.5+i*Math.PI*2/3;glyph(ctx,'stun',p.x+Math.cos(angle)*size*.65,headY-size*.65+Math.sin(angle)*size*.2,size*.2,'#ffe09b');
    }
    if(kinds.has('root')||kinds.has('absoluteRoot')){
      ctx.strokeStyle='#b7da8cbf';ctx.lineWidth=1.4;
      for(let i=0;i<4;i++){const x=p.x+(i-1.5)*size*.25;ctx.beginPath();ctx.moveTo(x-size*.18,py+size*.1);ctx.quadraticCurveTo(x+size*.25,py-size*.4,x,py-size*.32);ctx.stroke();}
    }
    if((kinds.has('curse')||kinds.has('absoluteCurse'))||kinds.has('silence')||kinds.has('imprisonment')){
      const color=(kinds.has('curse')||kinds.has('absoluteCurse'))?'#e6a4f4':'#dfb1ff';
      ellipse(ctx,p.x,py-size*.32,size*.64,size*.78,null,color+'66',1);
      for(let i=0;i<3;i++){const a=-time*.8+i*2.1;ellipse(ctx,p.x+Math.cos(a)*size*.64,py-size*.32+Math.sin(a)*size*.78,1.1,1.1,color);}
    }
    ctx.restore();
  }

  groundField(ctx,field,time,showLabel=true){
    const v=fieldVisual(field,time);if(!v)return;
    const s=this.view.scale,p=this.screenAt(field),extent=(v.width+v.height)*s*.6+s;
    if(p.x+extent<0||p.x-extent>this.view.width||p.y+extent*.6<0||p.y-extent*.6>this.view.height)return;
    const perimeter=v.shape==='circle'?2*Math.PI*v.radius:2*(v.width+v.height),sideColor=TEAM[field.side]||v.color;
    const outline=c=>{c.beginPath();if(v.shape==='circle')c.arc(0,0,v.radius,0,Math.PI*2);else c.rect(-v.width/2,-v.height/2,v.width,v.height);};
    ctx.save();ctx.globalAlpha=v.fade;
    this.world(ctx,c=>{
      c.translate(field.x,field.y);outline(c);
      const glow=c.createRadialGradient(0,0,0,0,0,Math.max(v.width,v.height)/2);
      glow.addColorStop(0,v.color+'12');glow.addColorStop(.65,v.color+'20');glow.addColorStop(1,v.color+'4a');c.fillStyle=glow;c.fill();
      c.save();c.clip();
      c.strokeStyle=v.color+'55';c.lineWidth=.024;
      for(let i=0;i<14;i++){
        const x=Math.sin(i*13.7)*v.width*.46,y=Math.cos(i*7.3)*v.height*.46;
        if(v.texture==='roots'){
          c.beginPath();c.moveTo(x-.25,y+.2);c.quadraticCurveTo(x+.25,y-.1,x,y-.35);c.moveTo(x,y);c.lineTo(x-.18,y-.18);c.stroke();
        }else if(v.texture==='runes'){
          const r=.09+Math.sin(time+i)*.015;c.beginPath();c.moveTo(x,y-r);c.lineTo(x+r,y);c.lineTo(x,y+r);c.lineTo(x-r,y);c.closePath();c.stroke();
        }else{
          const r=Math.min(v.width,v.height)*(.1+(i%3)*.025),cloud=c.createRadialGradient(x,y,0,x,y,r);
          cloud.addColorStop(0,v.color+'45');cloud.addColorStop(1,v.color+'00');c.fillStyle=cloud;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
        }
      }
      c.restore();outline(c);c.strokeStyle='#081522cc';c.lineWidth=Math.max(.11,3/s);c.stroke();
      c.strokeStyle=v.color+'d9';c.lineWidth=Math.max(.035,1.3/s);c.stroke();
      // The outer team trace and the brighter remaining-time trace share the actual footprint.
      outline(c);c.setLineDash([.16,.13]);c.lineDashOffset=-time*.18;c.strokeStyle=sideColor+'9c';c.lineWidth=Math.max(.07,2/s);c.stroke();c.setLineDash([]);
      outline(c);c.setLineDash([Math.max(.001,perimeter*v.fraction),perimeter+.001]);c.strokeStyle=v.color;c.lineWidth=Math.max(.035,1.2/s);c.stroke();
    });
    const particles=v.texture==='mist'?9:6;
    for(let i=0;i<particles;i++){
      const a=i*2.4+time*.15,rx=Math.min(v.width,v.height)*.34,x=field.x+Math.cos(a)*rx,y=field.y+Math.sin(a*1.3)*rx;
      const q=this.screenAt(x,y),lift=(time*.35+i*.17)% .7;
      ctx.save();ctx.globalAlpha=v.fade*(1-lift)*.6;
      if(v.texture==='mist')ellipse(ctx,q.x,q.y-s*.1,s*.22,s*.12,v.color+'30');
      else ellipse(ctx,q.x,q.y-s*lift,s*.035,s*.055,v.color);
      ctx.restore();
    }
    if(showLabel&&p.x>0&&p.y>0&&p.x<this.view.width&&p.y<this.view.height){
      const compact=this.view.width<600||this.camera.zoom<.8;
      const timer=Number.isFinite(v.remaining)?`${v.remaining.toFixed(1)}s`:'∞';
      const label=field.kind==='moon-shade'?v.label:`${compact?'':v.label+'  '}${timer}`,font=clamp(s*.34,9,11);
      ctx.font=`600 ${font}px system-ui,sans-serif`;
      const width=ctx.measureText(label).width+27,x=clamp(p.x,width/2+4,this.view.width-width/2-4),y=clamp(p.y+(v.width+v.height)*s*.23+13,11,this.view.height-11);
      ctx.fillStyle='#0a1724e8';ctx.strokeStyle=v.color+'b3';ctx.lineWidth=.8;roundRect(ctx,x-width/2,y-9,width,18,5);ctx.fill();ctx.stroke();
      glyph(ctx,v.icon,x-width/2+10,y,11,v.color);ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillStyle='#e2e9e5';ctx.fillText(label,x-width/2+21,y+.5);
    }
    ctx.restore();
  }

  projectile(ctx,b,state) {
    if(!Number.isFinite(b.x)||!Number.isFinite(b.y))return;
    const p=this.screenAt(b),s=this.view.scale;
    const previous=this.screenAt(Number.isFinite(b.prevX)?b.prevX:b.x-(b.dx||0)*.04,Number.isFinite(b.prevY)?b.prevY:b.y-(b.dy||0)*.04);
    const boost=b.hit?.burstBoosted?3:1,baseWidth=(b.width||.2)/boost;
    const color=b.hit?.burstBoosted?'#ffe5a2':b.source?.def?.id==='fire-archer'?'#ffba72':b.source?.def?.class==='Mage'?'#b9b4ff':b.color||TEAM[b.side]||'#f6dab0';
    const dx=p.x-previous.x,dy=p.y-previous.y,len=Math.hypot(dx,dy)||1,tail={x:previous.x-dx/len*s*.2,y:previous.y-dy/len*s*.2};
    ctx.save();ctx.globalCompositeOperation='lighter';ctx.lineCap='round';
    const trail=ctx.createLinearGradient(tail.x,tail.y,p.x,p.y);trail.addColorStop(0,color+'00');trail.addColorStop(1,color);
    ctx.strokeStyle=trail;ctx.lineWidth=clamp(baseWidth*s*.6,3,8)*boost;ctx.globalAlpha=.35;
    ctx.beginPath();ctx.moveTo(tail.x,tail.y-s*.6);ctx.lineTo(p.x,p.y-s*.6);ctx.stroke();
    ctx.globalAlpha=1;ctx.shadowColor=color;ctx.shadowBlur=9*boost;ctx.strokeStyle=color;ctx.lineWidth=clamp(baseWidth*s*.23,1,3)*boost;ctx.stroke();
    if(b.kind==='glider'){
      ctx.translate(p.x,p.y-s*.6);ctx.rotate(Math.atan2(dy,dx));const span=Math.max(s*.4,(b.width||2)*s*.45);
      polygon(ctx,[{x:s*.3,y:0},{x:-s*.2,y:-span},{x:-s*.05,y:0},{x:-s*.2,y:span}],'#d5e9cf','#768b70',1.2);ctx.strokeStyle='#fff4d1';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-s*.22,0);ctx.lineTo(s*.3,0);ctx.stroke();
    }else if(b.kind==='grenade'){
      const radius=clamp(s*.13,3,6);ellipse(ctx,p.x,p.y-s*.6,radius,radius*.92,'#ffbb77','#ffedd0',1);
      ctx.strokeStyle='#d9e9b0';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(p.x-radius*.5,p.y-s*.6-radius);ctx.lineTo(p.x,p.y-s*.6-radius*1.4);ctx.lineTo(p.x+radius*.5,p.y-s*.6-radius);ctx.stroke();
    }else if(b.kind==='raspberry'){
      const radius=clamp(s*.13,3,6);for(const [x,y]of [[-.5,-.3],[.5,-.3],[0,.55]])ellipse(ctx,p.x+x*radius,p.y-s*.6+y*radius,radius*.65,radius*.65,'#f5a3c8','#ffe1ec',.8);
    }else if(b.kind==='avocado'){
      const radius=clamp(s*.14,3,6);ellipse(ctx,p.x,p.y-s*.6,radius*.8,radius,'#8fb978','#d9eeaa',1);ellipse(ctx,p.x,p.y-s*.6,radius*.45,radius*.55,'#ab7955');
    }else if(b.kind==='orb'){
      const radius=clamp(s*.13,2.5,5);ellipse(ctx,p.x,p.y-s*.6,radius,radius,'#e7d6ff',color,1);
      ctx.strokeStyle=color;ctx.lineWidth=1;ctx.beginPath();ctx.arc(p.x,p.y-s*.6,radius*1.65,(state?.time||0)*10,(state?.time||0)*10+Math.PI*1.4);ctx.stroke();
    }else if(b.returning){
      ctx.translate(p.x,p.y-s*.6);ctx.rotate((state?.time||0)*15);
      const radius=clamp(s*.2,4,10);ctx.lineWidth=2;ctx.strokeStyle='#fff5d6';
      ctx.beginPath();ctx.moveTo(-radius,radius*.45);ctx.quadraticCurveTo(-radius*.25,-radius*.9,radius,0);ctx.quadraticCurveTo(0,-radius*.1,-radius,radius*.45);ctx.stroke();
    }else ellipse(ctx,p.x,p.y-s*.6,clamp(s*.09,1.5,3.5)*boost,clamp(s*.065,1,2.5)*boost,'#f4fff2');
    ctx.restore();
  }

  fireTrail(ctx,trail,time) {
    const segments=trail.segments.filter(s=>s.until>time),width=trail.width;
    if(!segments.length)return;
    this.world(ctx,c=>{
      c.lineCap='round';c.lineJoin='round';
      // Batch short movement segments by fade so long trails stay inexpensive.
      for(let bucket=1;bucket<=4;bucket++){
        c.beginPath();let drawn=false;
        for(const segment of segments){
          if(Math.max(1,Math.ceil(clamp((segment.until-time)/2,0,1)*4))!==bucket)continue;
          c.moveTo(segment.from.x,segment.from.y);c.lineTo(segment.to.x,segment.to.y);drawn=true;
        }
        if(!drawn)continue;c.globalAlpha=bucket/4;
        for(const [fraction,color] of [[1,'#652315b0'],[.7,'#f06b2cbb'],[.22,'#ffd787cc']]){c.lineWidth=width*fraction;c.strokeStyle=color;c.stroke();}
      }
    });
    const scale=this.view.scale;
    for(let i=0;i<segments.length;i+=8){
      const segment=segments[i],p=this.screenAt(segment.to);
      if(p.x< -scale||p.y< -scale||p.x>this.view.width+scale||p.y>this.view.height+scale)continue;
      const flicker=(Math.sin(time*9+i*1.7)+1)/2,alpha=clamp((segment.until-time)/2,0,1);
      ctx.save();ctx.globalAlpha=alpha*.75;
      ellipse(ctx,p.x,p.y-scale*(.08+flicker*.08),scale*width*.1,scale*(.13+flicker*.12),'#ff9d48');
      ellipse(ctx,p.x,p.y-scale*.06,scale*width*.045,scale*.1,'#ffe8a2');ctx.restore();
    }
  }

  effect(ctx,e,time) {
    if(!Number.isFinite(e.x)||!Number.isFinite(e.y))return;
    const p=this.screenAt(e),s=this.view.scale;
    const duration=Math.max(.1,(e.until??time+.5)-(e.born??time));
    const progress=clamp((time-(e.born??time))/duration,0,1),alpha=1-progress;
    const color=effectColor(e);
    ctx.save();ctx.globalAlpha=alpha;
    if(['hit','explosion','spell','spawn','capture'].includes(e.type)){
      const radius=s*(e.type==='hit'?.42:Math.min(e.radius||1.1,4))*(.4+progress*.8);
      const light=ctx.createRadialGradient(p.x,p.y-s*.2,0,p.x,p.y-s*.2,radius);
      light.addColorStop(0,color+'80');light.addColorStop(.25,color+'35');light.addColorStop(1,color+'00');
      ctx.save();ctx.globalCompositeOperation='lighter';ellipse(ctx,p.x,p.y-s*.2,radius,radius*.65,light);ctx.restore();
    }
    if(e.type==='blessing'){
      const radius=s*(.25+progress*.7);ellipse(ctx,p.x,p.y,radius,radius*.4,null,color,1.5);
      glyph(ctx,'blessing',p.x,p.y-s*(1.2+progress*.3),clamp(s*.7,16,30),color);
      for(let i=0;i<8;i++){const a=i*Math.PI/4+progress*.5;ellipse(ctx,p.x+Math.cos(a)*radius,p.y-s*.5+Math.sin(a)*radius*.6,s*.035,s*.035,'#fff0be');}
    }else if(e.type==='status'||e.type==='thaw'){
      const v=statusVisual(e.statusKind||'frozen'),radius=s*(.25+progress*.65);
      ellipse(ctx,p.x,p.y,radius,radius*.45,null,color,Math.max(.6,1.5*(1-progress)));
      if(e.type==='status')glyph(ctx,v.icon,p.x,p.y-s*(1+progress*.3),clamp(s*.5,12,20),color);
      for(let i=0;i<6;i++){
        const a=i*Math.PI/3+progress*.8,x=p.x+Math.cos(a)*radius,y=p.y-s*.4+Math.sin(a)*radius*.65;
        polygon(ctx,[{x,y:y-s*.07},{x:x+s*.035,y},{x,y:y+s*.07},{x:x-s*.035,y}],color);
      }
    }else if(e.type==='lifeLoss'){
      ellipse(ctx,p.x,p.y-s*.2,s*(.23+progress*.2),s*.12,null,color+'a0',1);
      glyph(ctx,'clock',p.x-s*.38,p.y-s*(1.15+progress*.7),clamp(s*.35,10,13),color);
    }else if(e.type==='miss'){
      ctx.font=`700 ${clamp(s*.4,9,12)}px system-ui,sans-serif`;ctx.textAlign='center';ctx.fillStyle=color;ctx.fillText('MISS',p.x,p.y-s*(.9+progress*.3));
    }else if(e.type==='wave'){
      const radius=(e.radius||1)*(.3+progress*.7);
      this.world(ctx,c=>{c.beginPath();c.arc(e.x,e.y,radius,0,Math.PI*2);c.strokeStyle=color;c.lineWidth=.08*(1-progress)+.015;c.stroke();c.beginPath();c.arc(e.x,e.y,radius*.76,0,Math.PI*2);c.strokeStyle=color+'66';c.lineWidth=.025;c.stroke();});
    }else if(e.type==='poison'){
      for(let i=0;i<5;i++){const a=i*2.4;ellipse(ctx,p.x+Math.cos(a)*s*.35,p.y-s*(.3+progress*.8)+Math.sin(a)*s*.15,s*.055*(1-progress)+.5,s*.07,color+'bd');}
    }else if(e.type==='leap'){
      ellipse(ctx,p.x,p.y,s*(.2+progress*.55),s*(.08+progress*.2),null,color,1.3);
      for(let i=0;i<4;i++){const x=p.x+(i-1.5)*s*.14;ctx.beginPath();ctx.moveTo(x,p.y-s*.2);ctx.quadraticCurveTo(x-s*.18,p.y-s*.6,x,p.y-s*(1-progress)*1.2);ctx.strokeStyle=color+'88';ctx.lineWidth=1;ctx.stroke();}
    }else if(e.type==='chain'){
      const from=this.screenAt(e.fromX,e.fromY);ctx.save();ctx.globalAlpha=alpha;ctx.strokeStyle=color;ctx.lineWidth=Math.max(1,s*.055);ctx.shadowBlur=8;ctx.shadowColor=color;
      ctx.beginPath();ctx.moveTo(from.x,from.y-s*.45);ctx.lineTo((from.x+p.x)/2+s*.1,(from.y+p.y)/2-s*.7);ctx.lineTo(p.x,p.y-s*.45);ctx.stroke();ctx.restore();
    }else if(e.type==='engulf'){
      const radius=(e.radius||.6)*s*(1-progress*.85);
      ellipse(ctx,p.x,p.y-s*.2,radius,radius*.5,'#75b75b44',color,Math.max(1,s*.06));
      for(let i=0;i<6;i++){
        const angle=i*Math.PI/3+progress*Math.PI;
        ellipse(ctx,p.x+Math.cos(angle)*radius,p.y-s*.2+Math.sin(angle)*radius*.5,s*.05,s*.05,color);
      }
    }else if(['explosion','spell','capture','spawn','death','release'].includes(e.type)) {
      const radius=(e.radius||.7)*s*(.3+progress);
      if(e.type==='spell'&&e.shape&&(e.shape.shape||e.shape.type)!=='global')this.world(ctx,c=>{
        const rect=(e.shape.shape||e.shape.type)==='rect';c.beginPath();
        if(rect)c.rect(e.x-e.shape.width/2,e.y-e.shape.height/2,e.shape.width,e.shape.height);
        else c.arc(e.x,e.y,e.shape.radius||.5,0,Math.PI*2);
        c.fillStyle=color+'18';c.fill();c.strokeStyle=color+'aa';c.lineWidth=.045;c.stroke();
      });
      else ellipse(ctx,p.x,p.y,radius,radius*.5,progress<.2?color+'44':null,color,Math.max(1,s*.07)*(1-progress));
      for(let i=0;i<8;i++) {
        const angle=i*Math.PI/4+(Number(e.id)||0),length=radius*(.4+progress*.8);
        const x=p.x+Math.cos(angle)*length,y=p.y+Math.sin(angle)*length*.5-s*progress*.35;
        ellipse(ctx,x,y,Math.max(.6,s*.05*(1-progress)),Math.max(.6,s*.05*(1-progress)),color);
      }
    } else if(e.type==='portal') {
      ellipse(ctx,p.x,p.y-s*.3,s*.55*(1-progress*.4),s*.85*(1-progress*.4),'#b8a3ff33',color,Math.max(1,s*.06));
    } else if(e.type==='healthBloom'||e.type==='blastArea') {
      this.world(ctx,c=>{
        const width=e.width||1.5,height=e.height||1.5;
        c.fillStyle=color+'22';c.strokeStyle=color;c.lineWidth=.035;
        c.translate(e.x,e.y);c.rotate(e.angle||0);
        c.beginPath();c.rect(-width/2,-height/2,width,height);c.fill();c.stroke();
      });
    } else if(e.type==='slash') {
      const direction=Math.atan2(e.dy||0,e.dx||1),spread=(e.angle||135)*Math.PI/180,radius=e.radius||.65;
      this.world(ctx,c=>{
        c.translate(e.x,e.y);c.rotate(direction);c.beginPath();c.moveTo(0,0);c.arc(0,0,radius,-spread/2+progress*.4,spread/2+progress*.4);c.closePath();
        c.fillStyle='#fff2c21c';c.fill();c.beginPath();c.arc(0,0,radius,-spread/2+progress*.4,spread/2+progress*.4);c.lineWidth=.1*(1-progress)+.015;c.strokeStyle=color;c.stroke();
        c.beginPath();c.arc(0,0,radius*.84,-spread*.38+progress*.4,spread*.4+progress*.4);c.strokeStyle='#fffdf1aa';c.lineWidth=.025;c.stroke();
      });
    } else if(e.type==='hit') {
      const radius=s*(.13+progress*.38);
      for(let i=0;i<6;i++){
        const angle=i*Math.PI/3+(String(e.id).length%3),length=radius*(.5+progress);
        ctx.beginPath();ctx.moveTo(p.x+Math.cos(angle)*length*.45,p.y-s*.5+Math.sin(angle)*length*.45);ctx.lineTo(p.x+Math.cos(angle)*length,p.y-s*.5+Math.sin(angle)*length);ctx.strokeStyle=color;ctx.lineWidth=Math.max(.7,s*.035*(1-progress));ctx.stroke();
      }
    } else if(e.type==='shield') {
      const y=p.y-s*.55;
      polygon(ctx,[{x:p.x,y:y-s*.7},{x:p.x+s*.48,y:y-s*.4},{x:p.x+s*.43,y:y+s*.2},{x:p.x,y:y+s*.62},{x:p.x-s*.43,y:y+s*.2},{x:p.x-s*.48,y:y-s*.4}],color+'18',color,Math.max(1,s*.04));
      ctx.beginPath();ctx.moveTo(p.x,y-s*.54);ctx.lineTo(p.x,y+s*.4);ctx.strokeStyle='#e3faff99';ctx.lineWidth=1;ctx.stroke();
    } else if(e.type==='heal') {
      ctx.fillStyle=color;ctx.fillRect(p.x-s*.06,p.y-s*(1.1+progress*.4),s*.12,s*.45);ctx.fillRect(p.x-s*.22,p.y-s*(.94+progress*.4),s*.44,s*.12);
    } else {
      const r=s*.18*(1+progress);
      polygon(ctx,[{x:p.x,y:p.y-s*.6-r},{x:p.x+r*.3,y:p.y-s*.6-r*.3},{x:p.x+r,y:p.y-s*.6},{x:p.x+r*.2,y:p.y-s*.6+r*.2},{x:p.x,y:p.y-s*.6+r},{x:p.x-r*.3,y:p.y-s*.6+r*.2},{x:p.x-r,y:p.y-s*.6}],color);
    }
    if(e.amount&&Number.isFinite(e.amount)) {
      ctx.font=`${e.critical?'800':'700'} ${clamp(s*(e.critical?.78:.65),10,e.critical?19:16)}px system-ui,sans-serif`;ctx.textAlign='center';ctx.fillStyle=color;ctx.strokeStyle='#193038';ctx.lineWidth=3;
      const rounded=Math.round(e.amount),text=e.type==='heal'?`+${rounded||'<1'}`:e.type==='lifeLoss'?`−${rounded||'<1'}`:String(rounded||'<1');
      ctx.strokeText(text,p.x,p.y-s*(1.15+progress*.7));ctx.fillText(text,p.x,p.y-s*(1.15+progress*.7));
    }
    ctx.restore();
  }

  placement(ctx,state,ui) {
    if(!ui.selectedCard&&!ui.spellSelected)return;
    const s=this.view.scale;
    const building=ui.selectedCard?.kind==='building'||String(ui.selectedCard?.raw?.type||'').toLowerCase()==='building';
    if(!ui.spellSelected||building) {
      const side=ui.side===1?1:0,base=this.map.bases[side];
      const viewerSide=ui.viewerSide===1?1:0;
      const buildings=(state?.units||[]).filter(u=>u.isBuilding&&u.alive!==false&&isEntityVisible(state,viewerSide,u,this.sightSources));
      const key=`${side}:`+buildings.map(b=>`${b.id}:${b.x}:${b.y}:${b.radius||.45}`).join('|');
      if(this.deploymentPreview?.key!==key) {
        // Reuse the actual placement predicate. This mask cannot accidentally
        // advertise the old half-map roads or a court blocked by a building.
        const path=new Path2D(),step=.2,radius=RULES.castleRange;
        const minX=Math.max(1,base.x-radius),maxX=Math.min(this.map.width-1,base.x+radius);
        const minY=Math.max(1,base.y-radius),maxY=Math.min(this.map.height-1,base.y+radius);
        for(let x=minX;x<maxX;x+=step)for(let y=minY;y<maxY;y+=step) {
          const w=Math.min(step,maxX-x),h=Math.min(step,maxY-y);
          if(!this.isDeployable({x:x+w/2,y:y+h/2},side,buildings))continue;
          if(![[x,y],[x+w,y],[x+w,y+h],[x,y+h]].every(([px,py])=>this.isDeployable({x:px,y:py},side,buildings)))continue;
          path.rect(x,y,w,h);
        }
        this.deploymentPreview={key,path};
      }
      this.world(ctx,c=>{
        c.fillStyle=side===0?'#8ce3ed35':'#f3a68f35';c.fill(this.deploymentPreview.path);
        c.beginPath();c.arc(base.x,base.y,RULES.castleRange,0,Math.PI*2);
        c.lineWidth=.035;c.strokeStyle=side===0?'#a5d9de85':'#e5ad9985';c.setLineDash([.16,.18]);c.stroke();
      });
    }
    const p=ui.placement;
    if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y))return;
    const point=this.screenAt(p),color=p.valid?'#b2edb6':'#f3ae82';
    const card=ui.selectedCard;
    let radius=ui.spellSelected?num(card?.raw?.stats?.range)/1000:num(card?.stats?.range)/1000;
    if(card?.range?.radius)radius=card.range.radius;
    if(radius>0&&radius<20) this.world(ctx,c=>{
      c.beginPath();c.arc(p.x,p.y,radius,0,Math.PI*2);c.fillStyle=p.valid?'#c1f2c81b':'#e6a78618';c.fill();c.lineWidth=.035;c.strokeStyle=p.valid?'#c5f3cc99':'#f2ac8c99';c.setLineDash([.13,.13]);c.stroke();
    });
    ellipse(ctx,point.x,point.y,s*.67,s*.3,color+'24',color,1.5);
    if(!ui.spellSelected&&card)this.unit(ctx,{id:'ghost',x:p.x,y:p.y,side:0,def:card,stats:card.stats,shots:0,statuses:[]},state,{},true);
    else {
      ctx.beginPath();ctx.moveTo(point.x-s*.4,point.y);ctx.lineTo(point.x+s*.4,point.y);ctx.moveTo(point.x,point.y-s*.2);ctx.lineTo(point.x,point.y+s*.2);ctx.strokeStyle=color;ctx.lineWidth=1.5;ctx.stroke();
    }
  }

  applyFog(state,side,sources) {
    if(!state)return;
    const {scale,ox,oy}=this.view;
    const key=`${side}:${scale}:${ox}:${oy}:`+sources.map(source=>`${source.x},${source.y},${source.radius}`).join('|');
    if(key!==this.fogKey) {
      paintFog(this.fog,this.view,sources);
      this.fogKey=key;
    }
    // Composite after every world layer, including labels and effects whose
    // visible centers could otherwise leak geometry into unseen terrain.
    this.ctx.save();this.ctx.setTransform(1,0,0,1,0,0);
    this.ctx.drawImage(this.fog,0,0);this.ctx.restore();
  }

  minimapView(canvas) {
    const bounds=canvas.getBoundingClientRect();
    const camera=new ArenaCamera(Math.max(1,Math.round(bounds.width)),Math.max(1,Math.round(bounds.height)),this.map);
    return {...camera.view,dpr:Math.min(2,globalThis.devicePixelRatio||1)};
  }
  minimapWorldAt(canvas,clientX,clientY) {
    const bounds=canvas.getBoundingClientRect();
    return unprojectPoint(this.minimapView(canvas),clientX-bounds.left,clientY-bounds.top);
  }

  drawMinimap(canvas,state,side=0,spectator=false) {
    if(!canvas||!state||this.destroyed)return;
    const view=this.minimapView(canvas),{width,height,dpr,scale,ox,oy}=view;
    const w=Math.round(width*dpr),h=Math.round(height*dpr);
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);
    this.drawTerrain(ctx,view);
    paintEnvironment(this,ctx,state,view);
    const project=p=>projectPoint(view,p);
    const sources=visibilitySources(state,side);
    const key=`${side}:${width}:${height}:${dpr}:`+sources.map(source=>`${source.x},${source.y},${source.radius}`).join('|');
    if(!spectator&&key!==this.minimapFogKey){paintFog(this.minimapFog,view,sources);this.minimapFogKey=key;}
    if(!spectator)ctx.drawImage(this.minimapFog,0,0,w,h,0,0,width,height);
    for(const node of state.nodes||[])if(spectator||isPointVisible(state,side,node,sources)) {
      const p=project(node),color=node.owner===0?TEAM[0]:node.owner===1?TEAM[1]:'#b6b69b';
      polygon(ctx,[{x:p.x,y:p.y-3},{x:p.x+3,y:p.y},{x:p.x,y:p.y+3},{x:p.x-3,y:p.y}],color);
    }
    for(const castle of state.castles||[])if(spectator?visibleInReplay(castle):isEntityVisible(state,side,castle,sources)) {
      const p=project(castle);ctx.fillStyle=TEAM[castle.side];ctx.fillRect(p.x-3,p.y-3,6,6);
    }
    for(const unit of state.units||[])if(spectator?visibleInReplay(unit):isEntityVisible(state,side,unit,sources)) {
      const p=project(unit);ellipse(ctx,p.x,p.y,1.8,1.8,TEAM[unit.side]);
    }
    const points=[[0,0],[this.view.width,0],[this.view.width,this.view.height],[0,this.view.height]].map(([x,y])=>project(this.camera.worldAt(x,y)));
    polygon(ctx,points,'#c5e9dc0c','#d5f0df',1);
  }

  draw(state=null,ui={}) {
    if(this.destroyed)return;
    if(state?.map&&state.map!==this.map)this.setMap(state.map);
    this.lastState=state;this.lastUI=ui;
    const ctx=this.ctx,{width:w,height:h,dpr,scale:s}=this.view;
    this.ensureBackground();
    ctx.setTransform(dpr,0,0,dpr,0,0);
    this.drawTerrain(ctx,this.view);
    const time=state?.time??((globalThis.performance?.now?.()||0)/1000);
    const viewerSide=ui.viewerSide===1?1:0;
    const sources=state?visibilitySources(state,viewerSide):[];
    this.sightSources=sources;
    const pointVisible=p=>ui.spectator||!state||isPointVisible(state,viewerSide,p,sources);
    const entityVisible=entity=>ui.spectator?visibleInReplay(entity):!state||isEntityVisible(state,viewerSide,entity,sources);
    if(this.image(SCENES[this.map.id].url))paintLandscape(ctx,this.map,this.view,time,state,entityVisible);
    paintEnvironment(this,ctx,state,this.view);
    if(state?.teams?.[viewerSide]?.deck?.includes('blade-of-the-crimson-moon')){
      if(isArenaNight(time)){
        ctx.fillStyle='#2019413b';
        ctx.fillRect(0,0,w,h);
      }
      for(const zone of this.map.shadowZones||[])this.groundField(ctx,{...zone,kind:'moon-shade',until:Infinity,
        shape:{shape:'circle',radius:zone.radius}},time,pointVisible(zone));
    }
    // River glints for the procedural fallback.
    for(let i=0;this.map.theme==='forest'&&!this.image(SCENES.verdant.url)&&i<12;i++) {
      const p=pathPoint(this.river,((time*.3+i*2.3)%pathLength(this.river))),q=this.screenAt(p);
      if(this.map.bases.some((_,side)=>this.isCourtyard(p,side)))continue;
      if(!pointVisible(p))continue;
      ellipse(ctx,q.x,q.y,s*.045,s*.025,'#c3fff6a0');
    }
    for(const trail of state?.trails||[])this.fireTrail(ctx,trail,time);
    for(const field of state?.fields||[])this.groundField(ctx,field,time,pointVisible(field));
    this.blessingTargets=this.blessingLinks(ctx,state,entityVisible);
    this.placement(ctx,state,ui);
    const nodes=state?.nodes?.length?state.nodes:this.map.nodes.map(n=>({...n,owner:null,progress:0}));
    const sprites=[],visibleUnitIds=new Set();
    for(let side=0;side<2;side++) {
      const castle=state?.castles?.find(c=>c.side===side);
      if(!state||castle&&entityVisible(castle))sprites.push({kind:'castle',side,value:castle,y:this.screenAt(this.map.bases[side]).y});
    }
    for(const node of nodes)if(pointVisible(node))sprites.push({kind:'node',value:node,y:this.screenAt(node).y});
    for(const unit of state?.units||[])if(unit.alive!==false&&unit.hp>0&&entityVisible(unit)){sprites.push({kind:'unit',value:unit,y:this.screenAt(unit).y});visibleUnitIds.add(unit.id);}
    sprites.sort((a,b)=>a.y-b.y);
    for(const sprite of sprites) {
      if(sprite.kind==='castle')this.castle(ctx,sprite.value,sprite.side,time);
      else if(sprite.kind==='node')this.node(ctx,sprite.value,time);
      else this.unit(ctx,sprite.value,state,ui);
    }
    for(const b of state?.projectiles||[])if(pointVisible(b))this.projectile(ctx,b,state);
    for(const e of state?.effects||[])if(pointVisible(e)&&(!e.unitId||visibleUnitIds.has(e.unitId)))this.effect(ctx,e,time);
    ctx.globalAlpha=1;
    if(this.shotTimes.size>400) {
      const alive=new Set((state?.units||[]).map(u=>u.id));
      for(const id of this.shotTimes.keys())if(!alive.has(id))this.shotTimes.delete(id);
    }
    // Delicate edge lines keep the artwork integrated with its surrounding HUD.
    const border=ctx.createLinearGradient(0,0,w,0);border.addColorStop(0,'#a8d6c000');border.addColorStop(.5,'#adddc425');border.addColorStop(1,'#a8d6c000');
    ctx.strokeStyle=border;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(w*.08,h-1);ctx.lineTo(w*.92,h-1);ctx.stroke();
    if(!ui.spectator)this.applyFog(state,viewerSide,sources);
  }
}

function visibleInReplay(u){
  return u.alive!==false&&!u.engulfedBy&&!u.banished&&!u.possessingId&&!u.parasitizingId&&!u.fusedInto;
}
