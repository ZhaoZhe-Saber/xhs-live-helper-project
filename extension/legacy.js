import {commandHint,normalize} from './core.js';

const $=id=>document.getElementById(id);
const drafts={};
const aliasKey=id=>`draft.alias.${id}`;
const formatter=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
let snapshot, busy=false, refreshing=false, renderedProducts, renderedRules, renderedLogs, notice='';
let productFields=new Map();
$('version').textContent=`V${chrome.runtime.getManifest().version}`;
$('open-dashboard').onclick=()=>{void chrome.tabs.create({url:chrome.runtime.getURL('dashboard.html')});};

async function call(type,data={}){
  const result=await chrome.runtime.sendMessage({to:'background',type,...data});
  if(!result?.ok)throw Error(result?.message||'插件未连接，请关闭面板后重新打开。');
  return result.data;
}
function remember(key,value){
  drafts[key]=value;
  void chrome.storage.local.set({[key]:value}).catch(()=>show('草稿无法保存，请先点保存按钮。',true));
}
async function clearDrafts(keys){
  await chrome.storage.local.remove(keys);
  for(const key of keys)delete drafts[key];
}
function show(text,error=false,target=$('message')){
  target.textContent=text||'';
  target.dataset.error=String(error);
}
async function refresh(){
  if(refreshing)return;
  refreshing=true;
  try{snapshot=await call('state');render();}
  catch(e){show(e.message,true);}
  finally{refreshing=false;}
}
function item(title,value){
  const div=document.createElement('div'),caption=document.createElement('small');
  caption.textContent=title;
  div.append(caption,document.createTextNode(value));
  return div;
}
function setFeature(button,active,ready){
  button.disabled=busy||(!active&&!ready);
  button.textContent=active?'关闭':'开启';
  button.classList.toggle('quiet',active);
}
function render(){
  const {runtime:r,page,next,logs,ledger,rules}=snapshot;
  const products=!!r.liveWrites?.products, lottery=!!r.liveWrites?.lottery;
  const audio=r.audioPhase||(r.listening?(Date.now()-(r.audioStats?.lastSoundAt||0)<2500?'大屏有声':'正在监听'):'未监听');
  const connected=Number.isInteger(r.controlTab);
  const offline=r.control?.live==='offline';
  const session=!!r.session;
  let title='连接千帆中控',hint='打开千帆直播中控，在该标签页点插件图标。';
  if(connected){
    title='等待开播';hint='开播后打开有声音的数据大屏，再点插件图标。';
    if(!offline){title=session?'本场已确认':'确认当前直播';hint='在有声音的数据大屏打开插件。';}
    if(page==='screen'&&!offline){title=session?'本场已确认':'确认当前直播';hint='确认直播间后，可开启监听或独立使用定时抽奖。';}
    if(r.listening){title=products?'正在控制商品':'正在监听直播';hint=products?'主播说「换到1号」，口令前后稍停顿。':'点下方「语音控制」的开启，才能操作商品。';}
    if(r.audioPhase){title='正在启动监听';hint=r.audioPhase;}
  }
  $('step').textContent=title;$('step-hint').textContent=hint;
  $('connect-actions').hidden=page!=='control';
  $('bind').disabled=busy||page!=='control'||session;
  $('bind').textContent=connected?'重新连接中控':'连接千帆中控';
  $('session-actions').hidden=!connected||page!=='screen'||r.listening||!!r.audioPhase;
  $('session-consent').closest('label').hidden=session;
  $('listen').textContent=session?'开始监听':'确认并开始监听';
  $('verify').hidden=session;
  $('listen').disabled=busy;$('verify').disabled=busy;
  $('mode').textContent=products||lottery?'本场运行中':session?'本场已确认':offline?'未开播':'未开启';
  $('mode').dataset.active=String(products||lottery);
  const values=[['音源',audio],['当前商品',r.current?`${r.current.seq}号 · ${r.current.name.slice(0,10)}`:'—'],['最近口令',r.lastCommand?.text||'—'],['直播状态',session?'本场已确认':offline?'未开播／已结束':connected?'待确认':'中控未连接']];
  $('status').replaceChildren(...values.map(([label,value])=>item(label,value)));
  const recognition=r.recognition;
  $('voice-result').textContent=r.listening?[recognition?`已处理 ${recognition.count} 段语音${recognition.text?` · 听到「${recognition.text}」`:''}`:'等待主播说话',r.lastCommand?.hint].filter(Boolean).join(' · '):'';
  if(!notice)show(busy?'正在处理…':r.status);
  setFeature($('enable-products'),products,session&&r.listening);
  setFeature($('enable-lottery'),lottery,session&&next.length>0);
  $('enable-products').setAttribute('aria-label',products?'关闭语音控制':'开启语音控制');
  $('enable-lottery').setAttribute('aria-label',lottery?'关闭定时抽奖':'开启定时抽奖');
  $('pause-card').hidden=!products;
  $('pause-card').textContent=r.cardPaused?'恢复重复弹卡':'暂停重复弹卡';
  $('product-mode').textContent=products?(r.cardPaused?'弹卡已暂停':'正在接收口令'):r.listening?'已监听 · 等待开启':'先在大屏开始监听';
  $('draw-mode').textContent=lottery?`已开启 · ${next.length?formatter.format(next[0].at):'暂无排期'}`:!session?'先确认本场':!next.length?'请保存有效的抽奖时间':'将自动打开已配置的抽奖窗口';
  $('product-read').textContent=r.productRead?`读取 ${r.productRead.total} 行${r.productRead.incomplete?`，${r.productRead.incomplete} 行无可用编号或字段` :''}。草稿切页后保留。`:'连接中控后可编辑。';
  $('model-state').textContent=`语音模型 · ${r.model?.state||'待检查'}${r.model?.percent!=null?' '+r.model.percent+'%':''}`;
  $('model').disabled=busy||r.listening||['准备中','下载中','校验并解压'].includes(r.model?.state);
  $('unlisten').disabled=!r.listening&&!r.audioPhase;
  const last=Object.values(ledger).reduce((latest,entry)=>!latest||entry.at>latest.at?entry:latest,null);
  $('last-draw').textContent=last?`最近一次 ${formatter.format(last.at)} · ${last.message||last.status}`:'';
  $('next').textContent=next.length?`下次排期 ${formatter.format(next[0].at)}（上海时间）`:'暂无启用的排期';
  const productsKey=JSON.stringify(r.products.map(({id,seq,name,aliases})=>[id,seq,name,aliases]));
  if(productsKey!==renderedProducts){
    if(!$('products').contains(document.activeElement)){
      renderProducts(r.products);renderedProducts=productsKey;
    }
  }
  const rulesKey=JSON.stringify(drafts['draft.rules']??rules);
  if(rulesKey!==renderedRules&&!$('rules').contains(document.activeElement)){
    renderRules(drafts['draft.rules']??rules);renderedRules=rulesKey;
  }
  const logKey=JSON.stringify(logs.slice(0,30));
  if(logKey!==renderedLogs){
    $('logs').replaceChildren(...logs.slice(0,30).map(log=>{
      const div=document.createElement('div'),time=document.createElement('time');
      div.className='log';time.textContent=formatter.format(log.at);div.append(time,document.createTextNode(log.text));return div;
    }));
    renderedLogs=logKey;
  }
}
function filterProducts(){
  const term=normalize($('product-search').value).replace(/^#|号$/g,'');
  for(const {row,input,product} of productFields.values()){
    row.hidden=Boolean(term&&String(product.seq)!==term&&!normalize(`${product.name} ${input.value}`).includes(term));
  }
}
function renderProducts(products){
  const wrap=$('products'),scroll=wrap.scrollTop;
  wrap.replaceChildren();productFields=new Map();
  for(const product of products){
    if(!product.id||!product.seq||productFields.has(product.id))continue;
    const row=document.createElement('div'),seq=document.createElement('b'),name=document.createElement('div');
    const label=document.createElement('label'),input=document.createElement('input'),aliases=document.createElement('input');
    row.className='product';seq.textContent=`#${product.seq}`;
    name.className='name';name.textContent=product.name;name.title=product.name;
    input.dataset.id=product.id;input.className='main-alias';input.value=drafts[`draft.main.${product.id}`]??product.mainAlias??product.aliases[0]??'';
    input.placeholder='主简称，如：小雏菊';input.setAttribute('aria-label',`${product.seq}号主简称`);
    input.oninput=()=>remember(`draft.main.${product.id}`,input.value);
    aliases.dataset.id=product.id;aliases.className='other-alias';aliases.value=drafts[aliasKey(product.id)]??product.aliases.filter(x=>x!==input.value).join('，');aliases.placeholder='其他别名，如：秋日小雏菊，雏菊';aliases.setAttribute('aria-label',`${product.seq}号其他别名`);aliases.oninput=()=>remember(aliasKey(product.id),aliases.value);
    label.append(input,aliases);row.append(seq,name,label);wrap.append(row);
    productFields.set(product.id,{row,input,aliases,product});
  }
  filterProducts();wrap.scrollTop=scroll;
}
const readAliases=()=>Object.fromEntries([...productFields].map(([id,{aliases}])=>[id,aliases.value.split(/[,，]/).map(s=>s.trim()).filter(Boolean)]));
const readMainAliases=()=>Object.fromEntries([...productFields].map(([id,{input}])=>[id,input.value.trim()]).filter(([,v])=>v));
const readRules=()=>[...$('rules').children].map(el=>({id:el.dataset.id,time:el.querySelector('.time').value,enabled:el.querySelector('.enabled').checked,days:[...el.querySelectorAll('[data-day]:checked')].map(e=>Number(e.dataset.day))}));
function draftRules(){const rules=readRules();renderedRules=JSON.stringify(rules);remember('draft.rules',rules);}
function renderRules(rules){$('rules').replaceChildren();for(const rule of rules)addRule(rule);}
function addRule(rule={id:crypto.randomUUID(),days:[0,1,2,3,4,5,6],time:'19:00',enabled:true}){
  const div=document.createElement('div'),controls=document.createElement('div');
  div.className='rule';div.dataset.id=rule.id;controls.className='row';
  const enabled=document.createElement('input'),label=document.createElement('label');
  enabled.type='checkbox';enabled.className='enabled';enabled.checked=rule.enabled;label.append(enabled,'启用');
  const time=document.createElement('input'),remove=document.createElement('button');
  time.type='time';time.value=rule.time;time.className='time';time.setAttribute('aria-label','抽奖时间');
  remove.textContent='删除';remove.className='quiet';remove.onclick=()=>{div.remove();draftRules();};
  controls.append(label,time,remove);
  const days=document.createElement('div');days.className='days';
  for(const [day,name] of ['日','一','二','三','四','五','六'].entries()){
    const label=document.createElement('label'),input=document.createElement('input');
    input.type='checkbox';input.dataset.day=String(day);input.checked=rule.days.includes(day);label.append(input,'周'+name);days.append(label);
  }
  div.append(controls,days);$('rules').append(div);
}
async function action(type,data={},target=$('message'),success){
  if(busy)return;
  busy=true;notice='';show('正在处理…',false,target);
  try{
    const result=await call(type,data);
    notice='';
    if(success)show(typeof success==='function'?success(result):success,false,target);
    return result||true;
  }catch(e){
    notice=target===$('message')?e.message:'';
    show(e.message,true,target);
    if(type==='watch-live'&&e.message.includes('准备语音模型'))$('voice-setup').open=true;
    return null;
  }
  finally{busy=false;await refresh();}
}
$('bind').onclick=()=>void action('bind');
$('refresh').onclick=()=>void action('refresh',{},$('product-read'),'商品列表已刷新。');
$('verify').onclick=()=>void action('verify',{consent:$('session-consent').checked});
$('listen').onclick=()=>void action('watch-live',{sessionConsent:$('session-consent').checked,consent:$('audio-consent').checked});
$('model').onclick=()=>void action('model');
$('pause-card').onclick=()=>void action('card-pause',{paused:!snapshot?.runtime.cardPaused},$('live-result'),'已更新弹卡状态。');
for(const [id,type] of [['stop','stop'],['unlisten','unlisten']])$(id).onclick=async()=>{
  try{await call(type);notice='';}catch{notice='停止请求失败，请在扩展管理页停用插件。';show(notice,true);}
  await refresh();
};
for(const [id,feature] of [['enable-products','products'],['enable-lottery','lottery']])$(id).onclick=()=>{
  const active=snapshot?.runtime.liveWrites?.[feature];
  const data=active?{feature}:{[feature]:true};
  void action(active?'disable-live':'enable-live',data,$('live-result'),active?'已关闭。':'本场已开启。');
};
$('aliases').onclick=async()=>{
  const aliases=readAliases(),mainAliases=readMainAliases(),keys=[...Object.keys(aliases).map(aliasKey),...Object.keys(mainAliases).map(id=>`draft.main.${id}`)],values=keys.map(key=>drafts[key]);
  if(await action('aliases',{aliases,mainAliases},$('command-result'),'简称已保存。'))await clearDrafts(keys.filter((key,i)=>drafts[key]===values[i]));
};
$('suggest').onclick=async()=>{
  const result=await action('suggest',{aliases:readAliases(),mainAliases:readMainAliases()},$('command-result'),'建议已填入，确认后点保存。');
  for(const p of Array.isArray(result)?result:[]){
    const input=productFields.get(p.id)?.input;
    if(input&&!input.value&&p.aliases.length){input.value=p.aliases[0];remember(`draft.main.${p.id}`,input.value);}
  }
};
$('product-search').oninput=filterProducts;
$('lottery-check').onclick=()=>void action('lottery-check',{},$('lottery-check-result'),r=>r.lottery?.ready?'窗口已就绪。':'未就绪。'+(r.lottery?.reason||''));
$('test-text').oninput=()=>remember('draft.text',$('test-text').value);
$('test').onclick=()=>void action('test',{text:$('test-text').value,aliases:readAliases(),mainAliases:readMainAliases()},$('command-result'),r=>r.type==='switch'?`匹配到${r.product.seq}号。主播可说「换到${r.product.seq}号」。`:r.type==='none'?commandHint(r):'匹配到控制口令。');
$('test-text').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('test').click();};
$('rules').oninput=draftRules;
$('rules').onchange=draftRules;
$('add-rule').onclick=()=>{addRule();draftRules();};
$('toggle-rules').onclick=()=>{
  const controls=[...$('rules').querySelectorAll('.enabled')];
  const enable=controls.some(input=>!input.checked);
  for(const input of controls)input.checked=enable;
  if(controls.length)draftRules();
};
$('save-rules').onclick=async()=>{
  const value=drafts['draft.rules'];
  if(await action('rules',{rules:readRules()},$('lottery-check-result'),'时间已保存。')&&drafts['draft.rules']===value)await clearDrafts(['draft.rules']);
};
$('export').onclick=async()=>{
  const data=await action('export');
  if(!data)return;
  const text=JSON.stringify(data,null,2);
  try{await navigator.clipboard.writeText(text);notice='诊断已复制。';show(notice);}
  catch{$('report').hidden=false;$('report').value=text;$('report').select();}
};
try{
  const saved=await chrome.storage.local.get(null);
  for(const [key,value] of Object.entries(saved))if(key.startsWith('draft.'))drafts[key]=value;
}catch{show('无法读取草稿，请重新打开插件。',true);}
$('test-text').value=drafts['draft.text']??'';
void refresh();setInterval(()=>void refresh(),750);
