(()=>{
  if(globalThis.__QF_HELPER__)return;
  if(location.origin!=='https://ark.xiaohongshu.com')return;
  const boot=crypto.randomUUID();let armed=null,heartbeat=null,port=null,watching=false,busy=false,cancelEpoch=0,lastCardClickAt=0;const QF_VERSION=(()=>{try{return chrome.runtime.getManifest().version;}catch{return 'unknown';}})();
  const clean=e=>(e?.innerText||e?.textContent||'').replace(/\s+/g,' ').trim();
  const visible=e=>{if(!e?.isConnected||e.closest('[hidden],[aria-hidden="true"]'))return false;const win=e.ownerDocument.defaultView;if(win&&win!==window){const frame=win.frameElement;if(!frame||!visible(frame))return false;}const s=win.getComputedStyle(e),r=e.getBoundingClientRect();return s.display!=='none'&&s.visibility!=='hidden'&&Number(s.opacity)>0&&r.width>1&&r.height>1;};
  const hash=async s=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(x=>x.toString(16).padStart(2,'0')).join('');
  function docs(){const out=[document];for(let i=0;i<out.length&&i<4;i++)for(const frame of out[i].querySelectorAll('iframe')){try{if(frame.contentDocument?.body&&out.length<4)out.push(frame.contentDocument);}catch{}}return out;}
  function liveInfo(){
    const ds=docs();let live='unknown',startLabel='',header=null;
    const topTexts=ds.flatMap(d=>[...d.body.querySelectorAll('span,div,p')].slice(0,700).filter(visible).map(clean).filter(t=>t&&t.length<160));
    const liveTag=topTexts.some(t=>t==='直播中'||/直播中/.test(t)||/已开播/.test(t));
    const ended=topTexts.some(t=>/^(未开播|直播已结束|直播结束|尚未开播)$/.test(t));
    if(location.pathname==='/live_center_control'){
      // Restrict header discovery to early, short non-product/non-comment nodes.
      const candidates=[...document.body.querySelectorAll('span,div,p')].slice(0,700).filter(e=>visible(e)&&!e.closest('.goods-card,.comment-container,.comment-list,.comment-input')&&clean(e).length<160);
      const start=candidates.filter(e=>/开播时间\s*\d{1,2}月\d{1,2}日\s*\d{1,2}:\d{2}/.test(clean(e))).sort((a,b)=>clean(a).length-clean(b).length)[0];
      if(start){let e=start;for(let i=0;e&&i<4;i++,e=e.parentElement){const t=clean(e);if(t.length>500)break;if(/已开播\s*(?:\d|：)/.test(t)||/直播中/.test(t)){header=e;startLabel=t.match(/开播时间\s*\d{1,2}月\d{1,2}日\s*\d{1,2}:\d{2}(?::\d{2})?/)[0];live='live';break;}}}
      if(!startLabel){const m=clean(document.body).match(/开播时间\s*(\d{1,2}月\d{1,2}日\s*\d{1,2}:\d{2}(?::\d{2})?)/);if(m)startLabel='开播时间 '+m[1];}
      if(liveTag&&startLabel)live='live';
      if(ended)live='offline';
      if(candidates.some(e=>/^(未开播|直播已结束|直播结束|尚未开播)$/.test(clean(e))))live='offline';
    }else if(location.pathname==='/iframe/live_screen/operation'){
      const values=topTexts;
      if(values.some(t=>t==='直播中'||/直播中/.test(t)||/已开播/.test(t)))live='live';if(ended)live='offline';
    }
    return {live,startLabel};
  }
  function rows(){return [...document.querySelectorAll('.goods-card')].filter(visible);}
  function productRow(product){
    const all=rows().map(row=>({row,p:rowData(row)})).filter(x=>x.p.seq);
    const byId=product?.id?all.filter(x=>x.p.id===product.id):[];
    const hits=byId.length?byId:all.filter(x=>x.p.seq===product?.seq);
    return hits.length===1?hits[0]:null;
  }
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
  const explaining=e=>/^(结束讲解|停止讲解|讲解中|正在讲解)$/.test(label(e));
  // Vendor labels observed or reported: 弹卡, 弹卡中(15s), 弹出卡片, 发卡片,
  // 发卡, 展示卡片. Accept any visible button/div containing both 弹 and 卡
  // (not necessarily adjacent), or the word 卡片. Keep the clickable filter so
  // a product title like 「卡片项链」 is not mistaken for the action.
  function cardLabel(value){
    const text=typeof value==='string'?value:label(value);
    return (/弹/.test(text)&&/卡/.test(text))||/卡片/.test(text)||/发卡/.test(text);
  }
  function clickableLike(e){
    if(e.matches('button,[role="button"],a,[tabindex]'))return true;
    const cls=String(e.className||'');
    if(/(^|[\s_-])(?:btn|button)(?:$|[\s_-])/i.test(cls))return true;
    if(/(^|\s)card(?:$|\s)/i.test(cls))return true;
    try{return getComputedStyle(e).cursor==='pointer';}catch{return false;}
  }
  function cardState(e){
    const text=label(e);
    if(/弹卡中|卡片中|发卡中|展示中/.test(text))return 'cooling';
    if(!cardLabel(text))return 'other';
    return disabled(e)?'disabled':'ready';
  }
  function cardControls(scope){
    const all=[...scope.querySelectorAll('button,[role="button"],a,[tabindex],div,span')].filter(e=>visible(e)&&cardLabel(e)&&clickableLike(e));
    // Keep the innermost candidate: the action row also contains the word 弹卡,
    // but clicking the row does nothing. The actual button/div must win.
    return all.filter(e=>!all.some(other=>other!==e&&e.contains(other)));
  }
  function buttons(row){
    const selector='button,[role="button"],a,.goods-card__action-btn,[class*="btn"],[class*="button"],[tabindex]';
    return {
      explain:controls(row,selector,t=>/^(讲解|开始讲解|结束讲解|停止讲解|讲解中|正在讲解)$/.test(t)),
      card:cardControls(row)
    };
  }
  // The vendor sometimes renders the card action inside the row, sometimes in a
  // floating action bar. Only accept a floating button when it is unique AND
  // exactly one product is explaining, so a neighbouring product can't be hit.
  function cardButton(row){
    const local=buttons(row).card;
    if(local.length===1)return local[0];
    if(local.length>1){const ready=local.filter(e=>cardState(e)==='ready');return ready.length===1?ready[0]:null;}
    const all=[...document.querySelectorAll('button,[role="button"],a,[tabindex],[class*="btn"],[class*="button"],[class*="card"],[class*="action"]')].filter(e=>visible(e)&&cardLabel(e)&&cardState(e)==='ready'&&clickableLike(e));
    const unique=all.filter(e=>!all.some(other=>other!==e&&e.contains(other)));
    if(unique.length!==1)return null;
    const owner=unique[0].closest('.goods-card');
    if(owner&&owner!==row)return null;
    const explainingRows=rows().filter(candidate=>buttons(candidate).explain.some(explaining));
    return explainingRows.length===1&&explainingRows[0]===row?unique[0]:null;
  }
  function disabled(e){for(let p=e;p&&p!==document.body;p=p.parentElement){if(p.disabled||p.getAttribute('aria-disabled')==='true'||/(?:^|\s)(?:is-)?disabled(?:-btn)?(?:\s|$)/.test(p.className||'')||getComputedStyle(p).pointerEvents==='none')return true;}return false;}
  function hit(e){if(!visible(e)||disabled(e))return false;const doc=e.ownerDocument;if(doc!==document){const frame=doc.defaultView?.frameElement;return frame?hit(frame):false;}const r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;if(x<0||y<0||x>innerWidth||y>innerHeight)return false;const top=document.elementFromPoint(x,y);return top===e||e.contains(top);}
  async function bringIntoView(e){try{e.scrollIntoView({block:'center',inline:'center',behavior:'instant'});}catch{}await sleep(80);return hit(e);}
  function blockingOverlay(){
    if(findLotteryPanel())return '抽奖窗口';
    for(const doc of docs()){
      const nodes=[...doc.querySelectorAll('[role="dialog"],[class*="modal"],[class*="mask"],[class*="overlay"],[class*="backdrop"]')].filter(visible);
      for(const node of nodes){
        const r=node.getBoundingClientRect(),w=doc.documentElement.clientWidth||innerWidth,h=doc.documentElement.clientHeight||innerHeight;
        if(r.width>=w*.55&&r.height>=h*.4)return '页面弹窗';
      }
    }
    return '';
  }
  async function dismissBlockingLayer(top){
    if(!top)return;
    const doc=top.ownerDocument;
    try{doc.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true}));}catch{}
    await sleep(180);
    if(!top.isConnected)return;
    const cls=String(top.className||'');
    const maskish=/mask|overlay|backdrop/i.test(cls);
    if(maskish&&!top.matches('button,a,input,textarea,select,[role="button"]')){try{top.click();}catch{}await sleep(180);}
    if(!top.isConnected)return;
    // Only use a truly blank document corner; never click a product row or CTA.
    const blank=doc.elementFromPoint(2,2);
    if(blank&&(blank===doc.body||blank===doc.documentElement)){try{blank.click();}catch{}await sleep(120);}
  }
  async function prepareLotteryButton(button,timeout=9000){
    const until=Date.now()+timeout;let disabledReason='';
    const found=findLotteryPanel();
    if(!found||found.button!==button)return {ok:false,reason:'抽奖窗口或按钮已变化，本次未提交。'};
    try{button.scrollIntoView({block:'center',inline:'center',behavior:'instant'});}catch{}
    await sleep(120);
    while(Date.now()<until){
      const current=findLotteryPanel();
      if(!current||current.button!==button||!button.isConnected)return {ok:false,reason:'抽奖窗口或按钮已变化，本次未提交。'};
      if(disabled(button)){
        const problems=lotteryRequiredProblems(current.panel);
        if(problems.fields.length)return {ok:false,reason:`抽奖抽屉必填项未填：${problems.fields.join('、')}；本次未提交。`};
        if(problems.errors.length)return {ok:false,reason:`抽奖抽屉校验未通过：${problems.errors.join('；')}；本次未提交。`};
        const required=[...current.panel.querySelectorAll('input[type="checkbox"]:not(:checked),input[type="radio"]:not(:checked)')].filter(e=>visible(e)&&(e.required||e.getAttribute('aria-required')==='true'));
        disabledReason=required.length?'抽奖面板有未勾选的必填项，请人工确认后重试。':'「确定发起」按钮仍处于禁用状态，请检查千帆必填项/抽奖配置。';
        await sleep(250);continue;
      }
      if(hit(button))return {ok:true};
      const doc=button.ownerDocument,r=button.getBoundingClientRect();
      await dismissBlockingLayer(doc.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
      await sleep(200);
    }
    if(button.isConnected&&!disabled(button))return {ok:true};
    return {ok:false,reason:disabledReason||'「确定发起」按钮在等待时间内仍不可点击，本次未提交。'};
  }
  const LOTTERY_TITLES=new Set(['直播抽奖','发起抽奖']);
  const LOTTERY_FINAL=/^(?:确定发起|确定|发起抽奖|立即发起)$/;
  const LOTTERY_LABELS=['参与条件设置','奖品类型','抽奖口令','奖品名称','奖品个数','抽奖时间','过滤设置'];
  function findLotteryPanel(){
    // Search the control page and every same-origin iframe. The vendor may mount
    // the draw drawer in the top document or lazy-load it inside an iframe.
    const titles=[],finals=[];
    for(const doc of docs()){
      titles.push(...[...doc.querySelectorAll('h1,h2,h3,h4,[role="heading"],div,span')].filter(e=>visible(e)&&LOTTERY_TITLES.has(clean(e))));
      const candidates=[...doc.querySelectorAll('button,[role="button"],a,[class*="btn"],[class*="button"],[tabindex]')].filter(e=>visible(e)&&LOTTERY_FINAL.test(clean(e)));
      finals.push(...candidates.filter(e=>!candidates.some(other=>other!==e&&other.contains(e))));
    }
    const panels=[];
    for(const title of titles)for(const button of finals){
      if(title.ownerDocument!==button.ownerDocument||title===button||title.contains(button)||button.contains(title))continue;
      let panel=title.parentElement;
      for(let depth=0;panel&&panel!==title.ownerDocument.documentElement&&depth<12;depth++,panel=panel.parentElement){
        if(!panel.contains(button))continue;
        if(finals.filter(e=>panel.contains(e)).length===1&&clean(panel).length<=1600)panels.push({panel,title,button,doc:title.ownerDocument,where:panel.ownerDocument===document?'top':'iframe'});
        break;
      }
    }
    const unique=[...new Map(panels.map(x=>[x.panel,x])).values()];
    if(finals.length===1&&unique.length)return unique.find(x=>unique.every(y=>y.panel.contains(x.panel)))||null;
    return null;
  }
  // Data probe must work without asking the operator to keep the screen on the
  // 商品 tab. If the visible SKU table is absent, click the page's own 商品 tab
  // (same tab, no active-tab switch), wait for the table, read it, then restore
  // the original tab. Pure read; best-effort and falls back to the old probe.
  let lastProbeDebug={tabCandidates:0,clicked:false};
  async function probeWithSkuTab(){
    let probe=probeMetrics();
    lastProbeDebug={tabCandidates:0,clicked:false,tables:document.querySelectorAll('table').length,visibleTables:[...document.querySelectorAll('table')].filter(visible).length,tableHeads:[...document.querySelectorAll('table')].slice(0,4).map(t=>[...t.querySelectorAll('thead th,thead td')].filter(visible).map(clean).slice(0,12)),frames:document.querySelectorAll('iframe').length,hasExposure:document.body.innerText.includes('商品曝光人数'),url:location.href.slice(0,180),bySku:probe.bySku?.length||0};
    const hasPlatformMetrics=probe.bySku?.some(x=>{const m=x.metrics||{};return m.exposure!=null||m.click!=null||m.amount!=null||m.payPeople!=null||m.sold!=null;});
    if(hasPlatformMetrics)return probe;
    let tabEls=[...document.querySelectorAll('[role="tab"],[class*="tab"],[class*="Tab"]')].filter(visible)
      .map(e=>({e,text:clean(e)})).filter(x=>x.text&&x.text.length<=12&&x.text.includes('商品'));
    if(!tabEls.length){
      // Fallback: vendor tab DOM may use custom classes. Find leaf text 商品 near top.
      const seen=new Set();
      for(const e of document.querySelectorAll('span,div,a,button')){
        if(!visible(e)||e.childElementCount||clean(e)!=='商品')continue;
        const r=e.getBoundingClientRect();if(r.top>320)continue;
        const target=e.closest('[role="tab"],button,a,[class*="tab"]')||e;
        if(!seen.has(target)){seen.add(target);tabEls.push({e:target,text:'商品'});}
      }
    }
    lastProbeDebug.tabCandidates=tabEls.length;
    if(!tabEls.length)return probe;
    const chosen=tabEls.find(x=>x.e.getAttribute('aria-selected')==='true'||/active|selected/i.test(x.e.className||''));
    const target=tabEls.find(x=>x.text==='商品')||tabEls[0];
    if(chosen&&chosen.e===target.e){for(let i=0;i<6&&!probe.bySku?.length;i++){await sleep(200);probe=probeMetrics();}lastProbeDebug.bySku=probe.bySku?.length||0;return probe;}
    try{target.e.click();lastProbeDebug.clicked=true;}catch{return probe;}
    for(let i=0;i<30;i++){
      await sleep(150);
      if(parseScreenProductTable().length){probe=probeMetrics();break;}
    }
    lastProbeDebug.bySku=probe.bySku?.length||0;
    // Restore the originally selected tab so the operator's view is not changed.
    if(chosen){try{const back=tabEls.find(x=>x.text===chosen.text);if(back)back.e.click();}catch{}await sleep(120);}
    return probe;
  }
  function finalVisible(){
    return docs().some(doc=>[...doc.querySelectorAll('button,[role="button"],a,span,div')].some(e=>visible(e)&&LOTTERY_FINAL.test(clean(e))));
  }
  // Diagnose empty required fields in the vendor lottery drawer without touching
  // the form. The log must say WHICH field is missing, not just “按钮禁用”.
  function lotteryRequiredProblems(panel){
    const fields=[],errors=[];if(!panel)return {fields,errors};
    const els=[...panel.querySelectorAll('input,textarea,select,[role="combobox"]')].filter(visible);
    const nameOf=el=>{
      const a=(el.getAttribute('aria-label')||'').trim();if(a)return a.slice(0,24);
      const ph=(el.getAttribute('placeholder')||'').trim();if(ph)return ph.slice(0,24);
      if(el.id){const lbl=[...panel.querySelectorAll('label')].find(l=>l.getAttribute('for')===el.id);if(lbl)return clean(lbl).replace(/\s*[*＊]+\s*/g,'').slice(0,24)||el.id;}
      const item=el.closest('[class*="form-item"],[class*="formItem"],label,[role="group"]')||el.parentElement;
      const lbl=item?.querySelector('label');if(lbl)return clean(lbl).replace(/\s*[*＊]+\s*/g,'').slice(0,24);
      return (el.getAttribute('name')||el.type||'必填项').slice(0,24);
    };
    const required=el=>{
      if(el.required||el.getAttribute('aria-required')==='true')return true;
      const item=el.closest('[class*="form-item"],[class*="formItem"]');
      if(item&&item.querySelector('.ant-form-item-required,[class*="required"],[class*="Required"]'))return true;
      if(item){const lbl=item.querySelector('label');if(lbl&&/[*＊]|必填/.test(clean(lbl)))return true;}
      return false;
    };
    const radios=new Map();
    for(const el of els)if(el.type==='radio'&&el.name&&el.checked)radios.set(el.name,true);
    for(const el of els){
      if(!required(el)||el.disabled||el.readOnly)continue;
      if(el.type==='checkbox'){if(!el.checked)fields.push(nameOf(el));continue;}
      if(el.type==='radio'){if((el.name&&radios.get(el.name))||el.checked)continue;fields.push(nameOf(el));continue;}
      const val=String(el.value??el.getAttribute('aria-valuetext')??'').trim();
      const txt=el.getAttribute('role')==='combobox'?clean(el):'';
      if(!val&&(!txt||/请选择|选择|请输入/.test(txt)))fields.push(nameOf(el));
    }
    for(const label of ['抽奖口令','奖品名称','奖品个数']){
      const el=lotteryInput(panel,label);
      if(el&&!el.disabled&&!el.readOnly&&!String(el.value??'').trim()&&!fields.includes(label))fields.push(label);
    }
    for(const e of panel.querySelectorAll('[role="alert"],[class*="explain-error"],[class*="form-item-explain"]')){
      if(!visible(e))continue;const t=clean(e);if(t&&t.length<=80&&!/成功/.test(t))errors.push(t);
    }
    return {fields:[...new Set(fields)],errors:[...new Set(errors)].slice(0,4)};
  }
  function lotterySnapshot(){
    const found=findLotteryPanel();
    if(!found){
      const visibleFinal=finalVisible();
      return {ready:false,finalVisible:visibleFinal,location:'none',reason:visibleFinal?'已读到「确定发起」文字，但无法确认所属抽奖窗口，未执行。':'中控未读到「确定发起」。请打开千帆的直播抽奖窗口。'};
    }
    const {panel,button}=found,txt=clean(panel),blocking=/抽奖进行中|等待开奖|尚未开奖|上一场抽奖.*未/.test(txt);
    const configPresent=LOTTERY_LABELS.every(label=>txt.includes(label));
    const buttonDisabled=disabled(button);
    const problems=lotteryRequiredProblems(panel);
    const reason=blocking?'上一场抽奖尚未结束，本次已跳过。':
      problems.fields.length?`抽奖抽屉必填项未填：${problems.fields.join('、')}；本次未提交。`:
      problems.errors.length?`抽奖抽屉校验未通过：${problems.errors.join('；')}；本次未提交。`:
      !configPresent?'无法确认千帆抽奖配置仍完整，已跳过；请先在千帆检查。':
      buttonDisabled?'「确定发起」按钮不可用；请检查必填项/抽奖配置。':'';
    return {ready:!reason,blocking,configPresent,buttonDisabled,missingRequired:problems.fields,validationErrors:problems.errors,covered:!hit(button),buttonLabel:clean(button),location:found.where,reason};
  }
  function lotteryFields(panel){
    // Compare the configured form without ever returning field values.
    const fields=[...panel.querySelectorAll('input:not([type="hidden"]),textarea,select,[aria-checked],[role="combobox"]')].filter(visible);
    const values=fields.map(e=>[e.localName,e.type||e.getAttribute('role'),e.value??label(e),e.checked??e.getAttribute('aria-checked')]);
    return fields.length?JSON.stringify(values):null;
  }
  function lotteryLauncher(){
    const heads=[];
    for(const doc of docs())heads.push(...[...doc.querySelectorAll('h2,h3,h4,div,span')].filter(e=>!e.childElementCount&&/^营销工具$/.test(label(e))&&visible(e)));
    const all=[];
    for(const doc of docs()){
      const nodes=[...doc.querySelectorAll('button,[role="button"],a,[tabindex],div,span')].filter(e=>visible(e)&&/^直播抽奖$/.test(label(e)));
      for(const node of nodes){
        const clickable=node.closest('button,[role="button"],a,[tabindex],[onclick],[class*="btn"],[class*="button"]')||(getComputedStyle(node).cursor==='pointer'?node:null)||node;
        if(clickable&&!all.includes(clickable))all.push(clickable);
      }
    }
    if(!all.length)return null;
    const unique=all.filter(e=>!all.some(other=>other!==e&&e.contains(other)));
    if(unique.length===1)return unique[0];
    const near=unique.filter(e=>heads.some(h=>h.ownerDocument===e.ownerDocument&&h.parentElement&&(h.parentElement===e.parentElement||h.parentElement.contains(e))));
    return near.length===1?near[0]:null;
  }
  async function waitForLotteryPanel(timeout=12000){
    const until=Date.now()+timeout;
    while(Date.now()<until){const panel=findLotteryPanel();if(panel)return panel;await sleep(150);}
    return findLotteryPanel();
  }
  async function openLotteryPanel(){
    const existing=findLotteryPanel();
    if(existing)return {opened:false,panel:existing,where:existing.where};
    const launcher=lotteryLauncher();
    if(!launcher)return {opened:false,error:'未找到「直播抽奖」入口。请确认中控「营销工具」已加载。'};
    if(!hit(launcher)){try{launcher.scrollIntoView({block:'center',behavior:'instant'});}catch{}await sleep(150);}
    launcher.click();
    const panel=await waitForLotteryPanel(12000);
    return panel?{opened:true,panel,where:panel.where}:{opened:true,error:'已点击抽奖入口，但 12 秒内未读到抽奖窗口；已尝试新标签页接管。'};
  }
  async function closeLotteryPanel(){
    const found=findLotteryPanel();
    if(!found)return true;
    const {panel,doc}=found;
    const closeSelector='[aria-label*="关闭"],[title*="关闭"],[class*="close"],[class*="Close"]';
    const closeRe=/关闭|取消|×|✕|╳|✖/;
    const candidates=[...panel.querySelectorAll(`button,[role="button"],a,${closeSelector}`)].filter(e=>visible(e)&&(closeRe.test(label(e))||e.matches(closeSelector)));
    const target=candidates.find(e=>visible(e));
    if(target){try{target.click();}catch{}await sleep(300);}
    if(!findLotteryPanel())return true;
    try{doc.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true}));}catch{}
    await sleep(300);
    return !findLotteryPanel();
  }
  function lotteryFeedbackBefore(){
    const map=new Map();
    for(const doc of docs())for(const e of [...doc.querySelectorAll('[role="alert"],.ant-message-notice')].filter(visible))map.set(e,clean(e));
    return map;
  }
  function lotteryFeedbackSince(before){
    const alerts=[];
    for(const doc of docs())for(const e of [...doc.querySelectorAll('[role="alert"],.ant-message-notice')].filter(visible)){
      const text=clean(e);if(before.get(e)!==text)alerts.push(text);
    }
    return alerts;
  }
  async function snapshot(full=false,lottery=false){const info=liveInfo();const accountEls=[...document.querySelectorAll('.user-info-wrapper .store-name')].filter(visible);const account=accountEls.length===1?await hash(clean(accountEls[0])):null;
    const room=new URL(location.href).searchParams.get('roomId');const out={at:Date.now(),boot,...info,account,room:room&&/^[A-Za-z0-9_-]{1,128}$/.test(room)?room:null,path:location.pathname};
    if(lottery)out.lottery=lotterySnapshot();
    if(full){out.products=rows().map(row=>{const p=rowData(row),b=buttons(row);return {...p,explain:b.explain.map(label),card:b.card.map(label)};});out.media=docs().flatMap(d=>[...d.querySelectorAll('video,audio')].map(e=>({tag:e.localName,paused:e.paused,muted:e.muted,readyState:e.readyState})));}
    return out;
  }
  // Hidden tabs: Chrome intensive timer throttling can delay setTimeout up to
  // ONE MINUTE after ~5 min hidden. Voice/switch/lottery use sleeps here; this
  // caused 160-200s lottery elapsed and sluggish switches. Dedicated Worker
  // timers are exempt. Fall back to normal setTimeout only if worker fails.
  let timerWorker=null,timerSeq=0;const timerWaiters=new Map();
  function fallbackTimers(){for(const [id,resolve] of timerWaiters){timerWaiters.delete(id);setTimeout(resolve,0);}}
  function ensureTimerWorker(){
    if(timerWorker)return timerWorker;
    try{
      timerWorker=new Worker(chrome.runtime.getURL('timer-worker.js'));
      timerWorker.onmessage=e=>{const fn=timerWaiters.get(e.data);if(fn){timerWaiters.delete(e.data);fn();}};
      timerWorker.onerror=()=>{try{timerWorker?.terminate();}catch{}timerWorker=null;fallbackTimers();};
      return timerWorker;
    }catch{return null;}
  }
  const sleep=ms=>new Promise(resolve=>{
    const delay=Math.max(0,Number(ms)||0);if(delay<=0)return resolve();
    let done=false;const finish=()=>{if(done)return;done=true;resolve();};
    const worker=ensureTimerWorker();
    if(worker){
      const id=++timerSeq;timerWaiters.set(id,()=>{timerWaiters.delete(id);finish();});
      try{worker.postMessage({id,ms:delay});}catch{timerWaiters.delete(id);}
    }
    // Hidden control tabs throttled one-shot sleeps to ~1 minute on the real
    // page even with the worker present. Race a background relay timer too;
    // whichever fires first wins, so lottery autofill cannot consume 3 minutes.
    try{chrome.runtime.sendMessage({to:'background',type:'timer',ms:delay}).then(finish,()=>{}).catch(()=>{});}catch{}
    setTimeout(finish,delay);
  });
  // Second-stage data probe: pull every visible leaf text that looks like a live
  // metric (click/pay/convert/exposure ...) so the user can copy and verify what
  // the platform actually exposes on the current page.
  function parseMetricNumber(v){
    if(v==null)return null;
    const raw=String(v);const n=parseFloat(raw.replace(/,/g,'').replace(/[^\d.\-]/g,''));
    if(!Number.isFinite(n))return null;
    const mult=/(万|w)/i.test(raw)?10000:/(千|k)/i.test(raw)?1000:/(亿)/.test(raw)?1e8:1;
    return Math.round(n*mult*100)/100;
  }
  function tableData(table){
    let heads=[...table.querySelectorAll('thead th,thead td')].filter(visible).map(clean);
    let rows=[...table.querySelectorAll('tbody tr')].filter(visible);
    if(!rows.length){const all=[...table.querySelectorAll('tr')].filter(visible);heads=heads.length?heads:(all[0]?[...all[0].children].map(clean):[]);rows=all.slice(1);}
    return {heads,rows:rows.map(r=>[...r.children].filter(visible).map(clean))};
  }
  // The screen 商品 tab is an Ant Design table with a fixed left column block
  // (sequence + product ID) and a main table (exposure/click/payment). Combine
  // the two visible tables by row index; no request or page click is performed.
  function parseScreenProductTable(){
    const tables=[];for(const doc of docs())for(const table of doc.querySelectorAll('table'))if(visible(table))tables.push({table,...tableData(table)});
    const metric=tables.find(x=>x.heads.some(h=>/商品曝光人数|商品点击人数|商品点击.*支付率|曝光.*点击率|点击.*支付率/.test(h)))||tables.find(x=>x.heads.filter(h=>/曝光|点击|支付|成交/.test(h)).length>=2);
    if(!metric)return [];
    // AntD often renders a separate header table and body table (second heads=[]).
    // Use the header table for column names and the body table for rows.
    const body=metric.rows.length?metric:(tables.find(x=>x!==metric&&x.rows.length)||metric);
    const left=tables.find(x=>x!==metric&&x.heads.some(h=>/购物袋序号|序号|基础信息|商品信息/.test(h)))||metric;
    const idx=(heads,re)=>heads.findIndex(h=>re.test(h));
    const mi={amount:idx(metric.heads,/支付金额/),exposure:idx(metric.heads,/商品曝光人数|曝光人数/),click:idx(metric.heads,/商品点击人数|点击人数/),payPeople:idx(metric.heads,/支付人数/),soldStock:idx(metric.heads,/售出.*库存|售出\/库存/),clickRate:idx(metric.heads,/曝光.*点击率/),payRate:idx(metric.heads,/点击.*支付率/),refund:idx(metric.heads,/退款金额/),refundRate:idx(metric.heads,/退款率/),addCart:idx(metric.heads,/加购/)};
    const li={seq:idx(left.heads,/购物袋序号|序号/),base:idx(left.heads,/基础信息|商品信息/)};
    const out=[];
    for(let i=0;i<body.rows.length;i++){
      const mrow=body.rows[i],lrow=left===metric?body.rows[i]:(left.rows[i]||body.rows[i]);if(!lrow)continue;
      const ltext=lrow.join(' ');
      const seqText=li.seq>=0?lrow[li.seq]:'';const seqMatch=String(seqText).match(/(\d{1,4})/)||ltext.match(/(?:^|\s)(\d{1,4})(?:\s|$)/);
      const idMatch=ltext.match(/商品\s*ID\s*[:：]\s*([A-Za-z0-9_-]{6,80})/);
      if(!seqMatch)continue;
      const metrics={};
      const read=(pos,key)=>{if(pos<0)return;const v=parseMetricNumber(mrow[pos]);if(v!=null)metrics[key]=v;};
      read(mi.amount,'amount');read(mi.exposure,'exposure');read(mi.click,'click');read(mi.payPeople,'payPeople');read(mi.clickRate,'clickRate');read(mi.payRate,'payRate');read(mi.refund,'refund');read(mi.refundRate,'refundRate');read(mi.addCart,'addCart');
      if(mi.soldStock>=0){const parts=String(mrow[mi.soldStock]).split('/');const sold=parseMetricNumber(parts[0]),stock=parseMetricNumber(parts[1]);if(sold!=null)metrics.sold=sold;if(stock!=null)metrics.stock=stock;}
      if(Object.keys(metrics).length)out.push({seq:Number(seqMatch[1]),...(idMatch?{id:idMatch[1]}:{}),metrics});
    }
    return out;
  }
  function probeMetrics(){
    const keys=/曝光|点击|支付|成交|转化|订单|加购|浏览|观看|在线|GMV|客单|件数|金额|成交率|点击率|支付率|UV|PV|退款|互动|点赞|评论|分享|关注|停留/;
    const seen=new Map();
    const nodes=[...document.body.querySelectorAll('span,div,p,td,li')].slice(0,4000);
    for(const e of nodes){
      if(!visible(e)||e.childElementCount)continue;
      const t=clean(e);if(!t||t.length>60||!keys.test(t))continue;
      const parent=clean(e.parentElement||'');
      const text=parent&&parent.length<160?parent:t;
      if(!seen.has(text))seen.set(text,{text,tag:e.tagName.toLowerCase()});
    }
    const number=parseMetricNumber;
    const bySku=[];
    for(const row of rows()){
      const p=rowData(row);
      if(!p.seq||!p.id)continue;
      const text=clean(row);
      if(!text)continue;
      const metrics={};
      const grab=(re,key)=>{const m=text.match(re);if(m)metrics[key]=number(m[1]);};
      grab(/点击(?:次数)?\s*[:：]?\s*([\d.,]+(?:万|千|亿)?)/,'click');
      grab(/曝光(?:次数)?\s*[:：]?\s*([\d.,]+(?:万|千|亿)?)/,'exposure');
      grab(/(?:支付|成交)金额\s*[:：]?\s*([\d.,]+(?:万|千|亿)?)/,'amount');
      grab(/(?:支付|成交)件数\s*[:：]?\s*([\d.,]+(?:万|千|亿)?)/,'paidItems');
      grab(/订单(?:数|量)?\s*[:：]?\s*([\d.,]+(?:万|千|亿)?)/,'orders');
      grab(/加购(?:人数)?\s*[:：]?\s*([\d.,]+(?:万|千|亿)?)/,'addCart');
      const found=Object.entries(metrics).filter(([k,v])=>v!=null);
      if(found.length)bySku.push({seq:p.seq,id:p.id,metrics:Object.fromEntries(found)});
    }
    try{for(const item of parseScreenProductTable()){if(!bySku.some(x=>x.id===item.id))bySku.push(item);}}catch{}
    const room={},allText=[...seen.values()].map(x=>x.text).join('\n');
    const grabRoom=(key,label)=>{const m=allText.match(new RegExp(label+'\\s*[:：]?\\s*([\\d.,]+(?:万|千|亿)?)'));if(m){const v=number(m[1]);if(v!=null)room[key]=v;}};
    grabRoom('viewers','观看人数');grabRoom('exposure','直播间曝光人数');grabRoom('avgOnline','平均在线人数');grabRoom('cardExposure','商卡曝光人数');grabRoom('cardClick','商卡点击人数');grabRoom('clickRate','观看-商品点击率');grabRoom('payAmount','支付金额');grabRoom('payPeople','支付人数');grabRoom('refund','退款金额');
    return {rows:[...seen.values()].slice(0,120),bySku,...(Object.keys(room).length?{room}:{})};
  }
  async function ensureLotteryFilter(panel){
    if(!panel)return false;
    const candidates=[...panel.querySelectorAll('label,[role="radio"],.d-radio,button,span,div')].filter(visible);
    const target=candidates.find(e=>/^过滤$/.test(clean(e))&&!/^不过滤$/.test(clean(e)));
    if(!target)return false;
    const input=target.querySelector('input[type="radio"]')||target.closest('label')?.querySelector('input[type="radio"]');
    if(input?.checked)return true;
    try{(target.closest('label,[role="radio"],.d-radio,button')||target).click();}catch{}
    await sleep(120);
    return true;
  }
  // The vendor opens with a nearly-empty drawer (关注主播/实物奖品/空奖品名/
  // 空个数/1分钟/不过滤). The operator's confirmed template is the screenshot:
  // 输入口令 · 虚拟奖品 · “又拍了一单 好好看~” · “随单发 随机饰品一个” · 1个
  // · 10分钟 · 过滤. Fill this template ONLY when 奖品名称 and 奖品个数 are both
  // blank, so a manually configured real prize is never overwritten.
  const LOTTERY_TEMPLATE={condition:'输入口令',prizeType:'虚拟奖品',code:'又拍了一单 好好看~',name:'随单发 随机饰品一个',count:'1',duration:'10分钟',filter:'过滤'};
  const nr=s=>String(s||'').replace(/\s+/g,'');
  function lotteryTextInputs(panel){
    return [...panel.querySelectorAll('input:not([type="radio"]):not([type="checkbox"]),textarea')].filter(visible);
  }
  function lotteryInput(panel,label){
    const norm=nr(label);
    for(const el of lotteryTextInputs(panel)){
      if(nr(el.getAttribute('aria-label')||'')===norm)return el;
      const id=el.id;if(id){const l=[...panel.querySelectorAll('label')].find(x=>x.htmlFor===id);if(l&&nr(clean(l))===norm)return el;}
      const item=el.closest('.ant-form-item,[class*="form-item"],[class*="formItem"],[role="group"]');
      const lbl=item?.querySelector('label');if(lbl&&nr(clean(lbl))===norm)return el;
      if(nr(el.getAttribute('placeholder')||'')===norm)return el;
      const ph=String(el.getAttribute('placeholder')||'');
      if(label==='奖品名称'&&/ysl|口红/i.test(ph))return el;
      if(label==='奖品个数'&&/不超过|最多|数量|\b100\b/.test(ph))return el;
      if(label==='抽奖口令'&&/口令/.test(ph))return el;
    }
    // Real vendor drawers may put the label in a plain span/div without a
    // for= association. Walk the DOM order after that label to its next field.
    const all=[...panel.querySelectorAll('*')];
    for(const labelEl of all){
      if(!visible(labelEl)||labelEl.childElementCount||nr(clean(labelEl))!==norm)continue;
      const start=all.indexOf(labelEl);
      for(let i=start+1;i<all.length;i++){
        const el=all[i];if(!visible(el))continue;
        if(el.matches('input:not([type="radio"]):not([type="checkbox"]),textarea'))return el;
        if(el.matches('label,[role="radio"],button,[role="tab"]')&&nr(clean(el))&&nr(clean(el))!==norm&&!/^[*＊]+$/.test(nr(clean(el))))break;
      }
    }
    return null;
  }
  function lotteryOption(panel,text){
    const norm=nr(text);
    let target=null;
    const semantic='label,[role="radio"],button,[class*="radio"],[class*="Radio"]';
    for(const e of panel.querySelectorAll(semantic)){
      if(!visible(e))continue;const t=nr(clean(e));if(t===norm){target=e;break;}
    }
    if(!target){
      for(const e of panel.querySelectorAll(semantic)){
        if(!visible(e))continue;const t=nr(clean(e));if(t.includes(norm)&&t.length<=norm.length+4){target=e;break;}
      }
    }
    if(!target){
      for(const e of panel.querySelectorAll('span,div,p,strong')){
        if(!visible(e)||e.childElementCount||nr(clean(e))!==norm)continue;
        target=e.closest('label,[role="radio"],button,[class*="radio"],[class*="Radio"]')||e;break;
      }
    }
    if(!target)return false;
    const input=target.querySelector('input[type="radio"]')||(target.htmlFor?panel.ownerDocument.getElementById(target.htmlFor):null)||target.closest('label')?.querySelector('input[type="radio"]');
    if(input?.checked)return true;
    try{(input||target).click();if(input&&!input.checked)target.click();return true;}catch{return false;}
  }
  function setLotteryInput(el,value){
    try{
      el.focus();
      const proto=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
      const setter=Object.getOwnPropertyDescriptor(proto,'value')?.set;
      if(setter)setter.call(el,value);else el.value=value;
      el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));
      el.blur();
      return true;
    }catch{return false;}
  }
  async function autoFillLotteryDefaults(panel){
    let p=panel;
    const name=lotteryInput(p,'奖品名称'),count=lotteryInput(p,'奖品个数');
    if(name&&count){if(String(name.value||'').trim()||String(count.value||'').trim())return {changed:false};}
    else {
      const initial=lotteryTextInputs(p);
      // Label-less vendor form fallback: only when every visible text field is
      // blank (never overwrite a partly configured real drawer).
      if(initial.length<2||initial.some(el=>String(el.value||'').trim()))return {changed:false};
    }
    if(!lotteryOption(p,LOTTERY_TEMPLATE.condition))return {error:`未找到「${LOTTERY_TEMPLATE.condition}」选项`};
    await sleep(220);
    // Selecting 输入口令 / 虚拟奖品 re-renders the vendor form. Re-find it
    // instead of typing into detached nodes from the old React render.
    p=findLotteryPanel()?.panel||p;
    if(!lotteryOption(p,LOTTERY_TEMPLATE.prizeType))return {error:`未找到「${LOTTERY_TEMPLATE.prizeType}」选项`};
    await sleep(160);
    p=findLotteryPanel()?.panel||p;
    let inputs=lotteryTextInputs(p);
    for(let i=0;i<8&&inputs.length<3;i++){await sleep(80);p=findLotteryPanel()?.panel||p;inputs=lotteryTextInputs(p);}
    const fields=[['抽奖口令',LOTTERY_TEMPLATE.code,0],['奖品名称',LOTTERY_TEMPLATE.name,1],['奖品个数',LOTTERY_TEMPLATE.count,2]];
    for(const [label,value,fallbackIndex] of fields){
      p=findLotteryPanel()?.panel||p;
      inputs=lotteryTextInputs(p);
      const el=lotteryInput(p,label)||(inputs.length>=3?inputs[fallbackIndex]:null);
      if(!el)return {error:`未找到「${label}」输入框`};
      if(!setLotteryInput(el,value))return {error:`无法填写「${label}」`};
      await sleep(110);
    }
    p=findLotteryPanel()?.panel||p;
    if(!lotteryOption(p,LOTTERY_TEMPLATE.duration))return {error:`未找到「${LOTTERY_TEMPLATE.duration}」选项`};
    await sleep(100);
    p=findLotteryPanel()?.panel||p;
    if(!lotteryOption(p,LOTTERY_TEMPLATE.filter))return {error:`未找到「${LOTTERY_TEMPLATE.filter}」选项`};
    await sleep(260);
    return {changed:true};
  }
  async function lotteryDirect(m){
    const deadline=()=>!m.deadline||Date.now()<m.deadline;
    let panel=findLotteryPanel();
    if(!panel||!panel.button)return {ok:false,skipped:true,message:'新标签页未读到抽奖窗口或「确定发起」。'};
    if(!deadline())return {ok:false,skipped:true,message:'抽奖任务已超时。'};
    const af=await autoFillLotteryDefaults(panel.panel);
    if(af.error)return {ok:false,skipped:true,message:`自动补齐抽奖设置失败：${af.error}`};
    const directPrefix=af.changed?'已自动补齐模板并':'';
    if(af.changed){await sleep(260);panel=findLotteryPanel();if(!panel||!panel.button)return {ok:false,skipped:true,message:'自动补齐后未读到抽奖窗口或「确定发起」。'};}
    await ensureLotteryFilter(panel.panel);
    const prepared=await prepareLotteryButton(panel.button);
    if(!prepared.ok)return {ok:false,skipped:true,message:prepared.reason,autofilled:lotteryAutofilled};
    const button=panel.button;
    if(!deadline()||disabled(button))return {ok:false,skipped:true,message:'抽奖按钮状态变化，本次未提交。'};
    const before=lotteryFeedbackBefore();button.click();
    for(let i=0;i<25;i++){await sleep(100);
      const alerts=lotteryFeedbackSince(before);
      if(alerts.some(t=>/抽奖.*成功|成功.*抽奖|发起成功|抽奖已开始/.test(t)))return {ok:true,clickedAt:Date.now(),closed:true,autofilled:af.changed,message:`${directPrefix}新标签页确认抽奖发起成功。`};
      if(alerts.some(t=>/抽奖.*失败|发起失败/.test(t)))return {ok:false,message:'新标签页提示抽奖失败，本次不重试。'};
      if(!findLotteryPanel())return {ok:true,clickedAt:Date.now(),closed:true,autofilled:af.changed,message:`${directPrefix}新标签页抽奖窗口已关闭，按已发起处理。`};
    }
    const closed=await closeLotteryPanel();
    return {ok:false,uncertain:true,closed,message:closed?'新标签页无法确认抽奖结果，已关闭抽奖窗口；请人工检查。':'新标签页无法确认抽奖结果，不重试。'};
  }
  async function execute(m){
    if(busy)throw Error('页面正在处理上一项操作，本次已取消。');
    if(!armed||m.token!==armed.token||Date.now()>armed.expires||m.boot!==boot)throw Error('本场操作授权已过期，已停止。请重新核验。');
    const epoch=cancelEpoch;const valid=()=>{const l=liveInfo();return armed&&epoch===cancelEpoch&&Date.now()<armed.expires&&l.live==='live'&&l.startLabel===armed.startLabel;};
    const settledValid=async(ms=500)=>{if(valid())return true;const end=Date.now()+ms;while(Date.now()<end){await sleep(100);if(valid())return true;}return false;};
    if(!valid())throw Error('直播状态或本场标识失效，已停止。');
    busy=true;
    try{
      if(m.kind==='lottery-open'){
        const pending=docs().some(doc=>[...doc.querySelectorAll('span,div,p')].some(e=>!e.childElementCount&&/^(抽奖进行中|等待开奖|尚未开奖)$/.test(label(e))&&visible(e)));
        if(pending)return {ok:false,message:'上一场抽奖尚未结束，本次未打开抽奖窗口。'};
        const hadPanel=!!findLotteryPanel();
        if(!hadPanel){
          const opened=await openLotteryPanel();
          if(opened.error)return {ok:false,message:opened.error};
        }
        const l=lotterySnapshot(),panel=findLotteryPanel();
        const digest=panel&&l.ready?await hash(lotteryFields(panel.panel)):null;
        const closed=m.closeAfter&&!hadPanel?await closeLotteryPanel():false;
        return {ok:Boolean(digest),digest,ready:l.ready,opened:!hadPanel,closed,where:panel?.where||l.location||'none',message:digest?'':(l.reason||'无法读取抽奖配置。')};
      }
      if(m.kind==='lottery'){
        const deadline=()=>!m.deadline||Date.now()<m.deadline;
        const pending=docs().some(doc=>[...doc.querySelectorAll('span,div,p')].some(e=>!e.childElementCount&&/^(抽奖进行中|等待开奖|尚未开奖)$/.test(label(e))&&visible(e)));
        if(pending)return {ok:false,skipped:true,message:'上一场抽奖尚未结束，本次已跳过。'};
        const hadPanel=!!findLotteryPanel();let openedByUs=false;
        if(m.allowWrite&&armed.lotteryAccepted&&m.openIfClosed&&deadline()&&!hadPanel&&!finalVisible()){
          const opened=await openLotteryPanel();
          if(opened.error)return {ok:false,skipped:true,message:opened.error};
          openedByUs=opened.opened;
        }
        // If the drawer is still the untouched/default state (奖品名称 and
        // 奖品个数 both blank), fill the operator's confirmed default template
        // once, never overwrite a real user-entered prize. This runs only in a
        // live authorized lottery, after the deadline/safety checks.
        let lotteryAutofilled=false;
        if(m.allowWrite&&armed.lotteryAccepted){
          const beforeFill=findLotteryPanel();
          if(beforeFill){
            const af=await autoFillLotteryDefaults(beforeFill.panel);
            if(af.error){if(openedByUs)await closeLotteryPanel();return {ok:false,skipped:true,message:`自动补齐抽奖设置失败：${af.error}`};}
            if(af.changed){lotteryAutofilled=true;await sleep(260);}
          }
        }
        const l=lotterySnapshot();
        if(!l.ready&&!l.buttonDisabled){
          if(openedByUs)await closeLotteryPanel();
          return {ok:false,skipped:true,message:l.reason,autofilled:lotteryAutofilled};
        }
        if(!m.allowWrite){
          if(openedByUs)await closeLotteryPanel();
          return {ok:true,dry:true,message:'试运行：找到「确定发起」按钮及配置标签；没有点击。',autofilled:lotteryAutofilled};
        }
        if(!armed.lotteryAccepted)throw Error('抽奖尚未验收，禁止真实提交。');
        const panel=findLotteryPanel();
        const fields=panel&&lotteryFields(panel.panel);
        if(m.config&&(!fields||await hash(fields)!==m.config||lotteryFields(panel.panel)!==fields)){if(openedByUs)await closeLotteryPanel();return {ok:false,skipped:true,message:'千帆抽奖设置与启用时不同，本次未提交。请检查后重新启用。',autofilled:lotteryAutofilled};}
        if(!deadline()||!panel||!valid()){if(openedByUs)await closeLotteryPanel();return {ok:false,skipped:true,message:'抽奖窗口状态变化或已超过时限，本次未提交。',autofilled:lotteryAutofilled};}
        await ensureLotteryFilter(panel.panel);
        const prepared=await prepareLotteryButton(panel.button);
        if(!prepared.ok){
          if(openedByUs)await closeLotteryPanel();
          return {ok:false,skipped:true,message:prepared.reason,autofilled:lotteryAutofilled};
        }
        const button=panel.button;
        if(!deadline()||!valid()||!button.isConnected||disabled(button)){if(openedByUs)await closeLotteryPanel();return {ok:false,skipped:true,message:'抽奖窗口状态变化或已超过时限，本次未提交。',autofilled:lotteryAutofilled};}
        const before=lotteryFeedbackBefore();
        const clickedAt=Date.now();
        button.click();
        const autoPrefix=lotteryAutofilled?'已自动补齐模板并':'';
        for(let i=0;i<40;i++){await sleep(150);if(!valid())return {ok:false,uncertain:true,message:'提交后状态中断，无法确认结果，不重试。',autofilled:lotteryAutofilled};
          const alerts=lotteryFeedbackSince(before);const alertText=alerts.join(' · ');
          const pendingNow=docs().some(doc=>[...doc.querySelectorAll('span,div,p')].some(e=>!e.childElementCount&&/^(抽奖进行中|等待开奖|尚未开奖)$/.test(label(e))&&visible(e)));
          if(pendingNow)return {ok:true,clickedAt,closed:false,where:panel.where,autofilled:lotteryAutofilled,message:`${autoPrefix}抽奖页面已进入「等待开奖」，按已发起处理，不重试。`};
          if(/抽奖.*成功|成功.*抽奖|发起成功|抽奖已开始/.test(alertText)){
            const where=panel.where==='iframe'?'iframe 内':'当前页面';
            const closed=await closeLotteryPanel();
            return {ok:true,clickedAt,closed,where:panel.where,autofilled:lotteryAutofilled,message:`${autoPrefix}${closed?`抽奖页面确认发起成功，已自动关闭窗口（${where}）。`:`抽奖页面确认发起成功（${where}）。`}`};
          }
          if(/抽奖.*失败|发起失败/.test(alertText))return {ok:false,message:'页面提示发起失败，本次不重试。',autofilled:lotteryAutofilled};
          if(/请填写|请选择|请输入|不能为空|必填|请先/.test(alertText))return {ok:false,skipped:true,message:`抽奖页面校验未通过：${alertText.slice(0,120)}；本次未提交成功。`,autofilled:lotteryAutofilled};
          if(!findLotteryPanel())return {ok:true,clickedAt,closed:true,where:panel.where,autofilled:lotteryAutofilled,message:`${autoPrefix}提交后抽奖窗口已关闭，按已发起处理，不重试。`};
        }
        const lastAlerts=lotteryFeedbackSince(before).join(' · ').slice(0,160);
        const closed=await closeLotteryPanel();
        return {ok:false,uncertain:true,closed,autofilled:lotteryAutofilled,message:`${closed?'无法确认抽奖结果，已关闭抽奖窗口避免影响语音控制；请人工检查结果。':'无法确认抽奖是否成功，为避免重复发起，已停止重试。'}${lastAlerts?` 页面提示：${lastAlerts}`:''}`};
      }
      const matched=productRow(m.product);
      if(!matched||matched.p.id!==m.product.id||matched.p.seq!==m.product.seq||!matched.p.name)return {ok:false,skipped:true,message:`商品列表已刷新：${m.product.seq}号的编号/名称对不上，本次未点击。`};
      const {row,p}=matched,b=buttons(row);
      if(m.kind==='switch'){
        if(b.explain.length!==1)return {ok:false,skipped:true,message:`${p.seq}号讲解按钮${b.explain.length?'不唯一':'未读到'}，本次未点击。`};
        const explain=b.explain[0];
        if(explaining(explain))return {ok:true,already:true,dry:!m.allowWrite,message:`${p.seq}号已在讲解，未点击。`};
        if(!m.allowWrite)return {ok:true,dry:true,message:`试运行：讲解${p.seq}号，未点击。`};
        if(!armed.productsAccepted)throw Error('商品点击尚未验收，禁止真实操作。');
        if(m.deadline&&Date.now()>=m.deadline)return {ok:true,dry:true,message:'单次商品授权已过期，未点击。'};
        // Do not scroll before clicking: rows() already contains only visible
        // rows, and scrollIntoView can detach/reorder Ant rows, causing a false
        // "不在原位置" even though the target never moved.
        let current=row.isConnected?{row,p}:productRow(m.product);
        for(let i=0;!current&&i<3;i++){await sleep(100);current=productRow(m.product);}
        if((!current||current.p.id!==m.product.id||current.p.seq!==m.product.seq)&&row.isConnected){
          const oldExplain=buttons(row).explain;
          if(oldExplain.length===1&&explaining(oldExplain[0]))return {ok:true,already:true,message:`${p.seq}号已在讲解，未点击。`};
        }
        if(!valid()||!current||current.p.id!==m.product.id||current.p.seq!==m.product.seq)return {ok:false,skipped:true,message:`${m.product.seq}号已不在当前列表，本次未点击。`};
        const freshRow=current.row,latestExplain=buttons(freshRow).explain[0];
        if(!latestExplain||!/^(讲解|开始讲解)$/.test(label(latestExplain)))return {ok:false,skipped:true,message:'商品讲解状态已变化，本次未点击。'};
        const clickedAt=Date.now();
        latestExplain.click();
        // Start following the new product immediately after the click; do not
        // wait for the whole state-confirmation loop before moving the screen.
        try{freshRow.scrollIntoView({block:'center',behavior:'instant'});}catch{}
        for(let i=0;i<20;i++){
          if(i)await sleep(100);
          if(!await settledValid())return {ok:false,uncertain:true,message:'点击后页面状态中断。请在中控检查结果。'};
          let confirmedRow=freshRow;
          if(!freshRow.isConnected){
            const updated=rows().filter(candidate=>{const data=rowData(candidate);return data.seq&&(data.seq===p.seq||data.id===p.id);});
            if(updated.length!==1)continue;
            confirmedRow=updated[0];
          }
          const data=rowData(confirmedRow);
          if(data.id!==p.id||data.seq!==p.seq)continue;
          const next=buttons(confirmedRow);
          if(next.explain.length===1&&explaining(next.explain[0])){
            // Scroll only AFTER the click is confirmed. Scrolling before the
            // click caused false "不在原位置"; scrolling now makes the page
            // follow the selected product without invalidating the target.
            try{confirmedRow.scrollIntoView({block:'center',behavior:'instant'});}catch{}
            let card=null;try{card=cardButton(confirmedRow);}catch{}
            return {ok:true,clickedAt,cardAutomaticallyShown:Boolean(card&&cardState(card)==='cooling')};
          }
        }
        return {ok:false,uncertain:true,message:'讲解后无法确认讲解状态，已停止；不会重复点击。'};
      }
      // Repeated card loop: only click when the explain state is still active and
      // the card action is ready. Cooling/disabled/missing are benign waits, not
      // errors, so the background loop can retry without tearing down listening.
      if(b.explain.length!==1||!explaining(b.explain[0]))return {ok:false,skipped:true,reason:'explain-ended',message:`${p.seq}号已不在讲解，停止该商品循环。`};
      if(Date.now()-lastCardClickAt<1500)return {ok:true,waiting:true,reason:'card-lock'};
      const card=cardButton(row);
      if(!card)return {ok:true,waiting:true,reason:'card-button-missing'};
      const state=cardState(card);
      if(state==='cooling')return {ok:true,waiting:true,reason:'card-cooling'};
      if(state!=='ready'||disabled(card))return {ok:true,waiting:true,reason:'card-disabled'};
      if(!m.allowWrite)return {ok:true,dry:true,message:`试运行：应弹卡${p.seq}号，未点击。`};
      if(!armed.productsAccepted)throw Error('商品点击尚未验收，禁止真实操作。');
      // Do not scroll into view here either: rows()/cardButton already require
      // visible controls, and scrolling can make the row identity check fail.
      if(m.deadline&&Date.now()>=m.deadline)return {ok:true,dry:true,message:'单次商品授权已过期，未点击。'};
      const current=row.isConnected?{row,p}:productRow(m.product);
      const liveExplain=current?buttons(current.row).explain:[];
      if(!valid()||!current||current.p.id!==m.product.id||current.p.seq!==m.product.seq||liveExplain.length!==1||!explaining(liveExplain[0]))return {ok:false,skipped:true,reason:'card-changed',message:`${m.product.seq}号已停止讲解或被切换，本次弹卡已取消，没有误点。`};
      const freshCard=cardButton(current.row);
      if(!freshCard||cardState(freshCard)!=='ready'||disabled(freshCard))return {ok:true,waiting:true,reason:'card-changed'};
      const clickedAt=Date.now();lastCardClickAt=clickedAt;
      try{freshCard.click();}catch{return {ok:false,transient:true,message:'点击弹卡按钮失败，稍后重试。'};}
      for(let i=0;i<12;i++){
        if(i)await sleep(100);
        if(!await settledValid())return {ok:false,uncertain:true,message:'弹卡后页面状态中断，请在中控检查。'};
        if(!current.row.isConnected)break;
        const again=cardButton(current.row);
        if(!again||cardState(again)!=='ready')return {ok:true,clickedAt};
      }
      return {ok:true,clickedAt,unconfirmed:true};
    }finally{busy=false;}
  }
  const runtimeAlive=()=>{try{return Boolean(chrome.runtime?.id);}catch{return false;}};
  function stopHeartbeat(){if(heartbeat){clearInterval(heartbeat);heartbeat=null;}}
  function startHeartbeat(){
    if(heartbeat)return;
    heartbeat=setInterval(()=>{
      if(!runtimeAlive()){stopHeartbeat();stopPort();return;}
      // A single failed send can mean the MV3 worker is restarting. Keep the
      // timer alive so the next message wakes it instead of silently disarming.
      chrome.runtime.sendMessage({to:'background',type:'heartbeat',boot}).catch(()=>{});
    },1000);
  }
  function stopPort(){try{port?.disconnect();}catch{}port=null;}
  function startPort(){
    if(port||!runtimeAlive())return;
    try{
      port=chrome.runtime.connect({name:'qf-keepalive'});
      port.onMessage.addListener(()=>{});
      port.onDisconnect.addListener(()=>{
        port=null;
        if(watching&&runtimeAlive())setTimeout(startPort,800);
      });
      port.postMessage({type:'ping',boot,at:Date.now()});
    }catch{port=null;if(watching)setTimeout(startPort,800);}
  }
  function commentBoxInfo(){
    const inputs=[...document.querySelectorAll('textarea,input[type="text"],[contenteditable="true"]')].filter(visible)
      .filter(e=>!e.disabled&&!e.readOnly);
    const scored=inputs.map(e=>{
      const hint=`${e.getAttribute('placeholder')||''} ${e.getAttribute('aria-label')||''}`;
      let score=0;
      if(/发送消息|发送评论|说点什么|评论/.test(hint))score+=6;
      if(/Enter/i.test(hint))score+=3;
      let p=e.parentElement;for(let d=0;d<5&&p;d++,p=p.parentElement){if(/发送|评论/.test(clean(p).slice(0,120)))score+=1;}
      return {e,score};
    }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score);
    if(!scored.length)return null;
    const e=scored[0].e;let btn=null;
    for(let p=e.parentElement,d=0;d<6&&p&&!btn;d++,p=p.parentElement){
      const bs=[...p.querySelectorAll('button,[role="button"]')].filter(visible)
        .filter(b=>/^(?:发送|发送消息|发送评论)$/.test(clean(b))||/发送/.test(b.getAttribute('aria-label')||''));
      if(bs.length)btn=bs[0];
    }
    return {e,btn};
  }
  async function sendComment(text){
    const box=commentBoxInfo();if(!box?.e)return {ok:false,reason:'未找到评论输入框'};
    const e=box.e;if(!box.btn)return {ok:false,reason:'未找到评论发送按钮'};
    const current=('value'in e?e.value:e.textContent||'').trim();
    // Never overwrite the operator's own draft. But if the box still contains
    // one of OUR two auto-comment texts (the page does not clear it after send),
    // it is stale, not a draft — let the next scheduled comment replace it.
    const staleAuto=/^(?:买二送一（仅限当天）：直间买任意两款送福袋|第一次来的宝贝点点关注)/.test(current);
    if(current&&!staleAuto)return {ok:false,reason:'评论输入框里已有内容，未覆盖。'};
    try{
      e.focus();
      const write=value=>{
        if(e.isContentEditable){e.textContent=value;e.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:value}));}
        else{
          const proto=e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
          const setter=Object.getOwnPropertyDescriptor(proto,'value')?.set;
          if(setter)setter.call(e,value);else e.value=value;
          e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));
        }
      };
      write(text);
      await sleep(120);box.btn.click();await sleep(280);
      // If the page kept our text in the box, clear it so it cannot block the
      // next scheduled comment forever. Only clear when it is still OUR text.
      const after=('value'in e?e.value:e.textContent||'').trim();
      if(after===text.trim()){write('');await sleep(60);}
      return {ok:true};
    }catch(error){return {ok:false,reason:String(error?.message||error).slice(0,80)};}
  }
  // One shared DOM mutation queue for switch/card/lottery/comment. Background
  // already avoids scheduling comments during an active product task; this is
  // the last-line guard so a voice switch arriving mid-comment WAITS (not fails).
  let actionChain=Promise.resolve();
  function serialAction(fn){const next=actionChain.then(fn,fn);actionChain=next.catch(()=>{});return next;}
  chrome.runtime.onMessage.addListener((m,sender,reply)=>{
    if(sender.id!==chrome.runtime.id||m?.to!=='content')return;
    if(m.type==='ping'){reply({ok:true,boot,version:QF_VERSION});return;}
    if(m.type==='stop'){armed=null;cancelEpoch++;watching=false;stopHeartbeat();stopPort();reply({ok:true});return;}
    (async()=>{
      if(m.type==='send-comment')return await serialAction(()=>sendComment(String(m.text||'')));
      if(m.type==='snapshot')return {ok:true,data:await snapshot(!!m.full,!!m.lottery)};
      if(m.type==='data-probe'){const probe=await probeWithSkuTab();return {ok:true,at:Date.now(),rows:probe.rows,bySku:probe.bySku,debug:{...lastProbeDebug,bySku:probe.bySku?.length||0}};}
      if(m.type==='explain-state')return {ok:true,rows:rows().map(row=>{const p=rowData(row),b=buttons(row);return {id:p.id,seq:p.seq,explaining:b.explain.some(explaining)};}).filter(x=>x.explaining)};
      if(m.type==='lottery-config'){
        const panel=findLotteryPanel();
        const fields=panel&&lotterySnapshot().ready?lotteryFields(panel.panel):null;
        return {ok:true,digest:fields?await hash(fields):null};
      }
      if(m.type==='watch'){watching=true;startHeartbeat();startPort();return{ok:true};}
      if(m.type==='unwatch'){watching=false;stopHeartbeat();stopPort();armed=null;cancelEpoch++;return{ok:true};}
      if(m.type==='arm'){
        const version=cancelEpoch;
        const s=await snapshot();
        if(version!==cancelEpoch||s.live!=='live'||s.account!==m.account||s.startLabel!==m.startLabel){
          throw Error('当前页面核验失败，未授权。');
        }
        armed={...m,expires:Date.now()+Math.min(120000,Math.max(4000,Number(m.ttl)||4000))};
        return {ok:true};
      }
      if(m.type==='execute')return await serialAction(()=>execute(m));
      if(m.type==='lottery-direct')return await serialAction(()=>lotteryDirect(m));
      return {ok:false};
    })().then(reply,e=>reply({ok:false,message:e.message}));return true;
  });
  globalThis.__QF_HELPER__={boot};
  // Also callable from chrome.scripting.executeScript({allFrames:true}) so data
  // probes can discover tables inside same-origin/cross-origin iframes where the
  // top-frame `tabs.sendMessage(...frameId:0)` cannot see them.
  globalThis.__QF_PROBE__=async()=>{const probe=await probeWithSkuTab();return {ok:true,at:Date.now(),rows:probe.rows,bySku:probe.bySku,debug:{...lastProbeDebug,bySku:probe.bySku?.length||0}};};
  let productObserver=null,productTimer=null;
  function hasGoodsCard(node){
    try{return node?.nodeType===1&&(node.matches?.('.goods-card')||Boolean(node.querySelector?.('.goods-card')));}catch{return false;}
  }
  function touchesGoodsCard(record){
    if([...record.addedNodes,...record.removedNodes].some(hasGoodsCard))return true;
    const target=record.target?.nodeType===1?record.target:record.target?.parentElement;
    try{return Boolean(target?.closest?.('.goods-card'));}catch{return false;}
  }
  function startProductObserver(){
    if(productObserver)return;
    productObserver=new MutationObserver(records=>{
      if(!records.some(touchesGoodsCard))return;
      clearTimeout(productTimer);
      productTimer=setTimeout(()=>{if(runtimeAlive())chrome.runtime.sendMessage({to:'background',type:'products-changed',boot}).catch(()=>{});},350);
    });
    productObserver.observe(document.body||document.documentElement,{childList:true,subtree:true,characterData:true});
  }
  startProductObserver();
})();
