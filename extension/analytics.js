let data=null,metric='duration';
const $=id=>document.getElementById(id);
const call=async type=>{const r=await chrome.runtime.sendMessage({to:'background',type,data:{}});if(!r?.ok)throw Error(r?.message||'扩展未连接');return r.data;};
const fmtMs=ms=>{const s=Math.round((Number(ms)||0)/1000);return s>=3600?`${Math.floor(s/3600)}时${Math.floor(s%3600/60)}分`:`${Math.floor(s/60)}分${s%60}秒`;};
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function render(){
  if(!data)return;
  const t=data.summary.totals||{};
  const cards=[['商品数',data.summary.products.length],['讲解次数',t.explainStarts||0],['讲解总时长',fmtMs(t.explainDurationMs)],['弹卡次数',t.cardClicks||0],['语音切换',t.switches||0],['抽奖',Object.entries(t.lottery||{}).map(([k,v])=>`${k} ${v}`).join(' / ')||'—']];
  $('cards').innerHTML=cards.map(([label,value])=>`<div class="card"><b>${esc(value)}</b><span>${esc(label)}</span></div>`).join('');
  $('insights').innerHTML=(data.insights||[]).map(line=>`<p class="insight-row">${esc(line)}</p>`).join('')||'<p class="empty">暂无足够数据。</p>';
  const cur=data.current||{products:[]};
  $('session-note').textContent=cur.products?.length?`本场事件 ${cur.count||0} 条`:'未确认场次 / 尚无本场事件';
  $('products-empty').hidden=Boolean(cur.products?.length);
  $('products').innerHTML=(cur.products||[]).map(p=>`<tr><td>${p.level==='hot'?'🔥 ':p.level==='potential'?'✨ ':''}${p.seq}号 ${esc(p.name)}</td><td>${p.explainCount}</td><td>${fmtMs(p.explainDurationMs)}</td><td>${p.cardClicks}</td><td>${p.switches}</td><td>${p.platform?.click??'—'}</td><td>${p.platform?.exposure??'—'}</td><td>${p.platform?.amount??'—'}</td><td class="level-${p.level}" title="${esc(p.levelReason||'')}">${p.level==='hot'?'爆款':p.level==='potential'?'潜在爆款':'数据不足'}</td></tr>`).join('');
  renderChart();
  const nf=data.networkFields||[];
  $('network-count').textContent=nf.length?`${nf.length} 个接口路径`:'尚无网络字段';
  $('network').innerHTML=nf.length?nf.map(x=>`<div class="net-row"><div class="net-url">${esc(x.url)}</div><div class="net-keys">${esc(x.keys.join(' · '))}</div></div>`).join(''):'<p class="empty">还没有捕获到指标接口。确认页面已重新加载并产生数据请求后再刷新。</p>';
  const archives=data.archives||[];
  $('archive-count').textContent=archives.length?`${archives.length} 场`:'暂无';
  $('archives-empty').hidden=Boolean(archives.length);
  $('archives').innerHTML=archives.slice().reverse().map(a=>{
    const at=a.startedAt||a.archivedAt,when=at?new Date(at).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):'时间未记录';
    const t=a.totals||{};
    return `<div class="archive-row"><div class="archive-meta"><b>${esc(when)} · ${esc(a.room||'场次未记录')}</b><small>${esc(a.startLabel||'开始时间未记录')} · 商品${a.products?.length||0} · 讲解${t.explainStarts||0}次/${fmtMs(t.explainDurationMs)} · 弹卡${t.cardClicks||0} · 语音${t.switches||0} · 话术记录${a.transcripts?.length||0}条</small></div><button class="secondary" type="button" data-archive="${esc(a.id)}">下载归档</button></div>`;
  }).join('');
}
function renderChart(){
  const buckets=data[$('bucket').value]||[];
  const chart=$('chart');
  $('chart-empty').hidden=Boolean(buckets.length);
  if(!buckets.length){chart.innerHTML='';return;}
  const values=buckets.map(b=>metric==='duration'?(Number(b.explainDurationMs)||0):(Number(b.cardClicks)||0));
  const max=Math.max(...values,1);
  chart.innerHTML=buckets.map((b,i)=>{
    const v=values[i],h=Math.max(2,Math.round(v/max*118));
    const label=metric==='duration'?fmtMs(v):`${v}次`;
    return `<div class="bar-wrap"><div class="bar-value">${esc(label)}</div><div class="bar" style="height:${h}px"></div><div class="bar-label">${esc(b.bucket)}</div></div>`;
  }).join('');
}
async function load(){try{const r=await call('analytics');if(r?.ok){data=r;render();}}catch(e){}}
$('refresh').addEventListener('click',load);
$('bucket').addEventListener('change',renderChart);
$('export').addEventListener('click',()=>{
  if(!data)return;
  const blob=new Blob(['\ufeff'+data.csv],{type:'text/csv;charset=utf-8'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`qianfan-analytics-${new Date().toISOString().slice(0,10)}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
});
$('archives').addEventListener('click',e=>{
  const b=e.target.closest('[data-archive]');if(!b||!data)return;
  const a=(data.archives||[]).find(x=>x.id===b.dataset.archive);if(!a)return;
  const blob=new Blob([JSON.stringify(a,null,2)],{type:'application/json'});
  const link=document.createElement('a');link.href=URL.createObjectURL(blob);
  link.download=`qianfan-session-${String(a.startLabel||a.room||'archive').replace(/[^\w\u4e00-\u9fa5-]/g,'_')}.json`;
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
});
load();
setInterval(load,20000);
