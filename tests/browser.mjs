import { strict as assert } from 'node:assert';import{createRequire}from'node:module';import{readFile,writeFile,mkdir}from'node:fs/promises';import{fileURLToPath}from'node:url';import path from'node:path';
const require=createRequire(import.meta.url),{chromium}=require(process.env.M0_PLAYWRIGHT),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),ext=process.env.QF_PACKAGE_EXTENSION||path.join(root,'extension');
let ctx,popup,control,screen,cdp,id;const cases=[];let fixture='';
async function test(name,fn){console.log('TEST',name);let timer;try{await Promise.race([fn(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('test timeout')),80000);})]);cases.push({name,pass:true});console.log('PASS',name);}catch(e){cases.push({name,pass:false,error:String(e)});console.error('FAIL',name,e);}finally{clearTimeout(timer);}}
const product=(seq,id)=>`<div class="goods-card"><div class="goods-card__info-row"><input class="d-text" value="${seq}"><section><span class="product-name">复古银链${seq}号项链</span><span>商品ID：${id}</span></section></div><div class="goods-card__action-row"><button onclick="this.textContent='结束讲解';this.nextElementSibling.textContent='弹卡中 (15s)';window.clicks++">讲解</button><div class="goods-card__action-btn" onclick="this.textContent='弹卡中 (15s)';window.clicks++">弹卡</div></div></div>`;
const css='<style>body{width:1250px}.goods-card{padding:10px;border:1px solid #ccc}.goods-card__info-row,.goods-card__action-row{display:flex;gap:12px}.product-name{display:block;width:500px}input{width:34px}.goods-card__action-btn,button{padding:10px;display:inline-block}#dialog{padding:10px;position:fixed;top:450px;left:300px;background:white}</style>';
const html=()=>`<!doctype html><meta charset="utf-8">${css}<div class="user-info-wrapper"><span class="store-name">测试店铺</span></div><header><span id="liveText">已开播2分10秒</span><span>开播时间12月1日00:00:00</span></header>${product(19,'abcdef000019')}${product(35,'abcdef000035')}<aside id="dialog" class="qianfan-lottery-drawer"><h2>直播抽奖</h2><p>参与条件设置　奖品类型　抽奖口令　奖品名称　奖品个数　抽奖时间　过滤设置</p><input id="prize" value="用户已配置奖品"><button id="lottery" onclick="window.lotteryClicks++;const el=document.createElement('div');el.setAttribute('role','alert');el.textContent='抽奖发起成功';document.body.append(el)">确定发起</button></aside><script>window.clicks=0;window.lotteryClicks=0;</script>`;
async function message(type,data={}){return popup.evaluate(m=>chrome.runtime.sendMessage({to:'background',...m}),{type,...data});}
async function targetId(page){const c=await ctx.newCDPSession(page);const r=await c.send('Target.getTargetInfo');await c.detach();return r.targetInfo.targetId;}
async function tabId(page){return popup.evaluate(async url=>(await chrome.tabs.query({})).find(t=>t.url===url)?.id,page.url());}
async function foreground(page){const tid=await tabId(page);await popup.evaluate(async id=>{const t=await chrome.tabs.get(id);await chrome.windows.update(t.windowId,{focused:true});await chrome.tabs.update(id,{active:true});},tid);return tid;}
async function content(tab,type,extra={}){return popup.evaluate(async args=>chrome.tabs.sendMessage(args.tab,{to:'content',type:args.type,...args.extra},{frameId:0}),{tab,type,extra});}
try{
 await mkdir(path.join(root,'temp'),{recursive:true});ctx=await chromium.launchPersistentContext('',{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,timeout:15000,ignoreDefaultArgs:['--disable-extensions','--disable-background-timer-throttling','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding'],args:['--enable-unsafe-extension-debugging','--disable-audio-output','--no-first-run']});
 await ctx.route('**/*',r=>r.request().url().startsWith('chrome-extension://')?r.continue():r.fulfill({contentType:'text/html; charset=utf-8',body:new URL(r.request().url()).pathname.startsWith('/iframe/')?'<!doctype html><span>直播中</span>':html()}));
 cdp=await ctx.browser().newBrowserCDPSession();console.log('Chrome ready');id=(await cdp.send('Extensions.loadUnpacked',{path:ext})).id;console.log('Extension loaded',id);
 popup=await ctx.newPage();popup.on('pageerror',e=>console.log('PAGE ERROR',String(e)));await popup.goto(`chrome-extension://${id}/popup.html`);await popup.waitForSelector('#bind');
 control=await ctx.newPage();await control.goto('https://ark.xiaohongshu.com/live_center_control');screen=await ctx.newPage();await screen.goto('https://ark.xiaohongshu.com/iframe/live_screen/operation?roomId=TEST_ROOM_ID_001');
 await test('popup loads actual MV3 and defaults to no real clicks',async()=>{const r=await message('state');assert.equal(r.ok,true);assert.equal(r.data.runtime.enabled,false);assert.equal(r.data.acceptance.productClicks,false);assert.equal(r.data.acceptance.lotteryClicks,false);});
 await test('bind reads exact account and product sequence/ID from local fixture',async()=>{await foreground(control);const r=await message('bind');assert.equal(r.ok,true,r.message);const s=(await message('state')).data;assert.ok(s.binding.account);assert.equal(s.runtime.products.length,2);assert.equal(s.runtime.products[0].seq,19);assert.equal(s.runtime.products[0].id,'abcdef000019');});
 await test('aliases save by ID and reject conflicts',async()=>{let r=await message('aliases',{aliases:{abcdef000019:['银链'],abcdef000035:['银链']}});assert.equal(r.ok,false);r=await message('aliases',{aliases:{abcdef000019:['银链'],abcdef000035:['耳环']}});assert.equal(r.ok,true);const cmd=(await message('test',{text:'换银链'})).data;assert.equal(cmd.product.id,'abcdef000019');});
 await test('rules validate editable weekday/time and render preview',async()=>{let r=await message('rules',{rules:[{id:'one',days:[4],time:'18:37',enabled:true}]});assert.equal(r.ok,true);const s=(await message('state')).data;assert.equal(s.rules.length,1);assert.equal(s.next[0].ruleId,'one');r=await message('rules',{rules:[{id:'bad',days:[9],time:'26:00',enabled:true}]});assert.equal(r.ok,false);});
 await test('session confirmation rejects unconfirmed request and accepts live paired pages',async()=>{await foreground(screen);let r=await message('verify',{consent:false});assert.equal(r.ok,false);r=await message('verify',{consent:true});assert.equal(r.ok,true,r.message);const s=(await message('state')).data;assert.equal(s.runtime.session.room,'TEST_ROOM_ID_001');assert.ok(s.runtime.session.startLabel);});
 await test('dry automation starts only after gate and leaves all business buttons untouched',async()=>{const r=await message('start');assert.equal(r.ok,true,r.message);assert.equal((await message('state')).data.runtime.enabled,true);assert.equal(await control.evaluate(()=>clicks+lotteryClicks),0);});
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
 await test('explain transition without card confirmation is uncertain and never second-clicks',async()=>{
   await control.locator('.goods-card').first().locator('button').evaluate(e=>{e.textContent='讲解';e.nextElementSibling.textContent='弹卡';e.setAttribute('onclick',"this.textContent='结束讲解';window.clicks++");});
   await arm({productsAccepted:true});const before=await control.evaluate(()=>clicks);
   const r=await content(controlId,'execute',{kind:'switch',boot:snapshot.boot,token:'test-token',product:{id:'abcdef000019',seq:19},allowWrite:true});
   assert.equal(r.ok,false);assert.equal(r.uncertain,true);assert.match(r.message,/不会额外点弹卡或重复讲解/);
   assert.equal(await control.evaluate(()=>clicks),before+1);
   await control.locator('.goods-card').first().locator('button').evaluate(e=>e.setAttribute('onclick',"this.textContent='结束讲解';this.nextElementSibling.textContent='弹卡中 (15s)';window.clicks++"));
 });
 await test('unknown previous draw blocks final click even in synthetic authorized branch',async()=>{
   await control.locator('#dialog').evaluate(e=>e.insertAdjacentHTML('beforeend','<div id="pending">抽奖进行中</div>'));
   await arm({lotteryAccepted:true});const r=await content(controlId,'execute',{kind:'lottery',boot:snapshot.boot,token:'test-token',allowWrite:true});
   assert.equal(r.skipped,true);assert.equal(await control.evaluate(()=>lotteryClicks),0);
   await control.locator('#pending').evaluate(e=>e.remove());
 });
 await test('observed 确定发起 drawer is found without depending on a dialog role or vendor class',async()=>{
   const r=await message('lottery-check');assert.equal(r.ok,true,r.message);
   assert.equal(r.data.lottery.ready,true);assert.equal(r.data.lottery.buttonLabel,'确定发起');
   assert.equal(r.data.clicked,false);assert.equal(await control.evaluate(()=>lotteryClicks),0);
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
 await test('explicitly enabled mock lottery reopens configured drawer and submits once on schedule',async()=>{
   const at=Math.floor(Date.now()/60000)*60000+60000,local=new Date(at+8*3600000),time=local.toISOString().slice(11,16),days=[local.getUTCDay()];
   const r=await message('rules',{rules:[{id:'clock-a',days,time,enabled:true},{id:'clock-b',days,time,enabled:true}]});assert.equal(r.ok,true);
   try {
   await control.evaluate(()=>{
     document.querySelectorAll('[role="alert"]').forEach(el=>el.remove());
     document.body.insertAdjacentHTML('beforeend','<section><h3>营销工具</h3><button>主播发券</button><button>限时秒杀</button><button id="launcher"><span>直播抽奖</span></button></section>');
     document.querySelector('#launcher').onclick=()=>{document.querySelector('#dialog').hidden=false;window.drawerOpens=(window.drawerOpens||0)+1;};
   });
   const enabled=await message('enable-live',{lottery:true});assert.equal(enabled.ok,true,enabled.message);
   await control.locator('#dialog').evaluate(e=>e.hidden=true);
   console.log('CLOCK wait ms',at-Date.now());await popup.waitForTimeout(Math.max(0,at-Date.now())+2400);
   const state=(await message('state')).data;const tasks=Object.values(state.ledger).filter(x=>x.at===at);assert.equal(tasks.length,1);
   assert.equal(tasks[0].status,'success',tasks[0].message);assert.ok(tasks[0].observedAt-at>=0&&tasks[0].observedAt-at<5000);
   assert.equal(await control.evaluate(()=>lotteryClicks),2);assert.equal(await control.evaluate(()=>drawerOpens),1);
   assert.equal(await control.locator('#prize').inputValue(),'用户已配置奖品');
   await writeFile(path.join(root,'clock-real-result.json'),JSON.stringify({scope:'one-minute real Chrome active synthetic page, not 30-minute/background acceptance',targetAt:at,observedAt:tasks[0].observedAt,delayMs:tasks[0].observedAt-at,status:tasks[0].status,duplicates:tasks.length},null,2));
   } finally {
     await message('rules',{rules:[{id:'one',days:[4],time:'18:37',enabled:true}]});
   }
 });
 await test('live end clears automation and session on next heartbeat',async()=>{await control.locator('#liveText').evaluate(e=>e.textContent='直播已结束');await popup.waitForTimeout(1400);const r=await message('state');assert.equal(r.data.runtime.enabled,false);assert.equal(r.data.runtime.session,null);});
 await test('start while offline is denied and global STOP stays stopped',async()=>{const r=await message('start');assert.equal(r.ok,false);await message('stop');assert.equal((await message('state')).data.runtime.enabled,false);});
 await test('saved aliases and schedules survive a popup reopen',async()=>{await popup.reload();const s=(await message('state')).data;assert.deepEqual(s.aliases.abcdef000019,['银链']);assert.equal(s.rules[0].time,'18:37');});
 await test('unsaved aliases, lottery time and test text survive tab switching and popup destruction',async()=>{
   await popup.locator('details').filter({has:popup.locator('#products')}).evaluate(el=>el.open=true);
   await popup.locator('details').filter({has:popup.locator('#rules')}).evaluate(el=>el.open=true);
   await popup.locator('input[data-id="abcdef000019"]').fill('测试银饰');
   await popup.locator('#test-text').fill('测试银饰');
   await popup.locator('.rule .time').fill('21:39');
   await foreground(screen);
   await popup.close();
   popup=await ctx.newPage();await popup.goto(`chrome-extension://${id}/popup.html`);
   await popup.locator('details').filter({has:popup.locator('#products')}).evaluate(el=>el.open=true);
   await popup.locator('details').filter({has:popup.locator('#rules')}).evaluate(el=>el.open=true);
   assert.equal(await popup.locator('input[data-id="abcdef000019"]').inputValue(),'测试银饰');
   assert.equal(await popup.locator('#test-text').inputValue(),'测试银饰');
   assert.equal(await popup.locator('.rule .time').inputValue(),'21:39');
   await popup.locator('#test').click();
   await popup.locator('#command-result').filter({hasText:/./}).waitFor({timeout:3000}).catch(async e=>{
     throw Error(`${e.message}\nPopup: ${await popup.locator('#message').textContent()}\nPreview: ${JSON.stringify(await message('test',{text:'测试银饰',aliases:{abcdef000019:['测试银饰']}}))}`);
   });
   assert.match(await popup.locator('#command-result').textContent(),/匹配到19号/);
   const s=(await message('state')).data;
   assert.deepEqual(s.aliases.abcdef000019,['银链']);assert.equal(s.rules[0].time,'18:37');
 });
 await popup.setViewportSize({width:620,height:840});await popup.reload();await popup.waitForTimeout(350);await popup.screenshot({path:path.join(root,'popup-candidate.png'),fullPage:true});
}catch(e){console.error(e);cases.push({name:'setup-or-run',pass:false,error:String(e)});}finally{await ctx?.close();await writeFile(path.join(root,'browser-integration-result.json'),JSON.stringify({scope:'mock Qianfan pages only; no real product/lottery submission',passed:cases.filter(c=>c.pass).length,total:cases.length,cases},null,2));}
if(cases.some(c=>!c.pass))process.exitCode=1;
