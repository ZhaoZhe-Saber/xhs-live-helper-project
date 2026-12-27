import { strict as assert } from 'node:assert';import{createRequire}from'node:module';import{readFile,writeFile,mkdir}from'node:fs/promises';import{fileURLToPath}from'node:url';import path from'node:path';
const require=createRequire(import.meta.url),{chromium}=require(process.env.M0_PLAYWRIGHT),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),ext=process.env.QF_PACKAGE_EXTENSION||path.join(root,'extension');
let ctx,popup,bridge,control,screen,cdp,id;const cases=[];const popupErrors=[];let fixture='';
async function test(name,fn){console.log('TEST',name);let timer;try{await Promise.race([fn(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('test timeout')),80000);})]);cases.push({name,pass:true});console.log('PASS',name);}catch(e){cases.push({name,pass:false,error:String(e)});console.error('FAIL',name,e);}finally{clearTimeout(timer);}}
const product=(seq,id)=>`<div class="goods-card"><div class="goods-card__info-row"><input class="d-text" value="${seq}"><section><span class="product-name">复古银链${seq}号项链</span><span>商品ID：${id}</span></section></div><div class="goods-card__action-row"><button onclick="this.textContent='结束讲解';this.nextElementSibling.textContent='弹卡中 (15s)';window.clicks++">讲解</button><div class="goods-card__action-btn" onclick="this.textContent='弹卡中 (15s)';window.clicks++">弹卡</div></div></div>`;
const css='<style>body{width:1250px}.goods-card{padding:10px;border:1px solid #ccc}.goods-card__info-row,.goods-card__action-row{display:flex;gap:12px}.product-name{display:block;width:500px}input{width:34px}.goods-card__action-btn,button{padding:10px;display:inline-block}#dialog{padding:10px;position:fixed;top:450px;left:300px;background:white}</style>';
const html=()=>`<!doctype html><meta charset="utf-8">${css}<div class="user-info-wrapper"><span class="store-name">测试店铺</span></div><header><span id="liveText">已开播2分10秒</span><span>开播时间12月1日00:00:00</span></header>${product(19,'abcdef000019')}${product(35,'abcdef000035')}<aside id="dialog" class="qianfan-lottery-drawer" hidden><h2>直播抽奖</h2><p>参与条件设置　奖品类型　抽奖口令　奖品名称　奖品个数　抽奖时间　过滤设置</p><input id="prize" value="用户已配置奖品"><button id="lottery" onclick="window.lotteryClicks++;const el=document.createElement('div');el.setAttribute('role','alert');el.textContent='抽奖发起成功';document.body.append(el)">确定发起</button><button id="lottery-close" aria-label="关闭" onclick="document.getElementById('dialog').hidden=true">关闭</button></aside><script>window.clicks=0;window.lotteryClicks=0;</script>`;
async function message(type,data={}){return bridge.evaluate(m=>chrome.runtime.sendMessage({to:'background',...m}),{type,...data});}
async function targetId(page){const c=await ctx.newCDPSession(page);const r=await c.send('Target.getTargetInfo');await c.detach();return r.targetInfo.targetId;}
async function tabId(page){return bridge.evaluate(async url=>(await chrome.tabs.query({})).find(t=>t.url===url||t.url===url.split('#')[0]||t.url?.startsWith(url.split('#')[0]+'#'))?.id,page.url());}
async function foreground(page){const tid=await tabId(page);await bridge.evaluate(async id=>{const t=await chrome.tabs.get(id);await chrome.windows.update(t.windowId,{focused:true});await chrome.tabs.update(id,{active:true});},tid);return tid;}
async function content(tab,type,extra={}){return bridge.evaluate(async args=>chrome.tabs.sendMessage(args.tab,{to:'content',type:args.type,...args.extra},{frameId:0}),{tab,type,extra});}
async function poll(fn,timeout=15000){const end=Date.now()+timeout;while(Date.now()<end){const value=await fn();if(value)return value;await new Promise(resolve=>setTimeout(resolve,120));}throw Error('poll timeout');}
try{
 await mkdir(path.join(root,'temp'),{recursive:true});ctx=await chromium.launchPersistentContext('',{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,timeout:15000,ignoreDefaultArgs:['--disable-extensions','--disable-background-timer-throttling','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding'],args:['--enable-unsafe-extension-debugging','--disable-audio-output','--no-first-run']});
 await ctx.route('**/*',r=>r.request().url().startsWith('chrome-extension://')?r.continue():r.fulfill({contentType:'text/html; charset=utf-8',body:new URL(r.request().url()).pathname.startsWith('/iframe/')?'<!doctype html><span>直播中</span>':html()}));
 cdp=await ctx.browser().newBrowserCDPSession();console.log('Chrome ready');id=(await cdp.send('Extensions.loadUnpacked',{path:ext})).id;console.log('Extension loaded',id);
 popup=await ctx.newPage();popup.on('pageerror',e=>popupErrors.push(String(e)));await popup.goto(`chrome-extension://${id}/sidepanel.html`);await popup.waitForSelector('#bind');await popup.waitForFunction(()=>globalThis.__SIDEPANEL_READY__===true);
 bridge=await ctx.newPage();await bridge.goto(`chrome-extension://${id}/sidepanel.html`);await bridge.waitForSelector('#bind');
 await bridge.evaluate(()=>chrome.storage.local.set({autoModel:false}));
 control=await ctx.newPage();await control.goto('https://ark.xiaohongshu.com/live_center_control');screen=await ctx.newPage();await screen.goto('https://ark.xiaohongshu.com/iframe/live_screen/operation?roomId=TEST_ROOM_ID_001');
 await test('side panel loads actual MV3 and defaults to no real clicks',async()=>{const r=await message('state');assert.equal(r.ok,true);assert.equal(r.data.runtime.enabled,false);assert.equal(r.data.acceptance.productClicks,false);assert.equal(r.data.acceptance.lotteryClicks,false);});
 await test('the control page offers connection and reads exact product sequence and ID',async()=>{await foreground(control);await popup.locator('#bind').click();const s=await poll(async()=>{const r=await message('state');return r?.data?.binding?.account?r.data:null;});assert.equal(s.runtime.products.length,2);assert.equal(s.runtime.products[0].seq,19);assert.equal(s.runtime.products[0].id,'abcdef000019');});
 await test('aliases save by ID and reject conflicts',async()=>{let r=await message('aliases',{aliases:{abcdef000019:['链子'],abcdef000035:['链子']}});assert.equal(r.ok,false);r=await message('aliases',{aliases:{abcdef000019:['链子'],abcdef000035:['耳环']}});assert.equal(r.ok,true);const cmd=(await message('test',{text:'换到链子'})).data;assert.equal(cmd.product.id,'abcdef000019');});
 await test('rules validate editable weekday/time and render preview',async()=>{let r=await message('rules',{rules:[{id:'one',days:[4],time:'18:37',enabled:true}]});assert.equal(r.ok,true);const s=(await message('state')).data;assert.equal(s.rules.length,1);assert.equal(s.next[0].ruleId,'one');r=await message('rules',{rules:[{id:'bad',days:[9],time:'26:00',enabled:true}]});assert.equal(r.ok,false);});
 await test('session confirmation rejects unconfirmed request and accepts live paired pages',async()=>{await foreground(screen);let r=await message('verify',{consent:false});assert.equal(r.ok,false);r=await message('verify',{consent:true});assert.equal(r.ok,true,r.message);const s=(await message('state')).data;assert.equal(s.runtime.session.room,'TEST_ROOM_ID_001');assert.ok(s.runtime.session.startLabel);});
 await test('two live screen tabs: the active tab wins, stale other-screen binding is not used',async()=>{
   const screen2=await ctx.newPage();await screen2.goto('https://ark.xiaohongshu.com/iframe/live_screen/operation?roomId=TEST_ROOM_ID_001');const screen2Id=await tabId(screen2);
   await foreground(screen2);let r=await message('verify',{consent:true});assert.equal(r.ok,true,r.message);
   let s=(await message('state')).data;assert.equal(s.runtime.screenTab,screen2Id);
   await foreground(screen);r=await message('verify',{consent:true});assert.equal(r.ok,true,r.message);
   s=(await message('state')).data;assert.equal(s.runtime.screenTab,await tabId(screen));
   await screen2.close();
 });
 await test('data-probe reads a SKU table through all-frame content probe',async()=>{
   await screen.evaluate(()=>{document.body.insertAdjacentHTML('beforeend','<table id="probe-table"><thead><tr><th>购物袋序号</th><th>基础信息</th><th>支付金额</th><th>商品曝光人数</th><th>商品点击人数</th><th>支付人数</th></tr></thead><tbody><tr><td>19</td><td>商品ID：abcdef000019</td><td>¥12.00</td><td>20</td><td>7</td><td>0</td></tr></tbody></table>');});
   try{const r=await message('data-probe');assert.equal(r.ok,true,r.message);const row=(r.data.bySku||[]).find(x=>x.id==='abcdef000019');assert.ok(row,'SKU row parsed '+JSON.stringify(r.data.bySku)+' '+JSON.stringify(r.data.debugs));assert.equal(row.seq,19);assert.equal(row.metrics.exposure,20);assert.equal(row.metrics.click,7);assert.equal(row.metrics.amount,12);}finally{await screen.evaluate(()=>document.querySelector('#probe-table')?.remove());}
  });
 await test('data-probe reads a SKU table inside a same-origin iframe after frame injection',async()=>{
   await screen.evaluate(()=>{const f=document.createElement('iframe');f.id='probe-frame';f.srcdoc='<table id="frame-header"><thead><tr><th>购物袋序号</th><th>基础信息</th><th>售价</th><th>支付金额</th><th>售出/库存</th><th>支付人数</th><th>商品曝光人数</th><th>商品点击人数</th><th>商品曝光-点击率</th><th>商品点击-支付率</th><th>退款金额</th><th>退款率</th></tr></thead></table><table id="frame-body"><tbody><tr><td>35</td><td>商品ID：abcdef000035</td><td>19.9</td><td>¥9.00</td><td>1/10</td><td>1</td><td>30</td><td>8</td><td>26.67%</td><td>12.5%</td><td>0</td><td>0%</td></tr></tbody></table>';document.body.append(f);});
   await screen.waitForFunction(()=>document.querySelector('#probe-frame')?.contentDocument?.querySelector('#frame-header'));
   await screen.evaluate(()=>{const d=document.querySelector('#probe-frame').contentDocument;document.body.insertAdjacentHTML('beforeend',d.querySelector('#frame-header').outerHTML.replace('frame-header','top-dup-header')+d.querySelector('#frame-body').outerHTML.replace('frame-body','top-dup-body'));});
   try{const r=await message('data-probe');assert.equal(r.ok,true,r.message);assert.equal((r.data.bySku||[]).filter(x=>x.seq===35).length,1,'duplicate frame SKU should be merged');const row=(r.data.bySku||[]).find(x=>x.id==='abcdef000035'||x.seq===35);assert.ok(row,'iframe SKU row parsed '+JSON.stringify(r.data.debugs));assert.equal(row.metrics.exposure,30);assert.equal(row.metrics.click,8);assert.equal(row.metrics.amount,9);}
   finally{await screen.evaluate(()=>{document.querySelector('#probe-frame')?.remove();document.querySelector('#top-dup-header')?.remove();document.querySelector('#top-dup-body')?.remove();});}
 });
 await test('side panel renders the required workflow, product table and schedule editor',async()=>{
   await foreground(popup);
   await popup.waitForFunction(()=>document.querySelector('#connect-hint').textContent.includes('本场已确认'));
   assert.equal(await popup.locator('#bind').count(),1);
   assert.equal(await popup.locator('#model').count(),1);
   assert.equal(await popup.locator('#enable-products').count(),1);
   assert.equal(await popup.locator('#enable-lottery').count(),1);
   assert.equal(await popup.locator('#logs').count(),1);
   await popup.locator('#lottery-config').evaluate(e=>e.open=true);await popup.locator('#more').evaluate(e=>e.open=true);
   await popup.waitForSelector('#products .product-row');
   assert.equal(await popup.locator('#products .product-row').count(),2);
   assert.ok(await popup.locator('#rules .rule').count()>=1);
   await popup.locator('#product-search').fill('35');
   await popup.waitForFunction(()=>document.querySelectorAll('#products .product-row').length===1);
   assert.match(await popup.locator('#products .product-row').first().textContent(),/35/);
   await popup.locator('#product-search').fill('');
 });
 await test('side panel renders at 400x900 without horizontal scroll or UI errors',async()=>{
   await popup.setViewportSize({width:400,height:900});
   await popup.locator('#lottery-config').evaluate(e=>e.open=true);await popup.locator('#more').evaluate(e=>e.open=true);
   await popup.waitForTimeout(300);
   assert.deepEqual(popupErrors,[]);
   assert.equal(await popup.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),true);
   await popup.screenshot({path:path.join(root,'sidepanel-preview.png'),fullPage:true});
 });
 await test('dry automation starts only after gate and leaves all business buttons untouched',async()=>{const r=await message('start');assert.equal(r.ok,true,r.message);assert.equal((await message('state')).data.runtime.enabled,true);assert.equal(await control.evaluate(()=>clicks+lotteryClicks),0);});
 await test('service worker restart restores the confirmed session',async()=>{
   const targets=await cdp.send('Target.getTargets');const sw=targets.targetInfos.find(t=>t.type==='service_worker'&&t.url.includes(id));
   assert.ok(sw,'service worker target');
   await cdp.send('Target.closeTarget',{targetId:sw.targetId});
   await popup.waitForTimeout(2000);
   const s=(await message('state')).data;
   assert.equal(s.runtime.enabled,true);assert.equal(s.runtime.session?.room,'TEST_ROOM_ID_001');
   assert.ok(s.logs.some(entry=>entry.text.includes('从浏览器休眠中恢复')),JSON.stringify(s.logs.slice(0,3)));
 });
 await test('incomplete rows do not block trial start, alias saving or a valid preview',async()=>{
   await control.locator('.goods-card').last().evaluate(row=>{
     const extra=row.cloneNode(true);extra.id='incomplete';extra.querySelector('input').value='1';
     extra.querySelector('.product-name').textContent='缺ID商品';extra.querySelector('.product-name').nextElementSibling.remove();row.after(extra);
   });
   try{
     assert.equal((await message('refresh')).ok,true);
     assert.deepEqual((await message('state')).data.runtime.productRead,{total:3,incomplete:1});
     assert.equal((await message('start')).ok,true);
     assert.equal((await message('aliases',{aliases:{abcdef000019:['银链']}})).ok,true);
     assert.equal((await message('test',{text:'换到1号'})).data.reason,'incomplete-product');
     assert.equal((await message('test',{text:'换到19号'})).data.type,'switch');
   }finally{await control.locator('#incomplete').evaluate(e=>e.remove());await message('refresh');}
 });
 const controlId=await tabId(control);
 const snapshot=(await content(controlId,'snapshot',{full:true})).data;
 await test('page executor refuses missing/expired authorization',async()=>{const r=await content(controlId,'execute',{kind:'switch',boot:snapshot.boot,token:'bad',product:{id:'abcdef000019',seq:19},allowWrite:true});assert.equal(r.ok,false);assert.equal(await control.evaluate(()=>clicks),0);});
 const arm=async(flags={})=>{await content(controlId,'arm',{token:'test-token',account:snapshot.account,startLabel:snapshot.startLabel,...flags});};
 await test('dry page product switch does not click',async()=>{await arm();const r=await content(controlId,'execute',{kind:'switch',boot:snapshot.boot,token:'test-token',product:{id:'abcdef000019',seq:19},allowWrite:false});assert.equal(r.ok,true);assert.equal(r.dry,true);assert.equal(await control.evaluate(()=>clicks),0);});
 await test('unaccepted real click explicitly blocked',async()=>{await arm();const r=await content(controlId,'execute',{kind:'switch',boot:snapshot.boot,token:'test-token',product:{id:'abcdef000019',seq:19},allowWrite:true});assert.equal(r.ok,false);assert.equal(await control.evaluate(()=>clicks),0);});
 await test('product ID recheck refuses stale sequence',async()=>{await control.locator('input.d-text').first().fill('42');await arm();const r=await content(controlId,'execute',{kind:'switch',boot:snapshot.boot,token:'test-token',product:{id:'abcdef000019',seq:19},allowWrite:false});assert.equal(r.ok,false);await control.locator('input.d-text').first().fill('19');});
 await test('local mock only: one explain click auto-shows card and loop does not double-click',async()=>{
   await arm({productsAccepted:true});let r=await content(controlId,'execute',{kind:'switch',boot:snapshot.boot,token:'test-token',product:{id:'abcdef000019',seq:19},allowWrite:true});assert.equal(r.ok,true,r.message);assert.equal(await control.evaluate(()=>clicks),1);
   await arm({productsAccepted:true});r=await content(controlId,'execute',{kind:'card',boot:snapshot.boot,token:'test-token',product:{id:'abcdef000019',seq:19},allowWrite:true});assert.equal(r.waiting,true);assert.equal(await control.evaluate(()=>clicks),1);
   await arm({productsAccepted:true});r=await content(controlId,'execute',{kind:'card',boot:snapshot.boot,token:'test-token',product:{id:'abcdef000019',seq:19},allowWrite:true});assert.equal(r.waiting,true);assert.equal(await control.evaluate(()=>clicks),1);
 });
 await test('observed one-click explain automatically shows card without second click',async()=>{
   const first=await control.locator('.goods-card').first().evaluate(e=>({label:e.querySelector('button').textContent,card:e.querySelector('.goods-card__action-btn').textContent}));
   assert.equal(first.label,'结束讲解');assert.ok(first.card.startsWith('弹卡中'));assert.equal(await control.evaluate(()=>clicks),1);
 });
 await test('an already-explaining target is reported as untouched in dry run',async()=>{
   await arm();const r=await content(controlId,'execute',{kind:'switch',boot:snapshot.boot,token:'test-token',product:{id:'abcdef000019',seq:19},allowWrite:false});
   assert.equal(r.dry,true);assert.equal(r.already,true);assert.match(r.message,/已在讲解，未点击/);assert.equal(await control.evaluate(()=>clicks),1);
 });
 await test('explain transition without card confirmation is accepted for the card loop',async()=>{
   await control.locator('.goods-card').first().locator('button').evaluate(e=>{e.textContent='讲解';e.nextElementSibling.textContent='弹卡';e.setAttribute('onclick',"this.textContent='结束讲解';window.clicks++");});
   await arm({productsAccepted:true});const before=await control.evaluate(()=>clicks);
   const r=await content(controlId,'execute',{kind:'switch',boot:snapshot.boot,token:'test-token',product:{id:'abcdef000019',seq:19},allowWrite:true});
   assert.equal(r.ok,true,r.message);assert.equal(r.cardAutomaticallyShown,false);
   assert.equal(await control.evaluate(()=>clicks),before+1);
   await control.locator('.goods-card').first().locator('button').evaluate(e=>e.setAttribute('onclick',"this.textContent='结束讲解';this.nextElementSibling.textContent='弹卡中 (15s)';window.clicks++"));
 });
 await test('card loop re-finds 弹卡 and clicks once with a short lock',async()=>{
   const row=control.locator('.goods-card').first(),card=row.locator('.goods-card__action-btn');
   await card.evaluate(e=>e.textContent='弹卡');
   const before=await control.evaluate(()=>clicks);
   await arm({productsAccepted:true});
   const r=await content(controlId,'execute',{kind:'card',boot:snapshot.boot,token:'test-token',product:{id:'abcdef000019',seq:19},allowWrite:true});
   assert.equal(r.ok,true,r.message);assert.equal(await control.evaluate(()=>clicks),before+1,`${JSON.stringify(r)} clicks=${await control.evaluate(()=>clicks)} before=${before}`);
   await arm({productsAccepted:true});
   const again=await content(controlId,'execute',{kind:'card',boot:snapshot.boot,token:'test-token',product:{id:'abcdef000019',seq:19},allowWrite:true});
   assert.equal(again.waiting,true);assert.equal(await control.evaluate(()=>clicks),before+1);
   await card.evaluate(e=>e.textContent='弹卡中 (15s)');
 });
 await test('card label variants 发卡片 and non-contiguous 弹卡 are found',async()=>{
   const card=control.locator('.goods-card').first().locator('.goods-card__action-btn');
   for(const text of ['发卡片','弹个卡']){
     await card.evaluate((e,value)=>e.textContent=value,text);
     await control.waitForTimeout(1600);
     const before=await control.evaluate(()=>clicks);
     await arm({productsAccepted:true});
     const r=await content(controlId,'execute',{kind:'card',boot:snapshot.boot,token:'test-token',product:{id:'abcdef000019',seq:19},allowWrite:true});
     assert.equal(r.ok,true,r.message);assert.ok(r.clickedAt,`${text} ${JSON.stringify(r)}`);
     assert.equal(await control.evaluate(()=>clicks),before+1,text);
   }
   await card.evaluate(e=>e.textContent='弹卡中 (15s)');
 });
 await test('a unique floating 弹卡 button is found when the row action is missing',async()=>{
   const row1=control.locator('.goods-card').nth(0),row2=control.locator('.goods-card').nth(1);
   await row2.locator('.goods-card__action-btn').evaluate(e=>e.textContent='弹卡中 (15s)');
   const kept=await row1.locator('.goods-card__action-btn').evaluate(e=>{const html=e.outerHTML;e.remove();document.body.insertAdjacentHTML('beforeend','<div id="floating-card" class="goods-card__action-btn" onclick="this.textContent=\'弹卡中 (15s)\';window.clicks++">弹卡</div>');return html;});
   try{
     const before=await control.evaluate(()=>clicks);
     await control.waitForTimeout(1600);
     await arm({productsAccepted:true});
     const r=await content(controlId,'execute',{kind:'card',boot:snapshot.boot,token:'test-token',product:{id:'abcdef000019',seq:19},allowWrite:true});
     assert.equal(r.ok,true,r.message);assert.ok(r.clickedAt,JSON.stringify(r));assert.equal(await control.evaluate(()=>clicks),before+1);
   }finally{
     await control.locator('#floating-card').evaluate(e=>e.remove());
     await row1.locator('.goods-card__action-row').evaluate((e,html)=>e.insertAdjacentHTML('beforeend',html),kept);
     await row2.locator('.goods-card__action-btn').evaluate(e=>e.textContent='弹卡');
   }
 });
 await test('unknown previous draw blocks final click even in synthetic authorized branch',async()=>{
   await control.locator('#dialog').evaluate(e=>e.hidden=false);
   await control.locator('#dialog').evaluate(e=>e.insertAdjacentHTML('beforeend','<div id="pending">抽奖进行中</div>'));
   await arm({lotteryAccepted:true});const r=await content(controlId,'execute',{kind:'lottery',boot:snapshot.boot,token:'test-token',allowWrite:true});
   assert.equal(r.skipped,true);assert.equal(await control.evaluate(()=>lotteryClicks),0);
   await control.locator('#pending').evaluate(e=>e.remove());
 });
 await test('observed 确定发起 drawer is found without depending on a dialog role or vendor class',async()=>{
   await control.locator('#dialog').evaluate(e=>e.hidden=false);
   const r=await message('lottery-check');assert.equal(r.ok,true,r.message);
   assert.equal(r.data.lottery.ready,true);assert.equal(r.data.lottery.buttonLabel,'确定发起');assert.equal(r.data.lottery.location,'top');
   assert.equal(r.data.clicked,false);assert.equal(await control.evaluate(()=>lotteryClicks),0);
 });
 await test('empty required lottery field is reported by name and never submitted',async()=>{
   await control.locator('#prize').evaluate(e=>{e.required=true;e.value='';e.setAttribute('aria-label','奖品名称');});
   const r=await message('lottery-check');assert.equal(r.ok,true,r.message);assert.equal(r.data.lottery.ready,false);assert.match(r.data.lottery.reason,/必填项未填/);assert.match(r.data.lottery.reason,/奖品名称/);
   await arm({lotteryAccepted:true});const x=await content(controlId,'execute',{kind:'lottery',boot:snapshot.boot,token:'test-token',allowWrite:true});
   assert.equal(x.skipped,true);assert.match(x.message||'',/必填项未填/);assert.match(x.message||'',/奖品名称/);assert.equal(await control.evaluate(()=>lotteryClicks),0);
   await control.locator('#prize').evaluate(e=>{e.required=false;e.value='用户已配置奖品';e.removeAttribute('aria-label');});
  });
 await test('empty default lottery drawer is auto-filled with operator template then submitted once',async()=>{
   const beforeClicks=await control.evaluate(()=>lotteryClicks);
   const html='<div id="auto-lottery-test"><label><input type="radio" name="q-condition" value="follow" checked>关注主播</label><label><input type="radio" name="q-condition" value="code">输入口令</label><label><input type="radio" name="q-prize-type" value="real" checked>实物奖品</label><label><input type="radio" name="q-prize-type" value="virtual">虚拟奖品</label><label><input type="radio" name="q-duration" value="1" checked>1分钟</label><label><input type="radio" name="q-duration" value="10">10分钟</label><label><input type="radio" name="q-filter" value="none" checked>不过滤</label><label><input type="radio" name="q-filter" value="yes">过滤</label><label for="auto-code">抽奖口令</label><input id="auto-code"><label for="auto-name">奖品名称</label><input id="auto-name" required><label for="auto-count">奖品个数</label><input id="auto-count" type="number" required></div>';
   await control.locator('#dialog').evaluate((e,html)=>e.insertAdjacentHTML('beforeend',html),html);
   await arm({lotteryAccepted:true});const x=await content(controlId,'execute',{kind:'lottery',boot:snapshot.boot,token:'test-token',allowWrite:true});
   assert.equal(x.ok,true,x.message);assert.equal(x.autofilled,true);assert.match(x.message,/自动补齐/);
   const v=await control.evaluate(()=>({code:document.querySelector('#auto-code').value,name:document.querySelector('#auto-name').value,count:document.querySelector('#auto-count').value,cond:document.querySelector('input[name="q-condition"]:checked').value,ptype:document.querySelector('input[name="q-prize-type"]:checked').value,dur:document.querySelector('input[name="q-duration"]:checked').value,filter:document.querySelector('input[name="q-filter"]:checked').value}));
   assert.deepEqual(v,{code:'又拍了一单 好好看~',name:'随单发 随机饰品一个',count:'1',cond:'code',ptype:'virtual',dur:'10',filter:'yes'});
   assert.equal(await control.evaluate(()=>lotteryClicks),beforeClicks+1);
   await control.locator('#auto-lottery-test').evaluate(e=>e.remove());
   await control.evaluate(n=>{lotteryClicks=n;},beforeClicks);await control.locator('#dialog').evaluate(e=>e.hidden=false);
 await test('autofill finds label-less real vendor fields without required attrs',async()=>{
   const beforeClicks=await control.evaluate(()=>lotteryClicks);
   await control.locator('#prize').evaluate(e=>{e.style.display='none';});
   const html='<div id="auto-lottery-unlabeled"><label><input type="radio" name="u-condition" value="follow" checked>关注主播</label><label><input type="radio" name="u-condition" value="code">输入口令</label><label><input type="radio" name="u-ptype" value="real" checked>实物奖品</label><label><input type="radio" name="u-ptype" value="virtual">虚拟奖品</label><label><input type="radio" name="u-duration" value="1" checked>1分钟</label><label><input type="radio" name="u-duration" value="10">10分钟</label><label><input type="radio" name="u-filter" value="none" checked>不过滤</label><label><input type="radio" name="u-filter" value="yes">过滤</label><div><span>抽奖口令</span><input id="u-code" placeholder="请输入口令"></div><div><span>奖品名称</span><input id="u-name" placeholder="如“YSL口红”"></div><div><span>奖品个数</span><input id="u-count" placeholder="不超过100"></div></div>';
   await control.locator('#dialog').evaluate((e,html)=>e.insertAdjacentHTML('beforeend',html),html);
   await arm({lotteryAccepted:true});const x=await content(controlId,'execute',{kind:'lottery',boot:snapshot.boot,token:'test-token',allowWrite:true});
   assert.equal(x.ok,true,x.message);assert.equal(x.autofilled,true);assert.match(x.message,/自动补齐/);
   const v=await control.evaluate(()=>({code:document.querySelector('#u-code').value,name:document.querySelector('#u-name').value,count:document.querySelector('#u-count').value,cond:document.querySelector('input[name="u-condition"]:checked').value,ptype:document.querySelector('input[name="u-ptype"]:checked').value,dur:document.querySelector('input[name="u-duration"]:checked').value,filter:document.querySelector('input[name="u-filter"]:checked').value}));
   assert.deepEqual(v,{code:'又拍了一单 好好看~',name:'随单发 随机饰品一个',count:'1',cond:'code',ptype:'virtual',dur:'10',filter:'yes'});
   assert.equal(await control.evaluate(()=>lotteryClicks),beforeClicks+1);
   await control.locator('#auto-lottery-unlabeled').evaluate(e=>e.remove());
   await control.locator('#prize').evaluate(e=>{e.style.display='';});
   await control.evaluate(n=>{lotteryClicks=n;},beforeClicks);await control.locator('#dialog').evaluate(e=>e.hidden=false);
  });
  });
 await test('missing existing draw configuration field causes safe skip',async()=>{
   const fields=control.locator('.qianfan-lottery-drawer p'),old=await fields.textContent();
   await fields.evaluate(e=>e.textContent='参与条件设置　奖品类型　抽奖口令　奖品名称　抽奖时间　过滤设置');
   await arm({lotteryAccepted:true});const r=await content(controlId,'execute',{kind:'lottery',boot:snapshot.boot,token:'test-token',allowWrite:true});
   assert.equal(r.skipped,true);assert.equal(await control.evaluate(()=>lotteryClicks),0);
   await fields.evaluate((e,text)=>e.textContent=text,old);
 });
 await test('two 确定发起 candidates are ambiguous and never submitted',async()=>{
   await control.locator('.qianfan-lottery-drawer').evaluate(e=>e.insertAdjacentHTML('beforeend','<button id="duplicate-final">确定发起</button>'));
   const r=await message('lottery-check');assert.equal(r.data.lottery.ready,false);assert.equal(await control.evaluate(()=>lotteryClicks),0);
   await control.locator('#duplicate-final').evaluate(e=>e.remove());
 });
 await test('lottery dry run preserves existing prize fields and never submits',async()=>{await arm();const r=await content(controlId,'execute',{kind:'lottery',boot:snapshot.boot,token:'test-token',allowWrite:false});assert.equal(r.ok,true,r.message);assert.equal(r.dry,true);assert.equal(await control.evaluate(()=>lotteryClicks),0);assert.equal(await control.locator('#prize').inputValue(),'用户已配置奖品');});
 await test('lottery lookup deduplicates nested labels within one final button',async()=>{
   await control.locator('#lottery').evaluate(e=>{e.innerHTML='<span class="button-label">确定发起</span>';});
   const r=await message('lottery-check');assert.equal(r.data.lottery.ready,true,r.data.lottery.reason);assert.equal(await control.evaluate(()=>lotteryClicks),0);
 });
 await test('changed lottery fields and expired deadlines prevent submission',async()=>{
   const config=(await content(controlId,'lottery-config')).digest;assert.ok(config);
   const prize=control.locator('#prize');
   await prize.fill('新的模拟奖品');
   try{
     await arm({lotteryAccepted:true});
     const changed=await content(controlId,'execute',{kind:'lottery',boot:snapshot.boot,token:'test-token',allowWrite:true,config,deadline:Date.now()+5000});
     assert.equal(changed.skipped,true);assert.match(changed.message,/设置与启用时不同/);
   }finally{await prize.fill('用户已配置奖品');}
   await arm({lotteryAccepted:true});
   const expired=await content(controlId,'execute',{kind:'lottery',boot:snapshot.boot,token:'test-token',allowWrite:true,config,deadline:Date.now()-1});
   assert.equal(expired.skipped,true);assert.equal(await control.evaluate(()=>lotteryClicks),0);
 });
 await test('local mock only: final lottery single click requires positive new feedback',async()=>{await arm({lotteryAccepted:true});const r=await content(controlId,'execute',{kind:'lottery',boot:snapshot.boot,token:'test-token',allowWrite:true});assert.equal(r.ok,true,r.message);assert.equal(await control.evaluate(()=>lotteryClicks),1);});
 await test('disabled lottery button reports required field without clicking',async()=>{
   await control.locator('#dialog').evaluate(e=>e.hidden=false);
   await control.locator('#lottery').evaluate(e=>e.disabled=true);
   try{
     await arm({lotteryAccepted:true});
     const before=await control.evaluate(()=>lotteryClicks);
     const r=await content(controlId,'execute',{kind:'lottery',boot:snapshot.boot,token:'test-token',allowWrite:true});
     assert.equal(r.skipped,true);assert.match(r.message,/禁用|必填/);
     assert.equal(await control.evaluate(()=>lotteryClicks),before);
   }finally{await control.locator('#lottery').evaluate(e=>e.disabled=false);await control.locator('#dialog').evaluate(e=>e.hidden=true);}
 });
 await test('lottery overlay is dismissed and JS click submits without coordinates',async()=>{
   await control.locator('#dialog').evaluate(e=>e.hidden=false);
   await control.evaluate(()=>{
     const mask=document.createElement('div');mask.id='lottery-test-mask';mask.className='mask';
     mask.style.cssText='position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.25)';
     mask.onclick=()=>mask.remove();
     document.addEventListener('keydown',e=>{if(e.key==='Escape')mask.remove();},{once:true});
     document.body.append(mask);
   });
   try{
     await arm({lotteryAccepted:true});
     const before=await control.evaluate(()=>lotteryClicks);
     const r=await content(controlId,'execute',{kind:'lottery',boot:snapshot.boot,token:'test-token',allowWrite:true});
     assert.equal(r.ok,true,r.message);
     assert.equal(await control.evaluate(()=>lotteryClicks),before+1);
     assert.equal(await control.locator('#lottery-test-mask').count(),0);
   }finally{await control.evaluate(()=>document.querySelector('#lottery-test-mask')?.remove());await control.locator('#dialog').evaluate(e=>e.hidden=true);}
 });
 await test('open lottery drawer no longer blocks product clicks',async()=>{
   await control.locator('#dialog').evaluate(e=>e.hidden=false);
   await control.locator('.goods-card').first().locator('button').evaluate(e=>{e.textContent='讲解';e.nextElementSibling.textContent='弹卡';});
   try{
     await arm({productsAccepted:true});
     const before=await control.evaluate(()=>clicks);
     const r=await content(controlId,'execute',{kind:'switch',boot:snapshot.boot,token:'test-token',product:{id:'abcdef000019',seq:19},allowWrite:true});
     assert.equal(r.ok,true,r.message);
     assert.equal(await control.evaluate(()=>clicks),before+1);
   }finally{await control.locator('#dialog').evaluate(e=>e.hidden=true);}
 });
 await test('explicitly enabled mock lottery opens the drawer once on schedule and submits once',async()=>{
   await control.evaluate(()=>{lotteryClicks=0;drawerOpens=0;});
   const at=Math.floor(Date.now()/60000)*60000+60000,local=new Date(at+8*3600000),time=local.toISOString().slice(11,16),days=[local.getUTCDay()];
   const r=await message('rules',{rules:[{id:'clock-a',days,time,enabled:true},{id:'clock-b',days,time,enabled:true}]});assert.equal(r.ok,true);
   try {
   await control.evaluate(()=>{
     document.querySelectorAll('[role="alert"]').forEach(el=>el.remove());
     document.body.insertAdjacentHTML('beforeend','<section><h3>营销工具</h3><button>主播发券</button><button>限时秒杀</button><button id="launcher"><span>直播抽奖</span></button></section>');
     document.querySelector('#launcher').onclick=()=>{document.querySelector('#dialog').hidden=false;window.drawerOpens=(window.drawerOpens||0)+1;};
   });
   await control.locator('#dialog').evaluate(e=>e.hidden=true);
   await popup.locator('#lottery-config').evaluate(e=>e.open=true);
   if(!await popup.locator('#enable-lottery').isChecked()){await popup.locator('label.switch').filter({has:popup.locator('#enable-lottery')}).click();await popup.waitForFunction(()=>document.querySelector('#enable-lottery').checked);}
   assert.equal((await message('state')).data.runtime.listening,false);
   assert.equal(await control.evaluate(()=>drawerOpens),0,'enable should not open the drawer');
   assert.equal(await control.locator('#dialog').evaluate(e=>e.hidden),true,'enable should leave the drawer closed');
   console.log('CLOCK wait ms',at-Date.now());await popup.waitForTimeout(Math.max(0,at-Date.now())+6000);
   const state=(await message('state')).data;const tasks=Object.values(state.ledger).filter(x=>x.at===at);assert.equal(tasks.length,1);
   assert.equal(tasks[0].status,'success',tasks[0].message);assert.ok(tasks[0].clickedAt-at>=0&&tasks[0].clickedAt-at<5000);
   assert.equal(await control.evaluate(()=>lotteryClicks),1);assert.equal(await control.evaluate(()=>drawerOpens),1,'scheduled run should open the drawer');
   assert.equal(await control.locator('#dialog').evaluate(e=>e.hidden),true,'scheduled run should close the drawer after success');
   assert.equal(await control.locator('#prize').inputValue(),'用户已配置奖品');
   await writeFile(path.join(root,'clock-real-result.json'),JSON.stringify({scope:'one-minute Chrome run on local fixture, with no audio listener',targetAt:at,observedAt:tasks[0].observedAt,delayMs:tasks[0].clickedAt-at,status:tasks[0].status,duplicates:tasks.length},null,2));
   } finally {
     await message('rules',{rules:[{id:'one',days:[4],time:'18:37',enabled:true}]});
   }
 });
 await test('lottery panel inside a same-origin iframe is found',async()=>{
   await control.locator('#dialog').evaluate(e=>e.hidden=true);
   await control.evaluate(()=>{
     const frame=document.createElement('iframe');frame.id='lottery-frame';
     frame.style.cssText='position:fixed;top:120px;left:120px;width:620px;height:360px;border:1px solid #999;background:white';
     frame.srcdoc='<!doctype html><body><h2>直播抽奖</h2><p>参与条件设置　奖品类型　抽奖口令　奖品名称　奖品个数　抽奖时间　过滤设置</p><input id="iframe-prize" value="iframe奖品"><button id="iframe-final">确定发起</button><button aria-label="关闭" onclick="document.body.innerHTML=\'\'">关闭</button></body>';
     document.body.append(frame);
   });
   await control.waitForTimeout(500);
   const r=await message('lottery-check');
   assert.equal(r.ok,true,r.message);assert.equal(r.data.lottery.ready,true,r.data.lottery.reason);assert.equal(r.data.lottery.location,'iframe');assert.equal(r.data.clicked,false);
   await control.locator('#lottery-frame').evaluate(e=>e.remove());
 });
 await test('live end clears automation and session on next heartbeat',async()=>{await control.locator('#liveText').evaluate(e=>e.textContent='直播已结束');await popup.waitForTimeout(16000);const r=await message('state');assert.equal(r.data.runtime.enabled,false);assert.equal(r.data.runtime.session,null);});
 await test('start while offline is denied and global STOP stays stopped',async()=>{const r=await message('start');assert.equal(r.ok,false);await message('stop');assert.equal((await message('state')).data.runtime.enabled,false);});
 await test('saved aliases and schedules survive a side panel reopen',async()=>{await popup.reload();await foreground(popup);await popup.waitForFunction(()=>globalThis.__SIDEPANEL_READY__===true);const s=(await message('state')).data;assert.deepEqual(s.aliases.abcdef000019,['银链']);assert.equal(s.rules[0].time,'18:37');});
 await test('saved aliases, schedules and test preview survive side panel reload',async()=>{
   await foreground(popup);
   await popup.locator('#lottery-config').evaluate(e=>e.open=true);await popup.locator('#more').evaluate(e=>e.open=true);
   await popup.waitForSelector('#products .product-row');
   const productRow=popup.locator('#products .product-row[data-id="abcdef000019"]');
   await productRow.locator('input.js-main').fill('测试银饰');
   await productRow.locator('button.save').click();
   await popup.waitForFunction(()=>document.querySelector('#notice').textContent.includes('已保存'));
   await popup.locator('#test-text').fill('换到测试银饰');
   await popup.locator('#test').click();
   await popup.waitForFunction(()=>document.querySelector('#command-result').textContent.includes('19号'));
   await popup.locator('#rules .rule .rule-time').first().fill('21:39');
   await popup.locator('#save-rules').click();
   await popup.waitForFunction(()=>document.querySelector('#rules-message').textContent.includes('已保存'));
   await popup.reload();
   await foreground(popup);
   await popup.waitForFunction(()=>globalThis.__SIDEPANEL_READY__===true);
   await popup.locator('#lottery-config').evaluate(e=>e.open=true);await popup.locator('#more').evaluate(e=>e.open=true);
   await popup.waitForSelector('#products .product-row');
   assert.equal(await popup.locator('#products .product-row[data-id="abcdef000019"] input.js-main').inputValue(),'测试银饰');
   assert.equal(await popup.locator('#rules .rule .rule-time').first().inputValue(),'21:39');
   const s=(await message('state')).data;
   assert.equal(s.rules[0].time,'21:39');
   assert.equal(s.runtime.products.find(p=>p.id==='abcdef000019').mainAlias,'测试银饰');
 });
 await test('diagnostic export includes recognition, command, ledger and recent logs',async()=>{
   const r=await message('diagnostic');assert.equal(r.ok,true,r.message);
   const text=r.data.text;
   assert.match(text,/千帆助手诊断/);assert.match(text,/最近识别/);assert.match(text,/最近命令/);assert.match(text,/台账/);assert.match(text,/操作日志/);
   assert.ok(Array.isArray(r.data.payload.logs));assert.ok(r.data.payload.logs.length>0);
   assert.equal(await popup.locator('#copy-diagnostics').count(),1);
 });
 await test('new product added to control page syncs within one second',async()=>{
   await control.evaluate(()=>{
     const card=document.createElement('div');card.className='goods-card';card.id='new-product-card';
     card.innerHTML='<div class="goods-card__info-row"><input class="d-text" value="77"><section><span class="product-name">RORF·新上商品轻奢气质感</span><span>商品ID：newid77</span></section></div>';
     document.body.append(card);
   });
   try{
     const started=Date.now();
     const s=await poll(async()=>{const r=await message('state');return r.data.runtime.products.length===3?r.data:null;},3000);
     assert.ok(Date.now()-started<1500,`同步耗时 ${Date.now()-started}ms`);
     assert.ok(s.runtime.products.some(p=>p.seq===77&&p.id==='newid77'));
   }finally{await control.evaluate(()=>document.querySelector('#new-product-card')?.remove());}
   await poll(async()=>{const r=await message('state');return r.data.runtime.products.length===2?r.data:null;},3000);
 });
 await test('side panel has no popup, dashboard or legacy detour',async()=>{
   const mini=await ctx.newPage(),miniErrors=[];mini.on('pageerror',e=>miniErrors.push(String(e)));
   await mini.setViewportSize({width:400,height:800});
   await mini.goto(`chrome-extension://${id}/sidepanel.html`);
   await mini.waitForSelector('#bind');
   assert.equal(await mini.locator('a[href*="popup"]').count(),0);
   assert.equal(await mini.locator('a[href*="dashboard"]').count(),0);
   assert.equal(await mini.locator('a[href*="legacy"]').count(),0);
   assert.equal(await mini.locator('#bind').count(),1);
   const manifest=await bridge.evaluate(()=>chrome.runtime.getManifest());
   assert.equal(manifest.side_panel?.default_path,'sidepanel.html');
   assert.ok(manifest.permissions.includes('sidePanel'));
   assert.equal(manifest.action?.default_popup,undefined);
   assert.deepEqual([...popupErrors,...miniErrors],[]);
 });
}catch(e){console.error(e);cases.push({name:'setup-or-run',pass:false,error:String(e)});}finally{await ctx?.close();await writeFile(path.join(root,'browser-integration-result.json'),JSON.stringify({scope:'mock Qianfan pages only; no real product/lottery submission',passed:cases.filter(c=>c.pass).length,total:cases.length,cases},null,2));}
if(cases.some(c=>!c.pass))process.exitCode=1;
