const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const{chromium}=require('playwright'),root=path.resolve(__dirname,'..'),prefix='/project/',mime={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.json':'application/json','.css':'text/css'};
const server=http.createServer(async(req,res)=>{try{const p=new URL(req.url,'http://localhost').pathname;if(!p.startsWith(prefix))return res.writeHead(404).end();const file=path.resolve(root,decodeURIComponent(p.slice(prefix.length)).replace(/\/$/,'/index.html'));if(!file.startsWith(root+path.sep))return res.writeHead(403).end();res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'}).end(await fs.readFile(file));}catch{res.writeHead(404).end();}});

(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  try{
    for(const width of [390,1280]){
      const page=await browser.newPage({viewport:{width,height:width===390?844:900},reducedMotion:width===390?'reduce':'no-preference'});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
      await page.goto('http://127.0.0.1:'+server.address().port+prefix+'arena/',{waitUntil:'domcontentloaded'});
      await page.click('#quick-build');

      await page.waitForFunction(()=>[...arenaApp.renderer.images].filter(([u])=>u.includes('/assets/')).every(([,i])=>i.loaded));
      for(const id of ['verdant','waterfall','lava','swamp','prison']){
        const report=await page.evaluate(async id=>{
          const a=arenaApp;
          if(!a.startMatch({arenaId:id}))throw Error(id);
          const e=a.engine,r=a.renderer;
          e.setPaused(true);
          const {isEntityVisible,visibilitySources}=await import('./js/vision.mjs');
          for(let i=0;i<48;i++){
            const p=e.pointOnRoute(0,0,3+i*.42);
            e.spawn(a.catalog.byId.get('hammies'),i%2,p,0,{count:1,positions:[p]});
          }
          e._separation();
          if(!e.scanner)throw Error("Rust scanner unavailable");
          const sources=visibilitySources(e.state,0);
          const visible=e.units.filter(u=>isEntityVisible(e.state,0,u,sources)).length;
          const samples=[],intervals=[];
          // Measure the actual application animation loop, one draw per frame.
          const original=r.draw,mini=r.drawMinimap;
          let start,previous;
          r.draw=function(...args){
            start=performance.now();
            e.state.time=10+intervals.length/30;
            if(previous!==undefined)intervals.push(start-previous);
            previous=start;
            return original.apply(this,args);
          };
          r.drawMinimap=function(...args){
            mini.apply(this,args);
            samples.push(performance.now()-start);
          };
          // Check the same camera crop with and without the cache.
          const canvas=document.createElement('canvas');
          canvas.width=r.canvas.width;canvas.height=r.canvas.height;
          const context=canvas.getContext('2d');
          context.scale(r.view.dpr,r.view.dpr);
          r.ensureBackground();
          r.paintTerrain(context,r.view);
          const reference=canvas.toDataURL();
          r.drawTerrain(context,r.view);
          r.drawTerrain(context,r.view);
          if(canvas.toDataURL()!==reference)throw Error('Terrain changed on '+id);
          for(let i=0;i<90&&samples.length<68;i++)await new Promise(requestAnimationFrame);
          if(samples.length<68)throw Error("Animation loop stalled");
          r.draw=original;r.drawMinimap=mini;
          const sorted=values=>values.slice(-60).sort((a,b)=>a-b);
          const cost=sorted(samples),frames=sorted(intervals);
          return {visible,median:cost[29],p95:cost[56],interval:frames[29],tail:frames[56],overflow:document.documentElement.scrollWidth-innerWidth};
        },id);
        console.log(width,id,report.visible,report.median.toFixed(2),report.p95.toFixed(2),report.interval.toFixed(2),report.tail.toFixed(2),report.overflow);
        assert.ok(report.visible>=24&&report.visible<=48);
        assert.equal(report.overflow,0);
      }
      assert.deepEqual(errors,[]);
      await page.close();
    }
  }finally{await browser.close();server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;server.close();});
