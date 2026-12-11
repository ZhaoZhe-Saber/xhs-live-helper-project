import {commandHint} from './core.js';

const $=id=>document.getElementById(id);
const TZ='Asia/Shanghai';
const WEEK=['周日','周一','周二','周三','周四','周五','周六'];
const clockFmt=new Intl.DateTimeFormat('zh-CN',{timeZone:TZ,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const fullFmt=new Intl.DateTimeFormat('zh-CN',{timeZone:TZ,month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const logFmt=new Intl.DateTimeFormat('zh-CN',{timeZone:TZ,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const PAGE_META={
  overview:['运行总览','千帆中控与本场运行状态一览。'],
  products:['商品管理','按商品 ID 维护主简称与别名，宽屏表格更适合批量检查。'],
  voice:['语音识别','本地识别片段、候选文本和匹配结果。'],
  lottery:['定时抽奖','上海时间排期与最近一次抽奖结果。'],
  logs:['操作记录','连接、语音、商品、弹卡和抽奖事件。']
};
const LEDGER_LABEL={success:'成功','dry-run':'试运行',skipped:'已跳过','skipped-busy':'忙碌跳过',missed:'已错过','missed-waiting-lock':'过时未发',cancelled:'已取消',failed:'失败',uncertain:'结果不明','uncertain-recovered':'重启恢复'};

let snapshot=null,refreshing=false,busy=false,activeTab='overview',lastError='',bannerTimer=null;
const productDrafts=new Map();
const el=(tag,className='',text='')=>{const node=document.createElement(tag);if(className)node.className=className;if(text!==''&&text!=null)node.textContent=text;return node;};
const setText=(id,text)=>{const node=$(id);if(node)node.textContent=text??'';};
const setHidden=(id,hidden)=>{const node=$(id);if(node)node.hidden=hidden;};

function showBanner(text,error=false){
  if(!text)return;
  if(error&&text===lastError)return;
  lastError=error?text:'';
  $('banner-text').textContent=text;
  $('banner').classList.toggle('error',error);
  $('banner').hidden=false;
  clearTimeout(bannerTimer);
  bannerTimer=setTimeout(()=>{$('banner').hidden=true;},error?9000:4500);
}
function closeBanner(){$('banner').hidden=true;clearTimeout(bannerTimer);lastError='';}

async function call(type,data={}){
  const result=await chrome.runtime.sendMessage({to:'background',type,...data});
  if(!result?.ok)throw Error(result?.message||'插件未连接，请关闭页面后重新打开控制台。');
  return result.data;
}

function setPill(id,text,state){
  const pill=$(id);if(!pill)return;
  pill.className='pill '+(state||'off');
  const label=pill.querySelector('b');
  if(label)label.textContent=text;
}

function currentProducts(){return (snapshot?.runtime?.products||[]).filter(p=>p?.id&&p.seq);}

function renderStatus(){
  const r=snapshot.runtime;
  const connected=Number.isInteger(r.controlTab);
  const live=r.control?.live==='live'||r.screen?.live==='live';
  const session=!!r.session;
  setPill('connect-pill',connected?(live?'千帆 · 直播中':'千帆 · 未开播'):'千帆未连接',connected?(live?'ok':'warn'):'off');
  setPill('session-pill',session?'本场已确认':'本场待确认',session?'ok':'off');
  setPill('run-pill',r.enabled?'自动运行中':'未运行',r.enabled?'live':'off');
  if(session)$('session-consent').checked=true;
  setText('prepare-badge',session?'本场已确认':connected?'待确认本场':'未连接中控');

  let title='准备连接千帆中控',hint='打开千帆直播中控，点击「连接中控」。';
  if(connected&&!session){title='本场待确认';hint='到有声音的数据大屏，勾选「这是我的直播间」后点「确认本场」。';}
  else if(session&&!r.enabled){title='本场已确认';hint='可以开启语音控制或定时抽奖；也可以先开始监听。';}
  else if(r.enabled&&r.listening){title='直播运行中';hint=`主播可直接说商品简称或编号；${r.liveWrites?.products?'商品控制已开启':'语音已监听'}。`;}
  else if(r.enabled){title='自动操作运行中';hint='定时抽奖已接管，抽奖窗口会自动打开、核对并提交。';}
  setText('hero-title',title);setText('hero-hint',hint);

  $('quick-bind').textContent=connected?'重新连接中控':'连接中控';
  $('quick-verify').disabled=!connected||session;
  $('quick-listen').disabled=!connected;
  $('quick-listen').textContent=session?'开始监听':'确认并开始监听';
  const products=!!r.liveWrites?.products,lottery=!!r.liveWrites?.lottery;
  $('quick-products').disabled=!r.listening||!session;
  $('quick-products').textContent=products?'关闭语音控制':'开启语音控制';
  $('quick-lottery').disabled=!session||(!lottery&&!(snapshot.next||[]).length);
  $('quick-lottery').textContent=lottery?'关闭定时抽奖':'开启定时抽奖';
}

function stat(label,value,hint,tone=''){
  const card=el('article','stat '+tone);
  card.append(el('div','stat-label',label),el('div','stat-value',value),el('div','stat-hint',hint));
  return card;
}
function renderOverview(){
  const r=snapshot.runtime;
  const products=!!r.liveWrites?.products,lottery=!!r.liveWrites?.lottery;
  const auto=products&&lottery?'商品 + 抽奖':products?'语音商品':lottery?'定时抽奖':'未开启';
  const stats=$('stats');stats.replaceChildren(
    stat('中控连接',Number.isInteger(r.controlTab)?(r.control?.live==='live'?'直播中':'已连接'):'未连接',Number.isInteger(r.controlTab)?`账号 ${r.control?.account?'已读取':'待确认'}`:'打开千帆中控后连接',Number.isInteger(r.controlTab)?'green':''),
    stat('本场状态',r.session?'已确认':'待确认',r.session?(r.session.startLabel||'开播信息已锁定'):'到数据大屏确认本场',r.session?'green':'amber'),
    stat('语音识别',r.listening?'监听中':'未启动',r.listening?`已处理 ${r.recognition?.count||0} 段语音`:'开启监听后可用',r.listening?'blue':''),
    stat('自动操作',auto,r.enabled?'本场自动操作已启用':'开启后才会真实点击',r.enabled?'blue':'')
  );

  const logs=snapshot.logs||[],activity=$('overview-logs');activity.replaceChildren();
  if(!logs.length){activity.append(el('p','activity-empty','暂无操作记录。'));}
  else for(const item of logs.slice(0,6)){
    const row=el('div','activity-item');
    row.append(el('time','',logFmt.format(new Date(item.at))),el('p','',item.text));
    activity.append(row);
  }

  const next=snapshot.next||[];
  $('next-draw').replaceChildren();
  if(next.length){
    const first=next[0],dayIndex=new Date(first.at+8*3600000).getUTCDay();
    const strong=el('strong','',clockFmt.format(new Date(first.at)));
    const span=el('span','',`${WEEK[dayIndex]||''} · 上海时间`);
    $('next-draw').append(strong,span);
    setText('next-badge','已排期');
  }else{
    $('next-draw').append(el('strong','','—'),el('span','','暂无排期'));
    setText('next-badge','暂无排期');
  }
  const mini=$('overview-rules');mini.replaceChildren();
  const enabled=(snapshot.rules||[]).filter(rule=>rule.enabled);
  if(!enabled.length)mini.append(el('p','rules-empty','还没有启用的抽奖时间。'));
  else for(const rule of enabled.slice(0,3)){
    const row=el('div','mini-rule');
    row.append(el('span','',`${rule.days.map(day=>WEEK[day]).join('、')} ${rule.time}`),el('b','','启用'));
    mini.append(row);
  }
}

function matchesProduct(product,term,onlyUnset){
  const main=productDrafts.get(`${product.id}:main`)??product.mainAlias??'';
  const aliases=productDrafts.get(`${product.id}:aliases`)??(product.aliases||[]).join('，');
  if(onlyUnset&&main.trim()&&aliases.trim())return false;
  if(!term)return true;
  return [String(product.seq),product.name,main,aliases].some(value=>String(value||'').toLowerCase().includes(term));
}
function renderProducts(){
  const all=currentProducts();
  const term=$('product-search').value.trim().toLowerCase();
  const onlyUnset=$('filter-unset').checked;
  const rows=all.filter(product=>matchesProduct(product,term,onlyUnset));
  setText('product-count',`${all.length} 件商品${rows.length!==all.length?` · 显示 ${rows.length}`:''}`);
  const read=snapshot.runtime.productRead;
  setText('product-read',read?`读取 ${read.total} 行${read.incomplete?`，${read.incomplete} 行无可用编号或字段`:''}。编辑后点行内保存。`:'连接中控后读取商品。');

  const tbody=$('product-rows');
  if(tbody.contains(document.activeElement))return;
  tbody.replaceChildren();
  setHidden('products-empty',rows.length>0);
  if(!rows.length){
    $('products-empty').querySelector('h3').textContent=all.length?'没有符合条件的商品':'还没有读到商品';
    return;
  }
  for(const product of rows){
    const tr=el('tr');tr.dataset.id=product.id;
    const seq=el('td','');seq.append(el('span','seq-badge',`#${product.seq}`));
    const productCell=el('td','');
    const wrap=el('div','product-cell');
    const thumb=el('div','product-thumb',([...product.name][0]||'·').toUpperCase());
    const meta=el('div','product-meta');
    meta.append(el('div','product-name',product.name),el('div','product-id',product.id));
    wrap.append(thumb,meta);productCell.append(wrap);
    const mainTd=el('td','');
    const mainInput=el('input','table-input js-main');mainInput.type='text';mainInput.placeholder='如：菱花烬语';
    mainInput.value=productDrafts.get(`${product.id}:main`)??product.mainAlias??'';
    if(!mainInput.value)mainInput.classList.add('missing');
    mainInput.setAttribute('aria-label',`${product.seq}号主简称`);
    mainInput.addEventListener('input',()=>productDrafts.set(`${product.id}:main`,mainInput.value));
    mainTd.append(mainInput);
    const aliasTd=el('td','');
    const aliasInput=el('input','table-input js-aliases');aliasInput.type='text';aliasInput.placeholder='多个别名用逗号分隔';
    aliasInput.value=productDrafts.get(`${product.id}:aliases`)??(product.aliases||[]).join('，');
    if(!aliasInput.value)aliasInput.classList.add('missing');
    aliasInput.setAttribute('aria-label',`${product.seq}号其他别名`);
    aliasInput.addEventListener('input',()=>productDrafts.set(`${product.id}:aliases`,aliasInput.value));
    aliasTd.append(aliasInput);
    const actions=el('td','');
    const actionWrap=el('div','row-actions');
    const save=el('button','mini-btn primary-mini','保存');save.type='button';
    save.addEventListener('click',()=>void saveProduct(product,tr));
    const copy=el('button','mini-btn','复制');copy.type='button';
    copy.addEventListener('click',()=>void copyProduct(product,tr));
    const test=el('button','mini-btn','测试');test.type='button';
    test.addEventListener('click',()=>{switchTab('products');$('test-text').value=mainInput.value||product.name;$('test-text').focus();});
    actionWrap.append(save,copy,test);actions.append(actionWrap);
    tr.append(seq,productCell,mainTd,aliasTd,actions);tbody.append(tr);
  }
}

function parseAliases(value){return [...new Set(String(value||'').split(/[,，、\s]+/).map(item=>item.trim()).filter(Boolean))].slice(0,10);}
async function saveProduct(product,tr){
  const main=tr.querySelector('.js-main')?.value.trim()??'';
  const aliases=parseAliases(tr.querySelector('.js-aliases')?.value);
  busy=true;
  try{
    await call('aliases',{mainAliases:{[product.id]:main},aliases:{[product.id]:aliases}});
    productDrafts.delete(`${product.id}:main`);productDrafts.delete(`${product.id}:aliases`);
    showBanner(`${product.seq}号简称已保存。`);
    await refresh();
  }catch(error){showBanner(error.message,true);}
  finally{busy=false;}
}
async function copyProduct(product,tr){
  const main=tr.querySelector('.js-main')?.value.trim()||product.mainAlias||product.name;
  const text=`${product.seq}号 ${product.name} · ${main}`;
  try{await navigator.clipboard.writeText(text);showBanner('商品信息已复制。');}
  catch{showBanner('复制失败，请手动选择文本。',true);}
}

function renderVoice(){
  const r=snapshot.runtime;
  setText('voice-badge',r.listening?`监听中 · ${r.recognition?.count||0} 段`:'未监听');
  const diagnostics=r.voiceDiagnostics||[],stream=$('voice-stream');
  stream.replaceChildren();
  setHidden('voice-empty',diagnostics.length>0);
  if(diagnostics.length){
    for(const item of diagnostics.slice(-20)){
      const user=el('div','bubble user');
      const userMeta=el('div','bubble-meta');
      userMeta.append(el('span','',logFmt.format(new Date(item.at))),el('span','',item.partial?'候选片段':'完整句'));
      user.append(userMeta,el('div','bubble-text',item.raw||''));
      stream.append(user);

      const assistant=el('div','bubble assistant');
      const resultMeta=el('div','bubble-meta');resultMeta.append(el('span','','匹配结果'));
      const body=el('div','bubble-text');
      if(item.type==='switch'){
        const mode=item.mode==='exact'?'精确':item.mode==='pinyin'?'同音':'模糊';
        body.append(el('span','badge-inline',`${item.product}号 · ${mode}`));
        body.append(document.createTextNode(' 已提取商品'));
      }else if(['pause','resume','stop'].includes(item.type)){
        body.append(el('span','badge-inline',item.type==='pause'?'暂停弹卡':item.type==='resume'?'恢复弹卡':'停止操作'));
        body.append(document.createTextNode(' 已执行控制口令'));
      }else{
        body.append(el('span',`badge-inline ${item.reason==='statement'?'warn':'bad'}`,item.type==='none'?'未触发':item.type));
        body.append(document.createTextNode(' '+commandHint({reason:item.reason||'no-match',text:item.raw})));
      }
      if(item.reason)body.append(el('div','bubble-result',`原因：${item.reason}`));
      assistant.append(resultMeta,body);stream.append(assistant);
    }
    stream.scrollTop=stream.scrollHeight;
  }
  const status=$('voice-status');status.replaceChildren();
  const rows=[['监听',r.listening?'进行中':'未启动'],['音源',r.audioPhase||'—'],['已处理',`${r.recognition?.count||0} 段`],['当前商品',r.current?`${r.current.seq}号 · ${r.current.name.slice(0,10)}`:'—'],['最近口令',r.lastCommand?.text||'—']];
  for(const [key,value] of rows){status.append(el('dt','',key),el('dd','',value));}
  const last=r.lastCommand;
  $('last-match').textContent=last?`${last.hint||''}${last.text?`\n听到：「${last.text}」`:''}`:'暂无匹配记录';
}
function renderLottery(){
  const r=snapshot.runtime,next=snapshot.next||[],rules=snapshot.rules||[],ledger=Object.values(snapshot.ledger||{});
  const enabled=rules.filter(rule=>rule.enabled);
  setText('lottery-badge',r.liveWrites?.lottery?'已开启':'未开启');
  setText('lottery-mode',r.liveWrites?.lottery?'自动抽奖运行中':'未开启自动抽奖');
  setText('lottery-count',`${enabled.length} 条启用排期`);
  setText('rules-count',`${rules.length} 条`);
  if(next.length){
    setText('lottery-next-time',clockFmt.format(new Date(next[0].at)));
    setText('lottery-next-hint',`${fullFmt.format(new Date(next[0].at))} · 上海时间`);
  }else{
    setText('lottery-next-time','暂无排期');
    setText('lottery-next-hint','在旧版面板保存星期和时间后，这里会自动排期。');
  }
  const list=$('rules-list');list.replaceChildren();
  if(!rules.length)list.append(el('p','rules-empty','还没有抽奖排期。'));
  else for(const rule of rules){
    const row=el('div','rule-row'+(rule.enabled?'':' off'));
    const days=rule.days.map(day=>WEEK[day]).join('、');
    row.append(el('div','rule-day',days),el('div','rule-time',rule.time),el('div','rule-state',rule.enabled?'启用':'暂停'));
    list.append(row);
  }
  const ledgerList=$('ledger-list');ledgerList.replaceChildren();
  const recent=ledger.sort((a,b)=>b.at-a.at).slice(0,6);
  if(!recent.length)ledgerList.append(el('p','ledger-empty','还没有抽奖记录。'));
  else for(const entry of recent){
    const row=el('div','ledger-row');
    const left=el('div','');
    left.append(el('div','',entry.message||entry.status),el('time','',fullFmt.format(new Date(entry.at))));
    row.append(left,el('span',`ledger-status ${entry.status||''}`,LEDGER_LABEL[entry.status]||entry.status||''));
    ledgerList.append(row);
  }
}
function renderLogs(){
  const logs=snapshot.logs||[],list=$('log-list');list.replaceChildren();
  setHidden('logs-empty',logs.length>0);
  for(const item of logs){
    const row=el('div','log-row');
    row.append(el('time','',logFmt.format(new Date(item.at))),el('span',`log-level ${item.level||''}`,item.level==='warn'?'提醒':item.level==='error'?'错误':'信息'),el('div','log-text',item.text));
    list.append(row);
  }
}
function render(){if(!snapshot)return;renderStatus();renderOverview();renderProducts();renderVoice();renderLottery();renderLogs();}

async function refresh(){
  if(refreshing)return;refreshing=true;
  try{snapshot=await call('state');render();lastError='';}
  catch(error){showBanner(error.message,true);}
  finally{refreshing=false;}
}

const PAGE_HASH={overview:'#overview',products:'#products',voice:'#voice',lottery:'#lottery',logs:'#logs'};
function switchTab(tab){
  if(!PAGE_META[tab])return;
  activeTab=tab;
  for(const button of document.querySelectorAll('.nav-item'))button.classList.toggle('active',button.dataset.tab===tab);
  for(const panel of document.querySelectorAll('.tab-panel'))panel.classList.toggle('active',panel.id===`tab-${tab}`);
  setText('page-title',PAGE_META[tab][0]);setText('page-subtitle',PAGE_META[tab][1]);
  if(location.hash!==PAGE_HASH[tab])history.replaceState(null,'',PAGE_HASH[tab]);
  window.scrollTo({top:0,behavior:'smooth'});
}
for(const button of document.querySelectorAll('.nav-item'))button.addEventListener('click',()=>switchTab(button.dataset.tab));
for(const button of document.querySelectorAll('[data-jump]'))button.addEventListener('click',()=>switchTab(button.dataset.jump));

async function act(type,data,success){
  if(busy)return;busy=true;
  try{await call(type,data);showBanner(success||'操作已完成。');await refresh();}
  catch(error){showBanner(error.message,true);}
  finally{busy=false;}
}
$('quick-bind').addEventListener('click',()=>void act('bind',{},'中控已连接。'));
$('quick-verify').addEventListener('click',()=>void act('verify',{consent:$('session-consent').checked},'本场已确认。'));
$('quick-listen').addEventListener('click',()=>void act('watch-live',{sessionConsent:$('session-consent').checked,consent:$('audio-consent').checked},'监听已启动。'));
$('quick-products').addEventListener('click',()=>void act(snapshot?.runtime.liveWrites?.products?'disable-live':'enable-live',snapshot?.runtime.liveWrites?.products?{feature:'products'}:{products:true},snapshot?.runtime.liveWrites?.products?'语音控制已关闭。':'语音控制已开启。'));
$('quick-lottery').addEventListener('click',()=>void act(snapshot?.runtime.liveWrites?.lottery?'disable-live':'enable-live',snapshot?.runtime.liveWrites?.lottery?{feature:'lottery'}:{lottery:true},snapshot?.runtime.liveWrites?.lottery?'定时抽奖已关闭。':'定时抽奖已开启。'));
$('quick-refresh').addEventListener('click',()=>void refresh());
$('products-refresh').addEventListener('click',()=>void act('refresh',{},'商品已刷新。'));
$('product-search').addEventListener('input',renderProducts);
$('filter-unset').addEventListener('change',renderProducts);
$('stop').addEventListener('click',async()=>{
  if(!confirm('确定停止全部自动操作和监听吗？'))return;
  busy=true;
  try{await call('stop');showBanner('已停止全部操作。');await refresh();}
  catch(error){showBanner(error.message,true);}
  finally{busy=false;}
});
$('test-match').addEventListener('click',async()=>{
  const text=$('test-text').value.trim();
  if(!text)return;
  try{
    const result=await call('test',{text});
    const target=$('match-result');target.className='match-result';
    if(result.type==='switch'){target.classList.add('ok');target.textContent=`匹配到 ${result.product.seq}号 · ${result.product.name}（${result.mode==='exact'?'精确':result.mode==='pinyin'?'同音':'模糊'}）`;}
    else{target.classList.add('bad');target.textContent=commandHint(result);}
  }catch(error){showBanner(error.message,true);}
});
$('copy-diagnostics').addEventListener('click',async()=>{
  try{
    const data=await call('export');
    const text=JSON.stringify(data,null,2);
    try{await navigator.clipboard.writeText(text);showBanner('诊断信息已复制。');}
    catch{$('report').hidden=false;$('report').value=text;$('report').select();}
  }catch(error){showBanner(error.message,true);}
});
$('banner-close').addEventListener('click',closeBanner);

$('version').textContent=`V${chrome.runtime.getManifest().version}`;
$('version-foot').textContent=chrome.runtime.getManifest().version;
const initial=(location.hash||'#overview').slice(1);switchTab(PAGE_META[initial]?initial:'overview');
void refresh();setInterval(()=>void refresh(),2000);
