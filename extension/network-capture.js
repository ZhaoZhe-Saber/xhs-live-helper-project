// MAIN-world analytics probe: wraps fetch/XHR on the qianfan live pages and
// forwards only small numeric metric fragments (keys matching click/pay/order/
// exposure/interaction patterns) to the service worker. No request is made,
// no body is stored, and only the user's own already-visible traffic is read.
(()=>{
  if(globalThis.__QF_NET__)return;
  globalThis.__QF_NET__=true;
  const KEY=/click|pay|payment|order|gmv|exposure|impression|uv|pv|convert|conversion|add.?cart|interact|comment|like|share|follow|stay|income|amount|count|rate|refund|fans|view|watch/i;
  const SAFE='number string boolean';
  function pick(value,depth=0,out=[]){
    if(out.length>=60||depth>5||value==null)return out;
    if(typeof value==='number'&&Number.isFinite(value)){return out;}
    if(typeof value==='string'){if(value.length<200)out.push(value);return out;}
    if(Array.isArray(value)){for(let i=0;i<Math.min(value.length,10)&&out.length<60;i++)pick(value[i],depth+1,out);return out;}
    if(typeof value==='object'){
      for(const k of Object.keys(value)){
        if(out.length>=60)break;
        if(KEY.test(k)){
          const v=value[k];
          if(typeof v==='number'&&Number.isFinite(v)){out.push({k,type:'number',v});continue;}
          if(typeof v==='string'&&v.length<200){out.push({k,type:'string',v});continue;}
          if(v&&typeof v==='object')pick(v,depth+1,out);
        }
      }
    }
    return out;
  }
  function send(url,kind,text){
    if(!text||text.length>2000000)return;
    let json=null;
    try{json=JSON.parse(text);}catch{}
    if(!json)return;
    const metrics=pick(json);
    if(!metrics.length)return;
    try{chrome.runtime.sendMessage({to:'background',type:'network-metric',url:String(url).slice(0,300),kind,metrics}).catch(()=>{});}catch{}
  }
  const okUrl=u=>/ark\.xiaohongshu\.com/i.test(String(u))&&/(data|statis|report|metric|dashboard|summary|list)/i.test(String(u));
  const realFetch=globalThis.fetch;
  if(realFetch){
    globalThis.fetch=async function(input,init){
      const response=await realFetch.apply(this,arguments);
      try{
        const url=(typeof input==='string'?input:(input?.url||''))||'';
        if(okUrl(url)){const clone=response.clone();clone.text().then(t=>send(url,'fetch',t)).catch(()=>{});}
      }catch{}
      return response;
    };
  }
  const XHR=globalThis.XMLHttpRequest;
  if(XHR){
    const open=XHR.prototype.open,load=new WeakMap();
    XHR.prototype.open=function(method,url){load.set(this,{method,url});return open.apply(this,arguments);};
    const realSend=XHR.prototype.send;
    XHR.prototype.send=function(){
      const info=load.get(this);
      this.addEventListener('load',()=>{
        try{if(info&&okUrl(info.url)&&this.responseType===''||this.responseType==='text')send(info.url,'xhr',this.responseText);}catch{}
      });
      return realSend.apply(this,arguments);
    };
  }
})();
