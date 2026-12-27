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
  const c=data.current||{},rows=c.products||[],t=c.totals||data.summary?.totals||{};
  const count=level=>rows.filter(p=>p.level===level).length;
  const pct=v=>v==null||!Number.isFinite(Number(v))?'—':`${Number(v).toFixed(1)}%`;
  const shortName=p=>String(p.name||'').replace(/^RORF[·\s]*/,'').replace(/\s+/g,' ').slice(0,16);
  const by=(key)=>[...rows].sort((a,b)=>(b[key]||0)-(a[key]||0))[0];
  const dur=by('explainDurationMs'),card=by('cardClicks'),hs=data.hour?.stats||{};
  const lottery=Object.entries(t.lottery||{}).map(([k,v])=>`${k} ${v}`).join(' / ')||'—';
  const lines=[
    '千帆助手 · 数据快报',
    `生成：${new Date().toLocaleString('zh-CN')}`,
    `本场：${rows.length}品｜讲解${t.explainStarts||0}次 ${fmtMs(t.explainDurationMs)}｜弹卡${t.cardClicks||0}｜语音${t.switches||0}｜抽奖 ${lottery}`,
    `判定：可判${rows.length-count('insufficient')}/${rows.length}｜爆款${count('hot')} 潜在${count('potential')} 观察${count('watch')} 数据不足${count('insufficient')}（累计点击≥100，双率≥8%=爆款）`,
    `最近1小时：讲解${hs.explainStarts||0}次｜弹卡${hs.cardClicks||0}｜语音${hs.switches||0}`,
  ];
  const behavior=[];
  if(dur&&(dur.explainDurationMs||0)>0)behavior.push(`讲解最长${dur.seq}号 ${fmtMs(dur.explainDurationMs)}`);
  if(card&&(card.cardClicks||0)>0)behavior.push(`弹卡最多${card.seq}号 ${card.cardClicks}次`);
  if(behavior.length)lines.push(`本场行为：${behavior.join('；')}`);
  lines.push('','商品（讲=讲解次数 弹=弹卡 语=语音切换 点=累计点击 曝=累计曝光 付=累计支付金额 点率=点击率 转=支付转化率）');
  for(const p of rows){
    const why=(p.levelReason||'').replace(/缺少平台数据.*/,'缺平台数据').replace(/缺少商品点击人数.*/,'缺点击人数').replace(/累计点击不足100.*/,'点击<100').replace(/缺少点击率或支付转化率.*/,'缺转化字段');
    lines.push(`${p.seq}号 ${shortName(p)}｜讲${p.explainCount||0} 弹${p.cardClicks||0} 语${p.switches||0}｜点${p.platform?.click??'—'} 曝${p.platform?.exposure??'—'} 付${p.platform?.amount??'—'}｜点率${pct(p.hotClickRate)} 转${pct(p.hotPayRate)}｜${p.levelText||'数据不足'}${why?`·${why.slice(0,20)}`:''}`);
  }
  if(!rows.length)lines.push('本场暂无商品事件。');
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
