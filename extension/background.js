import {TaskQueue,Deduper,normalize,parseCommand,matchProductText,hasTriggerPhrase,triggerTarget,triggerRank,commandHint,canCommitPartial,buildTalkTrackBrief,buildMultiTalkTrackBrief,productConflicts,suggestAliases,suggestAliasInfo,aliasConflicts,defaultRules,validateRules,Clock,nextSlots,gate,recoverLedger,summarizeAnalytics,aggregateAnalytics,analyticsCsv,classifyHotProducts,isActiveProductSwitch,applyPlatformTotals,mergePlatformCumulative} from './core.js';
import accepted from './acceptance.js';
const q=new TaskQueue(),deduper=new Deduper();let state,initialized,queue=Promise.resolve(),clock=null,pumping=false,tickBusy=false,epoch=0,lastTickAt=0,disconnectSince=0;
let cardTimer=null,cardMisses=0,lastCardClick=0,nextCardAt=0,networkLastKey='',networkLastAt=0,platformProbeAt=0,platformProbePending=false;
const initial={binding:null,aliases:{},mainAliases:{},rules:defaultRules(),logs:[],ledger:{},analytics:[],platformTotals:{},platformSession:null};
let audioGeneration=0, preparingModel=false, voiceRequest=0, pendingCapture=null, actionActor='auto', triggerUntil=0, pendingTarget=null, lastAudio=null, audioRetryAt=0, sessionSince=0, capturePromise=null, wantListening=false, audioRecoveryAttempts=0, audioRecoveryTimer=null, lastAudioTickAt=0;
async function rememberCapture(tabId,streamId){pendingCapture={tabId,streamId,at:Date.now()};try{await chrome.storage.session.set({pendingCapture});}catch{}}
async function takeCapture(tabId){
  let value=pendingCapture;
  if(!value&&capturePromise){try{await capturePromise;}catch{}value=pendingCapture;}
  if(!value){try{value=(await chrome.storage.session.get('pendingCapture')).pendingCapture||null;}catch{}}
  pendingCapture=null;try{await chrome.storage.session.remove('pendingCapture');}catch{}
  return value&&value.tabId===tabId&&Date.now()-value.at<30000?value.streamId:null;
}
function defaultRuntime(modelPrepared){
  return {enabled:false,listening:false,session:null,controlTab:null,screenTab:null,current:null,lastCommand:null,products:[],pageLock:null,status:'打开千帆直播中控，点击「连接千帆中控」。',model:{state:modelPrepared?'已下载':'待检查'},autoComments:false};
}
async function saveRuntime(){
  if(!state)return;
  const r=state.runtime;
  try{
    await chrome.storage.session.set({runtime:{enabled:r.enabled,listening:r.listening,session:r.session,liveWrites:r.liveWrites,controlTab:r.controlTab,screenTab:r.screenTab,cardPaused:r.cardPaused,current:r.current,cardClicks:r.cardClicks,model:r.model,lastCommand:r.lastCommand,recognition:r.recognition,audioPhase:r.audioPhase,voiceHits:r.voiceHits,lastAudio,autoComments:r.autoComments}});
  }catch{}
}
// Fixed, user-requested auto comments (simple, no configuration).
const AUTO_COMMENTS=[
  {name:'qf-comment1',period:2,text:'买二送一（仅限当天）：直间买任意两款送福袋～扣已拍联系客服才送～不扣不联系无效'},
  {name:'qf-comment2',period:3,text:'第一次来的宝贝点点关注～不迷路！每周上新！每场整点抽奖！'}
];
async function ensureCommentAlarms(){
  for(const c of AUTO_COMMENTS)await chrome.alarms.create(c.name,{delayInMinutes:c.period,periodInMinutes:c.period}).catch(()=>{});
}
async function clearCommentAlarms(){for(const c of AUTO_COMMENTS)await chrome.alarms.clear(c.name).catch(()=>{});}
async function validateRestoredTabs(){
  const r=state?.runtime;if(!r?.enabled)return;
  const [control,screen]=await Promise.all([r.controlTab,r.screenTab].map(id=>id==null?null:chrome.tabs.get(id).catch(()=>null)));
  const onArk=tab=>tab?.url?.startsWith('https://ark.xiaohongshu.com/');
  if(!onArk(control)||!onArk(screen))await shutdown('恢复自动操作时发现中控或大屏已关闭，全部任务已停止。');
}
const MODEL_VERSION='sensevoice-2025-09-09-v2';
async function init(){
  if(initialized)return initialized;
  initialized=(async()=>{
    const [data,session]=await Promise.all([
      chrome.storage.local.get(['config','modelPrepared','modelVersion']),
      chrome.storage.session.get('runtime').catch(()=>({}))
    ]);
    const modelReady=Boolean(data.modelPrepared&&data.modelVersion===MODEL_VERSION);
    const saved=session?.runtime||null;
    state={...initial,...data.config,runtime:defaultRuntime(modelReady)};
    // V1.2.0 archived summaries in storage.local; per user decision local
    // archives are removed entirely (history belongs in GitHub, not RAM/disk).
    delete state.archives;
    if(saved){
      const r=state.runtime;
      for(const key of ['enabled','listening','session','liveWrites','controlTab','screenTab','cardPaused','current','cardClicks','model','lastCommand','recognition','audioPhase','voiceHits','autoComments'])if(key in saved)r[key]=saved[key];
      if(saved.lastAudio)lastAudio=saved.lastAudio;
      if(r.listening&&!r.audioPhase)r.audioPhase='本地识别运行中';
      if(r.model?.state==='已下载')r.model={state:modelReady?'已下载':'待检查'};
      if(!modelReady){r.listening=false;r.audioPhase=null;r.model={state:'待检查'};}
    }
    recoverLedger(state.ledger);
    const r=state.runtime;
    if(saved?.enabled&&r.session){
      q.start();
      q.paused=!!r.cardPaused;
      if(r.current)q.current=r.current;
      clock=new Clock(Date.now());
      try{
        const offscreen=(await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']})).length>0;
        if(r.listening&&!offscreen){r.listening=false;r.audioPhase=null;}
      }catch{}
      // Service-worker restart: restored listening + live offscreen means the
      // old code left wantListening=false, so the watchdog logged forever but
      // scheduleAudioRecovery refused to run. Restore the recovery intent.
      if(r.listening)wantListening=true;
      await chrome.alarms.create('qf-recovery',{periodInMinutes:1});
      if(q.current&&r.liveWrites?.products)startCardLoop();
      await log('已从浏览器休眠中恢复本场自动操作。','warn');
      setTimeout(()=>void validateRestoredTabs(),0);
    }else{
      if(saved){
        for(const key of ['enabled','listening','session','liveWrites','controlTab','screenTab','cardPaused','current','cardClicks','model','lastCommand','recognition'])delete r[key];
        Object.assign(r,defaultRuntime(data.modelPrepared));
        state.runtime=r;
      }
      await stopAudio();
      await chrome.alarms.clear('qf-recovery');
    }
    if(r.autoComments&&r.session)await ensureCommentAlarms();else await clearCommentAlarms();
    await save();
    void saveRuntime();
  })();
  return initialized;
}
let saveTail=Promise.resolve();
const save=()=>{saveTail=saveTail.catch(()=>{}).then(()=>chrome.storage.local.set({config:{binding:state.binding,aliases:state.aliases,mainAliases:state.mainAliases,rules:state.rules,logs:state.logs,ledger:state.ledger,analytics:state.analytics,platformTotals:state.platformTotals,platformSession:state.platformSession}}));return saveTail;};
const serial=fn=>{const p=queue.then(fn,fn);queue=p.catch(()=>{});return p;};
async function log(text,level='info'){
  const now=Date.now(),last=state.logs[0];
  if(last&&last.text===text&&now-last.at<8000){last.at=now;last.count=(last.count||1)+1;await save();return;}
  state.logs.unshift({at:now,text,level,count:1});if(state.logs.length>2000)state.logs=state.logs.slice(0,2000);state.runtime.status=text;await save();
}
// Second-stage analytics: append-only event stream for explain/card/switch/lottery/platform.
// Kept in storage.local with a cap; aggregates are computed on demand in core.js.
function recordAnalytics(event){
  if(!state)return;
  state.analytics.push({at:Date.now(),session:state.runtime?.session?.id||null,...event});
  if(state.analytics.length>5000)state.analytics=state.analytics.slice(-5000);
  void save();
}
function recordExplainEnd(product){
  if(!product?.id)return;
  const open=state.analytics.findLast(e=>e.type==='explain-start'&&e.id===product.id&&!e.closed);
  if(open){open.closed=true;recordAnalytics({type:'explain-end',id:product.id,seq:product.seq,name:product.name,startedAt:open.at,durationMs:Date.now()-open.at});}
}
function autoInsights(summary){
  const rows=classifyHotProducts(summary).products.filter(p=>Number.isInteger(p.seq));
  const totals=summary.totals||{},lines=[];
  lines.push('数据口径：单个商品累计点击≥100才判定；点击率=点击/曝光，支付转化率=支付人数/点击；两项均≥8%=爆款，仅一项≥8%=潜在爆款。');
  if(!rows.length){lines.push('本场尚无足够事件，暂不做判断。');return lines;}
  const count=level=>rows.filter(p=>p.level===level).length;
  lines.push(`可判定 ${rows.length-count('insufficient')}/${rows.length}（点击≥100）：爆款 ${count('hot')}、潜在爆款 ${count('potential')}、观察 ${count('watch')}、数据不足 ${count('insufficient')}。`);
  const names=level=>rows.filter(p=>p.level===level).slice(0,8).map(p=>`${p.seq}号`).join('、');
  if(count('hot'))lines.push(`爆款：${names('hot')}（累计点击≥100，点击率与支付转化率均≥8%）。`);
  else lines.push('爆款：暂无（需同时满足累计点击≥100、点击率≥8%、支付转化率≥8%）。');
  if(count('potential'))lines.push(`潜在爆款：${names('potential')}（累计点击≥100，但仅一项达标）。`);
  if(count('watch'))lines.push(`观察：${names('watch')}（累计点击≥100，两项均<8%）。`);
  const low=rows.filter(p=>/累计点击不足/.test(p.levelReason||'')).length;
  if(low)lines.push(`数据不足：${low} 个商品累计点击不足100，先继续攒数据，不贴爆款标签。`);
  const dur=[...rows].sort((a,b)=>(b.explainDurationMs||0)-(a.explainDurationMs||0))[0];
  if(dur){const share=totals.explainDurationMs?Math.round((dur.explainDurationMs||0)/totals.explainDurationMs*100):0;lines.push(`行为观察（不计入爆款判定）：讲解时长第一 ${dur.seq}号 ${((dur.explainDurationMs||0)/60000).toFixed(1)}分钟，占本场${share}%。`);}
  const cards=[...rows].sort((a,b)=>(b.cardClicks||0)-(a.cardClicks||0))[0];
  if(cards&&(cards.cardClicks||0)>0)lines.push(`弹卡最多：${cards.seq}号 ${cards.cardClicks}次（节奏参考，不等于成交转化）。`);
  return lines;
}
async function message(tab,m){if(tab==null)return null;try{return await chrome.tabs.sendMessage(tab,{to:'content',...m},{frameId:0});}catch{return null;}}
// data-probe must see content nested in iframes (screens can be iframe shells).
// Call the content probe via executeScript(allFrames) and merge responses; if
// the isolated-world global is unavailable, fall back to the old top-frame message.
async function probeTabDeep(tab){
  await attach(tab).catch(()=>{});
  // allFrames probe function can only call __QF_PROBE__ where content.js is
  // loaded. attach() only injects the top frame, so a frame hop previously
  // returned null every time (diagnostic showed frames:1 / hasExposure:false).
  try{await chrome.scripting.executeScript({target:{tabId:tab,allFrames:true},files:['content.js']});}catch{}
  const acc={ok:true,rows:[],bySku:[],debugs:[]};
  try{
    const results=await chrome.scripting.executeScript({target:{tabId:tab,allFrames:true},func:async()=>{try{return typeof globalThis.__QF_PROBE__==='function'?await globalThis.__QF_PROBE__():null;}catch(error){return {error:String(error?.message||error).slice(0,100)};}}});
    for(const r of results||[]){const x=r.result;if(!x)continue;
      if(x.error){acc.debugs.push({tab,frameId:r.frameId,error:x.error});continue;}
      if(x.debug)acc.debugs.push({tab,frameId:r.frameId,...x.debug});
      if(x.rows)acc.rows.push(...x.rows);if(x.bySku)acc.bySku.push(...x.bySku);
    }
  }catch(error){acc.debugs.push({tab,error:String(error?.message||error).slice(0,300)});}
  // Existing top frame + same-origin iframe can both see the same SKU table.
  // Merge duplicate ids (or sequence) before storing/classifying; otherwise
  // bySku doubles 30→60 and the same rows are processed twice.
  if(acc.bySku.length){
    const uniq=new Map();
    for(const item of acc.bySku){
      const key=item.id||`seq:${item.seq}`;
      const prev=uniq.get(key);
      if(!prev)uniq.set(key,item);
      else uniq.set(key,{...prev,metrics:{...(prev.metrics||{}),...(item.metrics||{})}});
    }
    acc.bySku=[...uniq.values()];
  }
  if(acc.rows.length||acc.bySku.length||acc.debugs.length)return acc;
  const fallback=await message(tab,{type:'data-probe'});
  return fallback?.ok?fallback:acc;
}
async function lotteryNewTab(before,entry){
  const deadline=entry.at+90000;
  for(let i=0;i<14;i++){
    await new Promise(r=>setTimeout(r,300));
    if(Date.now()>=deadline)return null;
    let tabs=[];try{tabs=await chrome.tabs.query({});}catch{return null;}
    const tab=tabs.find(t=>!before.has(t.id)&&/ark\.xiaohongshu\.com/i.test(t.url||''));
    if(!tab)continue;
    try{await chrome.scripting.executeScript({target:{tabId:tab.id},files:['content.js']});}catch{}
    await new Promise(r=>setTimeout(r,250));
    const res=await message(tab.id,{type:'lottery-direct',deadline});
    if(res){await chrome.tabs.remove(tab.id).catch(()=>{});return res;}
  }
  return null;
}
async function attach(tab){
  const alive=await message(tab,{type:'ping'});
  const expected=(()=>{try{return chrome.runtime.getManifest().version;}catch{return '';}})();
  if(alive?.ok&&alive.version===expected)return;
  try{await chrome.scripting.executeScript({target:{tabId:tab},func:()=>{try{delete globalThis.__QF_HELPER__;delete globalThis.__QF_PROBE__;}catch{}},world:'ISOLATED'});}catch{}
  await chrome.scripting.executeScript({target:{tabId:tab},files:['content.js']});
  try{
    await chrome.scripting.executeScript({target:{tabId:tab},func:()=>{try{delete globalThis.__QF_NET__;}catch{}},world:'MAIN'});
    await chrome.scripting.executeScript({target:{tabId:tab},files:['network-capture.js'],world:'MAIN'});
  }catch{}
}
async function snap(tab,full=false,lottery=false){const r=await message(tab,{type:'snapshot',full,lottery});return r?.ok?r.data:null;}
async function currentTab(){
  const active=(await chrome.tabs.query({active:true,currentWindow:true}))[0];
  if(active?.url?.startsWith('https://ark.xiaohongshu.com/'))return active;
  for(const id of [state?.runtime?.screenTab,state?.runtime?.controlTab]){
    if(id==null)continue;
    const tab=await chrome.tabs.get(id).catch(()=>null);
    if(tab?.url?.startsWith('https://ark.xiaohongshu.com/'))return tab;
  }
  return active;
}
async function pickTab(kind){
  const path=kind==='control'?'/live_center_control':'/iframe/live_screen/operation';
  const isPath=tab=>{try{const u=new URL(tab?.url||'about:blank');return u.origin==='https://ark.xiaohongshu.com'&&u.pathname===path;}catch{return false;}};
  // Two big-screen tabs are common (商品 + 流量). For the audio/data screen,
  // use the one the operator is LOOKING AT now, even if runtime.screenTab still
  // points to the other screen from an earlier confirmation. Otherwise verify
  // binds the wrong tab and the data probe/voice setup appears “empty”.
  if(kind==='screen'){
    const [active]=await chrome.tabs.query({active:true,currentWindow:true}).catch(()=>[]);
    if(isPath(active))return active;
  }
  const preferred=kind==='control'?state?.runtime.controlTab:state?.runtime.screenTab;
  if(preferred!=null){
    const tab=await chrome.tabs.get(preferred).catch(()=>null);
    if(isPath(tab))return tab;
  }
  const [active]=await chrome.tabs.query({active:true,currentWindow:true}).catch(()=>[]);
  if(isPath(active))return active;
  const tabs=await chrome.tabs.query({}).catch(()=>[]);
  return tabs.find(isPath)||null;
}
async function stopAudio(){
  audioGeneration++;
  stopCardLoop();
  voiceSnapshot=null;
  const runtime=state.runtime;
  runtime.listening=false;
  runtime.audioPhase=null;
  runtime.audioStats=null;
  runtime.recognition=null;
  runtime.productTrial=null;
  if(runtime.liveWrites?.products)runtime.liveWrites.products=false;
  runtime.cardPaused=false;q.paused=false;
  q.current=null;q.pendingSwitch=null;runtime.current=null;
  if(q.activeKind==='switch'||q.activeKind==='card'){
    q.generation++;
    await message(runtime.controlTab,{type:'stop'});
  }
  preparingModel=false;
  try {
    if((await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']})).length){
      await chrome.runtime.sendMessage({to:'offscreen',type:'stop'}).catch(()=>{});
      await chrome.offscreen.closeDocument();
    }
  }catch{}
  void saveRuntime();
}
async function shutdown(reason='所有自动操作已停止。',quiet=false,preserveCapture=false){
  wantListening=false;audioRecoveryAttempts=0;if(audioRecoveryTimer){clearTimeout(audioRecoveryTimer);audioRecoveryTimer=null;}
  epoch++;q.stop();stopCardLoop();voiceSnapshot=null;
  if(!preserveCapture){pendingCapture=null;try{await chrome.storage.session.remove('pendingCapture');}catch{}}
  if(!state)return;const r=state.runtime;if(r.current)recordExplainEnd(r.current);r.enabled=false;r.session=null;r.current=null;r.productTrial=null;r.liveWrites=null;r.cardPaused=false;r.autoComments=false;clock=null;
  await Promise.all([message(r.controlTab,{type:'stop'}),message(r.controlTab,{type:'unwatch'}),message(r.screenTab,{type:'unwatch'})]);
  await clearCommentAlarms();
  await stopAudio();
  for(const item of Object.values(state.ledger))if(item.status==='claimed')item.status='cancelled';await chrome.alarms.clear('qf-recovery');if(!quiet)await log(reason,'warn');void saveRuntime();
}
async function fresh(full=false,lottery=false){const [control,screen]=await Promise.all([snap(state.runtime.controlTab,full,lottery),snap(state.runtime.screenTab)]);return {control,screen};}
async function bind(){
  const tab=await pickTab('control'),url=new URL(tab?.url||'about:blank');
  if(url.origin!=='https://ark.xiaohongshu.com'||url.pathname!=='/live_center_control')throw Error('请先打开千帆直播中控，再点连接。');
  const stopping=shutdown('正在连接千帆中控。',true,true),version=epoch;
  await stopping;await attach(tab.id);
  const control=await snap(tab.id,true);
  if(version!==epoch)throw Error('连接已取消。');
  if(!control?.account)throw Error('无法确认店铺。请检查千帆登录状态后重新连接。');
  state.binding={account:control.account,boundAt:Date.now(),identityKind:'visible-shop-name-fingerprint-manually-confirmed'};
  state.runtime.controlTab=tab.id;
  updateProducts(control);
  await log('中控已连接。开播后到数据大屏确认本场。','info','manual');
}
function updateProducts(control){
  const products=(control.products||[]).map(p=>{
    const info=suggestAliasInfo(p.name);
    const suggested=info.aliases.length?info.aliases:suggestAliases(p.name);
    const mainAlias=state.mainAliases?.[p.id]??info.main??suggested[0]??'';
    return {...p,mainAlias,aliasNeedsReview:!state.mainAliases?.[p.id]&&info.needsReview,aliases:(state.aliases[p.id]??suggested.slice(1)).filter(x=>x!==mainAlias)};
  });
  const incomplete=products.filter(p=>!p.id||!p.name||!Number.isInteger(p.seq)||p.seq<1).length;
  Object.assign(state.runtime,{control,products,productsAt:Date.now(),productRead:{total:products.length,incomplete}});
  return products;
}
async function refreshProducts(){const s=await snap(state.runtime.controlTab,true);if(!s)throw Error('中控未连接，请切回中控重新绑定。');return updateProducts(s);}
async function verify(consent){if(!state.binding)throw Error('请先连接千帆中控。');const tab=await pickTab('screen');const url=new URL(tab?.url||'about:blank');if(url.origin!=='https://ark.xiaohongshu.com'||url.pathname!=='/iframe/live_screen/operation')throw Error('请在有声音的数据大屏确认本场。');const room=url.searchParams.get('roomId');if(!room||!/^[A-Za-z0-9_-]{1,128}$/.test(room))throw Error('大屏缺少房间标识，请从中控重新打开数据大屏。');
  const version=epoch;
  if(state.runtime.session&&state.runtime.screenTab===tab.id){
    const pair=await fresh();
    if(version===epoch&&!gate(state.binding,state.runtime.session,pair.control,pair.screen))return;
  }
  if(!consent)throw Error('请勾选「这是我的直播间，正在开播」。');
  if(version!==epoch)throw Error('已停止。请重新确认本场。');
  const stopping=shutdown('正在确认本场。',true,true);
  const verifying=epoch;
  await stopping;state.runtime.screenTab=tab.id;await attach(tab.id);const {control,screen}=await fresh(true);
  if(!control||control.account!==state.binding.account||control.live!=='live'||!control.startLabel||screen?.live!=='live'){
    const why=!control?'中控读取失败':control.account!==state.binding.account?'中控账号不一致':control.live!=='live'?`中控状态=${control.live}`:!control.startLabel?'中控未读到开播时间':`大屏状态=${screen?.live||'未读取'}`;
    throw Error(`无法同时确认中控与大屏正在直播（${why}），保持停止。请检查页面。`);
  }
  if(verifying!==epoch||screen.room!==room)throw Error('页面已变化，请重新确认本场。');
  state.runtime.session={id:crypto.randomUUID(),account:control.account,room,startLabel:control.startLabel,controlBoot:control.boot,screenBoot:screen.boot,manualConfirmedAt:Date.now()};
  state.runtime.screen=screen;updateProducts(control);await log('本场已确认。可以开启语音控制或定时抽奖。','info','manual');
  await autoEnableLottery();
  await autoEnableComments();
}
async function autoEnableComments(){
  const r=state.runtime;
  if(!r?.session)return;
  try{
    // Auto comments are an independent line: they must NOT require voice
    // control/listening or start() to be turned on. gate() still verifies the
    // confirmed live session before every send.
    r.autoComments=true;
    await ensureCommentAlarms();
    await log('本场已默认启用：定时自动评论。','info','manual');
    void saveRuntime();
  }catch(error){await log(`定时自动评论默认开启失败：${String(error?.message||error).slice(0,100)}`,'warn');}
}
async function autoEnableLottery(){
  const r=state.runtime;
  if(!r?.session||r.liveWrites?.lottery||!nextSlots(state.rules).length)return;
  try{
    if(!r.enabled)await start();
    if(!r.enabled||!r.session)return;
    r.liveWrites={...(r.liveWrites||{}),session:r.session.id,lottery:true,lotteryConfig:null,lotteryKey:crypto.randomUUID()};
    clock=new Clock(Date.now());
    await log('本场已默认启用：定时抽奖。','info','manual');
    void saveRuntime();
  }catch(error){await log(`定时抽奖默认开启失败：${String(error?.message||error).slice(0,100)}`,'warn');}
}
async function start(){
  const version=epoch;
  const {control,screen}=await fresh();
  if(version!==epoch)throw Error('启动已取消。');
  const runtime=state.runtime;
  const error=gate(state.binding,runtime.session,control,screen);
  if(error)throw Error(error);
  if(runtime.enabled)return;
  const watched=await Promise.all([
    message(runtime.controlTab,{type:'watch'}),
    message(runtime.screenTab,{type:'watch'})
  ]);
  if(version!==epoch)throw Error('启动已取消。');
  if(watched.some(response=>!response?.ok)){
    await shutdown('页面连接中断，请重新连接中控并确认本场。');
    throw Error(runtime.status);
  }
  q.start();
  runtime.enabled=true;
  clock=new Clock(Date.now());
  await chrome.alarms.create('qf-recovery',{periodInMinutes:1});
  if(version!==epoch){
    await chrome.alarms.clear('qf-recovery');
    throw Error('启动已取消。');
  }
  void saveRuntime();
}
// A dedicated paced loop, independent of ASR or the lottery clock. The MV3 port
// and alarms in init() keep the service worker alive; this interval only decides
// when to try the next card. Every attempt still re-arms and re-checks the page.
function stopCardLoop(){
  if(cardTimer){clearInterval(cardTimer);cardTimer=null;}
  void chrome.alarms.clear('qf-card').catch(()=>{});
}
function startCardLoop(){
  if(cardTimer)return;
  cardTimer=setInterval(()=>{
    if(!state?.runtime.enabled||!state.runtime.liveWrites?.products||!q.current||q.paused){if(!state?.runtime.enabled||!state.runtime.liveWrites?.products||!q.current||q.paused)stopCardLoop();return;}
    if(Date.now()<nextCardAt)return;
    void processQueue();
  },1200);
  void chrome.alarms.create('qf-card',{periodInMinutes:1}).catch(()=>{});
}
async function processQueue(){if(pumping||(!state.runtime.liveWrites?.products&&!q.pendingSwitch&&!q.pendingLottery))return;pumping=true;try{await q.pump(async(task,cancelled)=>{
  if(task.kind==='card'&&Date.now()<nextCardAt)return {ok:true,waiting:true,reason:'card-pacing'};
  if(task.kind==='card'&&Date.now()-lastCardClick<2500)return {ok:true,waiting:true,reason:'card-throttle'};
  const {control,screen}=await fresh();
  if(cancelled())return {ok:false};
  const error=gate(state.binding,state.runtime.session,control,screen);if(error){await shutdown(error);return {ok:false};}
  const r=state.runtime,s=r.session;
  if(control.boot!==s.controlBoot||screen.boot!==s.screenBoot){await shutdown('页面已刷新，本场授权取消。请重新核验。');return {ok:false};}
  const trial=task.kind==='switch'&&r.productTrial;
  const permit=r.liveWrites;
  const liveProduct=Boolean(r.listening&&permit?.session===s.id&&permit.products&&task.product?.permitKey===permit.productKey);
  const liveLottery=Boolean(permit?.session===s.id&&permit.lottery);
  const allowProduct=liveProduct||Boolean(trial&&r.listening&&trial.session===s.id&&trial.id===task.product.id&&trial.seq===task.product.seq&&task.product.trialKey===trial.key&&Date.now()<trial.until);
  const audioVersion=audioGeneration;
  if(trial&&allowProduct)r.productTrial=null;
  const token=crypto.randomUUID();const auth=await message(r.controlTab,{type:'arm',token,account:state.binding.account,startLabel:s.startLabel,productsAccepted:allowProduct,lotteryAccepted:liveLottery,ttl:120000});
  if(!auth?.ok){
    if(task.kind==='card'){
      cardMisses++;
      if(cardMisses>8){q.current=null;r.current=null;stopCardLoop();void saveRuntime();await log('弹卡授权连续失败，已停止该商品循环；语音监听不受影响。','warn');}
      return {ok:true,waiting:true,reason:'arm-failed'};
    }
    if(task.kind==='lottery'){
      await log('抽奖页面授权失败，本次抽奖跳过；语音监听与弹卡继续。','warn');
      return {ok:false,skipped:true};
    }
    await shutdown('页面授权失败，已停止。');return{ok:false};
  }
  if(cancelled())return{ok:false};
  let lotteryResult=null;
  if(task.kind==='lottery'){
    r.pageLock='lottery';
    try{
      const key=task.job.key,entry=state.ledger[key];if(!entry||entry.status!=='claimed')return{ok:false};if(Date.now()-entry.at>=30000){entry.status='missed-waiting-lock';await save();await log('抽奖任务等待超过30秒，本次不补发。','warn');return{ok:false,skipped:true};}
      entry.status='dispatched';entry.dispatchedAt=Date.now();await save();if(cancelled())return{ok:false};
      const beforeTabs=new Set((await chrome.tabs.query({})).map(t=>t.id));
      let res=await message(r.controlTab,{type:'execute',kind:'lottery',token,boot:s.controlBoot,allowWrite:liveLottery,openIfClosed:Boolean(r.liveWrites?.lottery&&r.enabled&&r.session),deadline:entry.at+90000,config:liveLottery?permit.lotteryConfig:null});
      if(liveLottery&&res&&!res.ok&&!res.uncertain&&!res.dry){const direct=await lotteryNewTab(beforeTabs,entry);if(direct)res=direct;}
      entry.status=res?.ok?(res.dry?'dry-run':'success'):res?.uncertain?'uncertain':res?.skipped?'skipped':'failed';entry.endedAt=Date.now();entry.elapsedMs=entry.endedAt-entry.at;entry.clickedAt=res?.clickedAt;entry.autofilled=res?.autofilled===true;entry.message=res?.message||'页面无响应，结果不明，不重试。';lotteryResult=res;
      // A skipped duplicate/lookup after a nearby successful lottery must not be
      // shown as an error; it misleads the operator into thinking the draw failed.
      let duplicateAfterSuccess=false;
      if(entry.status==='skipped'&&/中控未读到「确定发起」/.test(entry.message)){
        const recentSuccess=Object.values(state.ledger).some(x=>x!==entry&&x.status==='success'&&x.ruleId===entry.ruleId&&Math.abs((x.endedAt||x.at||0)-(entry.at||0))<120000);
        if(recentSuccess){duplicateAfterSuccess=true;entry.message='同一时段已有抽奖成功记录，本次重复检查已跳过。';}
      }
      await log(entry.message,entry.status==='success'||duplicateAfterSuccess?'info':'warn');
      recordAnalytics({type:'lottery',status:entry.status,scheduledAt:entry.at,clickedAt:res?.clickedAt,message:entry.message});
      if(!res||res.uncertain){await log('抽奖结果不明：只停止本次抽奖，语音和弹卡继续；请人工检查，程序不重试。','warn');return res;}
    }finally{r.pageLock=null;}
    // CRITICAL: NEVER fall through to product execute after a lottery task.
    // The old missing return executed the lottery a second time ~300ms after
    // success and logged "中控未读到确定发起" even though the draw succeeded.
    return lotteryResult;
  }
  if(task.kind==='card'&&!liveProduct){q.current=null;r.current=null;stopCardLoop();return {ok:true,waiting:true};}
  if(cancelled())return{ok:false};const res=await message(r.controlTab,{type:'execute',kind:task.kind,product:task.product,token,boot:s.controlBoot,allowWrite:allowProduct&&audioVersion===audioGeneration&&(liveProduct?r.liveWrites?.productKey===permit.productKey:Date.now()<trial.until),deadline:liveProduct?undefined:trial?.until});
  if(cancelled()){
    if(res?.clickedAt)await log('商品操作已发出，随后被取消。请在中控查看当前商品。','warn');
    return {ok:false,cancelled:true};
  }
  if(!res){
    if(task.kind==='card'){
      cardMisses++;
      if(cardMisses>12){q.current=null;r.current=null;stopCardLoop();await log('连续无法读取弹卡按钮，已停止该商品循环；请检查中控页面。','warn');return{ok:true,stopped:true};}
      return {ok:true,waiting:true,reason:'no-response'};
    }
    await shutdown('页面无响应，已停止全部任务。');return {ok:false};
  }
  if(res.waiting){
    if(task.kind==='card'){
      cardMisses=0;
      if(res.reason==='explain-ended'){
        if(q.current?.id===task.product.id&&q.current?.seq===task.product.seq){recordExplainEnd(q.current);q.current=null;r.current=null;stopCardLoop();void saveRuntime();await log('该商品已结束讲解，停止循环弹卡。');}
        else await log(`${task.product.seq}号已不在讲解；旧弹卡任务停止，当前商品不受影响。`,'info');
      }
    }
    return res;
  }
  if(res.already||res.skipped){
    await log(res.message,res.skipped?'warn':'info');
    if(task.kind==='card'){q.current=null;r.current=null;stopCardLoop();void saveRuntime();}
    else if(task.kind==='switch'&&res.already&&!res.dry){r.current=task.product;q.current=task.product;r.cardClicks=0;cardMisses=0;lastCardClick=0;nextCardAt=Date.now()+20000;startCardLoop();void saveRuntime();}
    return {...res,ok:false,skipped:true};
  }
  if(res.dry){await log(res.message||`试运行：应讲解${task.product.seq}号；未点击。`);return res;}
  if(res.ok){
    if(task.kind==='switch'){
      if(r.current&&(r.current.id!==task.product.id||r.current.seq!==task.product.seq))recordExplainEnd(r.current);
      r.current=task.product;
      r.lastProductClick={seq:task.product.seq,at:res.clickedAt,afterRecognitionMs:res.clickedAt-task.product.recognizedAt};
      r.cardClicks=0;cardMisses=0;lastCardClick=0;nextCardAt=res.clickedAt+20000;
      await log(`已点击讲解${task.product.seq}号，开始循环弹卡。`);
      startCardLoop();
      recordAnalytics({type:'switch',id:task.product.id,seq:task.product.seq,name:task.product.name,clickedAt:res.clickedAt,afterRecognitionMs:res.clickedAt-task.product.recognizedAt,rank:task.product?.rank,fast:task.product?.fast});
      recordAnalytics({type:'explain-start',id:task.product.id,seq:task.product.seq,name:task.product.name,manual:false});
      void probePlatform(true);
      void saveRuntime();
    }else if(task.kind==='card'){
      lastCardClick=res.clickedAt||Date.now();nextCardAt=lastCardClick+20000;r.cardClicks=(r.cardClicks||0)+1;cardMisses=0;
      if(r.cardClicks===1||r.cardClicks%20===0)await log(`已弹卡${task.product.seq}号（本商品第${r.cardClicks}次）。`);
      recordAnalytics({type:'card',id:task.product.id,seq:task.product.seq,name:task.product.name,count:r.cardClicks});
    }
  }else if(task.kind==='card'&&res.transient){
    cardMisses++;
    if(cardMisses>12){q.current=null;r.current=null;stopCardLoop();await log('弹卡按钮连续异常，已停止该商品循环；语音监听不受影响。','warn');}
    else await log(`等待弹卡按钮（${res.message||'页面暂时不可用'}）。`,'warn');
  }else if(task.kind==='card'){
    // A card click can be cancelled by a new voice switch or by the lottery
    // lock. That is an ordinary pre-emption, never a reason to stop listening.
    const keepForLottery=Boolean(q.pendingLottery);
    if(!keepForLottery&&q.current?.id===task.product.id&&q.current?.seq===task.product.seq){q.current=null;r.current=null;void saveRuntime();}
    stopCardLoop();
    await log(res?.uncertain?`${task.product.seq}号弹卡结果未确认（${res.message||'页面状态变化'}）；${keepForLottery?'抽奖结束后自动恢复弹卡，监听继续。':'已停止该商品循环，监听继续。'}`:`${task.product.seq}号弹卡未执行（${res?.message||'页面异常'}）；${keepForLottery?'抽奖结束后自动恢复弹卡，监听继续。':'已停止该商品循环，监听继续。'}`,'warn');
    return {...res,ok:false,skipped:true};
  }else if(task.kind==='switch'){
    // A switch click can land but the page state can change before confirmation
    // (manual switch, list refresh, new instruction). This is not a reason to
    // shut down the whole listening session; report it and keep monitoring.
    await log(`${task.product.seq}号切换未确认（${res?.message||'页面状态变化'}）；监听继续，请在中控检查当前商品。`,'warn');
    return {...res,ok:false,skipped:true};
  }else await shutdown(res?.message||'页面异常，已停止全部任务。');
  return res;
});}catch(e){
  if(q.current){cardMisses++;await log('弹卡循环遇到页面异常，正在重试。','warn');if(cardMisses>12){q.current=null;state.runtime.current=null;stopCardLoop();await log('弹卡循环多次异常，已停止该商品；语音监听不受影响。','warn');}}
  else await shutdown('任务执行异常，全部操作已停止，请检查页面。');
}finally{pumping=false;if(state?.runtime.enabled&&q.current&&state.runtime.liveWrites?.products)startCardLoop();if(state?.runtime.enabled&&(q.pendingLottery||q.pendingSwitch))queueMicrotask(()=>void processQueue());}}
async function adoptManualExplain(){
  const r=state.runtime;
  if(!r.liveWrites?.products||q.busy||pumping)return;
  const reply=await message(r.controlTab,{type:'explain-state'});
  const active=(reply?.ok?reply.rows:[]).filter(x=>x.explaining);
  if(active.length!==1)return;
  const row=active[0];
  const p=(r.products||[]).find(product=>product.id===row.id||product.seq===row.seq);
  if(!p||!p.id||!Number.isInteger(p.seq))return;
  if(q.current?.id===p.id&&q.current?.seq===p.seq)return;
  const prevSeq=q.current?.seq??r.current?.seq??null;
  const nowMs=Date.now();
  const recentMisses=(r.voiceMisses||[]).filter(x=>nowMs-(x.at||0)<30000).slice(-5);
  const recentAttempts=(r.voiceAttempts||[]).filter(x=>x.type==='none'&&nowMs-(x.at||0)<30000).slice(-10);
  const recentFinals=(r.voiceFinals||[]).slice(-10);
  r.manualOverrides=[...(r.manualOverrides||[]),{at:nowMs,from:prevSeq,to:p.seq,misses:recentMisses,attempts:recentAttempts,finals:recentFinals}].slice(-20);
  if(prevSeq!==p.seq)recordAnalytics({type:'manual-override',from:prevSeq,to:p.seq,seq:p.seq,id:p.id,name:p.name});
  if(prevSeq!==p.seq)await log(`检测到手动切到${p.seq}号${prevSeq!=null?`（从${prevSeq}号）`:''}；本次自动语音未命中${recentMisses.length}条，已记入手动修正。`,recentMisses.length?'warn':'info');
  if(r.current)recordExplainEnd(r.current);
  r.current={...p,permitKey:r.liveWrites.productKey,recognizedAt:Date.now(),manual:true};
  q.current=r.current;r.cardClicks=0;cardMisses=0;lastCardClick=0;nextCardAt=Date.now()+20000;
  if(!q.paused)startCardLoop();
  recordAnalytics({type:'explain-start',id:p.id,seq:p.seq,name:p.name,manual:true});
  void probePlatform(true);
  void log(`检测到讲解${p.seq}号，20秒后开始弹卡循环。`);
}
async function screenTabIdsForRoom(){
  const room=state?.runtime?.session?.room||null;
  const tabs=await chrome.tabs.query({}).catch(()=>[]);
  return tabs.filter(t=>{try{const u=new URL(t.url||'');if(u.origin!=='https://ark.xiaohongshu.com'||u.pathname!=='/iframe/live_screen/operation')return false;return !room||u.searchParams.get('roomId')===room;}catch{return false;}}).map(t=>t.id);
}
async function probePlatform(force=false){
  if(platformProbePending||!state?.runtime?.enabled||!state.runtime.session)return;
  if(!force&&Date.now()-platformProbeAt<60000)return;
  platformProbePending=true;platformProbeAt=Date.now();
  try{
    // 商品/流量 may be two tabs. Probe control + EVERY same-room screen tab
    // (attaching content if needed) so the one showing SKU metrics is found,
    // regardless of which tab happens to be active or tracked for audio.
    const ids=[...new Set([state.runtime.controlTab,...(await screenTabIdsForRoom())].filter(id=>id!=null))];
    let skuCount=0;const debugs=[];
    for(const tab of ids){
      const res=await probeTabDeep(tab);
      if(!res?.ok)continue;
      storePlatformProbe(res);skuCount+=res.bySku?.length||0;if(res.debug)debugs.push({tab,...res.debug});else if(res.debugs)debugs.push(...res.debugs.map(d=>({tab,...d})));
    }
    state.runtime.platformProbe={at:Date.now(),tabs:ids.length,bySku:skuCount,debugs:debugs.slice(0,6)};
  }catch{}finally{platformProbePending=false;}
}
function storePlatformProbe(res){
  if(!res?.ok)return;
  if(res.rows?.length)recordAnalytics({type:'platform',rows:res.rows});
  if(res.room&&Object.keys(res.room).length)recordAnalytics({type:'platform-room',metrics:res.room});
  const sid=state.runtime.session?.id||null;
  const resolved=[];
  for(const item of res.bySku||[]){
    const p=(state.runtime.products||[]).find(x=>x.id===item.id||x.seq===item.seq);
    const id=item.id||p?.id;if(!id)continue;
    resolved.push({...item,id,seq:item.seq??p?.seq});
  }
  if(sid&&resolved.length){
    const merged=mergePlatformCumulative(state.platformTotals||{},state.platformSession,resolved,sid);
    state.platformTotals=merged.totals;state.platformSession=merged.session;
    for(const item of resolved){
      const p=(state.runtime.products||[]).find(x=>x.id===item.id||x.seq===item.seq);
      const idx=state.analytics.findLastIndex(e=>e.type==='platform-sku'&&e.session===sid&&e.id===item.id);
      if(idx>=0){const e=state.analytics[idx];e.at=Date.now();e.seq=item.seq;e.name=p?.name||e.name||'';e.metrics=item.metrics||{};}
      else recordAnalytics({type:'platform-sku',id:item.id,seq:item.seq,name:p?.name||'',metrics:item.metrics});
    }
    void save();
    return;
  }
  for(const item of resolved)recordAnalytics({type:'platform-sku',id:item.id,seq:item.seq,name:'',metrics:item.metrics});
}
async function tick(){await init();if(tickBusy||!state.runtime.enabled||Date.now()-lastTickAt<1000)return;lastTickAt=Date.now();tickBusy=true;try{
  const version=epoch;
  const {control,screen}=await fresh();if(version!==epoch||!state.runtime.enabled)return;
  state.runtime.control=control;state.runtime.screen=screen;
  const error=gate(state.binding,state.runtime.session,control,screen);
  if(error){
    if(/直播场次发生变化/.test(error)){if(!sessionSince)sessionSince=Date.now();if(Date.now()-sessionSince<8000)return;}
    if(/页面连接已中断或超时/.test(error)){
      if(!disconnectSince)disconnectSince=Date.now();
      if(Date.now()-disconnectSince<15000)return;
    }
    await shutdown(error);return;
  }
  disconnectSince=0;sessionSince=0;
  if(state.runtime.listening&&lastAudioTickAt&&Date.now()-lastAudioTickAt>12000){
    lastAudioTickAt=Date.now();
    if(audioRecoveryAttempts>=4){
      wantListening=false;
      audioRecoveryAttempts=0;
      if(audioRecoveryTimer){clearTimeout(audioRecoveryTimer);audioRecoveryTimer=null;}
      // Release any still-alive offscreen capture before showing "stopped".
      // Otherwise a later manual start hits "正在监听" and needs a second click.
      await stopAudio();
      state.runtime.listening=false;
      state.runtime.audioPhase='自动恢复多次失败，请重新点「开始监听」。';
      await log('自动恢复已连续失败，已释放音频通道；请重新点「开始监听」。','warn');
      void saveRuntime();
    }else{
      await log('音频心跳超过12秒未收到，正在尝试自动恢复监听。','warn');
      if(lastAudio)scheduleAudioRecovery(lastAudio);
      else{state.runtime.listening=false;state.runtime.audioPhase=null;await log('音频通道已停止，请重新点「开始监听」授权。','warn');}
    }
  }
  void adoptManualExplain();
  void probePlatform();
  for(const slot of clock?.due(state.rules,Date.now())||[]){const key=state.binding.account+':'+slot.slot;if(state.ledger[key])continue;
    const record={key,at:slot.at,observedAt:Date.now(),status:slot.missed?'missed':'claimed',ruleId:slot.ruleId};state.ledger[key]=record;await save();
    if(version!==epoch||!state.runtime.enabled)return;
    if(slot.missed){await log('定时时间已经错过，本次不补发。','warn');continue;}if(!q.lottery({key,permitKey:state.runtime.liveWrites?.lotteryKey})){record.status='skipped-busy';await save();}else if(['switch','card'].includes(q.activeKind)){q.generation++;await message(state.runtime.controlTab,{type:'stop'});}
  }
  void processQueue();
}finally{tickBusy=false;}}
let voiceSnapshot=null,voiceSnapshotAt=0;
async function voiceControl(force=false){
  const r=state.runtime;
  if(!force&&voiceSnapshot&&Date.now()-voiceSnapshotAt<2000)return voiceSnapshot;
  const control=await snap(r.controlTab,true);
  if(!control||control.boot!==r.session?.controlBoot||control.account!==r.session?.account||control.live!=='live'||control.startLabel!==r.session?.startLabel){
    return null;
  }
  const snapshot={control,products:updateProducts(control),at:Date.now()};
  voiceSnapshot=snapshot;voiceSnapshotAt=snapshot.at;
  return snapshot;
}
async function voice(text,recognizedAt,partial=false,alternate=''){
  const r=state.runtime,version=epoch,generation=audioGeneration;
  const trial=r.productTrial;
  const permitKey=r.liveWrites?.productKey;
  if(!r.enabled||!r.listening)return;
  const hasTrigger=hasTriggerPhrase(text),short=[...normalize(text)].length<=10;
  const rank=triggerRank(text);
  if(hasTrigger)triggerUntil=Date.now()+5000;
  // Strict wake phrase only. Carry-over and remembered partial targets caused
  // switches without "换到" (e.g. "六号链接"/"光显住"); never re-enable them.
  const carry=false;
  const triggerText=hasTrigger?triggerTarget(text):'';
  let parseText=text;
  let cmd=parseCommand(parseText,r.products||[],{partial,strictTrigger:true});
  let usedAlternate='';
  if(!partial&&cmd.type==='none'&&alternate&&alternate!==text){
    const alt=parseCommand(alternate,r.products||[],{partial:false,strictTrigger:true});
    if(alt.type==='switch'&&Number(alt.score||0)>=.9){cmd=alt;text=alternate;usedAlternate=alternate;}
  }
  if(cmd.type==='stop'){await shutdown('收到停止口令，全部操作及监听已停止。');return;}
  const request=++voiceRequest;
  if(cmd.type==='none'&&!r.products?.length){
    const snapshot=await voiceControl(!partial);
    if(!snapshot||request!==voiceRequest||version!==epoch||generation!==audioGeneration||!r.enabled||!r.listening)return;
    cmd=parseCommand(parseText,snapshot.products,{partial,strictTrigger:true});
  }
  if(!partial&&cmd.type==='switch'){triggerUntil=0;pendingTarget=null;}
  r.lastCommand={text:cmd.text||text,at:Date.now(),type:cmd.type,score:cmd.score||null,mode:cmd.mode||null,hint:cmd.type==='none'?commandHint(cmd):`匹配${cmd.product.seq}号（${cmd.mode||'精确'}）`};
  const diagAt=Date.now();
  r.voiceDiagnostics=[...(r.voiceDiagnostics||[]),{at:diagAt,raw:text,normalized:normalize(text),trigger:hasTrigger||carry,triggerWord:triggerText||'',carry,rank,strictTrigger:true,type:cmd.type,partial,score:cmd.score||null,mode:cmd.mode||null,product:cmd.product?.seq||null,reason:cmd.reason||'',latencyMs:recognizedAt?Math.max(0,diagAt-recognizedAt):null,rms:r.audioStats?.rms??null,dropped:r.audioStats?.dropped??null,outstanding:r.audioStats?.outstanding??null}].slice(-20);
  if(hasTrigger||carry||cmd.type==='switch')r.voiceAttempts=[...(r.voiceAttempts||[]),{at:diagAt,partial:!!partial,raw:text,type:cmd.type,seq:cmd.product?.seq??null,reason:cmd.reason||'',score:cmd.score??null,rank}].slice(-40);
  // Arbitration model (voice priority):
  //   strong (换到/换道/… real wake phrase)  >  soft (看到/看道… ASR mishearing)
  //   >  none (never executes).
  // - A partial may commit early ONLY via canCommitPartial() (complete exact or
  //   ASR-alias name, no number command, bounded length). This recovers cases
  //   where the partial is right but the SenseVoice final loses the trigger.
  // - Later strong result overrides an earlier soft partial: same product is
  //   deduped (no double click); a different product re-queues and switchTo()
  //   bumps the generation, cancelling any still-in-flight soft switch.
  // - 换到 is therefore the authoritative entry and outranks early commit.
  let fastPartial=false;
  if(partial){
    if(!canCommitPartial(cmd,r.products||[]))return;
    fastPartial=true;
  }
  if(cmd.type==='switch'){
    r.voiceHits=[...(r.voiceHits||[]),{at:diagAt,raw:text,normalized:normalize(text),seq:cmd.product.seq,id:cmd.product.id,mode:cmd.mode||'',score:cmd.score||null,fast:fastPartial,rank,latencyMs:recognizedAt?Math.max(0,diagAt-recognizedAt):null}].slice(-20);
  }else if(cmd.type==='none'&&(hasTrigger||carry)){
    r.voiceMisses=[...(r.voiceMisses||[]),{at:diagAt,raw:text,normalized:normalize(text),reason:cmd.reason||'',hint:commandHint(cmd),candidates:(cmd.candidates||[]).slice(0,3).map(c=>({seq:c.product?.seq??null,name:c.product?.mainAlias||c.product?.name||'',score:c.score??null,label:c.label||''}))}].slice(-20);
  }else if(cmd.type==='none'&&!partial&&!hasTrigger&&!carry&&r.products?.length){
    // A product name spoken without the wake word must not execute. Only keep
    // high-confidence near misses, in a separate list so they never inflate the
    // real "voiceMisses" count or bury actionable trigger failures.
    const probe=matchProductText(text,r.products,{allowStatement:true});
    if(probe.type==='switch'&&probe.score>=.82){
      r.voiceNearMisses=[...(r.voiceNearMisses||[]),{at:diagAt,raw:text,normalized:normalize(text),reason:'no-trigger-candidate',hint:'检测到商品名但没有触发词，未切换。',candidates:[{seq:probe.product?.seq??null,name:probe.product?.mainAlias||probe.product?.name||'',score:probe.score??null,label:''}]}].slice(-10);
    }
  }
  if(cmd.type==='none'){
    if(!partial&&(hasTrigger||carry))await log(`语音未命中：${text} → ${cmd.reason||commandHint(cmd)}`,'warn');
    return;
  }
  if(cmd.type==='pause'||cmd.type==='resume'){await setCardPaused(cmd.type==='pause');return;}
  if(r.pageLock==='lottery'||q.activeKind==='lottery'||q.pendingLottery){
    r.lastCommand.hint='抽奖窗口处理中，换品已排队；抽奖结束后自动切换。';
    // Do not drop a valid switch command while the lottery lock is held. The
    // single-threaded queue keeps lottery first; this pendingSwitch runs after.
  }
  if(!deduper.accept(cmd))return;
  // The same product can be hit twice in one utterance (early partial + final).
  // If its switch is ALREADY RUNNING, a second switchTo would bump q.generation,
  // cancel the in-flight click and start over — the “要唤起两次才有反应” bug.
  const activeSame=isActiveProductSwitch(q,cmd.product);
  if((q.current?.id===cmd.product.id&&q.current.seq===cmd.product.seq)||(q.pendingSwitch?.id===cmd.product.id&&q.pendingSwitch.seq===cmd.product.seq)||activeSame){
    r.lastCommand.hint=`${cmd.product.seq}号已在处理中，未重复切换。`;
    return;
  }
  const numbered=/[0-9零〇一二两三四五六七八九十百千]+号/.test(cmd.text);
  if(r.current)recordExplainEnd(r.current);
  r.current=null;
  q.switchTo({...cmd.product,permitKey,recognizedAt,rank,fast:fastPartial,trialKey:numbered?trial?.key:undefined});if(['card','switch'].includes(q.activeKind))await message(state.runtime.controlTab,{type:'stop'});void processQueue();
}
async function setCardPaused(paused){
  const r=state.runtime;
  q.paused=paused;
  r.cardPaused=paused;
  if(paused){stopCardLoop();if(q.activeKind==='card'){q.generation++;await message(r.controlTab,{type:'stop'});}}
  else if(q.current&&r.enabled&&r.liveWrites?.products)startCardLoop();
  await log(paused?'已暂停重复弹卡。':'已恢复重复弹卡。','info','manual');
  void saveRuntime();
}
function scheduleAudioRecovery(retry){
  if(!wantListening||!state?.runtime?.enabled||!retry||audioRecoveryTimer)return;
  if(audioRecoveryAttempts>=4)return;
  audioRecoveryAttempts++;
  const delay=Math.min(30000,1500*2**(audioRecoveryAttempts-1));
  audioRecoveryTimer=setTimeout(async()=>{
    audioRecoveryTimer=null;
    try{await audioStart(true,retry.streamId,retry.source,true);await log('大屏音频已自动恢复。','info');}
    catch{if(wantListening&&audioRecoveryAttempts<4)scheduleAudioRecovery(retry);else if(wantListening)await log('自动恢复监听失败，请重新点「开始监听」。','warn');}
  },delay);
}
async function audioStart(consent,providedStreamId,source='tab',force=false){
  const runtime=state.runtime;
  if(runtime.listening&&!force)return;
  if(force){
    audioGeneration++;
    runtime.listening=false;
    runtime.audioPhase='正在恢复大屏音频…';
    runtime.audioStats=null;
    lastAudioTickAt=0;
    try{await chrome.runtime.sendMessage({to:'offscreen',type:'stop'}).catch(()=>{});}catch{}
  }
  const generation=audioGeneration;
  if(!consent)throw Error('请确认戴耳机，且系统播放声音不会进入直播推流。');
  if(preparingModel)throw Error('语音模型正在准备，请等模型显示「已下载」。');
  const tab=await pickTab('screen');
  if(tab?.id!==runtime.screenTab)throw Error('请回到刚确认的有声大屏，再点「开始监听」。');
  // Never activate/steal focus from any code path. Chrome's tab activation
  // repeatedly pulling the user back to the live screen was the P0 trigger.
  // If capture needs the screen tab, the user clicks it themselves; we only
  // consume a stream id that was granted by their explicit click.
  // Starting audio can also start the already confirmed dry run.
  if(!runtime.enabled)await start();
  const current=()=>generation===audioGeneration&&runtime.enabled;
  const {control,screen}=await fresh();
  if(!current())return;
  const error=gate(state.binding,runtime.session,control,screen);
  if(error)throw Error(error);
  runtime.audioPhase='正在连接大屏音频…';
  try {
    if(!(await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']})).length){
      await chrome.offscreen.createDocument({url:'offscreen.html',reasons:['USER_MEDIA'],justification:'Capture tab audio and keep it audible during local recognition'});
    }
    if(!current()){
      await stopAudio();
      return;
    }
    let streamId=providedStreamId||(source==='desktop'?null:await takeCapture(tab.id));
    if(!streamId){
      for(let i=0;i<6&&!streamId;i++){
        try{streamId=await chrome.tabCapture.getMediaStreamId({targetTabId:tab.id});}catch{}
        if(!streamId)await new Promise(resolve=>setTimeout(resolve,180));
      }
    }
    if(!streamId)throw Error('Chrome 尚未授权大屏音频。请在大屏标签页点一次扩展图标后重试；面板不用关闭。');
    if(!current())return;
    lastAudio={streamId,source};
    let result=await chrome.runtime.sendMessage({to:'offscreen',type:'start',streamId,source});
    if(!current())return;
    if(!result?.ok&&/无法打开大屏音轨|AbortError/.test(result?.message||'')){
      // A previously remembered capture id may have gone stale. Retry once
      // inside the same start action with a brand-new stream id, instead of
      // making the user click "开始监听" a second time.
      try{
        if(!current())return;
        await chrome.runtime.sendMessage({to:'offscreen',type:'stop'}).catch(()=>{});
        if(!current())return;
        let retryId=null;
        for(let i=0;i<6&&!retryId;i++){
          if(!current())return;
          try{retryId=await chrome.tabCapture.getMediaStreamId({targetTabId:tab.id});}catch{}
          if(!retryId)await new Promise(resolve=>setTimeout(resolve,180));
        }
        if(retryId&&current()){
          lastAudio={streamId:retryId,source};
          result=await chrome.runtime.sendMessage({to:'offscreen',type:'start',streamId:retryId,source});
        }
      }catch{}
    }
    if(!current())return;
    if(!result?.ok)throw Error(result?.message||'声音模块未响应，请重新打开插件再试。');
    runtime.listening=true;
    wantListening=true;
    lastAudioTickAt=Date.now();
    audioRecoveryAttempts=force?audioRecoveryAttempts:0;
    audioRetryAt=0;
    runtime.audioPhase='本地识别运行中';
    runtime.model={state:'已下载'};
    await chrome.storage.local.set({modelPrepared:true,modelVersion:MODEL_VERSION}).catch(()=>{});
    await log('本地识别已启动，请说「换到19号」或「换＋商品简称」。','info','manual');
    void saveRuntime();
  }catch(e){
    if(!current())return;
    await stopAudio();
    const detail=e.message?.startsWith('Could not establish connection')?'声音模块连接失败，请在扩展管理页重新加载插件。':e.message;
    throw Error(`监听未启动。${detail||'请检查大屏声音后再试。'}`);
  }
}
function diagnosticText(payload){
  const rec=payload.recognition||{};
  const related=new Set();
  for(const h of [...(payload.voiceHits||[]),...(payload.voiceDiagnostics||[])].slice(-30))if(h.seq||h.product)related.add(h.seq||h.product);
  for(const m of (payload.voiceMisses||[]).slice(-10))for(const c of m.candidates||[])if(c.seq)related.add(c.seq);
  const relevant=payload.products.filter(p=>related.has(p.seq)).map(p=>`${p.seq}:${p.name} => ${p.mainAlias||'未设置'}${p.aliasNeedsReview?'(待确认)':''}`).join(' | ')||'无';
  const lines=[
    `千帆助手诊断 v${payload.version}`,
    `时间: ${payload.at}`,
    `模式: ${payload.enabled?'自动操作':'试运行'} / 监听: ${payload.listening?'是':'否'} / 页面锁: ${payload.pageLock||'无'}`,
    `中控标签: ${payload.controlTab??'无'} / 大屏标签: ${payload.screenTab??'无'}`,
    `直播状态: 中控=${payload.live?.control||'未读取'} ${payload.live?.controlStart||''} / 大屏=${payload.live?.screen||'未读取'}`,
    `账号指纹: ${payload.binding?.account||'未绑定'}`,
    `场次: ${payload.session?.room||'未确认'} / 开播: ${payload.session?.startLabel||'无'}`,
    `模型: ${JSON.stringify(payload.model)} / 识别引擎: ${payload.asr||'未读取'}`,
    `音频: ${payload.audioPhase||'未启动'} ${JSON.stringify(payload.audioStats||null)}`,
    `诊断重点: 最终文本=${JSON.stringify(rec.text||'')} 终审=${rec.refined?'SenseVoice':'流式'} 终审耗时=${rec.refineMs??'无'}ms 丢弃音频=${payload.audioStats?.dropped??0} 未命中记录=${(payload.voiceMisses||[]).length}`,
    `最近未命中: ${(payload.voiceMisses||[]).slice(-5).map(m=>`${m.reason}(${(m.candidates||[]).map(c=>c.seq).join('/')}) ${m.raw}`).join(' | ')||'无'}`,
    `疑似无触发词(最近${(payload.voiceNearMisses||[]).length}): ${(payload.voiceNearMisses||[]).slice(-3).map(m=>`${(m.candidates||[]).map(c=>`${c.seq}:${c.name}`).join('/')} ${m.raw}`).join(' | ')||'无'}`,
    `近期终稿(最近${(payload.voiceFinals||[]).length}): ${(payload.voiceFinals||[]).slice(-50).map(x=>`${x.outcome||'speech'}:${x.text||'<空>'}`).join(' | ')||'无'}`,
    `语音尝试(最近${(payload.voiceAttempts||[]).length}): ${(payload.voiceAttempts||[]).slice(-25).map(x=>`${x.partial?'P':'F'}:${x.type}${x.seq?'('+x.seq+')':''}:${x.raw}`).join(' | ')||'无'}`,
    `手动修正(最近${(payload.manualOverrides||[]).length}): ${(payload.manualOverrides||[]).slice(-5).map(x=>`${x.from??'无'}→${x.to}号 未命中${x.misses?.length||0} 尝试${x.attempts?.length||0}${x.attempts?.length?' 最后:'+(x.attempts.at(-1).raw||'') : ''}`).join(' | ')||'无'}`,
    `手动修正详情(最近2): ${(payload.manualOverrides||[]).slice(-2).map(x=>`${x.from??'无'}→${x.to}号 尝试:${(x.attempts||[]).map(a=>a.raw).join(' / ')||'无'} 终稿:${(x.finals||[]).slice(-6).map(f=>f.text||'<空>').join(' | ')||'无'}`).join(' || ')||'无'}`,
    `商品总数: ${payload.products.length}（完整清单保留在 payload.products；文本仅列相关商品）`,
    `平台数据探测: ${payload.platformProbe?JSON.stringify(payload.platformProbe).slice(0,900):'尚未探测'}`,
    `相关商品: ${relevant}`,
    `最近识别: ${JSON.stringify(payload.recognition)}`,
    `最近命令: ${JSON.stringify(payload.lastCommand)}`,
    `最近商品点击: ${JSON.stringify(payload.lastProductClick)}`,
    `语音诊断(最近${payload.voiceDiagnostics.length}): ${JSON.stringify(payload.voiceDiagnostics)}`,
    `语音已命中(最近${(payload.voiceHits||[]).length}): ${JSON.stringify(payload.voiceHits||[])}`,
    `语音未命中(最近${(payload.voiceMisses||[]).length}): ${JSON.stringify(payload.voiceMisses||[])}`,
    `台账(最近${payload.ledger.length}): ${JSON.stringify(payload.ledger)}`,
    `操作日志(最近${payload.logs.length}):`,
    ...payload.logs.map(item=>`  ${new Date(item.at).toISOString()} [${item.level||'info'}] ${item.text}`)
  ];
  return lines.join('\n');
}
async function dispatchAction(m){await init();switch(m.type){
  case 'state':{
    const tab=await currentTab();
    let page='other';
    const url=new URL(tab?.url||'about:blank');
    if(url.origin==='https://ark.xiaohongshu.com'){
      if(url.pathname==='/live_center_control')page='control';
      if(url.pathname==='/iframe/live_screen/operation')page='screen';
    }
    const allAnalytics=state.analytics||[],sessionId=state.runtime.session?.id;
    const sessionEvents=sessionId?allAnalytics.filter(e=>e.session===sessionId):[];
    const analytics=summarizeAnalytics(sessionEvents);
    const hot=classifyHotProducts(analytics);
    return {...state,page,runtime:{...state.runtime,captureReady:Boolean((pendingCapture&&pendingCapture.tabId===state.runtime.screenTab)||capturePromise)},analytics:{count:analytics.count,totals:analytics.totals,products:hot.products.slice(0,8),sessionId},acceptance:{...accepted,productClicks:!!state.runtime.liveWrites?.products,lotteryClicks:!!state.runtime.liveWrites?.lottery},next:nextSlots(state.rules)};
  }
  case 'bind':await bind();break;
  case 'verify':await verify(m.consent);break;
  case 'start':await start();break;
  case 'card-pause':{
    if(!state.runtime.liveWrites?.products)throw Error('请先开启语音控制。');
    await setCardPaused(m.paused===true);
    break;
  }
  case 'watch-live':{
    if(!m.consent)throw Error('请确认佩戴耳机，并检查电脑播放声不会进入推流。');
    await verify(m.sessionConsent);
    await audioStart(m.consent,m.streamId,m.source);
    break;
  }
  case 'comments-toggle':{
    const r=state.runtime;
    if(m.enabled){
      if(!r.session)throw Error('请先确认本场直播。');
      r.autoComments=true;
      await ensureCommentAlarms();
      await log('自动评论已开启：每2分钟一条买二送一/福袋，每3分钟一条关注/上新/整点抽奖。','info','manual');
    }else{
      r.autoComments=false;
      await clearCommentAlarms();
      await log('自动评论已关闭。','info','manual');
    }
    await saveRuntime();break;
  }
  case 'enable-live':{
    const r=state.runtime,version=epoch;
    const products=m.products===true,lottery=m.lottery===true;
    if(!products&&!lottery)throw Error('请选择要开启的操作。');
    if(products&&!r.listening)throw Error('请先开启语音监听，再启用商品控制。');
    const {control,screen}=await fresh(false,lottery);
    if(version!==epoch)throw Error('操作已停止，请重新确认本场。');
    const error=gate(state.binding,r.session,control,screen);if(error)throw Error(error);
    if(lottery&&!nextSlots(state.rules).length)throw Error('请先在「抽奖时间」保存至少一条启用的时间。');
    const lotteryConfig=null;
    if(!r.enabled)await start();
    if(version!==epoch||!r.enabled||(products&&!r.listening))throw Error('操作已停止，未启用。');
    const previous=r.liveWrites||{};
    if(products&&!previous.products){q.current=null;q.paused=false;r.cardPaused=false;r.current=null;r.productTrial=null;deduper.last='';}
    r.liveWrites={...previous,session:r.session.id};
    if(products){r.liveWrites.products=true;r.liveWrites.productKey=previous.products?previous.productKey:crypto.randomUUID();}
    if(lottery){
      r.liveWrites.lottery=true;
      r.liveWrites.lotteryConfig=lotteryConfig;
      r.liveWrites.lotteryKey=crypto.randomUUID();
      clock=new Clock(Date.now());
    }
    await log(`本场已启用：${[products&&'语音商品控制',lottery&&'定时抽奖'].filter(Boolean).join('、')}。`);
    void saveRuntime();
    break;
  }
  case 'disable-live':{
    const r=state.runtime, permit=r.liveWrites;
    if(!permit)break;
    if(m.feature==='products'){
      permit.products=false;permit.productKey=null;
      q.current=null;q.pendingSwitch=null;r.current=null;stopCardLoop();
      if(q.activeKind==='switch'||q.activeKind==='card'){
        q.generation++;
        await message(r.controlTab,{type:'stop'});
      }
      await log('商品控制已关闭，仍可监听语音。');
    }else if(m.feature==='lottery'){
      permit.lottery=false;permit.lotteryKey=null;
      if(q.pendingLottery){
        const entry=state.ledger[q.pendingLottery.key];
        if(entry?.status==='claimed'){entry.status='cancelled';entry.message='定时抽奖已关闭。';}
        q.pendingLottery=null;
      }
      if(q.activeKind==='lottery')await message(r.controlTab,{type:'stop'});
      await log('定时抽奖已关闭。若刚好到点，请查看千帆发起记录。');
    }
    void saveRuntime();
    break;
  }
  case 'product-trial':{
    const r=state.runtime,version=epoch,generation=audioGeneration;
    if(r.liveWrites?.products)throw Error('持续商品控制已开启，不需要单次授权。');
    if(!r.enabled||!r.listening||!r.session)throw Error('请先确认本场并开始监听。');
    const {control,screen}=await fresh(true);
    if(version!==epoch||generation!==audioGeneration||!r.listening)throw Error('监听已停止，未授权。');
    const error=gate(state.binding,r.session,control,screen);if(error)throw Error(error);
    const cmd=parseCommand(`换到${String(m.number).trim()}号`,updateProducts(control));
    if(cmd.type!=='switch')throw Error(commandHint(cmd));
    const row=control.products.find(p=>p.id===cmd.product.id&&p.seq===cmd.product.seq);
    if(row.explain?.length!==1)throw Error(`${cmd.product.seq}号${row.explain?.length?'读到多个讲解按钮':'没有读到讲解按钮'}，未授权。请在中控检查这件商品。`);
    if(!/^(讲解|开始讲解)$/.test(row.explain[0]))throw Error(`${cmd.product.seq}号正在讲解，未授权。请改选另一件。`);
    r.productTrial={...cmd.product,key:crypto.randomUUID(),session:r.session.id,until:Date.now()+60000};
    deduper.last='';
    await log(`已授权本场单次测试。60秒内只接受「换到${cmd.product.seq}号」对应的商品，最多点击一次。`);
    break;
  }
  case 'refresh':await refreshProducts();break;
  case 'aliases':{
    const fresh=await refreshProducts(),map={...state.aliases},mainMap={...state.mainAliases};
    for(const p of fresh){
      if(!p.id)continue;
      if(m.mainAliases?.[p.id])mainMap[p.id]=String(m.mainAliases[p.id]).trim();
      if(m.aliases?.[p.id])map[p.id]=m.aliases[p.id].map(x=>String(x).trim()).filter(Boolean).slice(0,10);
    }
    const items=fresh.map(p=>{
      const suggested=suggestAliases(p.name);
      const mainAlias=mainMap[p.id]??suggested[0]??'';
      return {...p,mainAlias,aliases:(map[p.id]??suggested.slice(1)).filter(x=>x!==mainAlias)};
    });
    const conflict=aliasConflicts(items)[0];
    if(conflict)throw Error(conflict);
    state.aliases=map;state.mainAliases=mainMap;updateProducts({...state.runtime.control,products:fresh});await save();break;
  }
  case 'suggest':{
    const products=[...new Map(state.runtime.products.filter(p=>p.id&&p.name).map(p=>[p.id,p])).values()];
    const ownership=new Map();
    const proposals=products.map(p=>({id:p.id,mainAlias:suggestAliases(p.name)[0],aliases:suggestAliases(p.name).slice(1)}));
    const claim=(id,word)=>{if(!word)return;const key=normalize(word),owners=ownership.get(key)||new Set();owners.add(id);ownership.set(key,owners);};
    for(const p of products)for(const word of [p.name,...(p.aliases||[]),p.mainAlias,...(m.aliases?.[p.id]||[]),m.mainAliases?.[p.id]])claim(p.id,word);
    for(const p of proposals)for(const word of [p.mainAlias,...p.aliases])claim(p.id,word);
    return proposals.map(p=>({...p,mainAlias:ownership.get(normalize(p.mainAlias))?.size===1?p.mainAlias:'',aliases:p.aliases.filter(word=>ownership.get(normalize(word))?.size===1)}));
  }
  case 'rules':{
    validateRules(m.rules);
    state.rules=m.rules;
    const pending=q.pendingLottery;
    if(pending&&state.ledger[pending.key]?.status==='claimed'){
      state.ledger[pending.key].status='cancelled';
      state.ledger[pending.key].message='排期已修改，本次已取消。';
      q.pendingLottery=null;
    }
    clock=state.runtime.enabled?new Clock(Date.now()):null;
    await log('抽奖时间已保存。新排期从现在起生效。');
    break;
  }
  case 'lottery-check':{if(state.runtime.controlTab==null)throw Error('请先连接千帆中控。');const page=await snap(state.runtime.controlTab,false,true);if(!page)throw Error('中控页面未连接，请回到中控重新连接。');return {at:Date.now(),live:page.live,lottery:page.lottery,clicked:false};}
  case 'test':return parseCommand(m.text,state.runtime.products.map(p=>({...p,mainAlias:m.mainAliases?.[p.id]??p.mainAlias,aliases:m.aliases?.[p.id]||p.aliases})),{preview:true});
  case 'listen':await audioStart(m.consent,m.streamId,m.source);break;
  case 'model':{
    if(state.runtime.listening||preparingModel)return;
    preparingModel=true;
    state.runtime.model={state:'准备中'};
    const startedAt=Date.now();
    setTimeout(()=>{if(preparingModel&&!['已下载','准备失败'].includes(state?.runtime?.model?.state)&&Date.now()-startedAt>=1200000){void stopAudio().then(()=>{state.runtime.model={state:'准备失败',message:'模型准备超过 20 分钟，已停止；请点「重试下载」。'};});}},1200000);
    try{
      if(!(await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']})).length)await chrome.offscreen.createDocument({url:'offscreen.html',reasons:['WORKERS'],justification:'User requested local model preparation in a worker'});
      if(!preparingModel){await stopAudio();return;}
      return await chrome.runtime.sendMessage({to:'offscreen',type:'model'});
    }catch(error){
      await stopAudio();
      const detail=String(error?.message||error||'未知错误').slice(0,120);
      state.runtime.model={state:'准备失败',message:detail};
      throw Error(`模型准备未启动：${detail}`);
    }
  }
  case 'talk-track':{
    const r=state.runtime,sid=r.session?.id||null,since=r.session?.manualConfirmedAt||0;
    const evs=(state.analytics||[]).filter(e=>!sid||e.session===sid);
    const talkEvs=evs.filter(e=>['explain-start','explain-end','card','switch','manual-override'].includes(e.type));
    const summary=summarizeAnalytics(talkEvs);
    const prodMap=new Map((r.products||[]).map(p=>[p.id,p]));
    const rows=new Map((summary.products||[]).map(p=>[p.id,{...p,lastAt:p.lastAt||0}]));
    const add=(p,at=0)=>{if(!p?.id)return;let row=rows.get(p.id);if(!row){row={...p,explainCount:0,explainDurationMs:0,cardClicks:0,switches:0,lastAt:0};rows.set(p.id,row);}row.lastAt=Math.max(row.lastAt||0,at||0);};
    for(const h of r.voiceHits||[])if((h.at||0)>=since){const p=prodMap.get(h.id)||(r.products||[]).find(x=>x.seq===h.seq);if(p)add(p,h.at);}
    for(const o of r.manualOverrides||[])if((o.at||0)>=since){const p=(r.products||[]).find(x=>x.seq===o.to);if(p)add(p,o.at);}
    const finals=(r.voiceFinals||[]).filter(f=>(f.at||0)>=since);
    for(const f of finals)if(f.productId){const p=prodMap.get(f.productId)||(r.products||[]).find(x=>x.seq===f.seq);if(p)add(p,f.at);}
    if(r.current)add(r.current,r.current.recognizedAt||Date.now());
    if(r.lastProductClick?.seq){const p=(r.products||[]).find(x=>x.seq===r.lastProductClick.seq);if(p)add(p,r.lastProductClick.at||0);}
    const starts=evs.filter(e=>e.type==='explain-start'&&Number.isFinite(e.at)).map(e=>e.at).sort((a,b)=>a-b);
    const sorted=[...rows.values()].sort((a,b)=>(b.lastAt||0)-(a.lastAt||0));
    const briefs=[];
    for(const row of sorted){
      const p=prodMap.get(row.id)||(r.products||[]).find(x=>x.seq===row.seq)||{id:row.id,seq:row.seq,name:row.name,mainAlias:row.mainAlias||row.name};
      let tx=finals.filter(f=>f.productId===p.id).map(f=>f?.text||'').filter(Boolean);
      if(!tx.length){
        const own=evs.filter(e=>e.type==='explain-start'&&e.id===p.id&&Number.isFinite(e.at)).map(e=>e.at).sort((a,b)=>a-b);
        if(own.length){const st=own[own.length-1],next=starts.find(x=>x>st)||Infinity;tx=finals.filter(f=>f.at>=st&&f.at<next).map(f=>f?.text||'').filter(Boolean);}
      }
      const sku=(state.analytics||[]).filter(e=>e.type==='platform-sku'&&(e.id===p.id||e.seq===p.seq));
      const latestSku=sku.at(-1),metrics=latestSku?(latestSku.metrics||latestSku):null;
      const ownExps=evs.filter(e=>e.type==='explain-start'&&e.id===p.id);
      const history={explainCount:row.explainCount||0,switchCount:row.switches||0,cardCount:row.cardClicks||0,explainDurationMs:row.explainDurationMs||0,windowStart:ownExps.length?ownExps[ownExps.length-1].at:null};
      briefs.push(buildTalkTrackBrief({product:p,transcripts:tx,metrics,history}));
    }
    const currentBrief=(r.current&&briefs.find(b=>b.product?.id===r.current.id))||briefs[0]||buildTalkTrackBrief({});
    return {brief:currentBrief,briefs,allPrompt:buildMultiTalkTrackBrief(briefs),collectedAt:Date.now()};
  }
  case 'diagnostic':{
    const r=state.runtime;
    const ledger=Object.values(state.ledger).slice(0,20).map(({key,...record})=>record);
    const payload={
      at:new Date().toISOString(),version:chrome.runtime.getManifest().version,
      enabled:r.enabled,listening:r.listening,pageLock:r.pageLock,controlTab:r.controlTab,screenTab:r.screenTab,
      binding:state.binding,session:r.session,model:r.model,audioPhase:r.audioPhase,audioStats:r.audioStats,
      asr:'SenseVoice-int8-2025-09-09 (refine) + streaming-zipformer-small-ctc (endpoint)',
      live:{control:r.control?.live,screen:r.screen?.live,controlStart:r.control?.startLabel,screenStart:r.screen?.startLabel},
      products:(r.products||[]).map(p=>({seq:p.seq,id:p.id,name:p.name,mainAlias:p.mainAlias,aliases:p.aliases,aliasNeedsReview:p.aliasNeedsReview})),
      recognition:r.recognition,lastCommand:r.lastCommand,lastProductClick:r.lastProductClick,
      voiceDiagnostics:(r.voiceDiagnostics||[]).slice(-20),voiceHits:(r.voiceHits||[]).slice(-20),voiceMisses:(r.voiceMisses||[]).slice(-20),voiceNearMisses:(r.voiceNearMisses||[]).slice(-10),voiceFinals:(r.voiceFinals||[]).slice(-50),voiceAttempts:(r.voiceAttempts||[]).slice(-40),manualOverrides:(r.manualOverrides||[]).slice(-20),ledger,logs:(state.logs||[]).slice(0,20),next:nextSlots(state.rules).slice(0,3),platformProbe:r.platformProbe||null
    };
    return {text:diagnosticText(payload),payload};
  }
  case 'export':{
    const r=state.runtime;
    const ledger=Object.values(state.ledger).map(({key,...record})=>record);
    return {exportedAt:new Date().toISOString(),mode:r.liveWrites?.products||r.liveWrites?.lottery?'本场自动操作':'试运行',logs:state.logs,ledger,next:nextSlots(state.rules),live:{control:r.control?.live,screen:r.screen?.live},products:r.productRead,listen:{active:r.listening,phase:r.audioPhase},audio:r.audioStats,recognition:r.recognition,voiceDiagnostics:r.voiceDiagnostics||[],lastCommand:r.lastCommand&&{type:r.lastCommand.type,at:r.lastCommand.at},lastProductClick:r.lastProductClick,model:r.model,automation:{products:!!r.liveWrites?.products,lottery:!!r.liveWrites?.lottery}};
  }
  case 'data-probe':{
    const ids=[...new Set([state.runtime.controlTab,...(await screenTabIdsForRoom())].filter(id=>id!=null))];
    if(!ids.length)throw Error('数据探测失败：未找到中控或同场大屏标签。');
    const rows=[],bySku=[],debugs=[];
    for(const tab of ids){const res=await probeTabDeep(tab);if(!res?.ok){debugs.push({tab,error:'页面无响应'});continue;}storePlatformProbe(res);rows.push(...(res.rows||[]));bySku.push(...(res.bySku||[]));if(res.debug)debugs.push({tab,...res.debug});else if(res.debugs)debugs.push(...res.debugs.map(d=>({tab,...d})));}
    if(!rows.length&&!bySku.length&&!debugs.length)throw Error('数据探测失败：中控/大屏均无响应。');
    state.runtime.platformProbe={at:Date.now(),tabs:ids.length,rows:rows.length,bySku:bySku.length,debugs};
    return {ok:true,at:Date.now(),rows,bySku,debugs};
  }
  case 'analytics':{
    const events=state.analytics||[];
    const sid=state.runtime.session?.id;
    const sessionEvents=sid?events.filter(e=>e.session===sid):[];
    const current=summarizeAnalytics(sessionEvents);
    const hourTo=Date.now(),hourFrom=hourTo-3600000;
    const hourEvents=(sid?sessionEvents:events).filter(e=>Number(e.at)>=hourFrom);
    const hourSummary=summarizeAnalytics(hourEvents);
    const totals=state.platformTotals||{};
    const cumulativeCurrent=applyPlatformTotals(current,totals);
    const cumulativeHour=applyPlatformTotals(hourSummary,totals);
    const cumulativeAll=applyPlatformTotals(summarizeAnalytics(events),totals);
    const fields=new Map();
    for(const e of events){
      if(e.type!=='network')continue;
      let p='';try{p=new URL(e.url).pathname;}catch{p=String(e.url||'').slice(0,120);}
      const set=fields.get(p)||new Set();
      for(const m of e.metrics||[])if(m?.k)set.add(m.k);
      fields.set(p,set);
    }
    const networkFields=[...fields.entries()].slice(0,30).map(([url,keys])=>({url,keys:[...keys].slice(0,20)}));
    return {ok:true,count:events.length,insights:autoInsights(cumulativeCurrent.products?.length?cumulativeCurrent:cumulativeAll),hour:{from:hourFrom,to:hourTo,count:hourEvents.length,stats:hourSummary.totals||{},insights:autoInsights(cumulativeHour)},summary:summarizeAnalytics(events),current:classifyHotProducts(cumulativeCurrent),hot:classifyHotProducts(cumulativeAll),day:aggregateAnalytics(events,'day'),week:aggregateAnalytics(events,'week'),month:aggregateAnalytics(events,'month'),networkFields,csv:analyticsCsv(events,totals),recent:events.slice(-200)};
  }
  default:throw Error('不支持的操作');
}return {ok:true};}
async function dispatch(m){actionActor='manual';try{return await dispatchAction(m);}finally{actionActor='auto';}}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
  if(sender.id!==chrome.runtime.id||m?.to!=='background')return;
  if(m.type==='timer'){
    const ms=Math.max(0,Math.min(120000,Number(m.ms)||0));
    setTimeout(()=>{try{reply({ok:true});}catch{}},ms);return true;
  }
  const sidepanel=(sender.url||'').startsWith(chrome.runtime.getURL('sidepanel.html')),analyticsPage=(sender.url||'').startsWith(chrome.runtime.getURL('analytics.html')),audio=sender.url===chrome.runtime.getURL('offscreen.html'),ui=sidepanel||analyticsPage;
  if(ui&&m.type==='stop'){epoch++;q.stop();void init().then(()=>shutdown('已一键停止所有任务和监听。')).then(()=>reply({ok:true}),()=>reply({ok:false,message:'请停用扩展以停止。'}));return true;}
  if(ui&&m.type==='unlisten'){wantListening=false;if(audioRecoveryTimer){clearTimeout(audioRecoveryTimer);audioRecoveryTimer=null;}void init().then(async()=>{await stopAudio();await log('已停止监听并释放语音引擎。','info','manual');}).then(()=>reply({ok:true}),()=>reply({ok:false,message:'停止监听失败，请停用扩展。'}));return true;}
  if(m.type==='network-metric'){
    void init().then(()=>{
      if(!state)return;
      const metrics=(m.metrics||[]).slice(0,60);
      if(!metrics.length)return;
      const key=String(m.url||'')+'|'+metrics.slice(0,20).map(x=>x.k).join('|');
      const now=Date.now();
      if(key===networkLastKey&&now-networkLastAt<60000)return;
      networkLastKey=key;networkLastAt=now;
      recordAnalytics({type:'network',url:String(m.url||''),kind:m.kind||'',metrics});
    });
    reply({ok:true});return true;
  }
  if(m.type==='products-changed'){
    const tab=sender.tab?.id;
    void init().then(async()=>{
      if(tab==null||tab!==state.runtime.controlTab){reply({ok:false});return;}
      const signature=items=>(items||[]).map(item=>`${item.seq}:${item.id}`).join('|');
      const before=signature(state.runtime.products);
      try{
        await refreshProducts();
        const after=signature(state.runtime.products);
        if(after!==before)await log(`检测到中控商品变化，已自动同步（${state.runtime.products.length} 件）。`);
        await adoptManualExplain();
        reply({ok:true,count:state.runtime.products.length});
      }catch{reply({ok:false});}
    }).catch(()=>reply({ok:false}));
    return true;
  }
  if(m.type==='heartbeat'){
    const tab=sender.tab?.id;
    void init().then(()=>{
      if(tab!=null&&(tab===state.runtime.controlTab||tab===state.runtime.screenTab)){void tick();reply({ok:true});}
      else reply({ok:false,message:'not-watched'});
    }).catch(()=>reply({ok:false}));
    return true;
  }
  if(audio){
    if(m.type==='worker-alive'){reply({ok:true});return;}
    if(m.type==='tick'){lastAudioTickAt=Date.now();if(state&&(state.runtime.listening||state.runtime.audioPhase)){const r=state.runtime;r.audioPhase=r.audioPhase||'本地识别运行中';r.audioStats={...m.stats,lastSoundAt:m.stats.rms>0.0005?Date.now():r.audioStats?.lastSoundAt};}void tick();reply({ok:true});return;}
    if(m.type==='audio-phase'){if(state?.runtime.listening)state.runtime.audioPhase=m.phase;reply({ok:true});return;}
    if(m.type==='text'){
      if(state?.runtime.listening){
        const r=state.runtime;
        r.recognition={count:(r.recognition?.count||0)+1,outcome:m.partial===true?'partial':'speech',text:m.text||'',at:m.at||Date.now(),refined:m.refined===true,refineMs:m.refineMs??null};
        void voice(m.text,m.at,m.partial===true,m.streamText||'').catch(()=>log('语音匹配异常，本次已忽略。','warn'));
      }
      reply({ok:true});return;
    }
    if(m.type==='segment'){if(state?.runtime.listening){const r=state.runtime;r.recognition={count:m.count,outcome:m.outcome,text:m.text||'',refined:m.refined===true,refineMs:m.refineMs??null};const active=r.current||q.current||null;r.voiceFinals=[...(r.voiceFinals||[]),{at:Date.now(),outcome:m.outcome||'',text:m.text||'',refined:m.refined===true,refineMs:m.refineMs??null,productId:active?.id||null,seq:active?.seq??null}].slice(-300);}reply({ok:true});return;}
    if(m.type==='model-state'){
      if(preparingModel&&state)state.runtime.model=m.state;
      if(preparingModel&&m.state?.state==='已下载')void serial(async()=>{
        await chrome.storage.local.set({modelPrepared:true,modelVersion:MODEL_VERSION}).catch(()=>{});
        if(preparingModel)await stopAudio();
      });
      reply({ok:true});return;
    }
    if(m.type==='audio-error'){
      if(preparingModel&&state)state.runtime.model={state:'准备失败',message:String(m.message||'语音模块异常').slice(0,120)};
      const retry=lastAudio;
      void init().then(async()=>{
        await stopAudio();
        await log(m.message||'音源中断，请检查大屏后重新监听。','warn');
        scheduleAudioRecovery(retry);
      });
      reply({ok:true});return;
    }
  }
  if(!ui)return;
  const result=m.type==='state'?dispatch(m):serial(()=>dispatch(m).catch(async e=>{
    await log(e.message||'操作失败，请重试。','warn');
    throw e;
  }));
  result.then(data=>reply({ok:true,data}),e=>reply({ok:false,message:e.message}));return true;
});
async function sendScheduledComment(name,attempt=0){
  await init();
  const c=AUTO_COMMENTS.find(x=>x.name===name);if(!c)return;
  const r=state?.runtime;if(!r?.autoComments||!r.session)return;
  // Independent line: never require enabled/listening. If a product/lottery
  // action is in flight, WAIT (retry) rather than dropping the comment; voice
  // and lottery still have priority, comments do not block or cancel them.
  if(r.pageLock||q.busy||q.activeKind||q.pendingSwitch||q.pendingLottery){
    if(attempt<20)setTimeout(()=>{commentQueue=commentQueue.then(()=>sendScheduledComment(name,attempt+1)).catch(()=>{});},1500);
    return;
  }
  try{
    const {control,screen}=await fresh();
    const error=gate(state.binding,r.session,control,screen);if(error)return;
    const res=await message(r.controlTab,{type:'send-comment',text:c.text});
    if(res?.ok)await log(`自动评论已发送（每${c.period}分钟）：${c.text.slice(0,20)}…`,'info');
    else await log(`自动评论未发送：${res?.reason||res?.message||'未找到评论输入框或发送按钮'}`,'warn');
  }catch(error){await log(`自动评论失败：${String(error?.message||error).slice(0,80)}`,'warn');}
}
let commentQueue=Promise.resolve();
chrome.alarms.onAlarm.addListener(a=>{
  if(a.name==='qf-recovery')void tick();
  if(a.name==='qf-card')void init().then(()=>processQueue());
  if(a.name==='qf-comment1'||a.name==='qf-comment2'){
    // Serialize 2-min and 3-min messages when they coincide (every 6 minutes).
    commentQueue=commentQueue.then(()=>sendScheduledComment(a.name)).catch(()=>{});
  }
});
// Long-lived port from the watched content pages. Each ping resets Chrome's
// service-worker idle timer, and reconnect after a worker restart restores state.
chrome.runtime.onConnect.addListener(port=>{
  if(port.name!=='qf-keepalive')return;
  const tab=port.sender?.tab?.id;
  port.onMessage.addListener(m=>{
    if(m?.type!=='ping')return;
    try{port.postMessage({type:'pong',at:Date.now()});}catch{}
    void init().then(()=>{if(tab!=null&&(tab===state.runtime.controlTab||tab===state.runtime.screenTab))void tick();});
  });
  port.onDisconnect.addListener(()=>{});
  void init();
});
chrome.tabs.onRemoved.addListener(id=>{if(id===state?.runtime.controlTab||id===state?.runtime.screenTab)void shutdown('千帆或音源页面已关闭，全部任务已停止。');});
chrome.tabs.onActivated.addListener(()=>{if(state?.runtime.enabled)void tick();});
chrome.tabs.onUpdated.addListener((id,change)=>{if(change.status==='loading'&&(id===state?.runtime.controlTab||id===state?.runtime.screenTab))void shutdown('页面刷新，本场授权已取消。');});
chrome.runtime.onStartup.addListener(()=>void init());
chrome.runtime.onInstalled.addListener(()=>void init());
// Both calls must be made synchronously in the action click gesture. Do not
// await anything before them, and NEVER switch/activate tabs here: repeated
// active-tab stealing was the P0 "whole computer mouse cannot click" trigger.
chrome.action.onClicked.addListener(tab=>{
  if(tab?.id==null)return;
  const screenUrl=/\/iframe\/live_screen\/operation/;
  if(!state?.runtime?.listening){
    const target=screenUrl.test(tab.url||'')?tab.id:state?.runtime?.screenTab;
    if(target!=null){
      try{
        capturePromise=chrome.tabCapture.getMediaStreamId({targetTabId:target}).then(streamId=>rememberCapture(target,streamId));
        void capturePromise.finally(()=>{capturePromise=null;}).catch(()=>{});
      }catch{}
    }
  }
  if(chrome.sidePanel?.open)void chrome.sidePanel.open({tabId:tab.id}).catch(()=>{});
});
if(chrome.sidePanel?.setPanelBehavior)void chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:false}).catch(()=>{});
