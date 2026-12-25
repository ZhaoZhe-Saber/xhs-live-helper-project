import {commandHint} from './core.js';

const $=id=>document.getElementById(id);
const TZ='Asia/Shanghai';
const WEEK=['周日','周一','周二','周三','周四','周五','周六'];
const clockFmt=new Intl.DateTimeFormat('zh-CN',{timeZone:TZ,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const logFmt=new Intl.DateTimeFormat('zh-CN',{timeZone:TZ,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
let snapshot=null,refreshing=false,busy=false,rulesDirty=false,rulesDraft=null,noticeTimer=null,autoModel=true;

async function call(type,data={}){
  const result=await chrome.runtime.sendMessage({to:'background',type,...data});
  if(!result?.ok)throw Error(result?.message||'扩展未连接，请关闭弹窗后重试。');
  return result.data;
}
function notify(text,error=false){
  if(!text)return;
  $('notice').textContent=text;
  $('notice').classList.toggle('error',error);
  $('notice').hidden=false;
  clearTimeout(noticeTimer);
  noticeTimer=setTimeout(()=>{$('notice').hidden=true;},error?8000:3500);
}
function setText(id,text){const node=$(id);if(node)node.textContent=text??'';}
function setStatusDot(state){const el=$('status-dot');if(el)el.className=`inline-dot ${state}`;}
function etaText(ms){
  if(!Number.isFinite(ms)||ms<=0)return '';
  const seconds=Math.ceil(ms/1000);
  return seconds<60?`剩余约 ${seconds} 秒`:`剩余约 ${Math.ceil(seconds/60)} 分钟`;
}

function renderStatus(){
  const r=snapshot.runtime;
  const connected=Number.isInteger(r.controlTab);
  const live=r.control?.live==='live'||r.screen?.live==='live';
  const session=!!r.session,listening=!!r.listening;
  const products=!!r.liveWrites?.products,lottery=!!r.liveWrites?.lottery;
  setText('status',connected?'':r.enabled?'本场运行中':'未连接千帆');
  const dot=$('status-dot');if(dot)dot.title=r.enabled?'本场运行中':connected?'已连接千帆':'未连接千帆';
  setStatusDot(connected?(r.enabled?'live':'ok'):'');
  $('bind').textContent=connected?'重新连接':'连接并准备';
  setText('connect-hint',connected?(session?'本场已确认':'请到数据大屏确认本场'):'打开千帆直播中控');
  $('session-actions')?.setAttribute('hidden','');
  $('verify')?.setAttribute('hidden','');
  $('listen').hidden=!connected;
  $('listen').textContent=listening?'停止监听':'开始监听';
  $('listen').disabled=false;
  $('listen').title='首次使用请先在大屏标签页点击扩展图标打开侧边栏，再开始监听；否则 Chrome 不会授予大屏音频捕获。';

  const modelState=r.model?.state||'待检查',percent=Number(r.model?.percent);
  const busyModel=['下载中','校验并解压','切换备用源','准备中','校验并启动'].includes(modelState);
  const modelReady=modelState==='已下载',modelFailed=modelState==='准备失败';
  $('model').hidden=!modelFailed&&!(autoModel===false&&!modelReady&&!busyModel);
  $('model').disabled=listening||busyModel;
  $('model').textContent=modelFailed?'重试':busyModel?'准备中':'准备模型';
  const modelLabel=modelReady?'模型已就绪':busyModel?`模型准备中${Number.isFinite(percent)?` · ${percent}%`:''}${etaText(Number(r.model?.etaMs))?` · ${etaText(Number(r.model?.etaMs))}`:''}`:modelFailed?`模型准备失败${r.model?.message?` · ${r.model.message}`:''}`:'模型待检查';
  setText('model-state',modelLabel);
  $('model-progress').hidden=!busyModel;
  $('model-bar').style.width=`${Number.isFinite(percent)?Math.max(0,Math.min(100,percent)):0}%`;
  $('model-line').hidden=modelReady;

  $('enable-products').checked=products;
  $('enable-products').disabled=!products&&(!listening||!session);
  $('product-mode').hidden=products;
  setText('product-mode',products?'':listening?'':'先开始监听');
  $('enable-comments').checked=!!r.autoComments;
  $('enable-comments').disabled=!session;
  setText('comments-mode',r.autoComments?'开启 · 每2/3分钟':'关闭 · 每2/3分钟');
  $('enable-lottery').checked=lottery;
  $('enable-lottery').disabled=!lottery&&(!session||!(snapshot.next||[]).length);
  const next=snapshot.next?.[0];
  setText('draw-mode',lottery?`已开启${next?' · '+clockFmt.format(new Date(next.at)):''}`:next?'下次 '+clockFmt.format(new Date(next.at)):'暂无排期');
  $('pause-card').hidden=!products;
  $('pause-card').textContent=r.cardPaused?'恢复重复弹卡':'暂停重复弹卡';
  $('recognition-line').hidden=!listening&&!r.recognition;
  const rec=r.recognition,last=r.lastCommand;
  setText('recognition-line',rec?`最近识别：${rec.text||'（静音/无文字）'}`:last?`最近命令：${last.type==='none'?'未匹配':last.hint||last.type}`:'最近识别：等待监听');
}

function productMatches(product,term,onlyUnset){
  const main=product.mainAlias||'',aliases=(product.aliases||[]).join('，');
  if(onlyUnset&&main&&aliases)return false;
  if(!term)return true;
  return [String(product.seq),product.name,main,aliases].some(value=>String(value||'').toLowerCase().includes(term));
}
function renderProducts(){
  const all=(snapshot.runtime.products||[]).filter(p=>p?.id&&p.seq);
  const term=$('product-search').value.trim().toLowerCase(),onlyUnset=$('filter-unset').checked;
  const rows=all.filter(product=>productMatches(product,term,onlyUnset));
  setText('product-count',`${all.length} 件${rows.length!==all.length?` · 显示 ${rows.length}`:''}`);
  const wrap=$('products');
  if(wrap.contains(document.activeElement))return;
  wrap.replaceChildren();
  if(!rows.length){wrap.append(Object.assign(document.createElement('p'),{className:'result',textContent:'没有符合条件的商品。'}));return;}
  for(const product of rows){
    const row=document.createElement('div');row.className='product-row';row.dataset.id=product.id;
    const seq=document.createElement('span');seq.className='seq';seq.textContent=`#${product.seq}`;
    const name=document.createElement('span');name.className='name';name.textContent=product.name;name.title=product.name;
    const main=document.createElement('input');main.className='js-main';main.value=product.mainAlias||'';main.placeholder=product.aliasNeedsReview?'待确认简称':'主简称';main.dataset.id=product.id;
    if(product.aliasNeedsReview){main.classList.add('review');main.title='自动简称需要人工确认';}
    const aliases=document.createElement('input');aliases.className='js-aliases';aliases.value=(product.aliases||[]).join('，');aliases.placeholder='其他别名';aliases.dataset.id=product.id;
    const save=document.createElement('button');save.className='save';save.type='button';save.textContent='保存';
    save.addEventListener('click',()=>void saveProduct(product,main.value,aliases.value));
    row.append(seq,name,main,aliases,save);wrap.append(row);
  }
}
async function saveProduct(product,main,aliasesValue){
  const list=[...new Set(String(aliasesValue||'').split(/[,，、\s]+/).map(item=>item.trim()).filter(Boolean))].slice(0,10);
  try{
    await call('aliases',{mainAliases:{[product.id]:main.trim()},aliases:{[product.id]:list}});
    notify(`${product.seq}号简称已保存。`);await refresh();
  }catch(error){notify(error.message,true);}
}

function normalizeRule(rule={},index=0){
  const time=/^([01]\d|2[0-3]):[0-5]\d$/.test(rule.time)?rule.time:'20:00';
  const days=Array.isArray(rule.days)?rule.days.filter(day=>Number.isInteger(day)&&day>=0&&day<=6):[1,2,3,4,5,6];
  return {id:rule.id||`custom-${Date.now()}-${index}`,time,days:[...new Set(days)].sort((a,b)=>a-b),enabled:rule.enabled!==false};
}
function ensureRulesDraft(){if(!rulesDraft)rulesDraft=(snapshot?.rules||[]).map(normalizeRule);}
function markRulesDirty(){rulesDirty=true;setText('rules-message','有未保存修改。');}
function drawRules(){
  ensureRulesDraft();const wrap=$('rules');wrap.replaceChildren();
  if(!rulesDraft.length){wrap.append(Object.assign(document.createElement('p'),{className:'result',textContent:'还没有抽奖排期。'}));return;}
  rulesDraft.forEach((rule,index)=>{
    const row=document.createElement('div');row.className='rule'+(rule.enabled?'':' off');
    const enabled=document.createElement('input');enabled.type='checkbox';enabled.className='rule-enabled';enabled.checked=rule.enabled;
    enabled.addEventListener('change',()=>{rule.enabled=enabled.checked;row.classList.toggle('off',!enabled.checked);markRulesDirty();});
    const time=document.createElement('input');time.type='time';time.className='rule-time';time.value=rule.time;
    time.addEventListener('input',()=>{rule.time=time.value;markRulesDirty();});
    const days=document.createElement('div');days.className='rule-days';
    for(let day=0;day<7;day++){
      const chip=document.createElement('label');chip.className='day-chip'+(rule.days.includes(day)?' selected':'');
      const box=document.createElement('input');box.type='checkbox';box.checked=rule.days.includes(day);
      box.addEventListener('change',()=>{if(box.checked){if(!rule.days.includes(day))rule.days.push(day);}else rule.days=rule.days.filter(value=>value!==day);chip.classList.toggle('selected',box.checked);markRulesDirty();});
      chip.append(box,document.createTextNode(WEEK[day].replace('周','')));days.append(chip);
    }
    const remove=document.createElement('button');remove.className='rule-remove';remove.type='button';remove.textContent='删除';
    remove.addEventListener('click',()=>{rulesDraft.splice(index,1);rulesDirty=true;drawRules();markRulesDirty();});
    row.append(enabled,time,days,remove);wrap.append(row);
  });
}
function currentRules(){return rulesDraft||snapshot?.rules||[];}
function renderRules(){
  if(!rulesDirty&&!$('rules').contains(document.activeElement)){
    rulesDraft=(snapshot.rules||[]).map(normalizeRule);drawRules();
  }
}
function renderLogs(){
  const logs=snapshot.logs||[],wrap=$('logs');wrap.replaceChildren();
  setText('log-count',logs.length?`共 ${logs.length} 条`:'');
  if(!logs.length){wrap.append(Object.assign(document.createElement('p'),{className:'log-empty',textContent:'暂无操作记录。'}));return;}
  for(const item of logs){
    const line=document.createElement('div');line.className='log-line '+(item.level||'');
    const time=document.createElement('time');time.textContent=logFmt.format(new Date(item.at));
    const mark=document.createElement('i');mark.className='log-mark '+(item.level||'info');mark.setAttribute('aria-label',item.level==='warn'?'异常':'记录');
    const full=item.text+(item.count>1?` ×${item.count}`:'');
    const text=document.createElement('span');text.className='log-text';text.textContent=full.length>76?full.slice(0,76)+'…':full;text.title=full;
    line.append(time,mark,text);wrap.append(line);
  }
}
function renderAnalytics(){
  const box=snapshot.analytics,wrap=$('analytics-list'),hint=$('analytics-hint');
  if(!box||!box.products?.length){
    if(hint)hint.textContent='暂无';
    if(wrap)wrap.replaceChildren();
    return;
  }
  if(hint)hint.textContent=`${box.count} 条事件`;
  const fmt=ms=>{const s=Math.round((Number(ms)||0)/1000);return s>=60?`${Math.floor(s/60)}分${s%60}秒`:`${s}秒`;};
  wrap.replaceChildren(...box.products.map(p=>{
    const line=document.createElement('div');
    line.className='analytics-row';
    const plat=Object.entries(p.platform||{}).filter(([k,v])=>Number.isFinite(v)).map(([k,v])=>`${k==='click'?'点击':k==='exposure'?'曝光':k==='amount'?'支付金额':k==='paidItems'?'支付件数':k==='orders'?'订单':k==='addCart'?'加购':k}${v}`).join(' · ');
    const mark=p.level==='hot'?'🔥':p.level==='potential'?'✨':'';
    line.textContent=`${mark}${p.seq}号 ${p.name||''} · 讲解${p.explainCount}次 ${fmt(p.explainDurationMs)} · 弹卡${p.cardClicks}次 · 语音${p.switches}次${plat?` · ${plat}`:''}`;
    return line;
  }));
}
function render(){if(!snapshot)return;renderStatus();renderProducts();renderRules();renderAnalytics();renderLogs();}

async function refresh(){
  if(refreshing)return;refreshing=true;
  try{snapshot=await call('state');render();}
  catch(error){setText('status','扩展未连接');setStatusDot('');notify(error.message,true);}
  finally{refreshing=false;}
}
async function captureScreen(tabId){
  for(let i=0;i<4;i++){
    try{return await chrome.tabCapture.getMediaStreamId({targetTabId:tabId});}catch{}
    await new Promise(resolve=>setTimeout(resolve,120));
  }
  return null;
}
async function ensureAutoModel(){
  const setting=await chrome.storage.local.get('autoModel').catch(()=>({}));
  autoModel=setting.autoModel!==false;
  if(!autoModel)return;
  const state=snapshot?.runtime?.model?.state;
  if(state==='已下载'||['下载中','校验并解压','切换备用源','准备中','校验并启动'].includes(state))return;
  try{await call('model');}catch(error){notify(error.message,true);}
  await refresh();
}
async function waitForModel(){
  for(let i=0;i<900;i++){
    const result=await call('state');snapshot=result;render();
    const state=result.runtime?.model?.state;
    if(state==='已下载')return true;
    if(state==='准备失败')throw Error(result.runtime.model.message||'模型准备失败');
    await new Promise(resolve=>setTimeout(resolve,800));
  }
  throw Error('模型准备超时，请重试。');
}

async function act(type,data,success){
  if(busy)return;busy=true;
  try{await call(type,data);if(success)notify(success);await refresh();}
  catch(error){notify(error.message,true);}
  finally{busy=false;}
}

$('bind').addEventListener('click',async()=>{
  await act('bind',{},'中控已连接。');
  await ensureAutoModel();
});
let lastScreenAutoActivate=0;
// First-time start often has runtime.screenTab === null because verify has not run
// yet. Find the already-open screen tab locally so we can switch + capture on the
// FIRST click instead of needing a second click after verify populates screenTab.
async function resolveScreenTabId(hint){
  // With 商品/流量 two-screen setup, prefer the screen tab the user currently
  // has in front. Do not auto-jump to the other screen tab and bind it.
  const [active]=await chrome.tabs.query({active:true,currentWindow:true}).catch(()=>[]);
  try{if(active?.id!=null&&new URL(active.url||'').pathname==='/iframe/live_screen/operation')return active.id;}catch{}
  if(hint!=null){
    const tab=await chrome.tabs.get(hint).catch(()=>null);
    try{if(tab?.id!=null&&new URL(tab.url||'').pathname==='/iframe/live_screen/operation')return hint;}catch{}
  }
  const tabs=await chrome.tabs.query({}).catch(()=>[]);
  const screen=tabs.find(t=>{try{const u=new URL(t.url||'');return u.origin==='https://ark.xiaohongshu.com'&&u.pathname==='/iframe/live_screen/operation';}catch{return false;}});
  return screen?.id??null;
}
// 兼得：只有在用户主动点击「开始监听」且取不到音轨时，才最多切一次大屏标签。
// 自动恢复/后台/定时器一律不调用本函数；8秒冷却防连点；监听中不切。
async function activateScreenTabOnce(screenTab,isListening){
  if(screenTab==null||isListening)return false;
  const now=Date.now();
  if(now-lastScreenAutoActivate<8000)return false;
  const [active]=await chrome.tabs.query({active:true,currentWindow:true}).catch(()=>[]);
  if(active?.id===screenTab)return false;
  lastScreenAutoActivate=now;
  try{await chrome.tabs.update(screenTab,{active:true});}catch{return false;}
  await new Promise(resolve=>setTimeout(resolve,250));
  return true;
}
$('listen').addEventListener('click',async()=>{
  if(snapshot?.runtime?.listening){await act('unlisten',{},'已停止监听。');return;}
  const screenTab=await resolveScreenTabId(snapshot?.runtime?.screenTab);
  if(snapshot?.runtime?.model?.state!=='已下载'){
    notify('正在准备语音模型…');
    try{await ensureAutoModel();if(snapshot?.runtime?.model?.state!=='已下载'&&autoModel===false)throw Error('请先点「准备模型」。');await waitForModel();}
    catch(error){notify(error.message,true);return;}
  }
  // Do NOT abort when screenTab is still null: watch-live→verify is exactly the
  // step that confirms the session and discovers the screen tab. The previous
  // early `return` broke the normal first-time “开始监听” flow.
  // Only do the one-shot switch/capture when screenTab is already known.
  let streamId=null;
  if(screenTab!=null){
    // 用户点击开始：先做这一次受控切屏（如果有必要），再取流。
    // 不要在这里等很久/多次重试后再切，否则用户手势授权会过期。
    await activateScreenTabOnce(screenTab,!!snapshot?.runtime?.listening);
    streamId=await captureScreen(screenTab);
  }
  // 侧栏取不到流时也不要提前报错：继续走 watch-live，
  // 后台 audioStart 还有 takeCapture / getMediaStreamId 兜底与重试。
  await act('watch-live',{sessionConsent:true,consent:true,...(streamId?{streamId}:{})},'监听已启动。');
  if(snapshot?.runtime?.listening&&!snapshot?.acceptance?.productClicks)await act('enable-live',{products:true},'已自动开启语音控制。');
});
$('model').addEventListener('click',()=>void act('model',{},'模型准备已开始。'));
$('enable-products').addEventListener('change',async e=>{
  const checked=e.target.checked;
  e.target.disabled=true;
  try{
    if(checked)await call('enable-live',{products:true});
    else await call('disable-live',{feature:'products'});
    notify(checked?'语音控制已开启。':'语音控制已关闭。');
  }catch(error){e.target.checked=!checked;notify(error.message,true);}
  finally{await refresh();}
});
$('enable-comments').addEventListener('change',async e=>{
  const checked=e.target.checked;
  e.target.disabled=true;
  try{await call('comments-toggle',{enabled:checked});notify(checked?'自动评论已开启。':'自动评论已关闭。');}
  catch(error){e.target.checked=!checked;notify(error.message,true);}
  finally{await refresh();}
});
$('enable-lottery').addEventListener('change',async e=>{
  const checked=e.target.checked;
  e.target.disabled=true;
  try{
    if(checked)await call('enable-live',{lottery:true});
    else await call('disable-live',{feature:'lottery'});
    notify(checked?'定时抽奖已开启。':'定时抽奖已关闭。');
  }catch(error){e.target.checked=!checked;notify(error.message,true);}
  finally{await refresh();}
});
$('pause-card').addEventListener('click',()=>void act('card-pause',{paused:!snapshot?.runtime.cardPaused},'弹卡状态已更新。'));
$('copy-diagnostics').addEventListener('click',async event=>{
  event.preventDefault();event.stopPropagation();
  try{
    const data=await call('diagnostic');
    try{await navigator.clipboard.writeText(data.text);}
    catch{const area=document.createElement('textarea');area.value=data.text;document.body.append(area);area.select();document.execCommand('copy');area.remove();}
    notify('诊断日志已复制，可直接发给我。');
  }catch(error){notify(error.message,true);}
});
const copyText=async text=>{try{await navigator.clipboard.writeText(text);}catch{const area=document.createElement('textarea');area.value=text;document.body.append(area);area.select();document.execCommand('copy');area.remove();}};
$('copy-dataprobe').addEventListener('click',async event=>{
  event.preventDefault();event.stopPropagation();
  try{
    const data=await call('data-probe');
    const rows=data.rows||[],bySku=data.bySku||[];
    const skuLines=bySku.map(x=>`${x.seq??'?'}号 ${x.name||''} ${JSON.stringify(x.metrics||{})}`);
    await copyText(['千帆中控数据探测（控制页 + 所有同场大屏）','时间: '+new Date(data.at).toISOString(),`SKU数据 ${bySku.length} 条`,...skuLines,...rows.slice(0,120).map((r,i)=>`${i+1}. ${r.text} <${r.tag}>`),`debug: ${JSON.stringify(data.debugs||[]).slice(0,1200)}`].join('\n'));
    notify(`数据探测完成：SKU ${bySku.length} 条，页面文本 ${rows.length} 条，已复制。`);
  }catch(error){notify(error.message,true);}
});
$('copy-analytics').addEventListener('click',async event=>{
  event.preventDefault();event.stopPropagation();
  try{
    const data=await call('analytics');
    await copyText(data.csv||'');
    notify(`数据分析已复制（CSV）：${data.count} 条事件，${data.summary.products.length} 个商品。可直接粘贴到 Excel。`);
  }catch(error){notify(error.message,true);}
});
$('open-analytics').addEventListener('click',event=>{
  event.preventDefault();event.stopPropagation();
  chrome.tabs.create({url:chrome.runtime.getURL('analytics.html')}).catch(error=>notify(error.message,true));
});
$('unlisten')?.addEventListener('click',()=>void act('unlisten',{},'已停止监听。'));
$('stop').addEventListener('click',()=>{
  if(!confirm('确定停止全部自动操作和监听吗？'))return;
  void act('stop',{},'已停止全部操作。');
});
$('product-search').addEventListener('input',renderProducts);
$('filter-unset').addEventListener('change',renderProducts);
$('test').addEventListener('click',async()=>{
  const text=$('test-text').value.trim();if(!text)return;
  try{
    const result=await call('test',{text});
    const target=$('command-result');target.className='result';
    if(result.type==='switch'){target.classList.add('ok');target.textContent=`匹配到 ${result.product.seq}号 · ${result.product.name}`;}
    else{target.classList.add('bad');target.textContent=commandHint(result);}
  }catch(error){notify(error.message,true);}
});
$('add-rule').addEventListener('click',()=>{
  ensureRulesDraft();rulesDraft.push(normalizeRule({time:'20:00',days:[1,2,3,4,5,6],enabled:true},rulesDraft.length));
  rulesDirty=true;drawRules();markRulesDirty();
});
$('toggle-rules').addEventListener('click',()=>{
  ensureRulesDraft();if(!rulesDraft.length)return;
  const enable=rulesDraft.some(rule=>!rule.enabled);
  rulesDraft.forEach(rule=>rule.enabled=enable);rulesDirty=true;drawRules();markRulesDirty();
});
$('save-rules').addEventListener('click',async()=>{
  if(busy)return;busy=true;
  try{
    const rules=currentRules().map(rule=>({id:rule.id,time:rule.time,days:[...rule.days].sort((a,b)=>a-b),enabled:!!rule.enabled}));
    await call('rules',{rules});rulesDirty=false;rulesDraft=rules.map(normalizeRule);drawRules();
    setText('rules-message','排期已保存。');notify('排期已保存。');await refresh();
  }catch(error){notify(error.message,true);setText('rules-message',error.message);}
  finally{busy=false;}
});

function talkTrackText(data){
  const b=data?.brief||{};
  const lines=[];
  if(b.product)lines.push(`商品：${b.product.seq}号 ${b.product.mainAlias||b.product.name||''}`);
  if(b.sellingPoints?.length)lines.push(`卖点：${b.sellingPoints.join('、')}`);
  if(b.history)lines.push(`本场：讲解${b.history.explainCount||0}次 / 弹卡${b.history.cardCount||0}次 / 讲解${Math.round((b.history.explainDurationMs||0)/1000)}秒`);
  if(b.cleanedTranscripts?.length){lines.push('主播近期原话：');lines.push(...b.cleanedTranscripts.slice(-8).map((t,i)=>`${i+1}. ${t}`));}
  if(b.prompt)lines.push('','话术提示词（给下游 agent）：',b.prompt);
  return lines.join('\n')||'暂无可用话术数据。';
}
const TALK_TRACK_COPY_PREFIX='请使用 qianfan-talk-track 技能，基于以下千帆助手讲解简报，先做语境纠错与事实核验，再为主播生成3条口语化、不重复、可直接照读的讲解话术（每条15-40字）：\n\n';
$('quick-talk-track')?.addEventListener('click',async()=>{
  try{
    const data=await call('talk-track');
    await copyText(TALK_TRACK_COPY_PREFIX+talkTrackText(data));
    notify('话术简报已复制，直接粘贴给话术助手即可。');
  }catch(e){notify(e.message||'复制话术简报失败',true);}
});
$('quick-talk-track')?.setAttribute('title','生成当前商品讲解简报并复制给话术助手（只读）');
const versionNode=$('version');if(versionNode)versionNode.textContent=`V${chrome.runtime.getManifest().version}`;
void refresh();setInterval(()=>void refresh(),1500);
globalThis.__SIDEPANEL_READY__=true;
