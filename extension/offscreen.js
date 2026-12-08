let worker=null,stream=null,ctx=null,node=null,source=null,lease=null,lastAck=Date.now(),outstanding=0,active=false,cancel=0,lastSound=Date.now();
const report=(type,data={})=>chrome.runtime.sendMessage({to:'background',type,...data}).catch(()=>{});
function spawn(){if(worker)return;worker=new Worker('asr-worker.js');worker.onmessage=({data:m})=>{
  if(m.type==='worker-alive')void report('worker-alive');
  if(m.type==='model')void report('model-state',{state:{state:m.state,percent:m.percent}});
  if(m.type==='prepared')void report('model-state',{state:{state:'已下载',bytes:m.modelBytes}});
  if(m.type==='text')void report('text',{text:m.text});
  if(m.type==='ack')outstanding=Math.max(0,outstanding-1);
  if(m.type==='error')void fail(m.message);
};worker.onerror=()=>void fail('本地语音引擎异常，已停止。请检查模型文件。');}
async function stop(){cancel++;active=false;clearInterval(lease);lease=null;stream?.getTracks().forEach(t=>t.stop());try{source?.disconnect();node?.disconnect();}catch{}if(ctx&&ctx.state!=='closed')try{await ctx.close();}catch{}worker?.terminate();worker=null;stream=null;ctx=null;node=null;source=null;outstanding=0;}
async function fail(message){await stop();void report('audio-error',{message});}
async function prepare(){spawn();worker.postMessage({type:'prepare'});}
async function initWorker(){spawn();return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{worker?.removeEventListener('message',on);reject(Error('语音引擎准备超时。'));},180000);function on({data:m}){if(m.type==='ready'){clearTimeout(timer);worker?.removeEventListener('message',on);resolve(m);}if(m.type==='error'){clearTimeout(timer);worker?.removeEventListener('message',on);reject(Error(m.message));}}worker.addEventListener('message',on);worker.postMessage({type:'init'});});}
async function start(id){if(active)throw Error('正在监听');const version=cancel;await initWorker();if(version!==cancel)throw Error('已取消');
  const acquired=await navigator.mediaDevices.getUserMedia({video:false,audio:{mandatory:{chromeMediaSource:'tab',chromeMediaSourceId:id}}});if(version!==cancel){acquired.getTracks().forEach(t=>t.stop());throw Error('已取消');}
  stream=acquired;ctx=new AudioContext();source=ctx.createMediaStreamSource(stream);source.connect(ctx.destination);await ctx.resume();await ctx.audioWorklet.addModule('capture-processor.js');if(version!==cancel)throw Error('已取消');
  node=new AudioWorkletNode(ctx,'qf-capture',{numberOfInputs:1,numberOfOutputs:0});source.connect(node);active=true;lastAck=Date.now();lastSound=Date.now();
  node.port.onmessage=({data:m})=>{if(!active)return;if(m.type==='pcm'){if(outstanding>=8){void fail('语音处理跟不上音源，已暂停监听；不会积压音频。');return;}outstanding++;worker.postMessage({type:'audio',pcm:m.pcm.buffer},[m.pcm.buffer]);}
    if(m.type==='tick'){if(m.rms>0.0005)lastSound=Date.now();if(Date.now()-lastSound>20000){void fail('监听页面持续没有声音，已暂停监听。请检查大屏播放。');return;}
      chrome.runtime.sendMessage({to:'background',type:'tick',stats:{rms:m.rms,sampleRate:m.sampleRate,outstanding,context:ctx.state}}).then(r=>{if(r?.ok)lastAck=Date.now();}).catch(()=>{});
    }};
  stream.getAudioTracks()[0].addEventListener('ended',()=>void fail('音频来源已中断，所有自动任务已暂停。'),{once:true});
  lease=setInterval(()=>{if(Date.now()-lastAck>5000)void fail('中控调度连接超时，已释放声音和模型。');},1000);
  return {ok:true};
}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{if(sender.id!==chrome.runtime.id||m?.to!=='offscreen')return;
  if(m.type==='stop'){void stop().then(()=>reply({ok:true}));return true;}
  if(m.type==='model'){void prepare();reply({ok:true,preparing:true});return;}
  if(m.type==='warmup'){void initWorker().then(r=>reply({ok:true,...r}),e=>reply({ok:false,message:e.message}));return true;}
  if(m.type==='start'){void start(m.streamId).then(reply,async e=>{await stop();reply({ok:false,message:e.message});});return true;}
});