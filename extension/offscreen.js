let worker=null,stream=null,ctx=null,node=null,source=null,lease=null,lastAck=Date.now(),outstanding=0,active=false,cancel=0,lastSound=Date.now();
const report=(type,data={})=>chrome.runtime.sendMessage({to:'background',type,...data}).catch(()=>{});
function spawn(){if(worker)return;worker=new Worker('asr-worker.js');worker.onmessage=({data:m})=>{
  if(m.type==='worker-alive')void report('worker-alive');
  if(m.type==='model')void report('model-state',{state:{state:m.state,percent:m.percent}});
  if(m.type==='prepared')void report('model-state',{state:{state:'已下载',bytes:m.modelBytes}});
  if(m.type==='text')void report('text',{text:m.text,at:m.at,partial:m.partial===true});
  if(m.type==='segment')void report('segment',{count:m.count,outcome:m.outcome,text:m.text});
  if(m.type==='ack')outstanding=Math.max(0,outstanding-1);
  if(m.type==='error'&&!initializing)void fail(m.message);
};worker.onerror=()=>{if(!initializing)void fail('本地语音引擎异常，请重新准备模型。');};}
async function stop(){cancel++;active=false;clearInterval(lease);lease=null;stream?.getTracks().forEach(t=>t.stop());try{source?.disconnect();node?.disconnect();}catch{}if(ctx&&ctx.state!=='closed')try{await ctx.close();}catch{}worker?.terminate();worker=null;stream=null;ctx=null;node=null;source=null;outstanding=0;}
async function fail(message){await stop();void report('audio-error',{message});}
async function prepare(){spawn();worker.postMessage({type:'prepare'});}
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
      const timer=setTimeout(()=>done(Error('语音引擎启动超时，请停止监听后重试。')),25000);
      instance.addEventListener('message',on);
      instance.addEventListener('error',failed);
      instance.postMessage({type:'init'});
    });
  }finally{initializing=false;}
}
async function start(id){if(active)throw Error('正在监听');const version=cancel;
  let acquired;
  try{acquired=await navigator.mediaDevices.getUserMedia({video:false,audio:{mandatory:{chromeMediaSource:'tab',chromeMediaSourceId:id}}});}
  catch{throw Error('无法打开大屏音轨。请确认大屏正在播放，关闭其他正在捕获该标签页的工具后重试。');}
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
  node.port.onmessage=({data:m})=>{if(!active)return;if(m.type==='pcm'){if(outstanding>=8){void fail('语音处理跟不上音源，已暂停监听；不会积压音频。');return;}outstanding++;worker.postMessage({type:'audio',pcm:m.pcm.buffer},[m.pcm.buffer]);}
    if(m.type==='tick'){if(m.rms>0.0005)lastSound=Date.now();if(Date.now()-lastSound>20000){void fail('监听页面持续没有声音，已暂停监听。请检查大屏播放。');return;}
      chrome.runtime.sendMessage({to:'background',type:'tick',stats:{rms:m.rms,sampleRate:m.sampleRate,outstanding,context:ctx.state}}).then(r=>{if(r?.ok)lastAck=Date.now();}).catch(()=>{});
    }};
  track.addEventListener('ended',()=>void fail('大屏音轨已中断，语音已停止。请重新打开大屏后监听。'),{once:true});
  lease=setInterval(()=>{if(Date.now()-lastAck>5000)void fail('无法收到大屏音频采样，语音已停止。请确认播放器有声后再试。');},1000);
  return {ok:true};
}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{if(sender.id!==chrome.runtime.id||m?.to!=='offscreen')return;
  if(m.type==='stop'){void stop().then(()=>reply({ok:true}));return true;}
  if(m.type==='model'){void prepare();reply({ok:true,preparing:true});return;}
  if(m.type==='start'){void start(m.streamId).then(reply,async e=>{await stop();reply({ok:false,message:e.message});});return true;}
});
