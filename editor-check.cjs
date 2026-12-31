// Run from the evidence folder with playwright-core and lz-string available.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const LZString = require('lz-string');
const { chromium } = require('playwright-core');

const [origin, tag, out = '.'] = process.argv.slice(2);
if (!origin || !['before','after'].includes(tag)) throw Error('Provide an editor URL, before or after, and a new output directory');
const spec = fs.readFileSync(path.join(__dirname, 'spec.json'), 'utf8').trim();
const data = JSON.parse(spec);
const base = new URL(origin);
const hash = '#/url/vega/' + LZString.compressToEncodedURIComponent(spec);
const link = new URL(hash, base).href;
fs.mkdirSync(out,{recursive:true});
const save = name => path.join(out,tag+'-'+name);
const fixed = tag === 'after';
const executablePath = process.env.CHROME;
(async()=>{
  const browser = await chromium.launch({executablePath, headless:true, timeout:160000,
    args:['--disable-background-networking','--disable-sync','--disable-extensions','--no-default-browser-check','--no-first-run','--disable-gpu','--renderer-process-limit=1']});
  let page;
  try {
    const context = await browser.newContext({viewport:{width:1250,height:875},deviceScaleFactor:2,locale:'en-US',colorScheme:'light'});
    page = await context.newPage();
    page.setDefaultTimeout(30000);
    const errors=[];
    page.on('pageerror',err=>errors.push(String(err)));
    // Allow the Editor origin and its pinned Monaco assets. Block external telemetry.
    await page.route('**/*',route=>{
      const u=new URL(route.request().url());
      if (u.href.startsWith('https://cdn.jsdelivr.net/npm/monaco-editor@0.55.1/min/vs/') || u.origin===base.origin || u.protocol==='data:' || u.protocol==='blob:')return route.continue();
      return route.abort();
    });
    await page.goto(link,{waitUntil:'domcontentloaded'});
    console.log(tag, 'Editor page loaded');
    const box = page.locator('.chart input[type=checkbox]').first();
    const canvas = page.locator('.chart canvas.marks').first();
    await box.waitFor({state:'visible'});
    if (!(await canvas.isVisible())) {
      await page.locator('.settings-button:visible').first().click();
      await page.locator('.settings input[name="renderer"][value="canvas"]').check();
      await page.locator('.settings-button:visible').first().click();
      await page.locator('.settings').waitFor({state:'hidden',timeout:8500});
    }
    // Start the experiment with Canvas already selected, as in a fresh page load.
    await page.reload({waitUntil:'domcontentloaded'});
    await canvas.waitFor({state:'visible', timeout:14000});
    console.log(tag,'Canvas visible');
    await page.waitForFunction(()=>window.VEGA_DEBUG?.view?.signal('showRed')===true);
    await page.locator('.monaco-editor .view-lines').first().waitFor({state:'visible', timeout:45000});
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForTimeout(500);
    const fresh=await page.evaluate(()=>{
      const view=window.VEGA_DEBUG.view;
      window.recordedHits=[];
      view.addEventListener('pointermove',(event, item)=>window.recordedHits.push(item?.datum?.color || null));
      return {spec:window.VEGA_DEBUG.vegaSpec, renderer:view.renderer()};
    });
    assert.equal(fresh.renderer,'canvas');
    assert.deepEqual(fresh.spec,data);
    const rows=[];
    for (const [i,show] of [true,false,true,false].entries()){
      if(i) await box.click();
      await page.waitForFunction(s=>VEGA_DEBUG.view.signal('showRed')===s && VEGA_DEBUG.view.data('squares').length===(s?2:1),show);
      assert.equal(await box.isChecked(),show);
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      const initialPixel = await canvas.evaluate(c=>Array.from(c.getContext('2d').getImageData(c.width>>1,c.height>>1,1,1).data));
      const pos=await canvas.boundingBox();
      await page.mouse.move(pos.x-5,pos.y-5);
      await page.evaluate(()=>{window.recordedHits.length=0;});
      await page.mouse.move(pos.x+pos.width/2,pos.y+pos.height/2);
      await page.waitForFunction(()=>window.recordedHits.length>0);
      const sample=await canvas.evaluate(async c=>{
        const v=VEGA_DEBUG.view;
        const pixel=Array.from(c.getContext('2d').getImageData(c.width>>1,c.height>>1,1,1).data);
        const hit=window.recordedHits.at(-1);
        const rows=v.data('squares').map(r=>r.color);
        const svg=await v.toSVG();
        const doc=new DOMParser().parseFromString(svg,'image/svg+xml');
        const fills=[...doc.querySelectorAll('[fill]')].map(e=>e.getAttribute('fill')).filter(f=>['red','blue'].includes(f)).sort();
        return {rows,pixel,hit,fills,svg};
      });
      const {svg,...state}=sample;
      fs.writeFileSync(save(i+'.svg'),svg+'\n');
      console.log(tag,i,show,JSON.stringify(state));
      const color=(!show&&fixed)?'blue':'red';
      assert.deepEqual([...state.rows].sort(),show?['blue','red']:['blue']);
      assert.deepEqual(state.pixel,color==='red'?[255,0,0,255]:[0,0,255,255]);
      assert.deepEqual(initialPixel,state.pixel);
      assert.equal(state.hit,color);
      assert.deepEqual(state.fills,color==='red'?['blue','red']:['blue']);
      rows.push({step:i,showRed:show,...state});
      const chart=page.locator('.chart').filter({has:page.locator('canvas.marks')}).first();
      await chart.screenshot({path:save(i+'.png'),animations:'disabled'});
      if (i===1){
        await page.screenshot({path:save('editor.png'),scale:'css',animations:'disabled'});
      }
    }
    const result={browser:browser.version(),render:'canvas',deviceScaleFactor:2,rows,errors};
    fs.writeFileSync(save('results.json'),JSON.stringify(result,null,2)+'\n');
    assert.deepEqual(errors,[]);
  } catch(e) {
    if(page){
      console.error((await page.locator('body').innerText()).slice(0,440));
      await page.screenshot({path:save('diagnostic.png'),timeout:22000}).catch(()=>{});
    }
    throw e;
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
