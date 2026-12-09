import {TaskQueue,Deduper,normalize,parseCommand,matchProductText,commandHint,productConflicts,suggestAliases,aliasConflicts,defaultRules,validateRules,Clock,nextSlots,gate,recoverLedger} from './core.js';
import accepted from './acceptance.js';
const q=new TaskQueue(),deduper=new Deduper();let state,initialized,queue=Promise.resolve(),clock=null,pumping=false,tickBusy=false,epoch=0,lastTickAt=0;
const initial={binding:null,aliases:{},mainAliases:{},rules:defaultRules(),logs:[],ledger:{}};
let audioGeneration=0, preparingModel=false, voiceRequest=0;
async function init(){
  if(initialized)return initialized;
  initialized=(async()=>{
    const data=await chrome.storage.local.get(['config','modelPrepared']);
    state={...initial,...data.config,runtime:{enabled:false,listening:false,session:null,controlTab:null,screenTab:null,current:null,lastCommand:null,products:[],status:'打开千帆直播中控，点击「连接千帆中控」。',model:{state:data.modelPrepared?'已下载':'待检查'}}};
    recoverLedger(state.ledger);
    await stopAudio();
    await chrome.alarms.clear('qf-recovery');
    await save();
  })();
  return initialized;
}
let saveTail=Promise.resolve();
const save=()=>{saveTail=saveTail.catch(()=>{}).then(()=>chrome.storage.local.set({config:{binding:state.binding,aliases:state.aliases,mainAliases:state.mainAliases,rules:state.rules,logs:state.logs,ledger:state.ledger}}));return saveTail;};
const serial=fn=>{const p=queue.then(fn,fn);queue=p.catch(()=>{});return p;};
async function log(text,level='info'){state.logs.unshift({at:Date.now(),text,level});state.logs=state.logs.slice(0,100);state.runtime.status=text;await save();}
async function message(tab,m){if(tab==null)return null;return chrome.tabs.sendMessage(tab,{to:'content',...m},{frameId:0}).catch(()=>null);}
async function attach(tab){await chrome.scripting.executeScript({target:{tabId:tab},files:['content.js']});}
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
async function stopAudio(){
  audioGeneration++;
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
}
async function shutdown(reason='所有自动操作已停止。'){
  epoch++;q.stop();if(!state)return;const r=state.runtime;r.enabled=false;r.session=null;r.current=null;r.productTrial=null;r.liveWrites=null;r.cardPaused=false;clock=null;
  await Promise.all([message(r.controlTab,{type:'stop'}),message(r.controlTab,{type:'unwatch'}),message(r.screenTab,{type:'unwatch'})]);
  await stopAudio();
  for(const item of Object.values(state.ledger))if(item.status==='claimed')item.status='cancelled';await chrome.alarms.clear('qf-recovery');await log(reason,'warn');
}
async function fresh(full=false,lottery=false){const [control,screen]=await Promise.all([snap(state.runtime.controlTab,full,lottery),snap(state.runtime.screenTab)]);return {control,screen};}
async function bind(){
  const tab=await currentTab(),url=new URL(tab?.url||'about:blank');
  if(url.origin!=='https://ark.xiaohongshu.com'||url.pathname!=='/live_center_control')throw Error('请先打开千帆直播中控，再点连接。');
  const stopping=shutdown('正在连接千帆中控。'),version=epoch;
  await stopping;await attach(tab.id);
  const control=await snap(tab.id,true);
  if(version!==epoch)throw Error('连接已取消。');
  if(!control?.account)throw Error('无法确认店铺。请检查千帆登录状态后重新连接。');
  state.binding={account:control.account,boundAt:Date.now(),identityKind:'visible-shop-name-fingerprint-manually-confirmed'};
  state.runtime.controlTab=tab.id;
  updateProducts(control);
  await log('中控已连接。开播后到数据大屏确认本场。');
}
function updateProducts(control){
  const products=(control.products||[]).map(p=>{
    const suggested=suggestAliases(p.name);
    const aliases=state.aliases[p.id]??suggested.slice(1);
    return {...p,mainAlias:state.mainAliases?.[p.id]??suggested[0]??'',aliases:aliases.filter(x=>x!==(state.mainAliases?.[p.id]??suggested[0]))};
  });
  const incomplete=products.filter(p=>!p.id||!p.name||!Number.isInteger(p.seq)||p.seq<1).length;
  Object.assign(state.runtime,{control,products,productRead:{total:products.length,incomplete}});
  return products;
}
async function refreshProducts(){const s=await snap(state.runtime.controlTab,true);if(!s)throw Error('中控未连接，请切回中控重新绑定。');return updateProducts(s);}
async function verify(consent){if(!state.binding)throw Error('请先连接千帆中控。');const tab=await currentTab();const url=new URL(tab?.url||'about:blank');if(url.origin!=='https://ark.xiaohongshu.com'||url.pathname!=='/iframe/live_screen/operation')throw Error('请在有声音的数据大屏确认本场。');const room=url.searchParams.get('roomId');if(!room||!/^[A-Za-z0-9_-]{1,128}$/.test(room))throw Error('大屏缺少房间标识，请从中控重新打开数据大屏。');
  const version=epoch;
  if(state.runtime.session&&state.runtime.screenTab===tab.id){
    const pair=await fresh();
    if(version===epoch&&!gate(state.binding,state.runtime.session,pair.control,pair.screen))return;
  }
  if(!consent)throw Error('请勾选「这是我的直播间，正在开播」。');
  if(version!==epoch)throw Error('已停止。请重新确认本场。');
  const stopping=shutdown('正在确认本场。');
  const verifying=epoch;
  await stopping;state.runtime.screenTab=tab.id;await attach(tab.id);const {control,screen}=await fresh(true);
  if(!control||control.account!==state.binding.account||control.live!=='live'||!control.startLabel||screen?.live!=='live')throw Error('无法同时确认中控与大屏正在直播，保持停止。请检查页面。');
  if(verifying!==epoch||screen.room!==room)throw Error('页面已变化，请重新确认本场。');
  state.runtime.session={id:crypto.randomUUID(),account:control.account,room,startLabel:control.startLabel,controlBoot:control.boot,screenBoot:screen.boot,manualConfirmedAt:Date.now()};
  state.runtime.screen=screen;updateProducts(control);await log('本场已确认。可以开启语音控制或定时抽奖。');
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
}
async function processQueue(){if(pumping||(!state.runtime.liveWrites?.products&&!q.pendingSwitch&&!q.pendingLottery))return;pumping=true;try{await q.pump(async(task,cancelled)=>{
  const {control,screen}=await fresh();
  if(cancelled())return {ok:false};
  const error=gate(state.binding,state.runtime.session,control,screen);if(error){await shutdown(error);return {ok:false};}
  const r=state.runtime,s=r.session;
  if(control.boot!==s.controlBoot||screen.boot!==s.screenBoot){await shutdown('页面已刷新，本场授权取消。请重新核验。');return {ok:false};}
  const trial=task.kind==='switch'&&r.productTrial;
  const permit=r.liveWrites;
  const liveProduct=Boolean(r.listening&&permit?.session===s.id&&permit.products&&task.product?.permitKey===permit.productKey);
  const liveLottery=Boolean(permit?.session===s.id&&permit.lottery&&task.job?.permitKey===permit.lotteryKey);
  const allowProduct=liveProduct||Boolean(trial&&r.listening&&trial.session===s.id&&trial.id===task.product.id&&trial.seq===task.product.seq&&task.product.trialKey===trial.key&&Date.now()<trial.until);
  const audioVersion=audioGeneration;
  if(trial&&allowProduct)r.productTrial=null;
  const token=crypto.randomUUID();const auth=await message(r.controlTab,{type:'arm',token,account:state.binding.account,startLabel:s.startLabel,productsAccepted:allowProduct,lotteryAccepted:liveLottery});if(!auth?.ok){await shutdown('页面授权失败，已停止。');return{ok:false};}
  if(cancelled())return{ok:false};
  if(task.kind==='lottery'){
    const key=task.job.key,entry=state.ledger[key];if(!entry||entry.status!=='claimed')return{ok:false};if(Date.now()-entry.at>=5000){entry.status='missed-waiting-lock';await save();await log('任务等待后已过时，本次抽奖不补发。','warn');return{ok:false,skipped:true};}
    entry.status='dispatched';await save();if(cancelled())return{ok:false};
    const res=await message(r.controlTab,{type:'execute',kind:'lottery',token,boot:s.controlBoot,allowWrite:liveLottery&&r.liveWrites?.lotteryKey===permit.lotteryKey,openIfClosed:liveLottery,deadline:entry.at+5000,config:liveLottery?permit.lotteryConfig:null});
    entry.status=res?.ok?(res.dry?'dry-run':'success'):res?.uncertain?'uncertain':res?.skipped?'skipped':'failed';entry.endedAt=Date.now();entry.clickedAt=res?.clickedAt;entry.message=res?.message||'页面无响应，结果不明，不重试。';await log(entry.message,res?.ok?'info':'warn');
    if(!res||res.uncertain)await shutdown('抽奖结果不明，所有任务已停止。请人工检查，程序不重试。');return res;
  }
  if(task.kind==='card'&&!liveProduct){q.current=null;return {ok:true,waiting:true};}
  if(cancelled())return{ok:false};const res=await message(r.controlTab,{type:'execute',kind:task.kind,product:task.product,token,boot:s.controlBoot,allowWrite:allowProduct&&audioVersion===audioGeneration&&(liveProduct?r.liveWrites?.productKey===permit.productKey:Date.now()<trial.until),deadline:liveProduct?undefined:trial?.until});
  if(cancelled()){
    if(res?.clickedAt)await log('商品操作已发出，随后被取消。请在中控查看当前商品。','warn');
    return {ok:false,cancelled:true};
  }
  if(res?.already||res?.skipped){await log(res.message,res.skipped?'warn':'info');if(task.kind==='card'){q.current=null;r.current=null;}return {...res,ok:false,skipped:true};}
  if(res?.dry){await log(res.message||`试运行：应讲解${task.product.seq}号；未点击。`);return res;}
  if(res?.ok){
    if(task.kind==='switch'){
      r.current=task.product;
      r.lastProductClick={seq:task.product.seq,at:res.clickedAt,afterRecognitionMs:res.clickedAt-task.product.recognizedAt};
      await log(`已点击讲解${task.product.seq}号，页面确认自动弹卡。`);
    }
  }else await shutdown(res?.message||'页面异常，已停止全部任务。');
  return res;
});}catch{await shutdown('任务执行异常，全部操作已停止，请检查页面。');}finally{pumping=false;if(state?.runtime.enabled&&(q.pendingLottery||q.pendingSwitch))queueMicrotask(()=>void processQueue());}}
async function tick(){await init();if(tickBusy||!state.runtime.enabled||Date.now()-lastTickAt<750)return;lastTickAt=Date.now();tickBusy=true;try{
  const version=epoch;
  const {control,screen}=await fresh();if(version!==epoch||!state.runtime.enabled)return;
  state.runtime.control=control;state.runtime.screen=screen;
  const error=gate(state.binding,state.runtime.session,control,screen);if(error){await shutdown(error);return;}
  for(const slot of clock?.due(state.rules,Date.now())||[]){const key=state.binding.account+':'+slot.slot;if(state.ledger[key])continue;
    const record={key,at:slot.at,observedAt:Date.now(),status:slot.missed?'missed':'claimed',ruleId:slot.ruleId};state.ledger[key]=record;await save();
    if(version!==epoch||!state.runtime.enabled)return;
    if(slot.missed){await log('定时时间已经错过，本次不补发。','warn');continue;}if(!q.lottery({key,permitKey:state.runtime.liveWrites?.lotteryKey})){record.status='skipped-busy';await save();}else if(['switch','card'].includes(q.activeKind)){q.generation++;await message(state.runtime.controlTab,{type:'stop'});}
  }
  void processQueue();
}finally{tickBusy=false;}}
async function voice(text,recognizedAt){
  const r=state.runtime,version=epoch,generation=audioGeneration;
  const trial=r.productTrial;
  const permitKey=r.liveWrites?.productKey;
  if(!r.enabled||!r.listening)return;
  let cmd=parseCommand(text,[]);
  if(cmd.type==='stop'){await shutdown('收到停止口令，全部操作及监听已停止。');return;}
  const request=++voiceRequest;
  if(cmd.type==='none'){
    const control=await snap(r.controlTab,true);
    if(request!==voiceRequest||version!==epoch||generation!==audioGeneration||!r.enabled||!r.listening)return;
    if(!control||control.boot!==r.session?.controlBoot||control.account!==r.session?.account||control.live!=='live'||control.startLabel!==r.session?.startLabel){
      await shutdown('中控页面或直播场次已变化，请重新确认本场。');
      return;
    }
    const products=updateProducts(control);
    cmd=parseCommand(text,products);
    if(cmd.type==='none'&&cmd.reason!=='no-action')cmd=matchProductText(text,products);
  }
  r.lastCommand={text:cmd.text||text,at:Date.now(),type:cmd.type,score:cmd.score||null,mode:cmd.mode||null,hint:cmd.type==='none'?commandHint(cmd):`匹配${cmd.product.seq}号（${cmd.mode||'精确'}）`};
  r.voiceDiagnostics=[...(r.voiceDiagnostics||[]),{at:Date.now(),raw:text,normalized:normalize(text),type:cmd.type,score:cmd.score||null,mode:cmd.mode||null,product:cmd.product?.seq||null,reason:cmd.reason||''}].slice(-20);
  if(cmd.type==='none')return;
  if(!deduper.accept(cmd))return;
  if(cmd.type==='pause'||cmd.type==='resume'){await setCardPaused(cmd.type==='pause');return;}
  if((q.current?.id===cmd.product.id&&q.current.seq===cmd.product.seq)||(q.pendingSwitch?.id===cmd.product.id&&q.pendingSwitch.seq===cmd.product.seq)){
    r.lastCommand.hint=`${cmd.product.seq}号已在处理中，未重复切换。`;
    return;
  }
  const numbered=/^(?:换到|切到|切换到|换)[0-9零〇一二两三四五六七八九十百千]+号$/.test(cmd.text);
  r.current=null;
  q.switchTo({...cmd.product,permitKey,recognizedAt,trialKey:numbered?trial?.key:undefined});if(['card','switch'].includes(q.activeKind))await message(state.runtime.controlTab,{type:'stop'});void processQueue();
}
async function setCardPaused(paused){
  const r=state.runtime;
  q.paused=paused;
  r.cardPaused=paused;
  if(paused&&q.activeKind==='card'){
    q.generation++;
    await message(r.controlTab,{type:'stop'});
  }
  await log(paused?'已暂停重复弹卡。':'已恢复重复弹卡。');
}
async function audioStart(consent){
  const runtime=state.runtime;
  const generation=audioGeneration;
  if(runtime.listening)return;
  if(!consent)throw Error('请确认戴耳机，且系统播放声音不会进入直播推流。');
  if(preparingModel)throw Error('语音模型正在准备，请等模型显示「已下载」。');
  const tab=await currentTab();
  if(tab?.id!==runtime.screenTab)throw Error('请回到刚确认的有声大屏，再点「开始监听」。');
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
    let streamId;
    try {
      streamId=await chrome.tabCapture.getMediaStreamId({targetTabId:tab.id});
    }catch{
      throw Error('Chrome 未授权捕获大屏。请切回大屏，从 Chrome 工具栏重新打开插件再试。');
    }
    if(!current())return;
    const result=await chrome.runtime.sendMessage({to:'offscreen',type:'start',streamId});
    if(!current())return;
    if(!result?.ok)throw Error(result?.message||'声音模块未响应，请重新打开插件再试。');
    runtime.listening=true;
    runtime.audioPhase=null;
    runtime.model={state:'已下载'};
    await chrome.storage.local.set({modelPrepared:true}).catch(()=>{});
    await log('本地识别已启动，请说「换到19号」或「换＋商品简称」。');
  }catch(e){
    if(!current())return;
    await stopAudio();
    const detail=e.message?.startsWith('Could not establish connection')?'声音模块连接失败，请在扩展管理页重新加载插件。':e.message;
    throw Error(`监听未启动。${detail||'请检查大屏声音后再试。'}`);
  }
}
async function dispatch(m){await init();switch(m.type){
  case 'state':{
    const tab=await currentTab();
    let page='other';
    const url=new URL(tab?.url||'about:blank');
    if(url.origin==='https://ark.xiaohongshu.com'){
      if(url.pathname==='/live_center_control')page='control';
      if(url.pathname==='/iframe/live_screen/operation')page='screen';
    }
    return {...state,page,acceptance:{...accepted,productClicks:!!state.runtime.liveWrites?.products,lotteryClicks:!!state.runtime.liveWrites?.lottery},next:nextSlots(state.rules)};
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
    await audioStart(m.consent);
    break;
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
    if(lottery&&!control.lottery?.ready)throw Error(control.lottery?.reason||'请在中控打开已配置的抽奖窗口，再启用定时抽奖。');
    const lotteryConfig=lottery?(await message(r.controlTab,{type:'lottery-config'}))?.digest:null;
    if(lottery&&!lotteryConfig)throw Error('无法核对已填写的抽奖字段，未启用定时抽奖。');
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
    break;
  }
  case 'disable-live':{
    const r=state.runtime, permit=r.liveWrites;
    if(!permit)break;
    if(m.feature==='products'){
      permit.products=false;permit.productKey=null;
      q.current=null;q.pendingSwitch=null;r.current=null;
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
  case 'listen':await audioStart(m.consent);break;
  case 'model':{
    if(state.runtime.listening||preparingModel)return;
    preparingModel=true;
    state.runtime.model={state:'准备中'};
    try{
      if(!(await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']})).length)await chrome.offscreen.createDocument({url:'offscreen.html',reasons:['WORKERS'],justification:'User requested local model preparation in a worker'});
      if(!preparingModel){await stopAudio();return;}
      return await chrome.runtime.sendMessage({to:'offscreen',type:'model'});
    }catch{
      await stopAudio();
      state.runtime.model={state:'准备失败'};
      throw Error('模型准备未启动，请重试。');
    }
  }
  case 'export':{
    const r=state.runtime;
    const ledger=Object.values(state.ledger).map(({key,...record})=>record);
    return {exportedAt:new Date().toISOString(),mode:r.liveWrites?.products||r.liveWrites?.lottery?'本场自动操作':'试运行',logs:state.logs,ledger,next:nextSlots(state.rules),live:{control:r.control?.live,screen:r.screen?.live},products:r.productRead,listen:{active:r.listening,phase:r.audioPhase},audio:r.audioStats,recognition:r.recognition,voiceDiagnostics:r.voiceDiagnostics||[],lastCommand:r.lastCommand&&{type:r.lastCommand.type,at:r.lastCommand.at},lastProductClick:r.lastProductClick,model:r.model,automation:{products:!!r.liveWrites?.products,lottery:!!r.liveWrites?.lottery}};
  }
  default:throw Error('不支持的操作');
}return {ok:true};}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
  if(sender.id!==chrome.runtime.id||m?.to!=='background')return;
  const popup=sender.url===chrome.runtime.getURL('popup.html'),audio=sender.url===chrome.runtime.getURL('offscreen.html');
  if(popup&&m.type==='stop'){epoch++;q.stop();void init().then(()=>shutdown('已一键停止所有任务和监听。')).then(()=>reply({ok:true}),()=>reply({ok:false,message:'请停用扩展以停止。'}));return true;}
  if(popup&&m.type==='unlisten'){void init().then(async()=>{await stopAudio();await log('已停止监听并释放语音引擎。');}).then(()=>reply({ok:true}),()=>reply({ok:false,message:'停止监听失败，请停用扩展。'}));return true;}
  if(m.type==='heartbeat'&&sender.tab?.id&&(sender.tab.id===state?.runtime.controlTab||sender.tab.id===state?.runtime.screenTab)){void tick();reply({ok:true});return;}
  if(audio){
    if(m.type==='worker-alive'){reply({ok:true});return;}
    if(m.type==='tick'){if(state&&(state.runtime.listening||state.runtime.audioPhase)){const r=state.runtime;r.audioStats={...m.stats,lastSoundAt:m.stats.rms>0.0005?Date.now():r.audioStats?.lastSoundAt};}void tick();reply({ok:true});return;}
    if(m.type==='audio-phase'){if(state?.runtime.audioPhase)state.runtime.audioPhase=m.phase;reply({ok:true});return;}
    if(m.type==='text'){
      if(state?.runtime.listening)void voice(m.text,m.at).catch(()=>shutdown('语音任务异常，已停止。请重新确认本场。'));
      reply({ok:true});return;
    }
    if(m.type==='segment'){if(state?.runtime.listening)state.runtime.recognition={count:m.count,outcome:m.outcome,text:m.text||''};reply({ok:true});return;}
    if(m.type==='model-state'){
      if(preparingModel&&state)state.runtime.model=m.state;
      if(preparingModel&&m.state?.state==='已下载')void serial(async()=>{
        await chrome.storage.local.set({modelPrepared:true}).catch(()=>{});
        if(preparingModel)await stopAudio();
      });
      reply({ok:true});return;
    }
    if(m.type==='audio-error'){
      if(preparingModel&&state)state.runtime.model={state:'准备失败'};
      void init().then(async()=>{await stopAudio();await log(m.message||'音源中断，请检查大屏后重新监听。','warn');});
      reply({ok:true});return;
    }
  }
  if(!popup)return;
  const result=m.type==='state'?dispatch(m):serial(()=>dispatch(m).catch(async e=>{
    await log(e.message||'操作失败，请重试。','warn');
    throw e;
  }));
  result.then(data=>reply({ok:true,data}),e=>reply({ok:false,message:e.message}));return true;
});
chrome.alarms.onAlarm.addListener(a=>{if(a.name==='qf-recovery')void tick();});
chrome.tabs.onRemoved.addListener(id=>{if(id===state?.runtime.controlTab||id===state?.runtime.screenTab)void shutdown('千帆或音源页面已关闭，全部任务已停止。');});
chrome.tabs.onUpdated.addListener((id,change)=>{if((change.status==='loading'||change.url)&&(id===state?.runtime.controlTab||id===state?.runtime.screenTab))void shutdown('页面导航或刷新，本场授权已取消。');});
chrome.runtime.onStartup.addListener(()=>void init());
