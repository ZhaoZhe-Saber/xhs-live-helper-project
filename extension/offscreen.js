let worker=null,stream=null,ctx=null,node=null,source=null,lease=null,lastAck=Date.now(),outstanding=0,active=false,cancel=0,lastSound=Date.now(),modelAbort=null,dropped=0;
const report=(type,data={})=>chrome.runtime.sendMessage({to:'background',type,...data}).catch(()=>{});
function spawn(){if(worker)return;worker=new Worker('asr-worker.js');worker.onmessage=({data:m})=>{
  if(m.type==='worker-alive')void report('worker-alive');
  if(m.type==='model')void report('model-state',{state:{state:m.state,percent:m.percent}});
  if(m.type==='prepared')void report('model-state',{state:{state:'已下载',bytes:m.modelBytes}});
  if(m.type==='text')void report('text',{text:m.text,at:m.at,partial:m.partial===true,refined:m.refined===true,refineMs:m.refineMs||undefined,streamText:m.streamText});
  if(m.type==='segment')void report('segment',{count:m.count,outcome:m.outcome,text:m.text});
  if(m.type==='ack')outstanding=Math.max(0,outstanding-1);
  if(m.type==='error'&&!initializing)void fail(m.message);
};worker.onerror=()=>{if(!initializing)void fail('本地语音引擎异常，请重新准备模型。');};}
async function stop(){cancel++;active=false;modelAbort?.abort();modelAbort=null;clearInterval(lease);lease=null;stream?.getTracks().forEach(t=>t.stop());try{source?.disconnect();node?.disconnect();}catch{}if(ctx&&ctx.state!=='closed')try{await ctx.close();}catch{}worker?.terminate();worker=null;stream=null;ctx=null;node=null;source=null;outstanding=0;dropped=0;}
async function fail(message){await stop();void report('audio-error',{message});}
async function prepare(){spawn();if(!worker)return;try{await ensureModelInPage();if(worker){void report('model-state',{state:{state:'校验并启动',percent:100,etaMs:0}});worker.postMessage({type:'prepare'});}}catch(error){void report('model-state',{state:{state:'切换备用源',percent:0,message:String(error?.message||error).slice(0,100)}});if(worker)worker.postMessage({type:'prepare'});}}
const MODEL_MIRROR='https://hf-mirror.com/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09/resolve/main/';
const MODEL_HASH='12ca1a2ae7ecf3e0019ef2822307ee0b5cadc9196569e379b4c4026f8205276d';
const MODEL_CACHE='qf-model-files-v1',MODEL_CACHE_URL='https://qf.local/';
const MODEL_FILES={'model.int8.onnx':{size:237115547,hash:'12ca1a2ae7ecf3e0019ef2822307ee0b5cadc9196569e379b4c4026f8205276d'},'tokens.txt':{size:315894,hash:'f449eb28dc567533d7fa59be34e2abca8784f771850c78a47fb731a31429a1dc'},'stream-model.int8.onnx':{size:26342340,hash:'68c9c943840f7d9cf3e8a4970ba50f404feb5277f611fa82b7e72267786fa84a'},'stream-tokens.txt':{size:13366,hash:'6fed8c6c248516f38e7faa19404b57413e8ce259f1cbc1fa4aebc86eac32fdfd'}};
const MODEL_TOTAL=Object.values(MODEL_FILES).reduce((sum,file)=>sum+file.size,0);
let lastPageModelPost=0;
async function modelDigest(bytes){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');}
function modelDb(){return new Promise((resolve,reject)=>{const r=indexedDB.open('qf-local-model-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('files');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function modelDbHas(){
  const db=await modelDb();
  try{return await new Promise((resolve,reject)=>{const r=db.transaction('files').objectStore('files').get(MODEL_HASH);r.onsuccess=()=>resolve(Boolean(r.result));r.onerror=()=>reject(r.error);});}finally{db.close();}
}
async function modelCached(){
  try{
    const cache=await caches.open(MODEL_CACHE),data={};
    for(const name of Object.keys(MODEL_FILES)){
      const response=await cache.match(MODEL_CACHE_URL+name);
      if(!response)return null;
      data[name]=new Uint8Array(await response.arrayBuffer());
    }
    return data;
  }catch{}
  const db=await modelDb();try{return await new Promise((resolve,reject)=>{const r=db.transaction('files').objectStore('files').get(MODEL_HASH);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}finally{db.close();}
}
async function modelStore(data){
  // CacheStorage is available to the offscreen page but not reliably to the
  // dedicated ASR worker. Always persist to IndexedDB as well so the worker
  // reuses the downloaded speech model instead of downloading it a second time.
  let cacheStored=false;
  try{
    const cache=await caches.open(MODEL_CACHE);
    for(const name of Object.keys(MODEL_FILES))await cache.put(MODEL_CACHE_URL+name,new Response(data[name],{headers:{'Content-Type':'application/octet-stream'}}));
    cacheStored=true;
  }catch{}
  const db=await modelDb();try{await new Promise((resolve,reject)=>{const t=db.transaction('files','readwrite');t.objectStore('files').put(data,MODEL_HASH);t.oncomplete=resolve;t.onerror=()=>reject(t.error);});}catch(error){if(!cacheStored)throw error;}finally{db.close();}
}
async function modelVerify(data){if(!data)return false;for(const[name,entry]of Object.entries(MODEL_FILES)){const value=data[name];if(!value||value.byteLength!==entry.size||await modelDigest(value)!==entry.hash)return false;}return true;}
function modelProgress(received,startedAt,state='下载中'){
  const percent=Math.min(99,Math.round(received/MODEL_TOTAL*100)),elapsed=Math.max(1,Date.now()-startedAt),speed=received*1000/elapsed,remaining=Math.max(0,MODEL_TOTAL-received);
  if(Date.now()-lastPageModelPost<250&&percent<99)return;lastPageModelPost=Date.now();
  void report('model-state',{state:{state,percent,etaMs:remaining===0?0:speed>0?Math.round(remaining/speed*1000):null,speedBps:Math.round(speed)}});
}
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function fetchModel(url,options){
  let response;
  for(let attempt=0;attempt<3;attempt++){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
    const external=options?.signal,onAbort=()=>controller.abort();
    external?.addEventListener?.('abort',onAbort,{once:true});
    try{response=await fetch(url,{...options,signal:controller.signal});}
    catch(error){if(external?.aborted)throw error;response=null;}
    finally{clearTimeout(timer);external?.removeEventListener?.('abort',onAbort);}
    if(!response){await sleep(1200*(attempt+1));continue;}
    if(response.status!==429)return response;
    const retryAfter=Number(response.headers.get('retry-after'));
    await sleep(Number.isFinite(retryAfter)&&retryAfter>0?Math.min(8000,retryAfter*1000):1200*(attempt+1));
  }
  if(!response)throw Error('镜像请求超时');
  return response;
}
async function modelRange(name,start,end,signal,onBytes){
  const length=end-start+1,response=await fetchModel(MODEL_MIRROR+name,{headers:{Range:`bytes=${start}-${end}`},credentials:'omit',cache:'no-store',signal});
  if(response.status!==206)throw Error(`加速分片不可用（HTTP ${response.status}）`);
  if(!response.body)throw Error('加速分片无响应体');
  const reader=response.body.getReader(),parts=[];let size=0;
  for(;;){const{value,done}=await reader.read();if(done)break;size+=value.length;if(size>length)throw Error('加速分片过大');parts.push(value);onBytes(value.length);}
  if(size!==length)throw Error('加速分片不完整');
  const bytes=new Uint8Array(size);let at=0;for(const part of parts){bytes.set(part,at);at+=part.length;}return bytes;
}
async function modelParts(name,entry,signal,onBytes){
  const count=3,size=Math.ceil(entry.size/count),jobs=[];
  for(let i=0;i<count;i++){const start=i*size,end=Math.min(entry.size-1,start+size-1);if(start<=end)jobs.push([start,end]);}
  const buffers=await Promise.all(jobs.map(([start,end])=>modelRange(name,start,end,signal,onBytes)));
  const bytes=new Uint8Array(entry.size);let at=0;for(const part of buffers){bytes.set(part,at);at+=part.length;}return bytes;
}
async function modelSequential(name,entry,signal,onBytes){
  const response=await fetchModel(MODEL_MIRROR+name,{credentials:'omit',cache:'no-store',signal});if(!response.ok)throw Error(`镜像下载失败（HTTP ${response.status}）`);if(!response.body)throw Error('镜像无响应体');
  const reader=response.body.getReader(),parts=[];let size=0;
  for(;;){const{value,done}=await reader.read();if(done)break;size+=value.length;if(size>entry.size)throw Error('镜像文件过大');parts.push(value);onBytes(value.length);}
  if(size!==entry.size)throw Error('镜像文件大小不符');const bytes=new Uint8Array(size);let at=0;for(const part of parts){bytes.set(part,at);at+=part.length;}return bytes;
}
async function modelBundled(){
  try{
    const data={};
    for(const name of Object.keys(MODEL_FILES)){
      const response=await fetch(chrome.runtime.getURL('models/'+name),{cache:'no-store'});
      if(!response.ok)return null;
      data[name]=new Uint8Array(await response.arrayBuffer());
    }
    return data;
  }catch{return null;}
}
async function ensureModelInPage(){
  const bundled=await modelBundled();
  if(await modelVerify(bundled)){
    void report('model-state',{state:{state:'校验并启动',percent:100,etaMs:0}});
    return;
  }
  const cached=await modelCached();
  if(await modelVerify(cached)){
    void report('model-state',{state:{state:'校验并启动',percent:100,etaMs:0}});
    return;
  }
  void report('model-state',{state:{state:'下载中',percent:0,etaMs:null}});
  const data={};let received=0,startedAt=Date.now();
  const controller=modelAbort=new AbortController(),timer=setTimeout(()=>controller.abort(),600000);
  const add=bytes=>{received+=bytes;modelProgress(received,startedAt);};
  try{
    let model;
    try{model=await modelParts('model.int8.onnx',MODEL_FILES['model.int8.onnx'],controller.signal,add);}
    catch(rangeError){received=0;startedAt=Date.now();void report('model-state',{state:{state:'切换备用源',percent:0,message:'分片不可用，改用单连接'}});model=await modelSequential('model.int8.onnx',MODEL_FILES['model.int8.onnx'],controller.signal,add);}
    if(model.byteLength!==MODEL_FILES['model.int8.onnx'].size||await modelDigest(model)!==MODEL_FILES['model.int8.onnx'].hash)throw Error('模型文件校验失败');
    data['model.int8.onnx']=model;
    const tokens=await modelSequential('tokens.txt',MODEL_FILES['tokens.txt'],controller.signal,add);
    if(tokens.byteLength!==MODEL_FILES['tokens.txt'].size||await modelDigest(tokens)!==MODEL_FILES['tokens.txt'].hash)throw Error('词表校验失败');
    data['tokens.txt']=tokens;
    let streamModel;
    try{streamModel=await modelParts('stream-model.int8.onnx',MODEL_FILES['stream-model.int8.onnx'],controller.signal,add);}
    catch{streamModel=await modelSequential('stream-model.int8.onnx',MODEL_FILES['stream-model.int8.onnx'],controller.signal,add);}
    if(streamModel.byteLength!==MODEL_FILES['stream-model.int8.onnx'].size||await modelDigest(streamModel)!==MODEL_FILES['stream-model.int8.onnx'].hash)throw Error('流式模型校验失败');
    data['stream-model.int8.onnx']=streamModel;
    const streamTokens=await modelSequential('stream-tokens.txt',MODEL_FILES['stream-tokens.txt'],controller.signal,add);
    if(streamTokens.byteLength!==MODEL_FILES['stream-tokens.txt'].size||await modelDigest(streamTokens)!==MODEL_FILES['stream-tokens.txt'].hash)throw Error('流式词表校验失败');
    data['stream-tokens.txt']=streamTokens;await modelStore(data);
    void report('model-state',{state:{state:'校验并启动',percent:100,etaMs:0}});
  }finally{clearTimeout(timer);if(modelAbort===controller)modelAbort=null;}
}
let initializing=false;
async function initWorker(){
  initializing=true;
  try {
    spawn();
    const instance=worker;
    await new Promise((resolve,reject)=>{
      const done=error=>{
        clearTimeout(timer);
        instance.removeEventListener('message',on);
        instance.removeEventListener('error',failed);
        if(error)reject(error);else resolve();
      };
      const on=({data:m})=>{
        if(m.type==='ready')done();
        if(m.type==='error')done(Error(m.message));
      };
      const failed=()=>done(Error('语音引擎无法加载，请重新安装扩展。'));
      const timer=setTimeout(()=>done(Error('语音引擎启动超时，请停止监听后重试。')),120000);
      instance.addEventListener('message',on);
      instance.addEventListener('error',failed);
      instance.postMessage({type:'init'});
    });
  }finally{initializing=false;}
}
async function start(id,source='tab'){if(active)throw Error('正在监听');const version=cancel;
  let acquired,lastError=null;
  for(let attempt=0;attempt<3&&!acquired;attempt++){
    try{acquired=await navigator.mediaDevices.getUserMedia({video:false,audio:{mandatory:{chromeMediaSource:source,chromeMediaSourceId:id}}});}
    catch(e){lastError=e;if(attempt<2)await new Promise(r=>setTimeout(r,250*(attempt+1)));}
  }
  if(!acquired)throw Error(`无法打开大屏音轨（${lastError?.name||'音轨授权失败'}）。请确认大屏正在播放，关闭其他正在捕获该标签页的工具后重试。`);
  if(version!==cancel){acquired.getTracks().forEach(t=>t.stop());throw Error('已取消');}
  stream=acquired;
  const track=stream.getAudioTracks()[0];
  if(!track)throw Error('没有取得音轨，请检查大屏播放。');
  ctx=new AudioContext();source=ctx.createMediaStreamSource(stream);source.connect(ctx.destination);
  const context=ctx;
  let timer;
  try {
    await Promise.race([context.resume(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('浏览器未启动音频播放，请点一下大屏播放器后重试。')),4000);})]);
  }finally{clearTimeout(timer);}
  if(version!==cancel)throw Error('已取消');
  void report('audio-phase',{phase:'大屏已连接，正在启动语音引擎…'});
  await initWorker();
  if(version!==cancel||track.readyState!=='live')throw Error('大屏音轨已中断，请重新打开大屏。');
  await ctx.audioWorklet.addModule('capture-processor.js');if(version!==cancel)throw Error('已取消');
  node=new AudioWorkletNode(ctx,'qf-capture',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1]});source.connect(node);node.connect(ctx.destination);active=true;lastAck=Date.now();lastSound=Date.now();
  node.port.onmessage=({data:m})=>{if(!active)return;if(m.type==='pcm'){if(outstanding>=120){dropped++;return;}outstanding++;worker.postMessage({type:'audio',pcm:m.pcm.buffer},[m.pcm.buffer]);}
    if(m.type==='tick'){if(m.rms>0.0005)lastSound=Date.now();if(ctx?.state!=='running')void ctx.resume().catch(()=>{});
      chrome.runtime.sendMessage({to:'background',type:'tick',stats:{rms:m.rms,sampleRate:m.sampleRate,outstanding,dropped,context:ctx.state}}).then(r=>{if(r?.ok)lastAck=Date.now();}).catch(()=>{});
    }};
  track.addEventListener('ended',()=>void fail('大屏音轨已中断，语音已停止。请重新打开大屏后监听。'),{once:true});
  lease=setInterval(()=>{if(Date.now()-lastAck>60000)void fail('大屏音频长时间无响应，语音已停止。请确认播放器有声后再点开始监听。');},1000);
  return {ok:true};
}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{if(sender.id!==chrome.runtime.id||m?.to!=='offscreen')return;
  if(m.type==='stop'){void stop().then(()=>reply({ok:true}));return true;}
  if(m.type==='model'){void prepare();reply({ok:true,preparing:true});return;}
  if(m.type==='start'){void start(m.streamId,m.source||'tab').then(reply,async e=>{await stop();reply({ok:false,message:e.message});});return true;}
});
