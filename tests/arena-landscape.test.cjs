const test=require('node:test');
const assert=require('node:assert/strict');

const modules=Promise.all(['landscape','map','projection','scene-art'].map(name=>import('../arena/js/'+name+'.mjs')));

async function frame(id,time,{units=[],reduced=false,visible=()=>true,arena={},width=900}={}){
  const [{paintLandscape},{ARENAS},{framedView}]=await modules;
  const map=ARENAS[id],calls=[];
  let depth=0;
  const ctx=new Proxy({},{
    get(_,key){
      return (...args)=>{
        for(const value of args)if(typeof value==='number')assert.ok(Number.isFinite(value));
        if(key==='save')depth++;
        if(key==='restore')assert.ok(--depth>=0);
        calls.push([key,...args]);
        return {addColorStop(){}};
      };
    }
  });
  paintLandscape(ctx,map,framedView(map,width,800,20),time,{arena,units},visible,reduced);
  assert.equal(depth,0);
  return calls;
}

test('Ambient landmarks follow all terrain registration anchors',async()=>{
  const [{landscapePoint},,,{SCENES}]=await modules;
  for(const scene of Object.values(SCENES)){
    const k=scene.height/480;
    for(const [x,y,u,v] of scene.anchors){
      const [a,b]=landscapePoint(scene,x/k,y/k);
      assert.ok(Math.hypot(a*k-u,b*k-v)<1e-6);
    }
  }
});

test('Ambient frames are seekable and respect reduced motion on all maps',async()=>{
  const [,,,{SCENES}]=await modules;
  for(const id of Object.keys(SCENES)){
    const start=await frame(id,3);
    assert.notDeepEqual(start,await frame(id,4));
    assert.deepEqual(start,await frame(id,3));
    assert.deepEqual(await frame(id,3,{reduced:true}),await frame(id,4,{reduced:true}));
    assert.ok((await frame(id,3,{width:390})).length<=start.length);
  }
});

test('Cascade wakes reveal only visible ground units in the river',async()=>{
  const unit=Object.freeze({x:10,y:3,alive:true,hp:50,def:{combat:{movementType:'ground'}}});
  const render=options=>frame('waterfall',1,options);
  const baseline=await render({});
  assert.deepEqual(baseline,await render({units:[unit],visible:()=>false}));
  assert.deepEqual(baseline,await render({units:[{...unit,x:1},{...unit,alive:false},
    {...unit,statuses:[{kind:'airborne',until:2}]},{...unit,def:{combat:{movementType:'flying'}}}]}));
  assert.notDeepEqual(baseline,await render({units:[unit]}));
  assert.notDeepEqual(baseline,await render({arena:{surge:true}}));
});
