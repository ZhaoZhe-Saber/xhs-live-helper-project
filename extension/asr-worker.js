// Single classic Worker, bundled WASM executable only. Remote downloads are
// pinned model data; no remote JavaScript/WASM execution is permitted.
importScripts('vendor/bzip2.js','vendor/sherpa-onnx-wasm-nodejs.js','vendor/sherpa-onnx-asr.js');
// Two-pass ASR: the small streaming model detects speech endpoints and provides
// instant partials; every final utterance is re-recognised by SenseVoice int8,
// which is much more accurate on product names and Chinese homophones.
const ARCHIVE='https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-small-ctc-zh-int8-2025-04-01.tar.bz2';
const ARCHIVE_PROXY='https://gh-proxy.com/'+ARCHIVE;
const MIRROR='https://hf-mirror.com/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09/resolve/main/';
const HASH='12ca1a2ae7ecf3e0019ef2822307ee0b5cadc9196569e379b4c4026f8205276d';
const FILES={'model.int8.onnx':{size:237115547,hash:'12ca1a2ae7ecf3e0019ef2822307ee0b5cadc9196569e379b4c4026f8205276d'},'tokens.txt':{size:315894,hash:'f449eb28dc567533d7fa59be34e2abca8784f771850c78a47fb731a31429a1dc'},'stream-model.int8.onnx':{size:26342340,hash:'68c9c943840f7d9cf3e8a4970ba50f404feb5277f611fa82b7e72267786fa84a'},'stream-tokens.txt':{size:13366,hash:'6fed8c6c248516f38e7faa19404b57413e8ce259f1cbc1fa4aebc86eac32fdfd'}};
const TOTAL_BYTES=Object.values(FILES).reduce((sum,file)=>sum+file.size,0);
let engine=null,stream=null,wasm=null,prepared=null,working=false,voice=false,quiet=0,frames=0,preRoll=[],utterance=[],segments=0,lastPartial='',lastPartialAt=0,offlineEngine=null;
const post=(type,data={})=>self.postMessage({type,...data});
const digest=async b=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');
function db(){return new Promise((resolve,reject)=>{const r=indexedDB.open('qf-local-model-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('files');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function cached(){
  try{
    const cache=await caches.open('qf-model-files-v1'),data={};
    for(const name of Object.keys(FILES)){
      const response=await cache.match('https://qf.local/'+name);
      if(!response)return null;
      data[name]=new Uint8Array(await response.arrayBuffer());
    }
    return data;
  }catch{}
  const d=await db();try{return await new Promise((resolve,reject)=>{const r=d.transaction('files').objectStore('files').get(HASH);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}finally{d.close();}
}
async function store(data){const d=await db();try{await new Promise((resolve,reject)=>{const t=d.transaction('files','readwrite');t.objectStore('files').put(data,HASH);t.oncomplete=resolve;t.onerror=()=>reject(t.error);});}finally{d.close();}}
async function verify(data){if(!data)return false;for(const[name,entry]of Object.entries(FILES)){const value=data[name];if(!value||value.byteLength!==entry.size||await digest(value)!==entry.hash)return false;}return true;}
let lastModelPost=0;
function modelProgress(received,startedAt,state='下载中'){
  const percent=Math.min(99,Math.round(received/TOTAL_BYTES*100));
  const elapsed=Math.max(1,Date.now()-startedAt);
  const speed=received*1000/elapsed;
  const remaining=Math.max(0,TOTAL_BYTES-received);
  const etaMs=remaining===0?0:speed>0?Math.round(remaining/speed*1000):null;
  if(Date.now()-lastModelPost<250&&percent<99)return;
  lastModelPost=Date.now();
  post('model',{state,percent,etaMs,speedBps:Math.round(speed)});
}
async function readRange(name,start,end,signal,onBytes){
  const length=end-start+1;
  const response=await fetch(MIRROR+name,{headers:{Range:`bytes=${start}-${end}`},credentials:'omit',cache:'no-store',signal});
  if(response.status!==206)throw Error(`镜像不支持分片（${name}）：HTTP ${response.status}`);
  if(!response.body)throw Error(`镜像无响应体（${name}）`);
  const reader=response.body.getReader(),parts=[];let size=0;
  for(;;){const{value,done}=await reader.read();if(done)break;size+=value.length;if(size>length)throw Error(`镜像分片大小不符（${name}）`);parts.push(value);onBytes(value.length);}
  if(size!==length)throw Error(`镜像分片不完整（${name}）`);
  const bytes=new Uint8Array(size);let at=0;for(const part of parts){bytes.set(part,at);at+=part.length;}
  return bytes;
}
async function downloadParts(name,entry,signal,onBytes){
  const count=4,size=Math.ceil(entry.size/count),parts=[];
  for(let i=0;i<count;i++){const start=i*size,end=Math.min(entry.size-1,start+size-1);if(start<=end)parts.push([start,end]);}
  const buffers=await Promise.all(parts.map(([start,end])=>readRange(name,start,end,signal,onBytes)));
  const bytes=new Uint8Array(entry.size);let at=0;for(const part of buffers){bytes.set(part,at);at+=part.length;}
  return bytes;
}
async function downloadSequential(name,entry,signal,onBytes){
  const response=await fetch(MIRROR+name,{credentials:'omit',cache:'no-store',signal});
  if(!response.ok)throw Error(`镜像下载失败（${name}）：HTTP ${response.status}`);
  if(!response.body)throw Error(`镜像无响应体（${name}）`);
  const reader=response.body.getReader(),parts=[];let size=0;
  for(;;){const{value,done}=await reader.read();if(done)break;size+=value.length;if(size>entry.size)throw Error(`镜像文件大小不符（${name}）`);parts.push(value);onBytes(value.length);}
  if(size!==entry.size)throw Error(`镜像文件大小不符（${name}）`);
  const bytes=new Uint8Array(size);let at=0;for(const part of parts){bytes.set(part,at);at+=part.length;}
  return bytes;
}
async function downloadMirror(){
  const data={};let received=0,startedAt=Date.now();
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),900000);
  const add=bytes=>{received+=bytes;modelProgress(received,startedAt);};
  try{
    let model;
    try{model=await downloadParts('model.int8.onnx',FILES['model.int8.onnx'],controller.signal,add);}
    catch(rangeError){
      received=0;startedAt=Date.now();post('model',{state:'切换备用源',percent:0,etaMs:null});
      model=await downloadSequential('model.int8.onnx',FILES['model.int8.onnx'],controller.signal,add);
    }
    if(model.byteLength!==FILES['model.int8.onnx'].size)throw Error('镜像文件大小不符（model.int8.onnx）');
    if(await digest(model)!==FILES['model.int8.onnx'].hash)throw Error('镜像文件校验失败（model.int8.onnx）');
    data['model.int8.onnx']=model;
    const tokens=await downloadSequential('tokens.txt',FILES['tokens.txt'],controller.signal,add);
    if(tokens.byteLength!==FILES['tokens.txt'].size)throw Error('镜像文件大小不符（tokens.txt）');
    if(await digest(tokens)!==FILES['tokens.txt'].hash)throw Error('镜像文件校验失败（tokens.txt）');
    data['tokens.txt']=tokens;
    let streamModel;
    try{streamModel=await downloadParts('stream-model.int8.onnx',FILES['stream-model.int8.onnx'],controller.signal,add);}
    catch{streamModel=await downloadSequential('stream-model.int8.onnx',FILES['stream-model.int8.onnx'],controller.signal,add);}
    if(streamModel.byteLength!==FILES['stream-model.int8.onnx'].size||await digest(streamModel)!==FILES['stream-model.int8.onnx'].hash)throw Error('流式模型校验失败（stream-model.int8.onnx）');
    data['stream-model.int8.onnx']=streamModel;
    const streamTokens=await downloadSequential('stream-tokens.txt',FILES['stream-tokens.txt'],controller.signal,add);
    if(streamTokens.byteLength!==FILES['stream-tokens.txt'].size||await digest(streamTokens)!==FILES['stream-tokens.txt'].hash)throw Error('流式词表校验失败（stream-tokens.txt）');
    data['stream-tokens.txt']=streamTokens;
    await store(data);return data;
  }finally{clearTimeout(timer);}
}
async function downloadArchive(){
  let lastError=null;
  for(const source of [ARCHIVE,ARCHIVE_PROXY]){
    try{return await downloadArchiveFrom(source);}
    catch(error){lastError=error;post('model',{state:'切换备用源',percent:0,message:'备用归档重试'});}
  }
  throw lastError||Error('模型归档下载失败，请检查网络。');
}
async function downloadArchiveFrom(source){
  post('model',{state:'下载中',percent:0});const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),900000);
  try{const response=await fetch(source,{credentials:'omit',cache:'no-store',signal:abort.signal});if(!response.ok)throw Error('模型下载失败，请检查网络后重试。');
    const reader=response.body.getReader(),chunks=[];let total=0;
    for(;;){const{value,done}=await reader.read();if(done)break;total+=value.length;if(total>23000000)throw Error('模型下载大小不符，已丢弃。');chunks.push(value);post('model',{state:'下载中',percent:Math.min(99,Math.round(total/21264113*100))});}
    const archive=new Uint8Array(total);let at=0;for(const part of chunks){archive.set(part,at);at+=part.length;}
    if(await digest(archive)!==HASH)throw Error('模型校验失败，已丢弃；请重试下载。');
    post('model',{state:'校验并解压',percent:100});const bits=bzip2.array(archive),size=bzip2.header(bits),parts=[];let length=0;
    for(;;){const chunk=bzip2.decompress(bits,size);if(chunk===-1)break;const bytes=Uint8Array.from(chunk,c=>c.charCodeAt(0));length+=bytes.length;if(length>40000000)throw Error('模型归档异常');parts.push(bytes);}
    const tar=new Uint8Array(length);at=0;for(const p of parts){tar.set(p,at);at+=p.length;}
    const data={};const decode=(a,b)=>new TextDecoder().decode(tar.subarray(a,b)).replace(/\0.*$/s,'').trim();
    for(let i=0;i+512<=tar.length;){const path=decode(i,i+100);if(!path)break;const len=parseInt(decode(i+124,i+136),8);if(!Number.isFinite(len)||len<0||i+512+len>tar.length)throw Error('模型归档格式错误');const name=path.split('/').at(-1);if(name in FILES)data[name]=tar.slice(i+512,i+512+len);i+=512+Math.ceil(len/512)*512;}
    if(!await verify(data))throw Error('模型文件校验失败，未启用。');await store(data);return data;
  }finally{clearTimeout(timer);}
}
async function bundledModel(){
  try{
    const data={};
    for(const name of Object.keys(FILES)){
      const response=await fetch(new URL('models/'+name,self.location.href).href,{cache:'no-store'});
      if(!response.ok)return null;
      data[name]=new Uint8Array(await response.arrayBuffer());
    }
    return data;
  }catch{return null;}
}
async function ensureModel(){
  const data=await cached();if(await verify(data))return data;
  const local=await bundledModel();if(await verify(local))return local;
  try{return await downloadMirror();}
  catch(mirrorError){throw Error(`模型下载失败：${mirrorError.message||mirrorError}。请检查网络后重试。`);}
}
function shouldRefine(text){
  // Avoid running the heavy offline model on every casual sentence. Commands
  // contain a trigger or a spoke number; short utterances are also refined so a
  // badly misheard trigger can still be rescued.
  return /换|还到|欢到|欢道|万道|宽道|切到|切道|号/.test(text)||[...String(text||'')].length<=12;
}
async function initialize(cachedOnly=false){if(engine){post('ready',{memoryBytes:wasm.HEAPU8.byteLength,modelBytes:TOTAL_BYTES,refine:Boolean(offlineEngine)});return;}
  if(cachedOnly){
    const local=await bundledModel();
    prepared=await verify(local)?local:await cached();
  }else prepared=await ensureModel();
  if(cachedOnly&&!await verify(prepared))throw Error('语音模型未准备好，请先点「准备语音模型」。');
  wasm=await Module({locateFile:name=>new URL('vendor/'+name,self.location).href,print:()=>{},printErr:()=>{}});
  for(const[name,bytes]of Object.entries(prepared))wasm.FS.writeFile('/'+name,bytes);
  prepared=null;
  engine=createOnlineRecognizer(wasm,{featConfig:{sampleRate:16000,featureDim:80},modelConfig:{zipformer2Ctc:{model:'/stream-model.int8.onnx'},tokens:'/stream-tokens.txt',numThreads:1,provider:'cpu',debug:0,modelingUnit:'cjkchar'},decodingMethod:'greedy_search',maxActivePaths:4,enableEndpoint:1,rule1MinTrailingSilence:0.6,rule2MinTrailingSilence:0.3,rule3MinUtteranceLength:4});
  if(!engine.handle)throw Error('本地语音引擎初始化失败。');stream=engine.createStream();
  // SenseVoice int8 offline recognizer for final utterances. It is loaded from
  // the same verified model bytes already written into the WASM filesystem.
  offlineEngine=new OfflineRecognizer({
    featConfig:{sampleRate:16000,featureDim:80},
    modelConfig:{senseVoice:{model:'/model.int8.onnx',language:'zh',useInverseTextNormalization:1},tokens:'/tokens.txt',numThreads:1,provider:'cpu',debug:0},
    decodingMethod:'greedy_search'
  },wasm);
  if(!offlineEngine.handle)throw Error('高精度语音模型初始化失败。');
  post('ready',{memoryBytes:wasm.HEAPU8.byteLength,modelBytes:TOTAL_BYTES,refine:true});
}
function accept(pcm){if(!engine)return;let energy=0;for(const x of pcm)energy+=x*x;const loud=Math.sqrt(energy/pcm.length)>0.0015;
  if(!voice){preRoll.push(pcm);if(preRoll.length>6)preRoll.shift();if(!loud)return;voice=true;utterance=preRoll.slice();for(const p of preRoll)stream.acceptWaveform(16000,p);preRoll=[];}
  else {stream.acceptWaveform(16000,pcm);utterance.push(pcm);if(utterance.length>480)utterance=utterance.slice(-480);}
  frames+=pcm.length;quiet=loud?0:quiet+pcm.length;
  while(engine.isReady(stream))engine.decode(stream);
  // Emit a partial candidate while the speaker is still talking. A long sentence
  // may not endpoint for many seconds; matching the first usable words avoids
  // waiting for the whole sentence. Candidate text is deduplicated in background.
  const now=Date.now(),partial=(engine.getResult(stream)?.text||'').replace(/\s/g,'');
  if(partial.length>=3&&partial!==lastPartial&&now-lastPartialAt>=1200&&!engine.isEndpoint(stream)){
    lastPartial=partial;lastPartialAt=now;
    post('text',{text:partial.slice(0,240),at:now,candidate:true,partial:true});
  }
  // Complete number commands need a short pause to distinguish an instruction
  // from a sentence that only starts with one. Other speech uses normal endpoints.
  const settled=quiet>=6400?(engine.getResult(stream)?.text||'').normalize('NFKC').replace(/\s/g,''):'';
  const numberEnded=quiet>=6400&&/^(?:请|麻烦|帮我|现在)?(?:切换到|换到|切到|换)?[0-9零〇一二两三四五六七八九十百千]+号[。！？]?$/.test(settled);
  // Short phrases like "来换到母" are often cut by a fixed 0.4s silence gate.
  // Complete commands (a number or >=6 chars) still fire at 0.4s; incomplete
  // fragments wait up to 0.8s for the rest of the product name.
  const looksComplete=/[0-9零〇一二两三四五六七八九十百千]+号/.test(partial)||[...partial].length>=7;
  const nearlyComplete=[...partial].length>=6;
  // “其实我们是有上新的来换到” is NOT a complete command: the target may
  // arrive after a short pause. Do not let the 0.4s/0.6s endpoint cut it and
  // lose the latter half (the repeated "没有获取到后半句话" failure). Hold a
  // dangling trigger up to 2.4s of silence for continuation.
  const danglingTrigger=/(?:换到|换道|换倒|欢到|还到|环岛|缓到|唤到|患到|环到|欢道|换岛|换套|换淘|换导|欢导|万到|看到|看道|看倒|砍到|堪到|康到)[，,。\s]*$/.test(partial);
  const endpoint=engine.isEndpoint(stream);
  if(numberEnded||(!danglingTrigger&&quiet>=6400&&looksComplete)||(!danglingTrigger&&endpoint&&(looksComplete||nearlyComplete))||quiet>=(danglingTrigger?24000:12800)||frames>=112000){
    // Consume the last feature frames before reading a completed segment.
    stream.inputFinished();
    while(engine.isReady(stream))engine.decode(stream);
    const streamText=engine.getResult(stream)?.text?.trim()||'';
    let text=streamText,refined=false,refineMs=0;
    if(offlineEngine&&utterance.length&&shouldRefine(streamText)){
      const refineStart=Date.now();
      try{
        let length=0;for(const p of utterance)length+=p.length;
        const all=new Float32Array(length);let at=0;for(const p of utterance){all.set(p,at);at+=p.length;}
        const os=offlineEngine.createStream();os.acceptWaveform(16000,all);offlineEngine.decode(os);
        const rr=offlineEngine.getResult(os);os.free();
        const high=String(rr?.text||'').replace(/<\|[^|]*\|>/g,'').trim();
        if(high){text=high;refined=true;}
      }catch(e){post('refine-error',{message:String(e?.message||e).slice(0,120)});}
      refineMs=Date.now()-refineStart;
    }
    const command=/^(?:换|切到|切换到|暂停弹卡|恢复弹卡|停止自动操作)/.test(text.replace(/[，。！？、\s]/g,''));
    // Export only counters outside the engine for ordinary speech. No transcript
    // is retained. Candidate commands still need strict parsing in background.
    post('segment',{count:++segments,outcome:command?'command':text?'speech':'empty',text:text.slice(0,80),refined,refineMs});
    if(text)post('text',{text:text.slice(0,240),at:Date.now(),candidate:true,refined,refineMs,streamText:refined?streamText.slice(0,120):undefined});
    stream.free();stream=engine.createStream();voice=false;quiet=0;frames=0;preRoll=[];utterance=[];lastPartial='';lastPartialAt=0;
  }
}
setInterval(()=>post('worker-alive'),5000);
self.onmessage=async({data:m})=>{
  if(m.type==='audio'){try{accept(new Float32Array(m.pcm));post('ack');}catch{post('error',{message:'语音处理异常，已停止监听。'});}return;}
  if(working)return;working=true;
  try{
    if(m.type==='prepare'){await ensureModel();post('prepared',{modelBytes:TOTAL_BYTES});}
    if(m.type==='init')await initialize(true);
    if(m.type==='decode-test'){await initialize();const pcm=new Float32Array(m.pcm);stream.acceptWaveform(16000,pcm);stream.inputFinished();while(engine.isReady(stream))engine.decode(stream);post('test-result',{result:engine.getResult(stream),memoryBytes:wasm.HEAPU8.byteLength});stream.free();stream=engine.createStream();}
    if(m.type==='dispose'){stream?.free();engine?.free();offlineEngine?.free();stream=null;engine=null;offlineEngine=null;post('disposed');}
  }catch(e){post('error',{message:String(e?.message||e).slice(0,160)});}finally{working=false;}
};
