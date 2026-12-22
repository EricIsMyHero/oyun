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
    const select=page.locator('#bot-style');
    await select.waitFor();
    assert.equal(await select.inputValue(),'balanced');
    await page.click('#quick-build');
    const styles=['balanced','aggressor','guardian','economist','controller','countermaster','adaptive'];
    assert.deepEqual(await select.locator('option').evaluateAll(opts=>opts.map(o=>o.value)),styles);
    for(const style of styles){
      if(style==='controller')await page.setViewportSize({width:360,height:800});
      await select.selectOption(style);
      assert.ok(await page.locator('#bot-hint').textContent());
      assert.ok(await select.evaluate(el=>el.getBoundingClientRect().right<=innerWidth));
      await page.click('#start-match');
      assert.equal(await page.evaluate(()=>arenaApp.engine.botState.style),style);
      assert.equal(await page.textContent('#bot-label'),style.toUpperCase()+' · BOT');
      await page.evaluate(()=>arenaApp.returnToLobby());
    }
    await page.reload({waitUntil:'domcontentloaded'});
    await select.waitFor();
    assert.equal(await select.inputValue(),'adaptive');
    assert.deepEqual(errors,[]);
    console.log('Verified opponent selection, match HUD, mobile layout and saved preference.');
  }finally{await browser.close();server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;server.close();});
