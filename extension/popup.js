import {commandHint} from './core.js';
const $=id=>document.getElementById(id);let snapshot=null,forms=false,busy=false;
let rendering=false;
const drafts={};
const aliasKey=id=>`draft.alias.${id}`;
function remember(key,value){
  drafts[key]=value;
  void chrome.storage.local.set({[key]:value}).catch(()=>{$('message').textContent='草稿保存失败，请先使用保存按钮。';});
}
function clearDrafts(keys){
  for(const key of keys)delete drafts[key];
  return chrome.storage.local.remove(keys);
}
const readAliases=()=>Object.fromEntries([...$('products').querySelectorAll('input[data-id]')].filter(input=>input.dataset.id).map(input=>[input.dataset.id,input.value.split(/[,，]/).map(s=>s.trim()).filter(Boolean)]));
const readRules=()=>[...$('rules').children].map(el=>({id:el.dataset.id,time:el.querySelector('.time').value,enabled:el.querySelector('.enabled').checked,days:[...el.querySelectorAll('[data-day]:checked')].map(e=>Number(e.dataset.day))}));
const call=async(type,data={})=>{const r=await chrome.runtime.sendMessage({to:'background',type,...data});if(!r?.ok)throw Error(r?.message||'扩展连接中断，请先停止操作。');return r.data;};
const time=ts=>new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(ts);
const item=(title,value)=>{const div=document.createElement('div'),small=document.createElement('small');small.textContent=title;div.append(small,document.createTextNode(value));return div;};
async function refresh(){if(rendering)return;rendering=true;try{snapshot=await call('state');render();}catch(e){$('message').textContent=e.message;}finally{rendering=false;}}
function render(){const s=snapshot,r=s.runtime;
  const audio=r.audioPhase||(r.listening?(Date.now()-(r.audioStats?.lastSoundAt||0)<2500?'数据大屏 · 检测到声音':r.audioStats?'数据大屏 · 暂时安静':'数据大屏 · 等待声音'):'未监听');
  $('status').replaceChildren(item('千帆连接',r.controlTab!=null?'已选择中控':'未绑定'),item('绑定／本场',s.binding?(r.session?'本场已确认':'已绑定，待本场核验'):'未绑定'),item('开播状态',r.control?.live==='live'?'页面显示在播':r.control?.live==='offline'?'未开播':'待核验'),item('音源',audio),item('最近商品指令',r.lastCommand?.text||'暂无'),item('当前商品',r.current?`${r.current.seq}号 ${r.current.name.slice(0,12)}`:'未选择'));
  $('listen').disabled=Boolean(r.audioPhase||r.listening);
  $('trial').disabled=!r.listening;
  $('trial-status').textContent=r.productTrial?.until>Date.now()?`等待口令：换到${r.productTrial.seq}号（剩余 ${Math.ceil((r.productTrial.until-Date.now())/1000)} 秒）`:'未授权；普通口令只试运行。';
  $('start').disabled=r.enabled;$('start').textContent=r.enabled?'试运行已开启':'③ 开始试运行';
  const rec=r.recognition;
  const recognition=rec?`已处理 ${rec.count} 段语音 · ${rec.outcome==='command'?'检测到候选口令':rec.outcome==='speech'?'最近一段不是完整口令':'最近一段未识别出文字'}`:'监听已启动，等待语音';
  $('voice-result').textContent=r.listening?[recognition,r.lastCommand?.hint].filter(Boolean).join('。'):'';
  $('product-read').textContent=r.productRead?`中控已读到 ${r.productRead.total} 行${r.productRead.incomplete?`，其中 ${r.productRead.incomplete} 行缺字段，只跳过相关商品`:'，所读行字段齐全'}。`:'';
  const active=[r.liveWrites?.products&&'商品控制',r.liveWrites?.lottery&&'定时抽奖'].filter(Boolean);
  $('message').textContent=r.audioPhase||(busy?'正在处理…':r.status);$('mode').textContent=active.length?active.join('、')+'已开启':r.productTrial?.until>Date.now()?'单次商品已授权':'默认试运行';$('model-state').textContent=`模型：${r.model?.state||'未准备'}${r.model?.percent!=null?' '+r.model.percent+'%':''}`;
  const lastDraw=Object.values(s.ledger).sort((a,b)=>b.at-a.at)[0];
  $('last-draw').textContent=lastDraw?`最近一场 ${time(lastDraw.at)}：${lastDraw.message||lastDraw.status}`:'尚未到达已保存的抽奖时间。';
  $('logs').replaceChildren(...s.logs.slice(0,40).map(l=>{const el=document.createElement('div');el.className='log';el.textContent=`${time(l.at)} ${l.text}`;return el;}));$('next').textContent='接下来：'+s.next.slice(0,4).map(x=>time(x.at)).join('、');
  if(!forms){renderProducts();renderRules(drafts['draft.rules']??s.rules);forms=true;}
}
function renderProducts(){const wrap=$('products');wrap.replaceChildren();for(const p of snapshot.runtime.products){const row=document.createElement('div');row.className='product';const seq=document.createElement('b');seq.textContent=p.seq?'#'+p.seq:'缺序号';const name=document.createElement('div');name.className='name';name.textContent=p.name||'名称未识别';name.title=p.name||'';const label=document.createElement('label'),input=document.createElement('input');input.dataset.id=p.id||'';input.value=drafts[aliasKey(p.id)]??(p.aliases||[]).join('，');input.placeholder='如：银链，锁骨链';input.disabled=!p.id;input.oninput=()=>remember(aliasKey(p.id),input.value);label.append(input);row.append(seq,name,label);wrap.append(row);} }
function renderRules(rules){$('rules').replaceChildren();for(const r of rules)addRule(r);}
function addRule(r={id:crypto.randomUUID(),days:[0,1,2,3,4,5,6],time:'19:00',enabled:true}){
 const div=document.createElement('div');div.className='rule';div.dataset.id=r.id;const controls=document.createElement('div');controls.className='row';
 const enabled=document.createElement('input');enabled.type='checkbox';enabled.className='enabled';enabled.checked=r.enabled;const l=document.createElement('label');l.append(enabled,'启用');
 const t=document.createElement('input');t.type='time';t.value=r.time;t.className='time';const del=document.createElement('button');del.textContent='删除';del.onclick=()=>{div.remove();remember('draft.rules',readRules());};controls.append(l,t,del);
 const days=document.createElement('div');days.className='days';['日','一','二','三','四','五','六'].forEach((name,i)=>{const label=document.createElement('label'),c=document.createElement('input');c.type='checkbox';c.dataset.day=String(i);c.checked=r.days.includes(i);label.append(c,'周'+name);days.append(label);});div.append(controls,days);$('rules').append(div);
}
async function action(type,data={}){if(busy)return;busy=true;$('message').textContent='正在处理…';try{const result=await call(type,data);if(type==='test')$('command-result').textContent=result.type==='switch'?`匹配到${result.product.seq}号。直播口令：换到${result.product.seq}号。`:result.type==='none'?commandHint(result):'匹配到控制口令。';if(['bind','verify','refresh','aliases'].includes(type))forms=false;if(type==='export'){const text=JSON.stringify(result,null,2);try{await navigator.clipboard.writeText(text);$('message').textContent='已复制诊断报告。';}catch{$('report').hidden=false;$('report').value=text;$('report').select();}}return result;}catch(e){$('message').textContent=e.message;return null;}finally{busy=false;if(!['test','export'].includes(type))await refresh();}}
$('bind').onclick=()=>void action('bind');$('refresh').onclick=()=>void action('refresh');$('verify').onclick=()=>void action('verify',{consent:$('session-consent').checked});$('start').onclick=()=>void action('start');
$('stop').onclick=async()=>{try{await call('stop');$('message').textContent='已停止。';}catch{$('message').textContent='连接异常，请在扩展管理页停用本扩展。';}busy=false;await refresh();};
$('listen').onclick=()=>void action('listen',{consent:$('audio-consent').checked});$('unlisten').onclick=async()=>{try{await call('unlisten');}catch(e){$('message').textContent=e.message;}await refresh();};$('model').onclick=()=>void action('model');
$('aliases').onclick=async()=>{
  const aliases=readAliases();
  const keys=Object.keys(aliases).map(aliasKey);
  const values=keys.map(key=>drafts[key]);
  if(await action('aliases',{aliases}))await clearDrafts(keys.filter((key,i)=>drafts[key]===values[i]));
};
$('suggest').onclick=async()=>{const result=await action('suggest',{aliases:readAliases()});if(result)for(const p of result){const e=[...$('products').querySelectorAll('input')].find(x=>x.dataset.id===p.id);if(e&&!e.value&&p.aliases.length){e.value=p.aliases.join('，');remember(aliasKey(p.id),e.value);}}};
$('trial').onclick=async()=>{
  const result=await action('product-trial',{number:$('trial-number').value});
  const el=$('trial-feedback');el.textContent=result?'已授权，请在 60 秒内说口令。':$('message').textContent;
};
$('enable-live').onclick=async()=>{
  const result=await action('enable-live',{products:$('live-products').checked,lottery:$('live-lottery').checked});
  $('live-result').textContent=result?'已启用所勾选的本场功能。':$('message').textContent;
};
$('lottery-check').onclick=async()=>{const r=await action('lottery-check');if(r)$('lottery-check-result').textContent=r.lottery?.ready?'已找到唯一最终按钮及配置标签（仍只试运行，不点击）。':r.lottery?.reason||'状态未知；未点击。';};
$('test-text').oninput=()=>remember('draft.text',$('test-text').value);
$('test').onclick=()=>void action('test',{text:$('test-text').value,aliases:readAliases()});
$('test-text').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('test').click();};
$('rules').oninput=()=>remember('draft.rules',readRules());
$('add-rule').onclick=()=>{addRule();remember('draft.rules',readRules());};
$('save-rules').onclick=async()=>{const value=drafts['draft.rules'];if(await action('rules',{rules:readRules()})&&drafts['draft.rules']===value)await clearDrafts(['draft.rules']);};
$('export').onclick=()=>void action('export');
try{Object.assign(drafts,await chrome.storage.local.get(null));}catch{$('message').textContent='无法读取本地草稿，请重新打开插件。';}
$('test-text').value=drafts['draft.text']??'';
void refresh();setInterval(()=>void refresh(),750);
