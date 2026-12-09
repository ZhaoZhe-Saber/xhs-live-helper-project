(()=>{
  if(globalThis.__QF_HELPER__)return;
  if(location.origin!=='https://ark.xiaohongshu.com')return;
  const boot=crypto.randomUUID();let armed=null,heartbeat=null,busy=false,cancelEpoch=0;
  const clean=e=>(e?.innerText||e?.textContent||'').replace(/\s+/g,' ').trim();
  const visible=e=>{if(!e?.isConnected||e.closest('[hidden],[aria-hidden="true"]'))return false;const v=e.ownerDocument.defaultView,s=v.getComputedStyle(e),r=e.getBoundingClientRect();return s.display!=='none'&&s.visibility!=='hidden'&&Number(s.opacity)>0&&r.width>1&&r.height>1;};
  const hash=async s=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(x=>x.toString(16).padStart(2,'0')).join('');
  function docs(){const out=[document];for(let i=0;i<out.length&&i<4;i++)for(const frame of out[i].querySelectorAll('iframe')){try{if(frame.contentDocument?.body&&out.length<4)out.push(frame.contentDocument);}catch{}}return out;}
  function liveInfo(){
    const ds=docs();let live='unknown',startLabel='',header=null;
    if(location.pathname==='/live_center_control'){
      // Restrict header discovery to early, short non-product/non-comment nodes.
      const candidates=[...document.body.querySelectorAll('span,div,p')].slice(0,700).filter(e=>visible(e)&&!e.closest('.goods-card,.comment-container,.comment-list,.comment-input')&&clean(e).length<160);
      const start=candidates.filter(e=>/开播时间\s*\d{1,2}月\d{1,2}日\s*\d{1,2}:\d{2}/.test(clean(e))).sort((a,b)=>clean(a).length-clean(b).length)[0];
      if(start){let e=start;for(let i=0;e&&i<4;i++,e=e.parentElement){const t=clean(e);if(t.length>500)break;if(/已开播\s*(?:\d|：)/.test(t)){header=e;startLabel=t.match(/开播时间\s*\d{1,2}月\d{1,2}日\s*\d{1,2}:\d{2}(?::\d{2})?/)[0];live='live';break;}}}
      if(candidates.some(e=>/^(未开播|直播已结束|直播结束|尚未开播)$/.test(clean(e))))live='offline';
    }else if(location.pathname==='/iframe/live_screen/operation'){
      const values=ds.flatMap(d=>[...d.body.querySelectorAll('span,div')].slice(0,500).filter(e=>!e.childElementCount&&visible(e)).map(clean));
      if(values.includes('直播中'))live='live';if(values.some(t=>/^(未开播|直播已结束|直播结束)$/.test(t)))live='offline';
    }
    return {live,startLabel};
  }
  function rows(){return [...document.querySelectorAll('.goods-card')].filter(visible);}
  function rowData(row){
    const info=row.querySelector('.goods-card__info-row')||row;
    const ids=[...new Set([...clean(info).matchAll(/商品\s*ID\s*[:：]\s*([A-Za-z0-9_-]{6,80})/g)].map(m=>m[1]))];
    const seqs=[...info.querySelectorAll('input.d-text')].filter(visible).map(e=>String(e.value).trim()).filter(t=>/^\d{1,4}$/.test(t)).map(Number);
    const idNode=[...info.querySelectorAll('span,div')].filter(e=>visible(e)&&/^商品\s*ID\s*[:：]/.test(clean(e))&&clean(e).length<110).sort((a,b)=>clean(a).length-clean(b).length)[0];
    let name=clean(info.querySelector('.product-name,.goods-name'));
    if(!name&&idNode)name=clean(idNode.previousElementSibling);
    if(!name||name.includes('商品ID')||name.length>220)name='';
    const seq=seqs.length===1?seqs[0]:null;return {id:ids.length===1?ids[0]:null,seq,name};
  }
  const label=e=>clean(e).replace(/\s+/g,'');
  function controls(scope,selector,match){
    const all=[...scope.querySelectorAll(selector)].filter(e=>visible(e)&&match(label(e)));
    return all.filter(e=>!all.some(other=>other!==e&&other.contains(e)));
  }
  const explaining=e=>/^(结束讲解|停止讲解|讲解中)$/.test(label(e));
  const showingCard=e=>/^弹卡中/.test(label(e));
  function buttons(row){
    const scope=row.querySelector('.goods-card__action-row')||row;
    const selector='button,[role="button"],.goods-card__action-btn';
    return {explain:controls(scope,selector,t=>/^(讲解|开始讲解|结束讲解|停止讲解|讲解中)$/.test(t)),card:controls(scope,selector,t=>/^弹卡(?:中(?:[（(]?\d+(?:\.\d+)?(?:s|秒)[)）]?)?)?$/.test(t))};
  }
  function disabled(e){for(let p=e;p&&p!==document.body;p=p.parentElement){if(p.disabled||p.getAttribute('aria-disabled')==='true'||/(?:^|\s)(?:is-)?disabled(?:-btn)?(?:\s|$)/.test(p.className||'')||getComputedStyle(p).pointerEvents==='none')return true;}return false;}
  function hit(e){if(!visible(e)||disabled(e))return false;const r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;if(x<0||y<0||x>innerWidth||y>innerHeight)return false;const top=document.elementFromPoint(x,y);return top===e||e.contains(top);}
  async function bringIntoView(e){try{e.scrollIntoView({block:'center',inline:'center',behavior:'instant'});}catch{}await sleep(80);return hit(e);}
  function findLotteryPanel(){
    // Anchor on the exact observed drawer title and exact final button label.
    // Find their nearest common visible ancestor; don't depend on a guessed
    // vendor CSS class and don't fall back to a whole-page button search.
    const titleLabels=new Set(['直播抽奖','发起抽奖']);
    const titles=[...document.querySelectorAll('h1,h2,h3,h4,[role="heading"],div,span')].filter(e=>visible(e)&&titleLabels.has(clean(e)));
    const candidates=[...document.querySelectorAll('button,[role="button"],a,[class*="btn"],[class*="button"],[tabindex]')].filter(e=>visible(e)&&clean(e)==='确定发起');
    const finals=candidates.filter(e=>!candidates.some(other=>other!==e&&other.contains(e)));
    const panels=[];
    for(const title of titles)for(const button of finals){
      if(title===button||title.contains(button)||button.contains(title))continue;
      let panel=title.parentElement;
      for(let depth=0;panel&&panel!==document.body&&depth<12;depth++,panel=panel.parentElement){
        if(!panel.contains(button))continue;
        if(finals.filter(e=>panel.contains(e)).length===1&&clean(panel).length<=1200)panels.push({panel,title,button});
        break;
      }
    }
    const unique=[...new Map(panels.map(x=>[x.panel,x])).values()];
    if(finals.length===1&&unique.length){
      return unique.find(x=>unique.every(y=>y.panel.contains(x.panel)))||null;
    }
    return null;
  }
  function lotterySnapshot(){
    const found=findLotteryPanel();
    if(!found){
      const finalVisible=[...document.querySelectorAll('button,[role="button"],a,span,div')].some(e=>visible(e)&&clean(e)==='确定发起');
      return {ready:false,finalVisible,reason:finalVisible?'已读到「确定发起」文字，但无法确认所属抽奖窗口，未执行。':'中控未读到「确定发起」。请打开千帆的直播抽奖窗口。'};
    }
    const {panel,button}=found,txt=clean(panel),blocking=/抽奖进行中|等待开奖|尚未开奖|上一场抽奖.*未/.test(txt);
    const labels=['参与条件设置','奖品类型','抽奖口令','奖品名称','奖品个数','抽奖时间','过滤设置'];
    const configPresent=labels.every(label=>txt.includes(label));
    const reason=blocking?'上一场抽奖尚未结束，本次已跳过。':
      !configPresent?'无法确认千帆抽奖配置仍完整，已跳过；请先在千帆检查。':
      disabled(button)?'「确定发起」按钮不可用，已跳过；请检查千帆配置。':
      !hit(button)?'「确定发起」按钮未在可点击位置，已跳过；请检查抽奖窗口。':'';
    return {ready:!reason,blocking,configPresent,buttonLabel:clean(button),reason};
  }
  function lotteryFields(panel){
    // Compare the configured form without ever returning field values.
    const fields=[...panel.querySelectorAll('input:not([type="hidden"]),textarea,select,[aria-checked],[role="combobox"]')].filter(visible);
    const values=fields.map(e=>[e.localName,e.type||e.getAttribute('role'),e.value??label(e),e.checked??e.getAttribute('aria-checked')]);
    return fields.length?JSON.stringify(values):null;
  }
  function lotteryLauncher(){
    const headings=[...document.querySelectorAll('h2,h3,h4,div,span')].filter(e=>!e.childElementCount&&label(e)==='营销工具'&&visible(e));
    if(headings.length!==1)return null;
    for(let area=headings[0].parentElement,depth=0;area&&area!==document.body&&depth<4;area=area.parentElement,depth++){
      if(!/主播发券|限时秒杀/.test(clean(area)))continue;
      const launchers=controls(area,'button,[role="button"],a,[tabindex]',t=>t==='直播抽奖');
      if(launchers.length)return launchers.length===1?launchers[0]:null;
      const labels=controls(area,'div,span',t=>t==='直播抽奖');
      return labels.length===1?labels[0]:null;
    }
    return null;
  }
  async function snapshot(full=false,lottery=false){const info=liveInfo();const accountEls=[...document.querySelectorAll('.user-info-wrapper .store-name')].filter(visible);const account=accountEls.length===1?await hash(clean(accountEls[0])):null;
    const room=new URL(location.href).searchParams.get('roomId');const out={at:Date.now(),boot,...info,account,room:room&&/^[A-Za-z0-9_-]{1,128}$/.test(room)?room:null,path:location.pathname};
    if(lottery)out.lottery=lotterySnapshot();
    if(full){out.products=rows().map(row=>{const p=rowData(row),b=buttons(row);return {...p,explain:b.explain.map(label),card:b.card.map(label)};});out.media=docs().flatMap(d=>[...d.querySelectorAll('video,audio')].map(e=>({tag:e.localName,paused:e.paused,muted:e.muted,readyState:e.readyState})));}
    return out;
  }
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  async function execute(m){
    if(busy)throw Error('页面正在处理上一项操作，本次已取消。');
    if(!armed||m.token!==armed.token||Date.now()>armed.expires||m.boot!==boot)throw Error('本场操作授权已过期，已停止。请重新核验。');
    const epoch=cancelEpoch;const valid=()=>{const l=liveInfo();return armed&&epoch===cancelEpoch&&Date.now()<armed.expires&&l.live==='live'&&l.startLabel===armed.startLabel;};
    if(!valid())throw Error('直播状态或本场标识失效，已停止。');
    busy=true;
    try{
      if(m.kind==='lottery'){
        const deadline=()=>!m.deadline||Date.now()<m.deadline;
        const pending=[...document.querySelectorAll('span,div,p')].some(e=>!e.childElementCount&&/^(抽奖进行中|等待开奖|尚未开奖)$/.test(label(e))&&visible(e));
        if(pending)return {ok:false,skipped:true,message:'上一场抽奖尚未结束，本次已跳过。'};
        if(m.allowWrite&&armed.lotteryAccepted&&m.openIfClosed&&deadline()&&!findLotteryPanel()&&!lotterySnapshot().finalVisible){
          const launcher=lotteryLauncher();
          if(launcher&&hit(launcher)&&valid()){
            launcher.click();
            for(let i=0;i<10&&!findLotteryPanel()&&valid()&&deadline();i++)await sleep(100);
          }
        }
        const l=lotterySnapshot();if(!l.ready)return {ok:false,skipped:true,message:l.reason};
        if(!m.allowWrite)return {ok:true,dry:true,message:'试运行：找到「确定发起」按钮及配置标签；没有点击。'};
        if(!armed.lotteryAccepted)throw Error('抽奖尚未验收，禁止真实提交。');
        const panel=findLotteryPanel();
        const fields=panel&&lotteryFields(panel.panel);
        if(m.config&&(!fields||await hash(fields)!==m.config||lotteryFields(panel.panel)!==fields))return {ok:false,skipped:true,message:'千帆抽奖设置与启用时不同，本次未提交。请检查后重新启用。'};
        if(!deadline()||!panel||!await bringIntoView(panel.button)||!valid()||findLotteryPanel()?.button!==panel.button||!lotterySnapshot().ready)return {ok:false,skipped:true,message:'抽奖窗口状态变化或已超过时限，本次未提交。'};
        const button=panel.button;
        const feedback='[role="alert"],.ant-message-notice';
        const before=new Map([...document.querySelectorAll(feedback)].filter(visible).map(e=>[e,clean(e)]));
        const clickedAt=Date.now();
        button.click();
        for(let i=0;i<20;i++){await sleep(100);if(!valid())return {ok:false,uncertain:true,message:'提交后状态中断，无法确认结果，不重试。'};
          const alerts=[...document.querySelectorAll(feedback)].filter(e=>visible(e)&&before.get(e)!==clean(e)).map(clean);
          if(alerts.some(t=>/抽奖发起成功|成功发起抽奖|抽奖已开始/.test(t)))return {ok:true,clickedAt,message:'抽奖页面确认发起成功。'};
          if(alerts.some(t=>/抽奖.*失败|发起失败/.test(t)))return {ok:false,message:'页面提示发起失败，本次不重试。'};
        }return {ok:false,uncertain:true,message:'无法确认抽奖是否成功，为避免重复发起，已停止重试。'};
      }
      const matches=rows().map(row=>({row,p:rowData(row)})).filter(({p})=>p.seq&&(p.id===m.product.id||p.seq===m.product.seq));
      const matched=matches.length===1?matches[0]:null;
      if(!matched||matched.p.id!==m.product.id||matched.p.seq!==m.product.seq||!matched.p.name)return {ok:false,skipped:true,message:'目标商品已变化或编号不唯一，本次未点击。请核对中控后再说一次。'};
      const {row,p}=matched;
      const b=buttons(row),c=m.kind==='switch'?b.explain:b.card;if(c.length!==1)return {ok:false,skipped:true,message:`${p.seq}号${m.kind==='switch'?'讲解':'弹卡'}按钮${c.length?'不唯一':'未读到'}，本次未点击。`};
      if(m.kind==='card'&&(b.explain.length!==1||!explaining(b.explain[0])))return {ok:false,skipped:true,message:`${p.seq}号已不在讲解，停止该商品循环。`};
      if(m.kind==='card'&&(label(c[0])!=='弹卡'||disabled(c[0])))return {ok:true,waiting:true};
      if(m.kind==='switch'&&explaining(c[0]))return {ok:true,already:true,dry:!m.allowWrite,message:`${p.seq}号已在讲解，未点击。`};
      if(!m.allowWrite)return {ok:true,dry:true,message:`试运行：${m.kind==='switch'?'讲解':'弹卡'}${p.seq}号，未点击。`};
      if(!armed.productsAccepted)throw Error('商品点击尚未验收，禁止真实操作。');
      if(!hit(c[0])){row.scrollIntoView({block:'center',behavior:'instant'});await sleep(150);}
      if(m.deadline&&Date.now()>=m.deadline)return {ok:true,dry:true,message:'单次商品授权已过期，未点击。'};
      const current=rows().map(rowData).filter(p=>p.seq&&(p.id===m.product.id||p.seq===m.product.seq));
      if(!valid()||current.length!==1||current[0].id!==m.product.id||current[0].seq!==m.product.seq||rowData(row).id!==m.product.id||rowData(row).seq!==m.product.seq||!hit(c[0]))return {ok:false,skipped:true,message:'按钮被遮挡或目标商品发生变化，本次未点击。'};
      if(m.kind==='switch'&&!/^(讲解|开始讲解)$/.test(label(c[0])))return {ok:false,skipped:true,message:'商品讲解状态已变化，本次未点击。'};
      if(m.kind==='card'&&label(c[0])!=='弹卡')return {ok:true,waiting:true};
      if(m.kind==='card'&&(!b.explain[0].isConnected||!explaining(b.explain[0])))return {ok:false,skipped:true,message:'讲解已结束，本次未弹卡。'};
      const clickedAt=Date.now();
      c[0].click();
      for(let i=0;i<20;i++){
        if(i)await sleep(100);
        if(!valid())return {ok:false,uncertain:true,message:'点击后页面状态中断。请在中控检查结果。'};
        let confirmedRow=row;
        if(!row.isConnected){
          const updated=rows().filter(candidate=>{
            const data=rowData(candidate);
            return data.seq&&(data.seq===p.seq||data.id===p.id);
          });
          if(updated.length!==1)continue;
          confirmedRow=updated[0];
        }
        const data=rowData(confirmedRow);
        if(data.id!==p.id||data.seq!==p.seq)continue;
        const next=buttons(confirmedRow);
        if(m.kind==='switch'&&next.explain.length===1&&explaining(next.explain[0])&&next.card.length===1&&showingCard(next.card[0]))return {ok:true,clickedAt,cardAutomaticallyShown:true};
        if(m.kind==='card'&&next.card.length===1&&showingCard(next.card[0]))return {ok:true,clickedAt};
      }return {ok:false,uncertain:true,message:'讲解后无法同时确认弹卡状态，已停止；不会额外点弹卡或重复讲解。'};
    }finally{busy=false;}
  }
  chrome.runtime.onMessage.addListener((m,sender,reply)=>{
    if(sender.id!==chrome.runtime.id||m?.to!=='content')return;
    if(m.type==='stop'){armed=null;cancelEpoch++;reply({ok:true});return;}
    (async()=>{
      if(m.type==='snapshot')return {ok:true,data:await snapshot(!!m.full,!!m.lottery)};
      if(m.type==='lottery-config'){
        const panel=findLotteryPanel();
        const fields=panel&&lotterySnapshot().ready?lotteryFields(panel.panel):null;
        return {ok:true,digest:fields?await hash(fields):null};
      }
      if(m.type==='watch'){if(!heartbeat){heartbeat=setInterval(()=>chrome.runtime.sendMessage({to:'background',type:'heartbeat',boot}).then(r=>{if(!r?.ok){clearInterval(heartbeat);heartbeat=null;armed=null;cancelEpoch++;}}).catch(()=>{clearInterval(heartbeat);heartbeat=null;armed=null;cancelEpoch++;}),1000);}return{ok:true};}
      if(m.type==='unwatch'){clearInterval(heartbeat);heartbeat=null;armed=null;cancelEpoch++;return{ok:true};}
      if(m.type==='arm'){
        const version=cancelEpoch;
        const s=await snapshot();
        if(version!==cancelEpoch||s.live!=='live'||s.account!==m.account||s.startLabel!==m.startLabel){
          throw Error('当前页面核验失败，未授权。');
        }
        armed={...m,expires:Date.now()+4000};
        return {ok:true};
      }
      if(m.type==='execute')return await execute(m);
      return {ok:false};
    })().then(reply,e=>reply({ok:false,message:e.message}));return true;
  });
  globalThis.__QF_HELPER__={boot};
})();
