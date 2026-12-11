// Single classic Worker, bundled WASM executable only. Remote downloads are
// pinned model data; no remote JavaScript/WASM execution is permitted.
importScripts('vendor/bzip2.js','vendor/sherpa-onnx-wasm-nodejs.js','vendor/sherpa-onnx-asr.js');
const ARCHIVE='https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-small-ctc-zh-int8-2025-04-01.tar.bz2';
const MIRROR='https://hf-mirror.com/csukuangfj/sherpa-onnx-streaming-zipformer-small-ctc-zh-int8-2025-04-01/resolve/main/';
const HASH='b3b309f7ce4a737195fcc6963ea19b0653a7d3401580af5ae0d3e284cbb71f0b';
const FILES={'model.int8.onnx':{size:26342340,hash:'68c9c943840f7d9cf3e8a4970ba50f404feb5277f611fa82b7e72267786fa84a'},'tokens.txt':{size:13366,hash:'6fed8c6c248516f38e7faa19404b57413e8ce259f1cbc1fa4aebc86eac32fdfd'}};
const TOTAL_BYTES=Object.values(FILES).reduce((sum,file)=>sum+file.size,0);
let engine=null,stream=null,wasm=null,prepared=null,working=false,voice=false,quiet=0,frames=0,preRoll=[],segments=0,lastPartial='',lastPartialAt=0;
const post=(type,data={})=>self.postMessage({type,...data});
const digest=async b=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');
function db(){return new Promise((resolve,reject)=>{const r=indexedDB.open('qf-local-model-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('files');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function cached(){const d=await db();try{return await new Promise((resolve,reject)=>{const r=d.transaction('files').objectStore('files').get(HASH);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}finally{d.close();}}
async function store(data){const d=await db();try{await new Promise((resolve,reject)=>{const t=d.transaction('files','readwrite');t.objectStore('files').put(data,HASH);t.oncomplete=resolve;t.onerror=()=>reject(t.error);});}finally{d.close();}}
async function verify(data){if(!data)return false;for(const[name,entry]of Object.entries(FILES)){const value=data[name];if(!value||value.byteLength!==entry.size||await digest(value)!==entry.hash)return false;}return true;}
async function downloadMirror(){
  const data={};let received=0,lastPercent=-1;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),900000);
  try{
    for(const[name,entry]of Object.entries(FILES)){
      post('model',{state:'下载中',percent:Math.round(received/TOTAL_BYTES*100)});
      let response;
      try{response=await fetch(MIRROR+name,{credentials:'omit',cache:'no-store',signal:controller.signal});}
      catch(error){throw Error(`镜像连接失败（${name}）：${error.message||error}`);}
      if(!response.ok)throw Error(`镜像下载失败（${name}）：HTTP ${response.status}`);
      if(!response.body)throw Error(`镜像无响应体（${name}）`);
      const reader=response.body.getReader(),chunks=[];let size=0;
      for(;;){const{value,done}=await reader.read();if(done)break;size+=value.length;if(size>entry.size)throw Error(`镜像文件大小不符（${name}）`);chunks.push(value);received+=value.length;const percent=Math.min(99,Math.round(received/TOTAL_BYTES*100));if(percent!==lastPercent){lastPercent=percent;post('model',{state:'下载中',percent});}}
      const bytes=new Uint8Array(size);let at=0;for(const part of chunks){bytes.set(part,at);at+=part.length;}
      if(size!==entry.size)throw Error(`镜像文件大小不符（${name}）`);
      if(await digest(bytes)!==entry.hash)throw Error(`镜像文件校验失败（${name}）`);
      data[name]=bytes;
    }
    await store(data);return data;
  }finally{clearTimeout(timer);}
}
async function downloadArchive(){
  post('model',{state:'下载中',percent:0});const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),900000);
  try{const response=await fetch(ARCHIVE,{credentials:'omit',cache:'no-store',signal:abort.signal});if(!response.ok)throw Error('模型下载失败，请检查网络后重试。');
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
async function ensureModel(){
  const data=await cached();if(await verify(data))return data;
  try{return await downloadMirror();}
  catch(mirrorError){
    post('model',{state:'切换备用源',percent:0});
    try{return await downloadArchive();}
    catch(archiveError){throw Error(`模型下载失败：${mirrorError.message||mirrorError}；备用源：${archiveError.message||archiveError}`);}
  }
}
async function initialize(cachedOnly=false){if(engine){post('ready',{memoryBytes:wasm.HEAPU8.byteLength,modelBytes:26355706});return;}
  prepared=cachedOnly?await cached():await ensureModel();
  if(cachedOnly&&!await verify(prepared))throw Error('语音模型未准备好，请先点「准备语音模型」。');
  wasm=await Module({locateFile:name=>new URL('vendor/'+name,self.location).href,print:()=>{},printErr:()=>{}});
  for(const[name,bytes]of Object.entries(prepared))wasm.FS.writeFile('/'+name,bytes);
  prepared=null;
  engine=createOnlineRecognizer(wasm,{featConfig:{sampleRate:16000,featureDim:80},modelConfig:{zipformer2Ctc:{model:'/model.int8.onnx'},tokens:'/tokens.txt',numThreads:1,provider:'cpu',debug:0,modelingUnit:'cjkchar'},decodingMethod:'greedy_search',maxActivePaths:4,enableEndpoint:1,rule1MinTrailingSilence:2.4,rule2MinTrailingSilence:0.8,rule3MinUtteranceLength:7});
  if(!engine.handle)throw Error('本地语音引擎初始化失败。');stream=engine.createStream();
  post('ready',{memoryBytes:wasm.HEAPU8.byteLength,modelBytes:26355706});
}
function accept(pcm){if(!engine)return;let energy=0;for(const x of pcm)energy+=x*x;const loud=Math.sqrt(energy/pcm.length)>0.003;
  if(!voice){preRoll.push(pcm);if(preRoll.length>3)preRoll.shift();if(!loud)return;voice=true;for(const p of preRoll)stream.acceptWaveform(16000,p);preRoll=[];}
  else stream.acceptWaveform(16000,pcm);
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
  if(numberEnded||quiet>=12800||frames>=112000||engine.isEndpoint(stream)){
    // Consume the last feature frames before reading a completed segment.
    stream.inputFinished();
    while(engine.isReady(stream))engine.decode(stream);
    const text=engine.getResult(stream)?.text?.trim()||'';
    const command=/^(?:换|切到|切换到|暂停弹卡|恢复弹卡|停止自动操作)/.test(text.replace(/[，。！？、\s]/g,''));
    // Export only counters outside the engine for ordinary speech. No transcript
    // is retained. Candidate commands still need strict parsing in background.
    post('segment',{count:++segments,outcome:command?'command':text?'speech':'empty',text:text.slice(0,80)});
    if(text)post('text',{text:text.slice(0,240),at:Date.now(),candidate:true});
    stream.free();stream=engine.createStream();voice=false;quiet=0;frames=0;preRoll=[];lastPartial='';lastPartialAt=0;
  }
}
setInterval(()=>post('worker-alive'),5000);
self.onmessage=async({data:m})=>{
  if(m.type==='audio'){try{accept(new Float32Array(m.pcm));post('ack');}catch{post('error',{message:'语音处理异常，已停止监听。'});}return;}
  if(working)return;working=true;
  try{
    if(m.type==='prepare'){await ensureModel();post('prepared',{modelBytes:26355706});}
    if(m.type==='init')await initialize(true);
    if(m.type==='decode-test'){await initialize();const pcm=new Float32Array(m.pcm);stream.acceptWaveform(16000,pcm);stream.inputFinished();while(engine.isReady(stream))engine.decode(stream);post('test-result',{result:engine.getResult(stream),memoryBytes:wasm.HEAPU8.byteLength});stream.free();stream=engine.createStream();}
    if(m.type==='dispose'){stream?.free();engine?.free();stream=null;engine=null;post('disposed');}
  }catch(e){post('error',{message:String(e?.message||e).slice(0,160)});}finally{working=false;}
};
