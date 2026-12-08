import {TaskQueue,Deduper,parseCommand,productConflicts,suggestAliases,defaultRules,validateRules,Clock,nextSlots,gate} from './core.js';
import accepted from './acceptance.js';
const q=new TaskQueue(),deduper=new Deduper();let state,initialized,queue=Promise.resolve(),clock=null,pumping=false,tickBusy=false,epoch=0,lastTickAt=0;
const initial={binding:null,aliases:{},rules:defaultRules(),logs:[],ledger:{}};
let audioGeneration=0, preparingModel=false;
async function init(){if(initialized)return initialized;initialized=(async()=>{const data=await chrome.storage.local.get('config');state={...initial,...data.config,runtime:{enabled:false,listening:false,session:null,controlTab:null,screenTab:null,current:null,lastCommand:null,products:[],status:'请绑定千帆并核验本场。',mode:'试运行',model:{state:'未下载'}}};await save();})();return initialized;}
let saveTail=Promise.resolve();
const save=()=>{saveTail=saveTail.catch(()=>{}).then(()=>chrome.storage.local.set({config:{binding:state.binding,aliases:state.aliases,rules:state.rules,logs:state.logs,ledger:state.ledger}}));return saveTail;};
const serial=fn=>{const p=queue.then(fn,fn);queue=p.catch(()=>{});return p;};
async function log(text,level='info'){state.logs.unshift({at:Date.now(),text,level});state.logs=state.logs.slice(0,100);state.runtime.status=text;await save();}
async function message(tab,m){if(tab==null)return null;return chrome.tabs.sendMessage(tab,{to:'content',...m},{frameId:0}).catch(()=>null);}
async function attach(tab){await chrome.scripting.executeScript({target:{tabId:tab},files:['content.js']});}
async function snap(tab,full=false){const r=await message(tab,{type:'snapshot',full});return r?.ok?r.data:null;}
async function currentTab(){return (await chrome.tabs.query({active:true,currentWindow:true}))[0];}
async function hash(s){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(x=>x.toString(16).padStart(2,'0')).join('');}
async function stopAudio(){
  audioGeneration++;
  const runtime=state.runtime;
  runtime.listening=false;
  runtime.audioPhase=null;
  runtime.audioStats=null;
  preparingModel=false;
  try {
    if((await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']})).length){
      await chrome.runtime.sendMessage({to:'offscreen',type:'stop'}).catch(()=>{});
      await chrome.offscreen.closeDocument();
    }
  }catch{}
}
async function shutdown(reason='所有自动操作已停止。'){
  epoch++;q.stop();if(!state)return;const r=state.runtime;r.enabled=false;r.session=null;r.current=null;clock=null;
  await Promise.all([message(r.controlTab,{type:'stop'}),message(r.controlTab,{type:'unwatch'}),message(r.screenTab,{type:'unwatch'})]);
  await stopAudio();
  for(const item of Object.values(state.ledger))if(item.status==='claimed')item.status='cancelled';await chrome.alarms.clear('qf-recovery');await log(reason,'warn');
}
async function fresh(full=false){const [control,screen]=await Promise.all([snap(state.runtime.controlTab,full),snap(state.runtime.screenTab)]);return {control,screen};}
async function bind(){const tab=await currentTab();if(!tab?.url||new URL(tab.url).origin!=='https://ark.xiaohongshu.com'||new URL(tab.url).pathname!=='/live_center_control')throw Error('请先切到千帆直播中控页面，再绑定。');await shutdown('准备绑定，旧任务已停止。');await attach(tab.id);const s=await snap(tab.id,true);if(!s?.account)throw Error('读不到明确店铺身份，未绑定。请检查登录页面。');state.binding={account:s.account,boundAt:Date.now(),identityKind:'visible-shop-name-fingerprint-manually-confirmed'};state.runtime.controlTab=tab.id;await refreshProducts();await log('已绑定当前千帆。每场仍需在数据大屏确认本场。');}
async function refreshProducts(){const s=await snap(state.runtime.controlTab,true);if(!s)throw Error('中控未连接，请切回中控重新绑定。');state.runtime.products=(s.products||[]).map(p=>({...p,aliases:state.aliases[p.id]||[]}));state.runtime.productsErrors=productConflicts(state.runtime.products);state.runtime.control=s;return state.runtime.products;}
async function verify(consent){if(!consent)throw Error('请勾选确认当前账号与固定直播间一致。');if(!state.binding)throw Error('请先到中控绑定。');const tab=await currentTab();const url=new URL(tab?.url||'about:blank');if(url.origin!=='https://ark.xiaohongshu.com'||url.pathname!=='/iframe/live_screen/operation')throw Error('请先切到有声音的数据大屏，再确认本场。');const room=url.searchParams.get('roomId');if(!room||!/^[A-Za-z0-9_-]{1,128}$/.test(room))throw Error('大屏缺少房间标识，未核验。');
  await shutdown('重新核验本场，旧任务已清空。');state.runtime.screenTab=tab.id;await attach(tab.id);const {control,screen}=await fresh(true);
  if(!control||control.account!==state.binding.account||control.live!=='live'||!control.startLabel||screen?.live!=='live')throw Error('无法同时确认中控与大屏正在直播，保持停止。请检查页面。');
  const screenHash=await hash(room);state.runtime.session={id:crypto.randomUUID(),account:control.account,room,startLabel:control.startLabel,controlBoot:control.boot,screenBoot:screen.boot,manualConfirmedAt:Date.now(),roomFingerprint:screenHash};
  state.runtime.control=control;state.runtime.screen=screen;state.runtime.products=control.products.map(p=>({...p,aliases:state.aliases[p.id]||[]}));await log('本场人工核验完成，仅试运行；没有开放真实点击。');
}
async function start(){const version=epoch;const {control,screen}=await fresh();if(version!==epoch)throw Error('已取消启动。');const error=gate(state.binding,state.runtime.session,control,screen);if(error)throw Error(error);const bad=productConflicts(state.runtime.products);if(bad.length)throw Error(bad[0]);q.start();state.runtime.enabled=true;clock=new Clock(Date.now());await message(state.runtime.controlTab,{type:'watch'});await message(state.runtime.screenTab,{type:'watch'});await chrome.alarms.create('qf-recovery',{periodInMinutes:1});await log('试运行已开启：口令与定时只记录计划，不真实点击。');}
async function processQueue(){if(pumping||(!accepted.productClicks&&!q.pendingSwitch&&!q.pendingLottery))return;pumping=true;try{await q.pump(async(task,cancelled)=>{
  const {control,screen}=await fresh();const error=gate(state.binding,state.runtime.session,control,screen);if(error){await shutdown(error);return {ok:false};}
  if(cancelled())return {ok:false};const r=state.runtime,s=r.session;
  if(control.boot!==s.controlBoot||screen.boot!==s.screenBoot){await shutdown('页面已刷新，本场授权取消。请重新核验。');return {ok:false};}
  const token=crypto.randomUUID();const auth=await message(r.controlTab,{type:'arm',token,account:state.binding.account,startLabel:s.startLabel,productsAccepted:accepted.productClicks,lotteryAccepted:accepted.lotteryClicks});if(!auth?.ok){await shutdown('页面授权失败，已停止。');return{ok:false};}
  if(cancelled())return{ok:false};
  if(task.kind==='lottery'){
    const key=task.job.key,entry=state.ledger[key];if(!entry||entry.status!=='claimed')return{ok:false};if(Date.now()-entry.at>=5000){entry.status='missed-waiting-lock';await save();await log('任务等待后已过时，本次抽奖不补发。','warn');return{ok:false,skipped:true};}
    entry.status='dispatched';await save();if(cancelled())return{ok:false};
    const res=await message(r.controlTab,{type:'execute',kind:'lottery',token,boot:s.controlBoot,allowWrite:accepted.lotteryClicks});
    entry.status=res?.ok?(res.dry?'dry-run':'success'):res?.uncertain?'uncertain':res?.skipped?'skipped':'failed';entry.endedAt=Date.now();entry.message=res?.message||'页面无响应，结果不明，不重试。';await save();await log(entry.message,res?.ok?'info':'warn');
    if(!res||res.uncertain)await shutdown('抽奖结果不明，所有任务已停止。请人工检查，程序不重试。');return res;
  }
  if(task.kind==='card'&&!accepted.productClicks)return {ok:true,waiting:true};
  const full=await snap(r.controlTab,true);const p=full?.products.filter(p=>p.id===task.product.id&&p.seq===task.product.seq);if(p?.length!==1){await shutdown('商品序号或ID发生变化，旧任务已取消。请刷新后重新核验。');return{ok:false};}
  if(cancelled())return{ok:false};const res=await message(r.controlTab,{type:'execute',kind:task.kind,product:task.product,token,boot:s.controlBoot,allowWrite:accepted.productClicks});
  if(cancelled())return {ok:false,cancelled:true};if(res?.dry){await log(res.message||`试运行：应讲解${task.product.seq}号；未点击。`);return res;}if(res?.ok){if(task.kind==='switch'){r.current=task.product;await log(res.message||`已讲解${task.product.seq}号。`);}}else await shutdown(res?.message||'页面异常，已停止全部任务。');return res;
});}catch{await shutdown('任务执行异常，全部操作已停止，请检查页面。');}finally{pumping=false;if(state?.runtime.enabled&&(q.pendingLottery||q.pendingSwitch))queueMicrotask(()=>void processQueue());}}
async function tick(){await init();if(tickBusy||!state.runtime.enabled||Date.now()-lastTickAt<750)return;lastTickAt=Date.now();tickBusy=true;try{
  const {control,screen}=await fresh();const error=gate(state.binding,state.runtime.session,control,screen);if(error){await shutdown(error);return;}
  state.runtime.control=control;state.runtime.screen=screen;
  for(const slot of clock?.due(state.rules,Date.now())||[]){const key=state.binding.account+':'+slot.slot;if(state.ledger[key])continue;
    const record={key,at:slot.at,observedAt:Date.now(),status:slot.missed?'missed':'claimed',ruleId:slot.ruleId};state.ledger[key]=record;await save();
    if(slot.missed){await log('定时时间已经错过，本次不补发。','warn');continue;}if(!q.lottery({key})){record.status='skipped-busy';await save();}else if(['switch','card'].includes(q.activeKind)){q.generation++;await message(state.runtime.controlTab,{type:'stop'});}
  }
  void processQueue();
}finally{tickBusy=false;}}
async function voice(text){if(!state.runtime.enabled)return;const cmd=parseCommand(text,state.runtime.products);if(cmd.type==='none')return;if(!deduper.accept(cmd))return;state.runtime.lastCommand={text:cmd.text,at:Date.now(),type:cmd.type};
  if(cmd.type==='stop'){await shutdown('收到停止口令，全部操作及监听已停止。');return;}
  if(cmd.type==='pause'){q.paused=true;await log('已暂停弹卡。');return;}
  if(cmd.type==='resume'){q.paused=false;await log('已恢复弹卡试运行。');return;}
  q.switchTo(cmd.product);if(['card','switch'].includes(q.activeKind))await message(state.runtime.controlTab,{type:'stop'});void processQueue();
}
async function audioStart(consent){
  const runtime=state.runtime;
  const generation=audioGeneration;
  if(runtime.listening)return;
  if(!consent)throw Error('请确认戴耳机，且系统播放声音不会进入直播推流。');
  if(preparingModel)throw Error('语音模型正在准备，请等模型显示「已下载」。');
  const tab=await currentTab();
  if(tab?.id!==runtime.screenTab)throw Error('请在已核验的大屏标签页打开插件，再点「开始监听」。');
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
    await log('本地识别已启动，请说「换到19号」或「换＋商品简称」。');
  }catch(e){
    if(!current())return;
    await stopAudio();
    const detail=e.message?.startsWith('Could not establish connection')?'声音模块连接失败，请在扩展管理页重新加载插件。':e.message;
    throw Error(`监听未启动。${detail||'请检查大屏声音后再试。'}`);
  }
}
async function dispatch(m){await init();switch(m.type){
  case 'state':return {...state,acceptance:accepted,next:nextSlots(state.rules)};
  case 'bind':await bind();break;
  case 'verify':await verify(m.consent);break;
  case 'start':await start();break;
  case 'refresh':await refreshProducts();break;
  case 'aliases':{const fresh=await refreshProducts();const map={...state.aliases};for(const p of fresh)if(m.aliases?.[p.id])map[p.id]=m.aliases[p.id].map(x=>String(x).trim()).filter(Boolean).slice(0,10);const items=fresh.map(p=>({...p,aliases:map[p.id]||[]}));const errors=productConflicts(items);if(errors.length)throw Error(errors[0]);state.aliases=map;state.runtime.products=items;await save();break;}
  case 'suggest':{const p=state.runtime.products;return p.map(x=>({id:x.id,aliases:suggestAliases(x.name)}));}
  case 'rules':validateRules(m.rules);state.rules=m.rules;clock=state.runtime.enabled?new Clock(Date.now()):null;await save();await log('定时计划已保存；从现在起计算，不补发过时任务。');break;
  case 'lottery-check':{if(state.runtime.controlTab==null)throw Error('请先在千帆中控绑定。');const page=await snap(state.runtime.controlTab);if(!page)throw Error('中控页面未连接，已停止检查。');return {at:Date.now(),live:page.live,lottery:page.lottery,clicked:false};}
  case 'test':return parseCommand(m.text,state.runtime.products.map(p=>({...p,aliases:m.aliases?.[p.id]||p.aliases})),{preview:true});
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
  case 'export':return {exportedAt:new Date().toISOString(),mode:state.runtime.mode,logs:state.logs,ledger:state.ledger,next:nextSlots(state.rules),live:{control:state.runtime.control?.live,screen:state.runtime.screen?.live},audio:state.runtime.audioStats,model:state.runtime.model,acceptance:accepted};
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
    if(m.type==='text'){if(state?.runtime.listening)void voice(m.text);reply({ok:true});return;}
    if(m.type==='model-state'){
      if(preparingModel&&state)state.runtime.model=m.state;
      if(preparingModel&&m.state?.state==='已下载')void serial(stopAudio);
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
chrome.runtime.onStartup.addListener(()=>void init().then(()=>shutdown('浏览器重新启动，请重新核验本场；错过任务不补发。')));
void init().then(async()=>{for(const t of Object.values(state.ledger))if(['claimed','dispatched'].includes(t.status))t.status='uncertain-recovered';await save();await shutdown('后台已初始化；请确认本场后开启试运行，不自动恢复旧任务。');});
