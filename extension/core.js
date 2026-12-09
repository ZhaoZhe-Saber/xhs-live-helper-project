// Pure domain logic; never talks to Chrome or clicks a page.
export const TZ='Asia/Shanghai';
export const normalize=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[\s，。！？、；：,.!?;:"'“”‘’（）()]/g,'');
// Every speakable label of one product: full name, the single "main" alias and
// the extra aliases. Keeping this in one place stops parse/match/conflict
// checks from silently drifting apart (mainAlias used to be ignored).
const productLabels=p=>[p.name,p.mainAlias,...(p.aliases||[])].filter(Boolean);
export function chineseNumber(raw){
  const s=normalize(raw);if(/^\d{1,4}$/.test(s))return Number(s);
  if(!/^[零〇一二两三四五六七八九十百千]+$/.test(s))return null;
  const digits={'零':0,'〇':0,'一':1,'二':2,'两':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9};
  if(!/[十百千]/.test(s))return Number([...s].map(c=>digits[c]).join(''));
  let total=0,n=0,last=10000;
  for(const c of s){if(c in digits){n=digits[c];continue;}const u={十:10,百:100,千:1000}[c];if(u>=last)return null;total+=(n||1)*u;n=0;last=u;}
  const v=total+n;return v<=9999?v:null;
}
export function productConflicts(products){
  const seq=new Set(),ids=new Set(),aliases=new Map(),errors=[];
  for(const p of products){
    if(!Number.isInteger(p.seq)||p.seq<1||!p.id||!p.name)errors.push('商品字段不完整，请刷新商品列表。');
    if(seq.has(p.seq)||ids.has(p.id))errors.push('商品序号或ID重复，已禁止操作，请刷新商品列表。');
    seq.add(p.seq);ids.add(p.id);
    for(const a of new Set(productLabels(p).map(normalize).filter(Boolean))){
      if(aliases.has(a)&&aliases.get(a)!==p.id)errors.push(`简称「${a}」对应多个商品，请修改简称。`);
      aliases.set(a,p.id);
    }
  }return [...new Set(errors)];
}
export function parseCommand(raw,products,{preview=false}={}){
  const s=normalize(raw);
  const controls={'暂停弹卡':'pause','恢复弹卡':'resume','停止自动操作':'stop'};
  if(controls[s])return {type:controls[s],text:s};
  const m=s.match(/^(?:切换到|换到|切到|换)(.+)$/);
  if(!s||(!m&&!preview))return {type:'none',reason:'no-action'};
  const target=(!m||preview&&products.some(p=>productLabels(p).some(a=>normalize(a)===s)))?s:m[1];
  const num=target.match(/^([0-9零〇一二两三四五六七八九十百千]+)(?:号(?:链接)?)?$/);
  let matches;
  if(num){const n=chineseNumber(num[1]);matches=products.filter(p=>p.seq===n);if(!matches.length)return {type:'none',reason:'missing-number',number:n};}
  else {
    matches=products.filter(p=>productLabels(p).some(a=>normalize(a)===target));
    const numbered=new Set(matches.filter(p=>p.id&&Number.isInteger(p.seq)&&p.seq>0).map(p=>p.id));
    matches=matches.filter(p=>p.seq||!numbered.has(p.id));
  }
  if(matches.length!==1)return {type:'none',reason:matches.length?'ambiguous':'no-match'};
  const {id,seq,name}=matches[0];
  if(!id||!Number.isInteger(seq)||seq<1||!name)return {type:'none',reason:'incomplete-product',number:seq};
  // A pinned/hot card may show the same item without a link number. It is
  // not an addressable row. Two numbered rows must never share an ID.
  if(products.some(p=>p!==matches[0]&&Number.isInteger(p.seq)&&p.seq>0&&(p.id===id||p.seq===seq)))return {type:'none',reason:'ambiguous'};
  return {type:'switch',product:{id,seq,name},text:s};
}
export function commandHint(result){
  switch(result.reason){
    case 'missing-number':return `已听到换到${result.number}号，当前中控列表未读到这个编号。请在中控显示该商品。`;
    case 'incomplete-product':return `已识别商品口令，${result.number?`${result.number}号`:'目标商品'}缺少编号、名称或商品ID，已跳过。`;
    case 'ambiguous':return '商品编号、ID或简称重复，已跳过。请核对中控商品或改用唯一简称。';
    default:return '没有匹配到商品。请核对「最近商品指令」，或请主播改说「换到 X 号」。';
  }
}
export class Deduper{
  constructor(){this.last='';this.at=0;}
  accept(cmd,now=Date.now()){if(cmd.type==='none')return false;const key=[cmd.type,cmd.product?.id,cmd.product?.seq].join(':');if(this.last===key&&now-this.at<3500)return false;this.last=key;this.at=now;return true;}
}
export function suggestAliases(name){
  const clean=String(name).replace(/^[a-zA-Z0-9·.\s]+/,'').replace(/[，,。；;].*$/,'').trim();
  const words=[...clean.matchAll(/[\u4e00-\u9fff]{2,8}/g)].map(m=>m[0]);
  return [...new Set([clean.slice(0,5),clean.slice(-3),clean.slice(-2),...words.filter(w=>w.length>=3&&w.length<=5),...['银链','锁骨链','耳环','耳钉','项链','手链','戒指'].filter(w=>clean.includes(w))].filter(w=>w&&w.length>=2&&w.length<=5))].slice(0,6);
}
// Conflict report used when the popup saves aliases. Auto-suggested labels are
// derived from the product name, so duplicates among them must never block a
// save (two products ending in 「耳环」 both get that suggestion). Only values a
// human typed still count as conflicts.
export function aliasConflicts(items){
  const owner=new Map(),errors=[];
  for(const p of items){
    if(!p.id)continue;
    const auto=new Set(suggestAliases(p.name||'').map(normalize));
    for(const value of [p.mainAlias,...(p.aliases||[])]){
      if(!value)continue;
      const key=normalize(value);
      if(auto.has(key))continue;
      const current=owner.get(key);
      if(current&&current!==p.id)errors.push(`简称「${value}」在不同商品间重复，请修改。`);
      else owner.set(key,p.id);
    }
  }
  return [...new Set(errors)];
}
function soundGroup(c){return /[菱玲铃灵]/.test(c)?'L':/[烬近尽进金]/.test(c)?'J':/[雏除厨初]/.test(c)?'CH':/[菊局橘]/.test(c)?'JU':/[花华画]/.test(c)?'H':/[秋丘球]/.test(c)?'Q':c;}
function phraseScore(text,label){
  if(text.includes(label))return 1;
  const chars=[...text].filter(c=>/[\u4e00-\u9fff]/.test(c));let best=0;
  for(let n=Math.max(2,label.length-1);n<=Math.min(chars.length,label.length+1);n++)for(let i=0;i+n<=chars.length;i++){
    const a=chars.slice(i,i+n),b=[...label],dp=Array.from({length:a.length+1},(_,x)=>[x,...Array(b.length).fill(0)]);
    for(let j=0;j<=b.length;j++)dp[0][j]=j;
    for(let x=1;x<=a.length;x++)for(let y=1;y<=b.length;y++){const cost=a[x-1]===b[y-1]?0:soundGroup(a[x-1])===soundGroup(b[y-1])?.35:1;dp[x][y]=Math.min(dp[x-1][y]+1,dp[x][y-1]+1,dp[x-1][y-1]+cost);}
    best=Math.max(best,1-dp[a.length][b.length]/Math.max(a.length,b.length));
  }
  return best;
}
export function matchProductText(raw,products){
  const text=normalize(raw),hits=[];
  for(const p of products){if(!p.id||!Number.isInteger(p.seq)||p.seq<1||!p.name)continue;const labels=productLabels(p).map(normalize).filter(s=>s.length>=3);const score=Math.max(...labels.map(l=>phraseScore(text,l)),0);if(score>=.78)hits.push({product:p,score,mode:score===1?'exact':'near'});}
  hits.sort((a,b)=>b.score-a.score);if(!hits.length)return {type:'none',reason:'no-match',text};if(hits.length>1&&hits[0].score-hits[1].score<.12)return {type:'none',reason:'ambiguous',text,candidates:hits.slice(0,3)};return {type:'switch',product:{id:hits[0].product.id,seq:hits[0].product.seq,name:hits[0].product.name},text,score:hits[0].score,mode:hits[0].mode};
}
export function defaultRules(){return ['19:00','20:00','21:00','22:00'].map((time,i)=>({id:'default-'+i,days:[0,1,2,3,5,6],time,enabled:true}));}
export function validateRules(rules){
  if(!Array.isArray(rules)||rules.length>100)throw Error('最多100条时间规则。');
  const ids=new Set();for(const r of rules){if(typeof r.id!=='string'||ids.has(r.id)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time)||!Array.isArray(r.days)||r.days.some(d=>!Number.isInteger(d)||d<0||d>6))throw Error('星期或时间不正确，请检查后保存。');ids.add(r.id);}return rules;
}
export function occurrences(rules,from,to){
  validateRules(rules);if(to<from)return [];
  const day=86400000,offset=8*3600000,base=Math.floor((from+offset)/day)*day-offset;
  const out=new Map();for(let start=base;start<=Math.min(to,base+8*day);start+=day){
    const weekday=new Date(start+offset).getUTCDay();
    for(const r of rules){if(!r.enabled||!r.days.includes(weekday))continue;const[h,m]=r.time.split(':').map(Number),at=start+h*3600000+m*60000;
      if(at>from&&at<=to)out.set(at,{at,ruleId:r.id,slot:new Date(at+offset).toISOString().slice(0,16)});
    }
  }return [...out.values()].sort((a,b)=>a.at-b.at);
}
export const nextSlots=(rules,now=Date.now())=>occurrences(rules,now,now+8*86400000).slice(0,12);
export class Clock{
  constructor(now){this.last=now;}
  due(rules,now){const before=this.last;this.last=now;if(now<before)return [];
    return occurrences(rules,before,now).map(x=>({...x,missed:now-before>5000||now-x.at>=5000}));}
}
// Cancellation never steals a held lock. Emergency stop invalidates the epoch;
// the running task unwinds before another is permitted to acquire it.
export class TaskQueue{
  constructor(){this.generation=0;this.stopEpoch=0;this.activeKind=null;this.busy=false;this.pendingSwitch=null;this.pendingLottery=null;this.current=null;this.paused=false;this.running=false;}
  start(){if(this.busy)throw Error('上一次操作正在停止，请稍后。');this.generation++;this.running=true;this.paused=false;}
  stop(){this.stopEpoch++;this.generation++;this.running=false;this.current=null;this.pendingSwitch=null;this.pendingLottery=null;}
  switchTo(p){if(!this.running)return;this.pendingSwitch=p;this.current=null;this.generation++;}
  lottery(job){if(!this.running)return false;if(this.pendingLottery)return false;this.pendingLottery=job;return true;}
  async pump(run){if(this.busy||!this.running)return;let task;
    if(this.pendingLottery){task={kind:'lottery',job:this.pendingLottery};this.pendingLottery=null;}
    else if(this.pendingSwitch){task={kind:'switch',product:this.pendingSwitch};this.pendingSwitch=null;}
    else if(this.current&&!this.paused)task={kind:'card',product:this.current};else return;
    const generation=this.generation,stopEpoch=this.stopEpoch;this.busy=true;this.activeKind=task.kind;
    const cancelled=()=>!this.running||stopEpoch!==this.stopEpoch||(task.kind!=='lottery'&&generation!==this.generation);
    try{const result=await run(task,cancelled);if(task.kind==='switch'&&!cancelled()&&result?.ok&&!result?.dry)this.current=task.product;return result;}
    finally{this.busy=false;this.activeKind=null;}
  }
}
export function gate(binding,session,control,screen,now=Date.now()){
  if(!binding||!session)return '请先绑定并确认本场直播。';
  if(!control||now-control.at>4000||!screen||now-screen.at>4000)return '页面连接已中断或超时，自动操作已停止。请重新核验本场。';
  if(!control.account||control.account!==binding.account)return '当前账号无法确认或与绑定不符，已停止。请检查账号。';
  if(screen.room!==session.room||control.startLabel!==session.startLabel)return '直播场次发生变化，已停止。请重新核验本场。';
  if(control.live!=='live'||screen.live!=='live')return '无法确认正在直播，自动操作已停止。请查看直播状态。';
  if(session.account!==binding.account)return '本场账号核验失效，请重新确认。';
  if((session.controlBoot&&control.boot!==session.controlBoot)||(session.screenBoot&&screen.boot!==session.screenBoot))return '页面已刷新，请重新确认本场。';
  return null;
}
export function recoverLedger(ledger){
  let recovered=0;
  for(const item of Object.values(ledger)){
    if(!['claimed','dispatched'].includes(item.status))continue;
    item.status='uncertain-recovered';
    item.message='浏览器或扩展已重启。请检查千帆结果，本次不会补发。';
    recovered++;
  }
  return recovered;
}
