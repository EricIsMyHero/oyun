const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const{chromium}=require('playwright'),root=path.resolve(__dirname,'..'),prefix='/project/',mime={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.json':'application/json','.css':'text/css'};
const server=http.createServer(async(req,res)=>{try{const p=new URL(req.url,'http://localhost').pathname;if(!p.startsWith(prefix))return res.writeHead(404).end();const file=path.resolve(root,decodeURIComponent(p.slice(prefix.length)).replace(/\/$/,'/index.html'));if(!file.startsWith(root+path.sep))return res.writeHead(403).end();res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'}).end(await fs.readFile(file));}catch{res.writeHead(404).end();}});

(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  try{
    const page=await browser.newPage({viewport:{width:1280,height:900}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
    await page.goto('http://127.0.0.1:'+server.address().port+prefix+'arena/',{waitUntil:'domcontentloaded'});
    page.setDefaultTimeout(15000);
    await page.click('#quick-build');
    await page.selectOption('#star-level','4');
    await page.selectOption('#bot-style','adaptive');
    await page.evaluate(()=>{
      arenaApp.startMatch({arenaId:'lava'});
      const e=arenaApp.engine;
      e.deploy(0,0,e.pointOnRoute(0,0,5));
      e.step(421);
    });
    await page.click('#match-report');
    assert.equal(await page.locator('#report-content polyline').count(),2);
    assert.ok(await page.locator('#report-content tbody tr').count()>0);
    assert.ok(await page.locator('#report-content li').count()>0);
    await page.keyboard.press('Escape');
    await page.click('#watch-replay');
    await page.click('#replay-toggle');
    assert.equal(await page.evaluate(()=>arenaApp.engine.state.paused),true);
    assert.ok(!await page.locator('#hand-cards').isVisible());
    assert.equal(await page.locator('#replay-speed option').count(),5);
    await page.selectOption('#replay-speed','4');
    const seek=value=>page.locator('#replay-seek').evaluate((el,v)=>{
      el.value=v==='end'?el.max:v;el.dispatchEvent(new Event('change'));
    },value);
    await seek(10);
    await page.waitForFunction(()=>Math.abs(arenaApp.engine.time-10)<.001);
    await seek(2);
    await page.waitForFunction(()=>Math.abs(arenaApp.engine.time-2)<.001);
    await page.click('#replay-toggle');
    await page.keyboard.press('1');await page.keyboard.press('q');
    assert.equal(await page.evaluate(()=>arenaApp.selection),null);
    await page.waitForFunction(()=>arenaApp.engine.time>3);
    await page.setViewportSize({width:360,height:800});
    await page.click('#replay-report');
    await page.locator('#report-content .jump-replay').first().click();
    await page.waitForFunction(()=>!document.querySelector('#report-dialog').open);
    await page.click('#replay-report');
    await page.click('#report-dialog .dialog-close');
    await seek('end');
    await page.waitForFunction(()=>document.getElementById('replay-toggle').textContent==='Replay',null,{timeout:60000});
    await page.click('#replay-toggle');
    await page.waitForFunction(()=>arenaApp.engine.time>0&&arenaApp.engine.time<5);
    await page.click('#replay-exit');
    await page.click('#last-replay');
    await page.click('#replay-exit');
    await page.click('#start-match');
    assert.ok(await page.locator('#hand-cards').isVisible());
    assert.equal(await page.textContent('#enemy-castle-hp'),'?');
    assert.deepEqual(errors,[]);
    console.log('Replay, report, pause, seek, speed, input lock, mobile restart and live fog verified.');
  }finally{await browser.close();server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;server.close();});
