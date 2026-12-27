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
  const hour=data.hour||{};
  const hhms=t=>t?new Date(t).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}):'—';
  $('hour-note').textContent=hour.from?`${hhms(hour.from)}–${hhms(hour.to)} · ${hour.count||0} 条事件`:'';
  $('hour-insights').innerHTML=(hour.insights||[]).map(line=>`<p class="insight-row">${esc(line)}</p>`).join('')||'<p class="empty">最近1小时暂无事件。</p>';
  const cur=data.current||{products:[]};
  $('session-note').textContent=cur.products?.length?`本场事件 ${cur.count||0} 条`:'未确认场次 / 尚无本场事件';
  $('products-empty').hidden=Boolean(cur.products?.length);
  const pct=v=>v==null||!Number.isFinite(Number(v))?'—':`${Number(v).toFixed(1)}%`;
  $('products').innerHTML=(cur.products||[]).map(p=>`<tr><td>${p.level==='hot'?'🔥 ':p.level==='potential'?'✨ ':''}${p.seq}号 ${esc(p.name)}</td><td>${p.explainCount}</td><td>${fmtMs(p.explainDurationMs)}</td><td>${p.cardClicks}</td><td>${p.switches}</td><td>${p.platform?.click??'—'}</td><td>${p.platform?.exposure??'—'}</td><td>${p.platform?.amount??'—'}</td><td>${pct(p.hotClickRate)}</td><td>${pct(p.hotPayRate)}</td><td class="level-${p.level}" title="${esc(p.levelReason||'')}">${esc(p.levelText||'数据不足')}</td></tr>`).join('');
  renderChart();
  const nf=data.networkFields||[];
  $('network-count').textContent=nf.length?`${nf.length} 个接口路径`:'尚无网络字段';
  $('network').innerHTML=nf.length?nf.map(x=>`<div class="net-row"><div class="net-url">${esc(x.url)}</div><div class="net-keys">${esc(x.keys.join(' · '))}</div></div>`).join(''):'<p class="empty">还没有捕获到指标接口。确认页面已重新加载并产生数据请求后再刷新。</p>';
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
async function load(sync=false){try{if(sync)await call('data-probe').catch(()=>{});const r=await call('analytics');if(r?.ok){data=r;render();}}catch(e){}}
$('refresh').addEventListener('click',()=>load(true));
$('bucket').addEventListener('change',renderChart);
function analysisText(){
  if(!data)return '';
  const t=data.summary.totals||{},cards=[['商品数',data.summary.products.length],['讲解次数',t.explainStarts||0],['讲解总时长',fmtMs(t.explainDurationMs)],['弹卡次数',t.cardClicks||0],['语音切换',t.switches||0],['抽奖',Object.entries(t.lottery||{}).map(([k,v])=>`${k} ${v}`).join(' / ')||'—']];
  const lines=['千帆助手 · 数据分析',`生成时间：${new Date().toLocaleString('zh-CN')}`,'',`总览：${cards.map(([k,v])=>`${k} ${v}`).join('；')}`,'','【本场自动复盘】',...(data.insights||[]),'','【最近1小时复盘】',...(data.hour?.insights||[]),'','【本场商品】'];
  const pct=v=>v==null||!Number.isFinite(Number(v))?'—':`${Number(v).toFixed(1)}%`;
  for(const p of data.current?.products||[]){
    lines.push(`${p.seq}号 ${p.name}`);
    lines.push(`  讲解${p.explainCount||0}次 / 时长${fmtMs(p.explainDurationMs)} / 弹卡${p.cardClicks||0}次 / 语音切换${p.switches||0}次`);
    lines.push(`  累计点击${p.platform?.click??'—'} / 曝光${p.platform?.exposure??'—'} / 支付金额${p.platform?.amount??'—'} / 点击率${pct(p.hotClickRate)} / 支付转化率${pct(p.hotPayRate)}`);
    lines.push(`  判定：${p.levelText||'数据不足'}${p.levelReason?`（${p.levelReason}）`:''}`);
  }
  if(!(data.current?.products||[]).length)lines.push('本场暂无商品事件。');
  return lines.join('\n');
}
const copyText=async text=>{try{await navigator.clipboard.writeText(text);}catch{const area=document.createElement('textarea');area.value=text;document.body.append(area);area.select();document.execCommand('copy');area.remove();}};
$('copy-analysis').addEventListener('click',async()=>{
  if(!data)return;
  const btn=$('copy-analysis'),old=btn.textContent;
  try{await copyText(analysisText());btn.textContent='已复制分析 ✓';setTimeout(()=>{btn.textContent=old;},1500);}
  catch(e){btn.textContent='复制失败';setTimeout(()=>{btn.textContent=old;},1500);}
});
load();
setInterval(load,20000);
