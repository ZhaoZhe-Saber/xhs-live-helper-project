import {test} from 'node:test';import assert from 'node:assert/strict';
import {chineseNumber,parseCommand,productConflicts,Deduper,defaultRules,nextSlots,occurrences,Clock,TaskQueue,isActiveProductSwitch,gate,recoverLedger,matchProductText,canCommitPartial,triggerRank,commandHint,buildTalkTrackBrief,buildMultiTalkTrackBrief,correctTalkTranscripts,suggestAliases,suggestAliasInfo,aliasConflicts,mergePlatformCumulative,applyPlatformTotals,summarizeAnalytics,aggregateAnalytics,analyticsCsv,classifyHotProducts} from '../extension/core.js';
const products=[{seq:19,id:'silver19',name:'RORF轻奢复古银色锁骨链',aliases:['银链','复古银链']},{seq:35,id:'ear35',name:'复古耳环',aliases:['耳环']}];
for(const[s,v]of Object.entries({'十九':19,'三十五':35,'一百零二':102,'二〇二':202,'两百':200,'19':19,'十':10,'九百九十九':999}))test('数字 '+s,()=>assert.equal(chineseNumber(s),v));
for(const text of ['换到19号','换到十九号','换到银链','换到复古银链'])test('有效口令 '+text,()=>assert.equal(parseCommand(text,products).product?.id,'silver19'));
for(const text of ['不要换到19号','换到19号或者35号','恢复弹性很好','先别暂停弹卡','今天19号天气不错','银链','十九号','切到复古银链'])test('不误触 '+text,()=>assert.equal(parseCommand(text,products).type,'none'));
for(const text of ['换银链很好看','家人们看过来这款复古银链真的很好看','把复古银链换一下','这个银链换一下','这款银链给大家看一下'])test('无【换到】不触发 '+text,()=>assert.equal(parseCommand(text,products).type,'none'));
for(const text of ['换到银链很好看','家人们看过来换到复古银链真的很好看','把换到复古银链换一下','这个换到银链换一下','换到这款银链给大家看一下'])test('连续【换到】可提取 '+text,()=>assert.equal(parseCommand(text,products).type,'switch'));
for(const text of ['这款复古耳环好看','主播说银链挺好看','这个项链搭配刚才的某某耳环很好看','看起来这款银链很好看'])test('长句纯陈述不触发 '+text,()=>assert.equal(parseCommand(text,products).type,'none'));
test('简称冲突阻断',()=>{const p=[...products,{seq:3,id:'another',name:'另一条链',aliases:['银链']}];assert.ok(productConflicts(p).length);assert.equal(parseCommand('换到银链',p).type,'none');});
test('完整商品名',()=>assert.equal(parseCommand('换到RORF轻奢复古银色锁骨链',products).product.id,'silver19'));
const mainAliasProducts=[{seq:19,id:'silver19',name:'RORF轻奢复古银色锁骨链',mainAlias:'菱花烬语',aliases:['复古银链']},{seq:35,id:'ear35',name:'复古耳环',mainAlias:'小雏菊',aliases:['耳环']}];
test('主简称参与口令解析与文字预览',()=>{
  assert.equal(parseCommand('换到菱花烬语',mainAliasProducts).product?.id,'silver19');
  assert.equal(parseCommand('换到小雏菊',mainAliasProducts).product?.id,'ear35');
  assert.equal(parseCommand('换到菱花烬语',mainAliasProducts,{preview:true}).product?.id,'silver19');
});
test('主简称参与近似匹配',()=>{const r=matchProductText('换菱花尽语',mainAliasProducts);assert.equal(r.type,'switch');assert.equal(r.product.id,'silver19');assert.ok(['exact','near','pinyin'].includes(r.mode));});
test('主简称重复取最新编号',()=>{const dup=[{seq:1,id:'a',name:'甲',mainAlias:'小雏菊',aliases:[]},{seq:2,id:'b',name:'乙',mainAlias:'小雏菊',aliases:[]}];assert.equal(parseCommand('换到小雏菊',dup).product?.seq,2);assert.equal(matchProductText('换到小雏菊',dup).product?.seq,2);});
test('RORF核心词简称提取',()=>{
  assert.equal(suggestAliases('RORF·浅翠心屿爱心轻奢气质感镂空镶钻毛衣链女款精致小巧百搭通勤首饰')[0],'浅翠心屿');
  assert.equal(suggestAliases('RORF·秋日小雏菊轻奢气质感复古雏菊耳钉女款精致小巧百搭耳饰')[0],'秋日小雏菊');
  assert.equal(suggestAliases('RORF·浅翠心屿')[0],'浅翠心屿');
  assert.equal(suggestAliases('RORF·秋日小雏菊')[0],'秋日小雏菊');
  assert.equal(suggestAliases('rorf·浅翠心屿爱心轻奢气质感')[0],'浅翠心屿');
  assert.equal(suggestAliases('RORF 浅翠心屿爱心轻奢气质感')[0],'浅翠心屿');
  assert.equal(suggestAliases('RORF-浅翠心屿爱心轻奢气质感')[0],'浅翠心屿');
  assert.equal(suggestAliases('RORF.浅翠心屿爱心轻奢气质感')[0],'浅翠心屿');
  const review=suggestAliasInfo('RORF·甲乙丙丁戊己庚');
  assert.equal(review.main,'甲乙丙丁');assert.equal(review.needsReview,true);
  assert.equal(suggestAliases('RORF·【7折清仓】红运小马手链红绳编织细手绳')[0],'红运小马');
  assert.equal(suggestAliases('RORF·【5折清仓】红运小马项链女生肖马上有钱')[0],'红运小马');assert.equal(suggestAliases('RORF·星光轨迹珍珠耳钉镶钻设计感小众高级感耳饰女')[0],'星光轨迹');assert.equal(suggestAliases('RORF·蝶结礼物复古蝴蝶结蕾丝镂空耳钉女精致优雅气质百搭小众耳饰')[0],'蝶结礼物');
});
test('非RORF商品名保留兜底建议',()=>{
  const suggested=suggestAliases('复古银链19号项链');
  assert.ok(suggested.length>=1);assert.ok(suggested.some(item=>item.includes('银链')));
});
test('换到编号带后缀和近音简称都能命中',()=>{
  const suffix=[{seq:19,id:'silver19',name:'RORF细语流苏',mainAlias:'细语流苏',aliases:[]}];
  assert.equal(parseCommand('换到19号链接',suffix).product.seq,19);
  assert.equal(parseCommand('换到信语流苏',suffix).product.seq,19);
  assert.equal(parseCommand('换到细语流苏',suffix).product.seq,19);
  const many=[{seq:41,id:'daisy',name:'RORF秋日小雏菊',mainAlias:'秋日小雏菊',aliases:[]},{seq:102,id:'lace',name:'RORF咖金蕾丝复古镂空蕾丝排钻耳钉',mainAlias:'咖金蕾丝',aliases:[]},{seq:3,id:'iris',name:'RORF鸢尾水滴',mainAlias:'鸢尾水滴',aliases:[]}];
  assert.equal(parseCommand('换到佳金蕾丝',many).product.seq,102);
  assert.equal(parseCommand('换到咖金蕾丝',many).product.seq,102);assert.equal(parseCommand('换道咖金蕾丝',many).product.seq,102);
  const butterfly=[{seq:115,id:'bow',name:'RORF蝶结礼物复古蝴蝶结蕾丝镂空耳钉',mainAlias:'蝶结礼物',aliases:[]}];
  assert.equal(parseCommand('换到蝶结礼物',butterfly).product.seq,115);
  assert.equal(parseCommand('换到叠结礼物',butterfly).product.seq,115);
  const trio=[{seq:10,id:'cross',name:'RORF神秘十字轻奢',mainAlias:'神秘十字',aliases:[]},{seq:111,id:'fringe',name:'RORF细语流苏项链',mainAlias:'细语流苏',aliases:[]},{seq:27,id:'maple',name:'RORF金秋暖枫项链',mainAlias:'金秋暖枫',aliases:[]}];
  assert.equal(parseCommand('换到神秘十字',trio).product.seq,10);
  assert.equal(parseCommand('换到细语流苏',trio).product.seq,111);
  assert.equal(parseCommand('换到金秋暖风',trio).product.seq,27);
  const flower=[{seq:18,id:'flower',name:'RORF花甸藏珠',mainAlias:'花甸藏珠',aliases:[]}];
  assert.equal(parseCommand('花甸藏珠',flower).product.seq,18);
  assert.equal(parseCommand('十九号链接',products).product.seq,19);
  assert.equal(parseCommand('那我想想看到三号链接三号链接是还没有讲完',[{seq:3,id:'three',name:'鸢尾水滴',mainAlias:'鸢尾水滴',aliases:[]}]).product.seq,3);
  const four=[{seq:4,id:'four',name:'星坠织纹',mainAlias:'星坠织纹',aliases:[]}];
  assert.equal(parseCommand('社号链接',four).product.seq,4);
  assert.equal(parseCommand('四号链积',four).product.seq,4);
  assert.equal(parseCommand('金枝麦穗',[{seq:109,id:'wheat',name:'RORF金枝麦穗',mainAlias:'金枝麦穗',aliases:[]}]).product.seq,109);
  assert.equal(parseCommand('花甸藏珠',[{seq:18,id:'flower',name:'RORF花甸藏珠',mainAlias:'花甸藏珠',aliases:[]}]).product.seq,18);
  assert.equal(parseCommand('一百零三号的',[{seq:103,id:'ring',name:'RORF蕾丝金环',mainAlias:'蕾丝金环',aliases:[]}]).product.seq,103);
  assert.equal(parseCommand('万到浅翠心屿',[{seq:121,id:'jade',name:'RORF浅翠心屿',mainAlias:'浅翠心屿',aliases:[]}]).product.seq,121);
  assert.equal(parseCommand('换到次金环',[{seq:103,id:'ring',name:'RORF蕾丝金环',mainAlias:'蕾丝金环',aliases:[]}]).product.seq,103);
  assert.equal(parseCommand('换到那个翠雨猪类这个你们去一下',[{seq:113,id:'pearl',name:'RORF翠屿珠泪',mainAlias:'翠屿珠泪',aliases:[]}]).product.seq,113);
  assert.equal(parseCommand('换到钻向',[{seq:57,id:'drill',name:'RORF钻镶十字',mainAlias:'钻镶十字',aliases:[]}]).product.seq,57);
  assert.equal(parseCommand('换到难幸运气',[{seq:118,id:'lucky',name:'RORF圣诞幸运星',mainAlias:'圣诞幸运星',aliases:[]}]).product.seq,118);
  assert.equal(parseCommand('换套浅翠心屿',[{seq:121,id:'jade',name:'RORF浅翠心屿',mainAlias:'浅翠心屿',aliases:[]}]).product.seq,121);
  assert.equal(parseCommand('欢到花甸藏珠',flower).product.seq,18);
  assert.equal(parseCommand('环岛花店藏珠',flower).product.seq,18);
  assert.equal(parseCommand('缓到细语流苏',suffix).product.seq,19);
  const stars=[{seq:117,id:'star',name:'RORF星光轨迹',mainAlias:'星光轨迹',aliases:[]},{seq:118,id:'lucky',name:'RORF圣诞幸运星',mainAlias:'圣诞幸运星',aliases:[]}];
  assert.equal(parseCommand('换到星光轨迹',stars).product.seq,117);
  assert.equal(parseCommand('欢到星光轨迹',stars).product.seq,117);
  assert.equal(parseCommand('换到圣诞幸运星',stars).product.seq,118);
  assert.equal(parseCommand('环岛圣诞幸运星',stars).product.seq,118);
});
test('保存简称时默认建议不拦截，显式重名才拦截',()=>{
  const withDefaults=name=>{const s=suggestAliases(name);return{name,mainAlias:s[0]??'',aliases:s.slice(1)}};
  const auto=[{id:'a',seq:19,...withDefaults('RORF复古耳环')},{id:'b',seq:35,...withDefaults('RORF珍珠耳环')}];
  assert.deepEqual(aliasConflicts(auto),[]);
  const explicit=[{id:'a',seq:19,name:'甲',mainAlias:'',aliases:['银链']},{id:'b',seq:35,name:'乙',mainAlias:'',aliases:['银链']}];
  assert.equal(aliasConflicts(explicit).length,1);
  assert.equal(aliasConflicts([{id:'a',seq:1,name:'甲',mainAlias:'银链',aliases:[]},{id:'b',seq:2,name:'乙',mainAlias:'',aliases:['银链']}]).length,1);
});
test('显式简称与另一商品的自动建议同名不算冲突',()=>{
  const withDefaults=name=>{const s=suggestAliases(name);return{name,mainAlias:s[0]??'',aliases:s.slice(1)}};
  assert.deepEqual(aliasConflicts([{id:'a',seq:19,name:'甲',mainAlias:'',aliases:['耳环']},{id:'b',seq:35,...withDefaults('RORF珍珠耳环')}]),[]);
});
test('短句直匹配、长句需意图、同音错字可提取',()=>{
  for(const text of ['换到银链','换到十九号','换到RORF轻奢复古银色锁骨链','家人们看过来换到复古银链真的很好看']){
    const r=parseCommand(text,products);
    assert.equal(r.type,'switch',text);
    assert.equal(r.product.id,'silver19');
  }
  for(const text of ['换到耳还','换到耳环']){
    const r=parseCommand(text,[{seq:35,id:'ear35',name:'复古耳环',mainAlias:'耳环',aliases:[]}]);
    assert.equal(r.type,'switch',text);assert.equal(r.product.id,'ear35');
  }
  const bottle=[{seq:112,id:'bottle',name:'原味水瓶',mainAlias:'原味水瓶',aliases:['水瓶']}];
  for(const text of ['换到原位水平那你们可以看一下','换到原味水瓶看一下','换到原位水平']){
    const r=parseCommand(text,bottle);
    assert.equal(r.type,'switch',text);assert.equal(r.product.id,'bottle');
  }
  for(const text of ['这款原味水瓶可以看一下','我再说一遍原位水平']){
    assert.equal(parseCommand(text,bottle).type,'none',text);
  }
  assert.equal(parseCommand('这款手套好看',[{seq:35,id:'ear35',name:'复古耳环',mainAlias:'耳环',aliases:[]}]).type,'none');
  assert.equal(parseCommand('随便聊聊今天的天气',products).type,'none');
});
test('漏字长简称在祈使句中命中，陈述句拒绝',()=>{
  const daisy=[{seq:7,id:'daisy',name:'秋日小雏菊',mainAlias:'秋日小雏菊',aliases:[]}];
  assert.equal(parseCommand('换到秋日小雏',daisy).product.id,'daisy');
  assert.equal(parseCommand('换到秋日小雏菊看一下',daisy).product.id,'daisy');
  assert.equal(parseCommand('这款秋日小雏菊很好看',daisy).type,'none');
});
test('半句候选不允许短简称直接触发',()=>{
  assert.equal(parseCommand('银链',products,{partial:true}).type,'none');
  assert.equal(parseCommand('换到银链',products,{partial:true}).type,'switch');
  assert.equal(parseCommand('19号',products,{partial:true}).type,'none');
  assert.equal(parseCommand('换到19号',products,{partial:true}).type,'switch');
});
test('长句纯陈述在模糊匹配层也拒绝',()=>{
  assert.equal(matchProductText('这个项链搭配刚才的某某耳环很好看',products).reason,'statement');
  assert.equal(matchProductText('换菱花尽语',mainAliasProducts).type,'switch');
});
test('长句中的编号也能提取',()=>{
  const r=parseCommand('家人们我们看下这个然后换到112号链接给大家都上一波',[{seq:112,id:'a',name:'原味水瓶',mainAlias:'原味水瓶',aliases:['水瓶']}]);
  assert.equal(r.type,'switch');assert.equal(r.product.seq,112);
  assert.equal(parseCommand('今天19号，换到35号',products).product.seq,35);
});
test('文字预览也拒绝重名简称',()=>assert.equal(parseCommand('换到银链',[...products,{seq:3,id:'other',name:'另一件',aliases:['银链']}],{preview:true}).reason,'ambiguous'));
test('无编号热销卡不遮蔽同ID的可寻址商品；两个有编号的同ID商品仍拒绝',()=>{
  const duplicate={...products[0],seq:null};
  assert.equal(parseCommand('换到19号',[duplicate,...products]).product.id,'silver19');
  assert.equal(parseCommand('换到银链',[duplicate,...products]).product.id,'silver19');
  assert.equal(parseCommand('换到19号',[{...duplicate,seq:8},...products]).type,'none');
});
test('不把ID当序号',()=>assert.equal(parseCommand('换到silver19',products).type,'none'));
test('控制口令',()=>{for(const[s,t]of [['暂停弹卡','pause'],['恢复弹卡','resume'],['停止自动操作','stop']])assert.equal(parseCommand(s,products).type,t);});
test('重复去重',()=>{const d=new Deduper(),c=parseCommand('换到银链',products);assert.equal(d.accept(c,10000),true);assert.equal(d.accept(c,10100),false);assert.equal(d.accept(c,14000),true);});
test('默认排期包含星期四',()=>{const from=Date.parse('2026-12-10T00:00:00+08:00'),to=from+86400000-1;assert.equal(occurrences(defaultRules(),from,to).length,4);});
test('自由星期时间与重叠去重',()=>{const at=Date.parse('2026-12-07T18:31:00+08:00');const rules=[{id:'a',days:[1],time:'18:31',enabled:true},{id:'b',days:[1],time:'18:31',enabled:true}];assert.equal(occurrences(rules,at-1,at).length,1);});
test('下一次严格晚于现在',()=>{const at=Date.parse('2026-12-07T19:00:00+08:00');assert.ok(nextSlots(defaultRules(),at)[0].at>at);});
test('错过不补发／重启不补发／同点不重复',()=>{const at=Date.parse('2026-12-07T19:00:00+08:00'),r=defaultRules();const c=new Clock(at-1000);assert.equal(c.due(r,at+100).length,1);assert.equal(c.due(r,at+200).length,0);const late=new Clock(at-10000);assert.equal(late.due(r,at+1)[0].missed,true);const restarted=new Clock(at+1);assert.equal(restarted.due(r,at+500).length,0);});
test('后台重启后不重放结果不明的抽奖',()=>{const ledger={a:{status:'claimed'},b:{status:'dispatched'},c:{status:'success'},d:{status:'missed'}};assert.equal(recoverLedger(ledger),2);assert.equal(ledger.a.status,'uncertain-recovered');assert.equal(ledger.b.status,'uncertain-recovered');assert.equal(ledger.c.status,'success');assert.equal(recoverLedger(ledger),0);});
test('新指令取消旧任务且不偷锁',async()=>{const q=new TaskQueue();q.start();q.switchTo(products[0]);let release;const a=q.pump(async(_,cancelled)=>{await new Promise(r=>release=r);assert.equal(cancelled(),true);return{ok:true};});q.switchTo(products[1]);assert.equal(await q.pump(()=>{throw Error('并发');}),undefined);release();await a;assert.equal(q.current,null);await q.pump(async t=>{assert.equal(t.product.id,'ear35');return{ok:true};});assert.equal(q.current.id,'ear35');});
test('抽奖优先，期间只留最新商品，暂停状态保留',async()=>{const q=new TaskQueue();q.start();q.paused=true;q.switchTo(products[0]);q.lottery({id:'x'});await q.pump(async t=>{assert.equal(t.kind,'lottery');q.switchTo(products[1]);return{ok:true};});assert.equal(q.paused,true);await q.pump(async t=>{assert.equal(t.product.id,'ear35');return{ok:true};});assert.equal(await q.pump(()=>{throw Error('paused');}),undefined);});
test('全局停止终止全部任务',async()=>{const q=new TaskQueue();q.start();q.switchTo(products[0]);q.lottery({});q.stop();assert.equal(q.pendingSwitch,null);assert.equal(q.pendingLottery,null);assert.equal(await q.pump(()=>{}),undefined);});
test('直播门控停止及未知身份均禁止',()=>{const b={account:'a'},s={account:'a',room:'123456789012345678',startLabel:'开播时间x'},c={at:100,account:'a',live:'live',startLabel:s.startLabel},p={at:100,room:s.room,live:'live'};assert.equal(gate(b,s,c,p,200),null);for(const patch of [{live:'offline'},{account:null},{startLabel:'new'},{at:-10000}])assert.ok(gate(b,s,{...c,...patch},p,200));assert.ok(gate(b,s,c,{...p,room:'new'},200));});
test('抽奖期间新商品不取消已持有的抽奖锁',async()=>{const q=new TaskQueue();q.start();q.lottery({});await q.pump(async(t,cancelled)=>{q.switchTo(products[0]);assert.equal(cancelled(),false);q.stop();assert.equal(cancelled(),true);});});

test('试运行商品任务不设置当前商品',async()=>{const q=new TaskQueue();q.start();q.switchTo(products[0]);await q.pump(async()=>({ok:true,dry:true}));assert.equal(q.current,null);});
test('新口令取消当前任务但保留最新待办',async()=>{const q=new TaskQueue();q.start();q.switchTo(products[0]);let unlock;const work=q.pump(async(_,cancelled)=>{await new Promise(r=>unlock=r);assert.equal(cancelled(),true);return{ok:false,cancelled:true};});q.switchTo(products[1]);unlock();await work;assert.equal(q.pendingSwitch.id,'ear35');await q.pump(async t=>({ok:true,dry:true,seen:t.product.id}));assert.equal(q.current,null);});

test('三号链接在长句中可命中',()=>assert.equal(parseCommand('那我想想看到三号链接三号链接是还没有讲完',[{seq:3,id:'three',name:'鸢尾水滴',mainAlias:'鸢尾水滴',aliases:[]}]).product.seq,3));

test('看到八号链接可命中',()=>assert.equal(parseCommand('看到八号链接',[{seq:8,id:'eight',name:'星坠织纹',mainAlias:'星坠织纹',aliases:[]}]).product.seq,8));

test('八十四号节价可命中',()=>assert.equal(parseCommand('这个是我们的八十四号节价格是二十九块八',[{seq:84,id:'x84',name:'珠光鎏韵',mainAlias:'珠光鎏韵',aliases:[]}]).product.seq,84));

test('焦糖心屿缺字拼音子序列命中',()=>assert.equal(parseCommand('换道交新域还有一对这个跟我们的花花是很相似的',[{seq:74,id:'caramel',name:'RORF·焦糖心屿',mainAlias:'焦糖心屿',aliases:[]}]).product.seq,74));

test('金丝蝴蝶结缺字裸简称命中',()=>assert.equal(parseCommand('金丝蝴蝶',[{seq:53,id:'bow',name:'RORF·金丝蝴蝶结',mainAlias:'金丝蝴蝶结',aliases:[]}]).product.seq,53));

test('蕾丝金环ASR别名长斯命中',()=>assert.equal(parseCommand('换到長斯',[{seq:103,id:'ring',name:'RORF·蕾丝金环',mainAlias:'蕾丝金环',aliases:[]}]).product.seq,103));

test('焦糖心屿无触发词长句ASR别名命中',()=>assert.equal(parseCommand('然后我们的这个交堂私语哈他搭起来也比较的特别一些些它',[{seq:74,id:'caramel',name:'RORF·焦糖心屿',mainAlias:'焦糖心屿',aliases:[]}]).product.seq,74));

test('橙汁鸢纹ASR别名之冤姾命中',()=>assert.equal(parseCommand('你们这个如果要打点耳是不是我给你们换几个简单点单换到之冤姾',[{seq:50,id:'orange',name:'RORF·橙汁鸢纹',mainAlias:'橙汁鸢纹',aliases:[]}]).product.seq,50));

test('双珠旧叙无触发词长句ASR别名命中',()=>assert.equal(parseCommand('那这个就是上海水于那种比较的温柔然后带',[{seq:122,id:'pearl',name:'RORF·双珠旧叙',mainAlias:'双珠旧叙',aliases:[]}]).product.seq,122));

test('鎏金四叶ASR别名刘金命中',()=>assert.equal(parseCommand('换到刘金',[{seq:51,id:'gold',name:'RORF·鎏金四叶',mainAlias:'鎏金四叶',aliases:[]}]).product.seq,51));

test('换到上海水于仍命中双珠旧叙',()=>assert.equal(parseCommand('换到上海水于',[{seq:122,id:'pearl',name:'RORF·双珠旧叙',mainAlias:'双珠旧叙',aliases:[]}]).product.seq,122));
test('换到交堂私语仍命中焦糖心屿',()=>assert.equal(parseCommand('换到交堂私语',[{seq:74,id:'caramel',name:'RORF·焦糖心屿',mainAlias:'焦糖心屿',aliases:[]}]).product.seq,74));

test('什么六号链接不触发',()=>assert.equal(parseCommand('还是配我们的这个什么六号链接',[{seq:6,id:'x6',name:'暮时微光',mainAlias:'暮时微光',aliases:[]}]).type,'none'));
test('看到八号链接仍命中',()=>assert.equal(parseCommand('看到八号链接',[{seq:8,id:'x8',name:'星坠织纹',mainAlias:'星坠织纹',aliases:[]}]).product.seq,8));

test('焦糖闪钻ASR别名焦糖闪转命中',()=>assert.equal(parseCommand('换到焦糖闪转',[{seq:23,id:'x23',name:'RORF·焦糖闪钻',mainAlias:'焦糖闪钻',aliases:[]}]).product.seq,23));

test('星坠织纹无触发词长句ASR别名新最之纹命中',()=>assert.equal(parseCommand('是我们的新最之纹', [{seq:4,id:'star',name:'RORF·星坠织纹',mainAlias:'星坠织纹',aliases:[]}]).product.seq,4));
test('什么新最之纹疑问上下文不触发',()=>assert.equal(parseCommand('什么新最之纹',[{seq:4,id:'star',name:'RORF·星坠织纹',mainAlias:'星坠织纹',aliases:[]}]).type,'none'));

test('ASR别名按商品名而非序号',()=>assert.equal(parseCommand('换到上海水于',[{seq:999,id:'pearl',name:'双珠旧叙',mainAlias:'双珠旧叙',aliases:[]}]).product.seq,999));


test('浮雕花盘无触发词长句ASR近音命中',()=>assert.equal(parseCommand('好然后这个的话我们的浮电花盘稍',[{seq:9,id:'x9',name:'RORF·浮雕花盘',mainAlias:'浮雕花盘',aliases:[]}]).product.seq,9));
test('什么浮电花盘疑问上下文不触发',()=>assert.equal(parseCommand('什么浮电花盘',[{seq:9,id:'x9',name:'RORF·浮雕花盘',mainAlias:'浮雕花盘',aliases:[]}]).type,'none'));

test('花甸藏珠触发句一字别名换道发命中',()=>assert.equal(parseCommand('换道发',[{seq:18,id:'x18',name:'RORF·花甸藏珠',mainAlias:'花甸藏珠',aliases:[]}]).product.seq,18));
test('花字无触发词不单独命中',()=>assert.equal(parseCommand('花',[{seq:18,id:'x18',name:'RORF·花甸藏珠',mainAlias:'花甸藏珠',aliases:[]}]).type,'none'));

test('长句前文否定不影响末尾换到命令',()=>assert.equal(parseCommand('所以你们就是选定再去下单这样子不用一来一回退的麻烦知道吗来换到花甸藏珠',[{seq:18,id:'x18',name:'RORF·花甸藏珠',mainAlias:'花甸藏珠',aliases:[]}]).product.seq,18));
test('紧邻换到的否定仍拒绝',()=>assert.equal(parseCommand('不要换到花甸藏珠',[{seq:18,id:'x18',name:'RORF·花甸藏珠',mainAlias:'花甸藏珠',aliases:[]}]).type,'none'));

test('浅翠心屿铔寸心女命中',()=>assert.equal(parseCommand('换到铔寸心女',[{seq:121,id:'x121',name:'RORF·浅翠心屿',mainAlias:'浅翠心屿',aliases:[]}]).product.seq,121));
test('月涧珠影月广水命中',()=>assert.equal(parseCommand('换到月广水',[{seq:73,id:'x73',name:'RORF·月涧珠影',mainAlias:'月涧珠影',aliases:[]}]).product.seq,73));
test('晚棕心序晚中心命中',()=>assert.equal(parseCommand('来换到晚中心',[{seq:42,id:'x42',name:'RORF·晚棕心序',mainAlias:'晚棕心序',aliases:[]}]).product.seq,42));

test('严格模式无换到不触发数字链接',()=>assert.equal(parseCommand('其实一块八九十二号链接这个我是只剩五只有五条',[{seq:92,id:'x92',name:'RORF·鎏光咖金',mainAlias:'鎏光咖金',aliases:[]}],{strictTrigger:true}).type,'none'));
test('严格模式换到九十二号链接触发',()=>assert.equal(parseCommand('换到九十二号链接',[{seq:92,id:'x92',name:'RORF·鎏光咖金',mainAlias:'鎏光咖金',aliases:[]}],{strictTrigger:true}).product.seq,92));

test('触发词后漏说号码也可命中',()=>{const p=[{seq:4,id:'a4',name:'星坠织纹',mainAlias:'星坠织纹',aliases:[]},{seq:6,id:'a6',name:'暮时微光',mainAlias:'暮时微光',aliases:[]},{seq:40,id:'a40',name:'菱花烬语',mainAlias:'菱花烬语',aliases:[]}];assert.equal(parseCommand('然后我再给大家上换到四是吧',p,{strictTrigger:true}).product.seq,4);assert.equal(parseCommand('来换道流',p,{strictTrigger:true}).product.seq,6);assert.equal(parseCommand('换到四十吧',p,{strictTrigger:true}).product.seq,40);});
test('四叶草不被当成四号',()=>{const p=[{seq:4,id:'a4',name:'星坠织纹',mainAlias:'星坠织纹',aliases:[]}];assert.notEqual(parseCommand('换到四叶草',p,{strictTrigger:true}).product?.seq,4);});

test('通用商品片段对任意新品生效',()=>{const p=[{seq:88,id:'new-bow',name:'RORF·金丝蝴蝶结轻奢耳钉',mainAlias:'金丝蝴蝶结',aliases:[]}];assert.equal(parseCommand('换到蝴蝶结',p,{strictTrigger:true}).product?.seq,88);assert.equal(parseCommand('换到金丝蝴',p,{strictTrigger:true}).product?.seq,88);});

test('分析事件汇总',()=>{const events=[{at:1,type:'explain-start',seq:4,id:'a',name:'星坠织纹'},{at:2001,type:'explain-end',seq:4,id:'a',name:'星坠织纹',durationMs:2000},{at:3000,type:'card',seq:4,id:'a',name:'星坠织纹',count:1},{at:4000,type:'switch',seq:6,id:'b',name:'暮时微光'},{at:5000,type:'lottery',status:'success'}];const s=summarizeAnalytics(events);assert.equal(s.count,5);assert.equal(s.totals.explainDurationMs,2000);assert.equal(s.totals.cardClicks,1);assert.equal(s.products[0].id,'a');assert.equal(s.products[0].explainDurationMs,2000);assert.equal(s.totals.lottery.success,1);});

test('按天周月聚合',()=>{const day=86400000;const events=[{at:Date.parse('2026-12-14T20:00:00+08:00'),type:'explain-start',seq:4,id:'a',name:'星坠织纹'},{at:Date.parse('2026-12-14T20:02:00+08:00'),type:'explain-end',seq:4,id:'a',name:'星坠织纹',durationMs:120000},{at:Date.parse('2026-12-15T20:00:00+08:00'),type:'card',seq:4,id:'a',name:'星坠织纹',count:1},{at:Date.parse('2027-01-02T20:00:00+08:00'),type:'switch',seq:6,id:'b',name:'暮时微光'}];const dayAgg=aggregateAnalytics(events,'day');assert.equal(dayAgg.length,3);assert.equal(dayAgg[0].explainDurationMs,120000);assert.equal(dayAgg[1].cardClicks,1);const weekAgg=aggregateAnalytics(events,'week');assert.equal(weekAgg.length,2);const monthAgg=aggregateAnalytics(events,'month');assert.equal(monthAgg.length,2);});
test('分析CSV导出',()=>{const events=[{at:1,type:'explain-start',seq:4,id:'a',name:'星坠织纹'},{at:2001,type:'explain-end',seq:4,id:'a',name:'星坠织纹',durationMs:2000}];const csv=analyticsCsv(events);assert.ok(csv.includes('商品ID,序号'));assert.ok(csv.includes('星坠织纹'));assert.ok(csv.includes('2.0'));});

test('平台SKU指标并入汇总',()=>{const events=[{at:1,type:'platform-sku',seq:4,id:'a',name:'星坠织纹',metrics:{click:1200,exposure:8000}},{at:2,type:'platform-sku',seq:4,id:'a',name:'星坠织纹',metrics:{click:1234,amount:99}}];const s=summarizeAnalytics(events);assert.equal(s.products[0].platform.click,1234);assert.equal(s.products[0].platform.exposure,8000);assert.equal(s.products[0].platform.amount,99);const csv=analyticsCsv(events);assert.ok(csv.includes('商品点击人数'));assert.ok(csv.includes('1234'));});

test('爆款判定按负责人口径：点击≥100+点击率≥8%+支付转化率≥8%',()=>{const mk=(id,platform)=>({id,seq:Number(id.replace(/\D/g,''))||1,name:id,explainCount:1,explainDurationMs:60000,cardClicks:0,switches:0,platform});const h=classifyHotProducts({products:[mk('hot',{click:120,exposure:1000,payPeople:12}),mk('pot',{click:150,exposure:2000,payPeople:15}),mk('low',{click:80,exposure:500,payPeople:8}),mk('watch',{click:100,exposure:2000,payPeople:5}),mk('none',{})],totals:{},count:0}).products;const by=x=>h.find(p=>p.id===x);assert.equal(by('hot').level,'hot');assert.equal(by('hot').levelText,'爆款');assert.equal(by('hot').hotClickRate,12);assert.equal(by('hot').hotPayRate,10);assert.equal(by('pot').level,'potential');assert.match(by('pot').levelReason,/点击率.*待提升/);assert.equal(by('low').level,'insufficient');assert.match(by('low').levelReason,/累计点击不足100/);assert.equal(by('watch').level,'watch');assert.equal(by('none').level,'insufficient');assert.ok(by('none').levelReason);const ev=[{at:1,type:'explain-start',seq:1,id:'a',name:'甲'},{at:2,type:'platform-sku',seq:1,id:'a',name:'甲',metrics:{click:120,exposure:1000,payPeople:12}}];const csv=analyticsCsv(ev);assert.ok(csv.includes('判定'));assert.ok(csv.includes('爆款'));});

test('同名新品默认取最大编号',()=>{const p=[{seq:126,id:'old',name:'RORF·波点蝴蝶结复古珍珠耳钉',mainAlias:'波点蝴蝶结',aliases:[]},{seq:127,id:'new',name:'RORF·波点蝴蝶结珍珠耳钉女',mainAlias:'波点蝴蝶结',aliases:[]}];const r=parseCommand('换到播点蝴蝶结',p,{strictTrigger:true});assert.equal(r.product?.seq,127);assert.equal(parseCommand('换到126号',p,{strictTrigger:true}).product.seq,126);});

test('花印鎏章不被花甸藏珠单字别名劫持',()=>{const p=[{seq:18,id:'a',name:'花甸藏珠',mainAlias:'花甸藏珠',aliases:[]},{seq:129,id:'b',name:'RORF·花印鎏章项链',mainAlias:'花印鎏章',aliases:[]}];assert.equal(parseCommand('换到花印流张这个是心上的',p,{strictTrigger:true}).product?.seq,129);assert.equal(parseCommand('换道花印流章',p,{strictTrigger:true}).product?.seq,129);assert.equal(parseCommand('换道发',p,{strictTrigger:true}).product?.seq,18);});

test('明确编号优先于句中商品类目词',()=>{const p=[{seq:19,id:'a',name:'芒星圆盘',mainAlias:'芒星圆盘',aliases:['项链']},{seq:40,id:'b',name:'某项链',mainAlias:'某项链',aliases:['项链']}];assert.equal(parseCommand('这么你们要项链我来换到十九号吧这后给你达个项链去吧',p,{strictTrigger:true}).product?.seq,19);});
test('短片段不压过长商品名',()=>{const p=[{seq:22,id:'a',name:'日落蝴蝶',mainAlias:'日落蝴蝶',aliases:[]},{seq:127,id:'b',name:'波点蝴蝶结珍珠耳钉',mainAlias:'波点蝴蝶结',aliases:[]}];assert.equal(parseCommand('来换到播点蝴蝶写我再上两堆新的',p,{strictTrigger:true}).product?.seq,127);});

test('商品名后长句不稀释近音命中',()=>{const p=[{seq:128,id:'a',name:'银杏裙摆',mainAlias:'银杏裙摆',aliases:[]},{seq:108,id:'b',name:'金枝麦穗',mainAlias:'金枝麦穗',aliases:[]},{seq:131,id:'c',name:'贝母四叶',mainAlias:'贝母四叶',aliases:[]}];assert.notEqual(parseCommand('来而是我们给你们是多加几个换道人性群吧然后除了我们的这个精枝卖色',p,{strictTrigger:true}).type,'switch');assert.equal(parseCommand('背面的光感来换到贝姆斯也之后我爹妹也加上这样我们给你做的是一个比较偏长的',p,{strictTrigger:true}).product?.seq,131);});

test('句尾换到不应触发，不保留反向触发能力',()=>{const p=[{seq:118,id:'a',name:'海星耳骨夹',mainAlias:'海星耳骨夹',aliases:[]}];const a=parseCommand('这个是新儿骨甲换到',p,{strictTrigger:true});const b=parseCommand('这个是新儿骨甲换到吧',p,{strictTrigger:true});assert.notEqual(a.type,'switch');assert.notEqual(b.type,'switch');});

test('ASR把换到听成看到时只在完整短命令下软触发',()=>{const p=[{seq:19,id:'a',name:'芒星圆盘',mainAlias:'芒星圆盘',aliases:[]}];assert.equal(parseCommand('看到十九号',p,{strictTrigger:true}).product?.seq,19);assert.notEqual(parseCommand('看到十九号吧这个好看吗我非常喜欢',p,{strictTrigger:true}).type,'switch');});

test('看到后接非完整商品不得软触发',()=>{const p=[{seq:44,id:'a',name:'南瓜半圈',mainAlias:'南瓜半圈',aliases:[]}];assert.notEqual(parseCommand('他你的脖子是那种一直一直有质感的这可以是选这个你看到那个氛',p,{strictTrigger:true}).type,'switch');});

test('partial高置信早提交仅限完整精确/ASR别名',()=>{const p=[{seq:18,id:'a',name:'RORF·花甸藏珠复古耳钉',mainAlias:'花甸藏珠',aliases:[]},{seq:130,id:'b',name:'RORF·拉丝金环',mainAlias:'拉丝金环',aliases:[]}];const ok=parseCommand('看到花电',p,{strictTrigger:true});assert.equal(ok.product?.seq,18);assert.equal(canCommitPartial(ok,p),true);assert.equal(canCommitPartial(parseCommand('换到四号',p,{strictTrigger:true}),p),false);assert.equal(canCommitPartial(parseCommand('换到拉丝金环',p,{strictTrigger:true}),p),true);assert.equal(canCommitPartial(parseCommand('换到花甸藏珠串',p,{strictTrigger:true}),p),false);});

test('触发优先级 strong换到 > soft看到 > none',()=>{assert.equal(triggerRank('换到十九号'),'strong');assert.equal(triggerRank('换道蕾丝金环'),'strong');assert.equal(triggerRank('看到花电'),'soft');assert.equal(triggerRank('看到十九号链接'),'soft');assert.equal(triggerRank('这个很好看'),'none');assert.equal(triggerRank('十九号链接'),'none');});

test('话术简报只读聚合且不虚构metrics',()=>{const p={id:'p114',seq:114,name:'RORF·蝶结礼物复古蝴蝶结镂空耳钉精致百搭',mainAlias:'蝶结礼物'};const b=buildTalkTrackBrief({product:p,transcripts:['换到<unk>蝶结礼物','这个<unk>好看','换到蝶结礼物'],metrics:null,history:{explainCount:2,cardCount:3,explainDurationMs:90000}});assert.equal(b.product.seq,114);assert.equal(b.cleanedTranscripts.length,2);assert.equal(b.metrics,null);assert.ok(b.sellingPoints.includes('耳钉'));assert.ok(b.prompt.includes('蝶结礼物'));assert.ok(b.prompt.includes('90'));assert.equal(b.history.cardCount,3);assert.equal(buildTalkTrackBrief({}).correctionStatus,'empty');});

test('拉丝金环/蝶结礼物 ASR别名可提前提交',()=>{const p=[{seq:130,id:'l',name:'RORF拉丝金环戒指',mainAlias:'拉丝金环',aliases:[]},{seq:114,id:'d',name:'RORF蝶结礼物耳钉',mainAlias:'蝶结礼物',aliases:[]}];const a=parseCommand('看到拉斯金环',p,{strictTrigger:true});assert.equal(a.product?.seq,130);assert.equal(a.mode,'asr-alias');assert.equal(canCommitPartial(a,p),true);const b=parseCommand('看到叠结礼物',p,{strictTrigger:true});assert.equal(b.product?.seq,114);assert.equal(canCommitPartial(b,p),true);});

test('话术简报本地词典纠错把ASR误听还原成规范商品词',()=>{const r=correctTalkTranscripts(['换到拉斯金环','叠结礼物好看','<unk>']);assert.ok(r.texts.some(t=>t.includes('拉丝金环')));assert.ok(r.texts.some(t=>t.includes('蝶结礼物')));assert.ok(r.correctedCount>=2);const b=buildTalkTrackBrief({product:{id:'x',seq:130,name:'RORF拉丝金环戒指',mainAlias:'拉丝金环'},transcripts:['拉斯金环']});assert.ok(b.cleanedTranscripts[0].includes('拉丝金环'));assert.equal(b.correctionStatus,'local-dictionary');});

test('软触发看到后可接已知ASR别名(拉丝金管/铁结礼物)',()=>{const p=[{seq:130,id:'l',name:'RORF拉丝金环戒指',mainAlias:'拉丝金环',aliases:[]},{seq:114,id:'d',name:'RORF蝶结礼物耳钉',mainAlias:'蝶结礼物',aliases:[]}];const a=parseCommand('看到拉斯金管',p,{strictTrigger:true});assert.equal(a.product?.seq,130);assert.equal(a.mode,'asr-alias');const b=parseCommand('看到铁结礼物',p,{strictTrigger:true});assert.equal(b.product?.seq,114);});

test('无平台成交指标时不得判爆款（数据不足）',()=>{const events=[{at:1,type:'explain-start',seq:1,id:'a',name:'甲'},{at:2,type:'explain-end',seq:1,id:'a',name:'甲',durationMs:600000},{at:3,type:'card',seq:1,id:'a',name:'甲'},{at:4,type:'card',seq:1,id:'a',name:'甲'},{at:5,type:'switch',seq:1,id:'a',name:'甲'}];const hot=classifyHotProducts(summarizeAnalytics(events));assert.equal(hot.products[0].level,'insufficient');assert.match(hot.products[0].levelReason,/缺少平台/);});

test('近名隔离：月光水滴不再抢鸢尾水滴，低置信歧义等final',()=>{const p=[{seq:4,id:'a',name:'RORF·鸢尾水滴轻奢气质感法式复古耳钉女款精致耳饰百搭仙气耳夹',mainAlias:'鸢尾水滴',aliases:[]},{seq:20,id:'b',name:'RORF·月光水滴轻奢气质感复古水滴形珍珠毛衣链女款精致小巧百搭项链',mainAlias:'月光水滴',aliases:[]}];assert.equal(parseCommand('弯到约回水地',p,{strictTrigger:true}).type,'none');assert.equal(parseCommand('换到原尾水底',p,{strictTrigger:true}).product.seq,4);});
test('重名简称(摩卡珠涟71/72)与裸数字前缀不得partial早提交',()=>{const p=[{seq:71,id:'71',name:'RORF·摩卡珠涟复古珍珠水钻项链女气质百搭小众锁骨链精致轻奢首饰',mainAlias:'摩卡珠涟',aliases:[]},{seq:72,id:'72',name:'RORF·摩卡珠涟 珍珠水钻流苏手链女气质百搭轻奢高级感手饰',mainAlias:'摩卡珠涟',aliases:[]},{seq:70,id:'70',name:'RORF·蕾丝心锁',mainAlias:'蕾丝心锁',aliases:[]}];const a=parseCommand('来换到摩卡',p,{strictTrigger:true,partial:true});assert.equal(a.product?.seq,72);assert.equal(canCommitPartial(a,p),false);const b=parseCommand('换到七十',p,{strictTrigger:true,partial:true});assert.equal(canCommitPartial(b,p),false);assert.match(commandHint(parseCommand('换到不存在的商品',p,{strictTrigger:true})),/无此商品/);});

test('无此商品：弱相似填充词不得当ambiguous或切换，提示无此商品',()=>{const p=[{seq:132,id:'132',name:'RORF·织金交错轻奢气质感复古镂空镶钻耳钉女精致小巧百搭通勤耳饰简约',mainAlias:'织金交错',aliases:[]},{seq:74,id:'74',name:'RORF·烟火祭轻奢气质感ins风镂空戒指女款简约百搭文艺小清新配饰',mainAlias:'烟火祭轻奢',aliases:[]}];const c=parseCommand('换到这个帮我置定了',p,{strictTrigger:true});assert.equal(c.type,'none');assert.equal(c.reason,'no-match');assert.match(commandHint(c),/无此商品/);});

test('显式N号+换到可提前提交；看到/裸数字前缀不行',()=>{const p=[{seq:4,id:'a',name:'RORF·鸢尾水滴',mainAlias:'鸢尾水滴',aliases:[]},{seq:70,id:'70',name:'RORF·蕾丝心锁',mainAlias:'蕾丝心锁',aliases:[]},{seq:72,id:'72',name:'RORF·摩卡珠涟 珍珠水钻流苏手链',mainAlias:'摩卡珠涟',aliases:[]}];assert.equal(canCommitPartial(parseCommand('换到七十二号链接这个',p,{strictTrigger:true,partial:true}),p),true);assert.equal(canCommitPartial(parseCommand('换到七十',p,{strictTrigger:true,partial:true}),p),false);assert.equal(canCommitPartial(parseCommand('看到七十二号链接',p,{strictTrigger:true,partial:true}),p),false);});

test('商品名后还有一长串话时也要命中（前缀重试）',()=>{const p=[{seq:59,id:'59',name:'RORF·珍珠裙摆 耳扣轻奢气质感复古花朵耳饰女款精致简约百搭耳坠银针',mainAlias:'珍珠裙摆',aliases:[]},{seq:12,id:'12',name:'RORF·浮雕花盘气质感咖金韩版小众设计感锁骨链女款简约百搭项链',mainAlias:'浮雕花盘',aliases:[]}];assert.equal(parseCommand('啊好来换到珍珠群吧这个你们去加一个你们喜欢这种金色',p,{strictTrigger:true}).product?.seq,59);});

test('红釉波点/卡金流光近似别名命中',()=>{const p=[{seq:43,id:'43',name:'RORF·红釉波点半圆耳钉轻奢气质感甜美少女精致百搭日常通勤耳饰',mainAlias:'红釉波点半',aliases:[]},{seq:999,id:'k',name:'RORF·咖金琉光项链轻奢气质感复古设计小众锁骨链女款',mainAlias:'咖金琉光',aliases:[]}];assert.equal(parseCommand('换到红釉波点',p,{strictTrigger:true}).product?.seq,43);assert.equal(parseCommand('好来这个我们过掉了来换到卡金流光我给你们去上下',p,{strictTrigger:true}).product?.seq,999);});

test('在途 switch 暴露 activeTask，供语音去重避免同商品二次取消重来',async()=>{const q=new TaskQueue();q.start();q.switchTo(products[0]);let release;const running=q.pump(async t=>{assert.equal(q.activeKind,'switch');assert.equal(q.activeTask?.product?.id,products[0].id);await new Promise(r=>release=r);return{ok:true};});assert.equal(q.activeKind,'switch');assert.equal(q.activeTask?.product?.id,products[0].id);release();await running;assert.equal(q.activeKind,null);assert.equal(q.activeTask,null);});

test('同商品在途 switchTo 幂等，不增加 generation 取消任务',async()=>{const q=new TaskQueue();q.start();q.switchTo(products[0]);let release;const running=q.pump(async t=>{await new Promise(r=>release=r);return{ok:true};});const gen=q.generation;q.switchTo(products[0]);assert.equal(isActiveProductSwitch(q,products[0]),true);assert.equal(q.generation,gen);assert.equal(q.pendingSwitch,null);release();await running;assert.equal(q.current.id,products[0].id);});

test('蕾丝金环 ASR 蕾丝精粉/金粉与钻镶十字变体可命中',()=>{const p=[{seq:45,id:'45',name:'RORF·蕾丝金环轻奢气质感复古宽版锆石耳圈女款精致百搭耳饰简约时尚',mainAlias:'蕾丝金环',aliases:[]},{seq:72,id:'72',name:'RORF·钻镶十字轻奢气质感复古耳钉女款精致耳饰百搭气质耳环耳圈',mainAlias:'钻镶十字',aliases:[]}];assert.equal(parseCommand('换到蕾丝精粉给你们去搭一下啊',p,{strictTrigger:true}).product.seq,45);assert.equal(parseCommand('换到蕾丝金粉给你们去搭一下啊',p,{strictTrigger:true}).product.seq,45);assert.equal(parseCommand('换到钻石十字给你看一下',p,{strictTrigger:true}).product.seq,72);});

test('蕾丝精华 ambiguous 45/60/30 通过ASR别名稳定选45',()=>{const p=[{seq:45,id:'45',name:'RORF·蕾丝金环轻奢气质感复古宽版锆石耳圈女款精致百搭耳饰简约时尚',mainAlias:'蕾丝金环',aliases:[]},{seq:60,id:'60',name:'RORF·拉丝金环复古金色镶钻戒指两件套轻奢气质感精致宴会搭配送礼首饰',mainAlias:'拉丝金环',aliases:[]},{seq:30,id:'30',name:'RORF·蕾丝星星 轻奢气质感复古花朵耳钉女款精致小巧百搭耳饰简约小众',mainAlias:'蕾丝星星',aliases:[]}];const c=parseCommand('这个的话来换到蕾丝精华',p,{strictTrigger:true});assert.equal(c.product.seq,45);assert.equal(c.mode,'asr-alias');});

test('多商品话术简报覆盖所有已监听商品并只出一句',()=>{const mk=(seq,alias,tx)=>({product:{seq,id:'id'+seq,name:'RORF·'+alias,mainAlias:alias},sellingPoints:['珍珠'],history:{explainCount:2,cardCount:1,explainDurationMs:60000},cleanedTranscripts:[tx]});const t=buildMultiTalkTrackBrief([mk(1,'甲耳钉','原话一'),mk(2,'乙项链','原话二')]);assert.ok(t.includes('甲耳钉'));assert.ok(t.includes('乙项链'));assert.ok(t.includes('原话一'));assert.ok(t.includes('原话二'));assert.ok(t.includes('2 个商品'));assert.ok(t.includes('单句'));assert.equal(buildMultiTalkTrackBrief([]),'');});

test('十零碎光 ambiguous 27/116/61 通过ASR别名稳定选27',()=>{const p=[{seq:27,id:'27',name:'RORF·森林碎光锁骨链颈链金色细链镶嵌橄榄石项链优雅精致日常通勤',mainAlias:'森林碎光锁',aliases:[]},{seq:116,id:'116',name:'RORF·碎光衔珠轻奢气质感复古珍珠锆石耳扣女款精致小巧百搭耳饰简约',mainAlias:'碎光衔珠',aliases:[]},{seq:61,id:'61',name:'RORF·斯嘉丽蕾丝 耳钉轻奢气质感复古花朵耳饰女款精致小巧百搭耳饰',mainAlias:'斯嘉丽蕾丝',aliases:[]}];const c=parseCommand('换道十零碎光',p,{strictTrigger:true});assert.equal(c.product.seq,27);assert.equal(c.mode,'asr-alias');});

test('跨场累计平台点击：每场取最大增量，跨场相加，不重复不倒退',()=>{let r=mergePlatformCumulative({},null,[{id:'a',metrics:{click:30,exposure:300,payPeople:3}}],'s1');assert.equal(r.totals.a.click,30);r=mergePlatformCumulative(r.totals,r.session,[{id:'a',metrics:{click:60,exposure:600,payPeople:6}}],'s1');assert.equal(r.totals.a.click,60);r=mergePlatformCumulative(r.totals,r.session,[{id:'a',metrics:{click:50,exposure:500,payPeople:5}}],'s1');assert.equal(r.totals.a.click,60);assert.equal(r.session.byId.a.click,60);r=mergePlatformCumulative(r.totals,r.session,[{id:'a',metrics:{click:20,exposure:200,payPeople:2}}],'s2');assert.equal(r.totals.a.click,80);assert.equal(r.session.byId.a.click,20);const s=applyPlatformTotals({products:[{id:'a',seq:1,name:'A',platform:{}}],totals:{},count:0},r.totals);assert.equal(s.products[0].platform.click,80);assert.equal(s.products[0].platform.exposure,800);assert.equal(s.products[0].platform.payPeople,8);});

test('语音回归：换到71号和贝母四叶不丢失',()=>{const p=[{seq:70,id:'70',name:'RORF·摩卡珠涟复古珍珠水钻项链女气质百搭小众锁骨链精致轻奢首饰',mainAlias:'摩卡珠涟',aliases:[]},{seq:71,id:'71',name:'RORF·摩卡珠涟 珍珠水钻流苏手链女气质百搭轻奢高级感手饰',mainAlias:'摩卡珠涟',aliases:[]},{seq:139,id:'139',name:'RORF·贝母四叶轻奢气质感镂空锆石毛衣链女款精致小巧百搭通勤首饰',mainAlias:'贝母四叶',aliases:[]}];for(const t of ['换到71号','换到七十一号','万到七十一号链接']){const c=parseCommand(t,p,{strictTrigger:true});assert.equal(c.type,'switch');assert.equal(c.product.seq,71);}for(const t of ['换到贝母四叶','换到贝母四页','换到贝母四月']){const c=parseCommand(t,p,{strictTrigger:true});assert.equal(c.type,'switch');assert.equal(c.product.seq,139);}});

test('语音回归：神灵碎光先→27 森林碎光锁；胡人小花→91 虎眼小花韵',()=>{const p=[{seq:27,id:'27',name:'RORF·森林碎光锁骨链颈链金色细链镶嵌橄榄石项链优雅精致日常通勤',mainAlias:'森林碎光锁',aliases:[]},{seq:116,id:'116',name:'RORF·碎光衔珠轻奢气质感复古珍珠锆石耳扣女款精致小巧百搭耳饰简约',mainAlias:'碎光衔珠',aliases:[]},{seq:1,id:'1',name:'RORF·美拉德枫叶轻奢气质感复古花朵锁骨链女款简约百搭文艺项链',mainAlias:'美拉德枫叶',aliases:[]},{seq:59,id:'59',name:'RORF·布丁小熊项链女个性时尚小众百搭毛衣链2025新爆款配饰',mainAlias:'布丁小熊',aliases:[]},{seq:21,id:'21',name:'RORF·拉丝小金花甜美小清新亮晶晶通体925纯银镀金花朵项链锁骨链',mainAlias:'拉丝小金花',aliases:[]},{seq:91,id:'91',name:'RORF·虎眼小花韵轻奢气质感复古花朵耳钉女款精致小巧百搭耳饰简约时尚',mainAlias:'虎眼小花韵',aliases:[]}];let c=parseCommand('换到神灵碎光先',p,{strictTrigger:true});assert.equal(c.type,'switch');assert.equal(c.product.seq,27);assert.equal(c.mode,'asr-alias');c=parseCommand('加一下换到胡人小花',p,{strictTrigger:true});assert.equal(c.type,'switch');assert.equal(c.product.seq,91);assert.equal(c.mode,'asr-alias');});

test('语音回归：日木边尾→139 贝母四叶',()=>{const p=[{seq:139,id:'139',name:'RORF·贝母四叶轻奢气质感镂空锆石毛衣链女款精致小巧百搭通勤首饰',mainAlias:'贝母四叶',aliases:[]}];for(const t of ['换到日木边尾给你们装到这两','换到日木边尾','换到日木四叶','换到贝木四叶']){const c=parseCommand(t,p,{strictTrigger:true});assert.equal(c.type,'switch');assert.equal(c.product.seq,139);assert.equal(c.mode,'asr-alias');}});

test('语音回归：拉斯精华→60 拉丝金环（与蕾丝金环/拉丝小金花区分）',()=>{const p=[{seq:60,id:'60',name:'RORF·拉丝金环复古金色镶钻戒指两件套轻奢气质感精致宴会搭配送礼首饰',mainAlias:'拉丝金环',aliases:[]},{seq:21,id:'21',name:'RORF·拉丝小金花甜美小清新亮晶晶通体925纯银镀金花朵项链锁骨链',mainAlias:'拉丝小金花',aliases:[]},{seq:45,id:'45',name:'RORF·蕾丝金环轻奢气质感复古宽版锆石耳圈女款精致百搭耳饰简约时尚',mainAlias:'蕾丝金环',aliases:[]}];const c=parseCommand('这一套是给你们搭好的然后这个来换到拉斯精华我刚好把',p,{strictTrigger:true});assert.equal(c.type,'switch');assert.equal(c.product.seq,60);assert.equal(c.mode,'asr-alias');});

test('语音回归：新与虎眼条→15 金羽虎眼',()=>{const p=[{seq:15,id:'15',name:'RORF·金羽虎眼轻奢气质感复古花朵毛衣链女款精致小巧百搭项链简约小众',mainAlias:'金羽虎眼',aliases:[]},{seq:11,id:'11',name:'RORF·幸遇虎眸轻奢气质感复古小花锁骨链女款精致小巧百搭项链简约时尚',mainAlias:'幸遇虎眸',aliases:[]},{seq:18,id:'18',name:'RORF·幸屿花影轻奢复古小清新镂空花朵锁骨链女款精致小巧百搭项链简约',mainAlias:'幸屿花影',aliases:[]}];const c=parseCommand('没点关注的宝先点关注好吧来换到新与虎眼条',p,{strictTrigger:true});assert.equal(c.type,'switch');assert.equal(c.product.seq,15);assert.equal(c.mode,'asr-alias');});
