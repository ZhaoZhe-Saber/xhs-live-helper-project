// Pure domain logic; never talks to Chrome or clicks a page.
import {pinyinSimilarity,sameCharacterCount,toPinyin,readingsOf} from './pinyin.js';
export {toPinyin};
export const TZ='Asia/Shanghai';
export const normalize=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[\s，。！？、；：,.!?;:"'“”‘’（）()]/g,'');
// Every speakable label of one product: full name, the single "main" alias and
// the extra aliases. Keeping this in one place stops parse/match/conflict
// checks from silently drifting apart (mainAlias used to be ignored).
const ASR_ALIASES={'花甸藏珠':['花店藏珠','花甸长珠','花店长珠','花电藏珠','花甸藏主','花店藏主'],'晚棕心序':['晚中心','晚中心去','晚棕心序'],'浅翠心屿':['铔寸心女','亚寸心女','压寸心女','浅翠心语','浅脆心屿','浅翠新宇'],'月涧珠影':['月广水','月见珠影','月间珠影','月涧珠颖'],'星坠织纹':['新最之纹','星最之纹','新坠织纹','星坠之纹','新最织纹','星最织纹','星坠织文','新最之文'],'浮雕花盘':['浮电花盘','浮点花盘','浮店花盘','福电花盘'],'焦糖闪钻':['焦糖闪转','焦糖闪专','焦糖闪赚','焦糖闪砖','焦糖山钻'],'布丁小熊':['不丁小熊','布丁小熊'],'橙汁鸢纹':['之冤姾','只冤环','之冤环','橙汁','橙汁冤纹','橙汁鸳纹','成汁鸢纹'],'鎏金四叶':['刘金','流金','鎏金'],'焦糖心屿':['交堂私语','交堂心语','教堂私语','焦糖私语','焦糖心语','交糖心语','焦糖新语','教堂心语'],'蕾丝金环':['长斯','長斯','雷丝','蕾思','蕾丝精粉','蕾丝金粉','雷丝精粉','雷丝金粉','蕾丝金欢','蕾丝尽欢','蕾丝金焕','蕾丝金环圈','蕾丝精华','雷丝精华','雷斯精华','蕾丝晶华','蕾丝静华','蕾丝金花','蕾丝金华'],'双珠旧叙':['上海水于','双珠旧序','双珠旧续','双珠就绪','霜珠旧叙','双珠久叙'],'拉丝金环':['拉斯金环','拉斯金管','拉丝金管','辣丝金环','拉斯精华','拉丝精华','拉斯晶华','拉丝晶华'],'蝶结礼物':['叠结礼物','碟结礼物','铁结礼物','蝶节礼物','叠节礼物'],'钻镶十字':['钻石十字','钻向十字','钻香十字','装钻十字','钻镶十子','钻镶石字','钻镶十四','钻镶十字架'],'森林碎光锁':['十零碎光','十零碎光锁','石零碎光','石零碎光锁','森林碎管','森林碎瓜','森林碎花','神灵碎光','神灵碎光先','神林碎光','神林碎光先','森林碎光先'],'虎眼小花韵':['胡人小花','胡人小花韵','虎园小花','虎园小花韵','虎眼小花','胡人小花啊','虎园小花啊','虎眼小花啊'],'贝母四叶':['日木边尾','日木边尾给你们装到这两','日木四叶','贝木四叶','贝姆四叶'],'金羽虎眼':['新与虎眼条','新与虎眼','金与虎眼','金与虎眼条','金宇湖','金羽虎眼条','新余虎眼'],'幸屿花影':['杏蕊花语','幸与花影','幸屿花颖','杏雨花影']};
const TRIGGER_ONLY_ALIASES={'花甸藏珠':['发','花','花店','花电']};
const productLabels=p=>[p.name,p.mainAlias,...(p.aliases||[])].filter(Boolean);
// Uniform alias synthesis for every product (including future products): core
// prefixes/suffixes of the extracted 4-5 character product name become matchable
// without hand-maintaining a per-product table.
function productMatchLabels(p){
  const labels=[...productLabels(p)];
  const chars=[...normalize(p.mainAlias||'')];
  if(chars.length>=4){
    for(const n of [2,3]){labels.push(chars.slice(0,n).join(''),chars.slice(-n).join(''));}
  }
  return [...new Set(labels.filter(Boolean))];
}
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
const CONTROLS={'暂停弹卡':'pause','恢复弹卡':'resume','停止自动操作':'stop'};
// A short negative cue must win over any alias/numeral found later in the same
// sentence. Keep it narrow: "别的不说" is not a negation of an instruction.
const NEGATIVE=/(?:不要|别(?:换|切|动|拍|上|下|说|买)|先别|不用|不需要|不想)/;
// Intent gate for long sentences. A live host often mentions a product while
// describing an outfit; a bare product noun must not switch the live card.
const STRONG_ACTION=/(?:换成|换到|切换到|切到|换|切|讲|上|拿|要|给|拍|开|试|带|展示|弹|发)/;
const ANY_ACTION=/(?:换成|换到|切换到|切到|换|切|讲|看|上|拿|来|要|给|拍|开|试|带|展示|弹|发)/;
const AFTER_ACTION=/(?:(?:换|切|讲|上|拿|来|要|给|拍|开|试|带|展示|弹|发)(?:一下|一波|一个|这款|这个|吧|呀|哈)?|看一下|看看|讲讲|讲一下|上一下|弹一下|发一下|展示一下)/;
const IMPERATIVE_START=/^(?:请|麻烦|帮我|帮忙|给我|来|上|换|切|看|把|拿|要|讲|试|展示|发|弹)/;
const STATEMENT_START=/^(?:我觉得|我感觉|看起来|看来|说实话|讲真|今天|刚才|之前|这个|这款|那个|那款)/;
function hasIntent(s,index,label,partial=false){
  if(!partial&&s===label)return true;
  if(!partial&&[...s].length<=5)return true;
  const before=s.slice(0,index),after=s.slice(index+label.length);
  if(STATEMENT_START.test(s))return STRONG_ACTION.test(before)||/^(?:换|切|讲|上|拿|来|要|给|拍|开|试|带|展示|弹|发)/.test(after);
  if(IMPERATIVE_START.test(s))return true;
  if(ANY_ACTION.test(before))return true;
  if(/^把/.test(s)&&AFTER_ACTION.test(after))return true;
  if(/^(?:这款|那款|这个|那个|就)/.test(before)&&/^(?:给|拿|上|换|讲|看|展示|弹|发)/.test(after))return true;
  if(before===''&&AFTER_ACTION.test(after))return true;
  return false;
}
function controlCommand(s){
  for(const[word,type]of Object.entries(CONTROLS)){
    if(s===word)return {type,text:s};
    if(s.endsWith(word)){
      const before=s.slice(0,-word.length);
      if(before.length<=10&&!NEGATIVE.test(before)&&/^(?:请|麻烦|帮我|帮忙|现在|我们|那就|就|可以|给我)*$/.test(before))return {type,text:s};
    }
  }
  return null;
}
// ASR often inserts a date or a product code. A bare number only counts when it
// stands alone, follows an action word, or clearly points at one product.
// ASR homophones for spoken digits. Normalize a raw token like 社/丝/似 into the
// canonical digit before parsing, so 社号链接 -> 4号链接.
const DIGIT_HOMOPHONES={零:'零',〇:'零',灵:'零',铃:'零',林:'零',临:'零',淋:'零',邻:'零',龄:'零',一:'一',衣:'一',依:'一',伊:'一',以:'一',乙:'一',意:'一',义:'一',已:'一',壹:'一',二:'二',儿:'二',耳:'二',尔:'二',而:'二',贰:'二',两:'二',三:'三',山:'三',伞:'三',散:'三',衫:'三',叁:'三',四:'四',似:'四',寺:'四',死:'四',私:'四',丝:'四',斯:'四',思:'四',饲:'四',肆:'四',祀:'四',巳:'四',社:'四',五:'五',午:'五',伍:'五',无:'五',舞:'五',屋:'五',武:'五',雾:'五',捂:'五',六:'六',流:'六',留:'六',刘:'六',陆:'六',柳:'六',七:'七',妻:'七',期:'七',起:'七',气:'七',其:'七',奇:'七',齐:'七',骑:'七',旗:'七',棋:'七',器:'七',启:'七',八:'八',巴:'八',爸:'八',吧:'八',拔:'八',霸:'八',扒:'八',芭:'八',疤:'八',九:'九',酒:'九',久:'九',就:'九',旧:'九',救:'九',舅:'九',究:'九',纠:'九',十:'十',时:'十',实:'十',食:'十',石:'十',是:'十',试:'十',市:'十',事:'十',拾:'十',世:'十',士:'十',示:'十',视:'十',百:'百',摆:'百',白:'百',佰:'百',千:'千',签:'千',迁:'千',钱:'千',浅:'千',欠:'千',牵:'千',谦:'千',万:'万',完:'万',晚:'万',湾:'万',丸:'万',婉:'万'};
function homophoneDigits(s){return [...String(s??'')].map(c=>DIGIT_HOMOPHONES[c]||c).join('');}
const NUM_CHARS='0-9零〇一二两三四五六七八九十百千'+Object.keys(DIGIT_HOMOPHONES).join('');
function spokenNumbers(s,force=false){
  const digitChars='0-9零〇一二两三四五六七八九十百千'+Object.keys(DIGIT_HOMOPHONES).join('');
  const matches=[...s.matchAll(new RegExp(`([${digitChars}]{1,6})号`,'g'))];
  const action=/(?:切换到|换到|切到|换)/.exec(s);
  const scope=action?matches.filter(m=>m.index>=action.index):matches;
  const found=[];
  for(const m of scope){
    const number=chineseNumber(homophoneDigits(m[1]));
    if(number!=null&&number>0&&!found.some(item=>item.number===number))found.push({number,index:m.index,label:m[0]});
  }
  if(!found.length)return found;
  if(force||action)return found;
  const first=matches[0],before=s.slice(0,first.index),after=s.slice(first.index+first[0].length);
  if(/^(?:请|麻烦|帮我|帮忙|现在|我们|那就|就|可以|给我)*$/.test(before))return found;
  if(/(?:换|切|讲|弹|上|来|要|拍|看|开|过|给|拿|买|这|那|第)/.test(before+after)&&!/(?:今天|明天|昨天|后天|前天|月|年|星期|周)/.test(s))return found;
  return [];
}
function bareSequenceNumber(text){
  const target=String(text||'');
  const filler=/^(?:是|吧|啊|呀|呢|那|这|的|了|他|她|它|我|你|就|不|有|链|款|连|和|跟|给|大|家|然|可|吗|哦|哈|嘛|个|号|位|第|件|额|呃|$)/;
  const literal=target.match(/^([0-9零〇一二两三四五六七八九十百千]{1,3})(.*)$/);
  if(literal&&filler.test(literal[2])){
    const number=chineseNumber(literal[1]);
    if(number!=null&&number>0)return number;
  }
  const chars=[...target];
  if(chars.length<=2&&DIGIT_HOMOPHONES[chars[0]]&&/^[零〇一二两三四五六七八九十百千]$/.test(DIGIT_HOMOPHONES[chars[0]])&&filler.test(chars.slice(1).join(''))){
    const number=chineseNumber(DIGIT_HOMOPHONES[chars[0]]);
    if(number!=null&&number>0)return number;
  }
  return null;
}
function exactMatches(text,products){
  const hits=[];
  for(const p of products){
    let best=null;
    for(const label of new Set(productLabels(p).map(normalize).filter(Boolean))){
      if(label.length<2)continue;
      const index=text.indexOf(label);
      if(index>=0&&(!best||label.length>best.label.length))best={label,index};
    }
    if(best)hits.push({product:p,label:best.label,index:best.index,score:1,mode:'exact'});
  }
  return hits;
}
function switchOf(hit,text,products){
  const {id,seq,name}=hit.product;
  if(!id||!Number.isInteger(seq)||seq<1||!name)return {type:'none',reason:'incomplete-product',number:seq,text};
  // A pinned/hot card may show the same item without a link number. It is not
  // addressable. Two numbered rows must never share an ID or a sequence.
  if((products||[]).some(p=>p!==hit.product&&p.id&&Number.isInteger(p.seq)&&p.seq>0&&(p.id===id||p.seq===seq)))return {type:'none',reason:'ambiguous',text};
  return {type:'switch',product:{id,seq,name},text,score:hit.score,mode:hit.mode};
}
export function hasTriggerPhrase(raw){
  const s=normalize(raw);
  for(let i=0;i+2<=s.length;i++)if(['huandao','kuandao','huantao','wandao'].includes(toPinyin(s.slice(i,i+2)).replace(/\s+/g,'')))return true;
  return /(?:换到|换道|换倒|欢到|环岛|还到|缓到|唤到|患到|环到|欢道|换岛|换套|换淘|换导|欢导|万到)/.test(s);
}
export function triggerTarget(raw){
  const s=normalize(raw);let at=-1;
  for(let i=0;i+2<=s.length;i++)if(['huandao','kuandao','huantao','wandao'].includes(toPinyin(s.slice(i,i+2)).replace(/\s+/g,'')))at=i;
  if(at<0){const m=[...s.matchAll(/换到|换道|换倒|欢到|环岛|还到|缓到|唤到|患到|环到|欢道|换岛|换套|换淘|换导|欢导|万到/g)].at(-1);if(m)at=m.index;}
  return at<0?'':s.slice(at+2).replace(/^[\s，,。！？!?、]+/,'');
}
// Trigger strength. 换到 (real wake phrase) is the authoritative entry and has
// the highest priority. 看到/看道… is only an ASR mishearing fallback, so it is
// 'soft' and must always yield to a later strong result. Anything else is 'none'
// and never executes.
export function triggerRank(raw){
  const s=normalize(raw);
  if(hasTriggerPhrase(s))return 'strong';
  if(/看到|看道|看倒|砍到|堪到|康到/.test(s))return 'soft';
  return 'none';
}
export function parseCommand(raw,products,{preview=false,partial=false,strictTrigger=false}={}){
  const text=String(raw??''),s=normalize(text);
  if(!s)return {type:'none',reason:'no-action',text:s};
  const control=controlCommand(s);if(control)return control;
  const list=(products||[]).filter(p=>p&&p.name&&Number.isInteger(p.seq)&&p.seq>0);
  let trigger=null;
  for(let i=0;i+2<=s.length;i++){
    if(['huandao','kuandao','huantao','wandao'].includes(toPinyin(s.slice(i,i+2)).replace(/\s+/g,'')))trigger={index:i,length:2};
  }
  if(!trigger){
    const fallback=[...s.matchAll(/换到|换道|换倒|欢到|环岛|还到|缓到|唤到|患到|环到|欢道|换岛|换套|换淘|换导|欢导|万到/g)].at(-1);
    if(fallback)trigger={index:fallback.index,length:2};
  }
  // ASR commonly hears 换到 as 看到. Only accept it as a soft trigger when the
  // rest is a complete number command or a product match; plain "看到…" chatter
  // must never switch a product.
  if(!trigger){
    const soft=[...s.matchAll(/看到|看道|看倒|砍到|堪到|康到/g)].at(-1);
    if(soft){
      const tail=s.slice(soft.index+2).replace(/^[\s，,。！？!?、]+/,'');
      const numberLike=/^[0-9零〇一二两三四五六七八九十百千]{1,5}号(?:链接|链解|链节|链件|连接)?$/.test(tail);
      let productLike=false;
      if(!numberLike&&[...tail].length>=2&&[...tail].length<=6){
        const sub=matchProductText(tail,list,{partial:false,allowStatement:false});
        productLike=sub.type==='switch'&&Number(sub.score||0)>=.97;
        // matchProductText does not consult ASR_ALIASES; the soft gate used to
        // reject exact known mishearings like 拉斯金管 / 铁结礼物 before the
        // main parser could map them. Accept tail that exactly equals a known
        // ASR alias of one unique product.
        if(!productLike){
          const ids=new Set();
          for(const p of list)for(const alias of ASR_ALIASES[p.mainAlias]||[])if(alias===tail)ids.add(p.id);
          productLike=ids.size===1;
        }
      }
      if(numberLike||productLike)trigger={index:soft.index,length:2};
    }
  }
  if(trigger&&NEGATIVE.test(s.slice(Math.max(0,trigger.index-12),trigger.index)))return {type:'none',reason:'negated',text:s};
  if(!trigger&&strictTrigger)return {type:'none',reason:'no-trigger',text:s};
  let target='';
  if(trigger)target=s.slice(trigger.index+trigger.length).replace(/^[\s，,。！？!?、]+/,'');
  else{
    const link=[...s.matchAll(new RegExp(`([${NUM_CHARS}]{1,6})号(?:链接|链积|链继|链级|连接|节价|价格|节)`,'g'))].at(-1);
    const before=link?s.slice(0,link.index):'';
    if(link&&!/(?:什么|哪个|哪一|是不是|有没有)$/.test(before))target=link[0];
    else{
      const tail=s.match(/([0-9零〇一二两三四五六七八九十百千]{1,4})号的$/);
      if(tail&&[...s].length<=6)target=`${tail[1]}号`;
      else{
        const bare=s.replace(/(?:链接|款|的|这个|那个)$/,'');
        if([...bare].length>=4&&[...bare].length<=8){
          const hits=[];
          for(const p of list){
            for(const label of new Set(productLabels(p).map(normalize).filter(item=>item.length>=4))){
              if(label===bare)hits.push({p,label,score:1,mode:'exact'});
              else if([...label].length===[...bare].length&&pinyinSimilarity(bare,label)>=.95)hits.push({p,label,score:.95,mode:'pinyin'});
              else if([...label].length>[...bare].length&&pinyinSubsequenceScore(bare,label)>=.86)hits.push({p,label,score:.86,mode:'subsequence'});
            }
          }
          const unique=[...new Map(hits.map(x=>[x.p.id,x])).values()];
          if(unique.length===1){const{id,seq,name}=unique[0].p;if(id&&Number.isInteger(seq)&&seq>0&&name)return {type:'switch',product:{id,seq,name},text:s,score:unique[0].score,mode:'bare'};}
        }
        const aliasHits=[];
        for(const p of list)for(const alias of ASR_ALIASES[p.mainAlias]||[]){
          const idx=s.indexOf(alias);
          if(idx<0)continue;
          const before=s.slice(Math.max(0,idx-8),idx);
          if(/(?:什么|哪个|哪一|是不是|有没有|不是|不要|不想|别|还是)$/.test(before))continue;
          aliasHits.push({p,score:1,mode:'asr-alias'});
        }
        for(const p of list){
          const label=p.mainAlias;
          if(!label||[...label].length<4)continue;
          const best=bestLabelMatch(s,label);
          if(best.score>=.90&&best.score<.999&&best.index>=0){
            const before=s.slice(Math.max(0,best.index-8),best.index);
            if(/(?:什么|哪个|哪一|是不是|有没有|不是|不要|不想|别|还是)$/.test(before))continue;
            aliasHits.push({p,score:best.score,mode:'near'});
          }
        }
        const aliases=[...new Map(aliasHits.map(x=>[x.p.id,x])).values()];
        if(aliases.length===1){const{id,seq,name}=aliases[0].p;if(id&&Number.isInteger(seq)&&seq>0&&name)return {type:'switch',product:{id,seq,name},text:s,score:aliases[0].score,mode:aliases[0].mode};}
      }
    }
  }
  if(!target)return {type:'none',reason:'no-trigger',text:s};
  const rawNumbers=spokenNumbers(target,true),numbers=rawNumbers;
  if(numbers.length>1)return {type:'none',reason:'ambiguous',text:s};
  // The host often keeps talking after the product name. Only the first phrase
  // after the trigger is the command; using the whole rest of the sentence lets
  // unrelated words dilute coverage and turn a clear name into ambiguous.
  const focus=[...target].slice(0,10).join('');
  const rawExact=exactMatches(focus,list),exact=rawExact;
  if(numbers.length===1){
    const number=numbers[0].number,hits=list.filter(p=>p.seq===number);
    if(!hits.length){
      if(exact.length===1)return switchOf(exact[0],s,list);
      return {type:'none',reason:'missing-number',number,text:s};
    }
    if(hits.length!==1)return {type:'none',reason:'ambiguous',text:s};
    // An explicitly spoken number wins over generic category words elsewhere
    // in the sentence ("换到十九号吧…项链" must select 19, not become ambiguous).
    return switchOf({product:hits[0],score:1,mode:'exact'},s,list);
  }
  if(exact.length===1)return switchOf(exact[0],s,list);
  if(exact.length>1){
    const longest=Math.max(...exact.map(hit=>hit.label.length));
    const top=exact.filter(hit=>hit.label.length===longest);
    if(new Set(top.map(hit=>hit.product.id)).size===1)return switchOf(top[0],s,list);
    // Duplicate-named products (the live host adds variants with the same core
    // name) are common. Voice cannot name the difference, so choose the newest
    // valid sequence; saying an explicit number still selects the older one.
    const names=new Set(top.map(hit=>normalize(hit.product.mainAlias||hit.product.name)));
    if(names.size===1){
      const pick=top.slice().sort((a,b)=>(b.product.seq||0)-(a.product.seq||0))[0];
      return switchOf(pick,s,list);
    }
    return {type:'none',reason:'ambiguous',text:s,candidates:top.slice(0,3)};
  }
  const bareNumber=bareSequenceNumber(target);
  if(bareNumber!=null){
    const hits=list.filter(p=>p.seq===bareNumber);
    if(hits.length===1)return switchOf({product:hits[0],score:1,mode:'exact'},s,list);
    return {type:'none',reason:hits.length?'ambiguous':'missing-number',number:bareNumber,text:s};
  }
  // ASR/legacy aliases are a fallback only. Exact names and numbers always win;
  // very short aliases ('花', '发', '鎏金') must match the whole target, not any
  // substring, otherwise they hijack newer products such as 花印鎏章.
  const directAliases=[];
  for(const p of list)for(const alias of [...(ASR_ALIASES[p.mainAlias]||[]),...(TRIGGER_ONLY_ALIASES[p.mainAlias]||[])]){
    const hit=[...alias].length<=2?normalize(focus)===normalize(alias):focus.includes(alias);
    if(hit)directAliases.push(p);
  }
  const uniqueDirect=[...new Map(directAliases.map(p=>[p.id,p])).values()];
  if(uniqueDirect.length===1){const{id,seq,name}=uniqueDirect[0];if(id&&Number.isInteger(seq)&&seq>0&&name)return {type:'switch',product:{id,seq,name},text:s,score:1,mode:'asr-alias'};}
  const fuzzy=matchProductText(focus,list,{partial,allowStatement:Boolean(trigger)});
  if(fuzzy.type==='switch'||fuzzy.reason==='ambiguous'||fuzzy.reason==='statement')return {...fuzzy,text:s};
  // The host often keeps talking after the product name: e.g. “换到珍珠群吧
  // 这个你们去加一个…”. Full 10-char focus may dilute a near match. Retry
  // shorter prefixes (longest first) and accept only a confident switch.
  if(trigger&&fuzzy.type==='none'&&!rawExact.length&&!rawNumbers.length){
    for(const n of [8,6,4]){
      if([...focus].length<=n)continue;
      const prefix=[...focus].slice(0,n).join('');
      const r=matchProductText(prefix,list,{partial,allowStatement:true});
      if(r.type==='switch'&&Number(r.score||0)>=.80)return {...r,text:s};
    }
  }
  if(rawExact.length||rawNumbers.length)return {type:'none',reason:'statement',text:s};
  if(!list.length)return {type:'none',reason:'no-action',text:s};
  return {type:'none',reason:'no-match',text:s};
}
export function commandHint(result){
  switch(result.reason){
    case 'missing-number':return `已听到${result.number}号，当前中控列表未读到这个编号。请在中控显示该商品。`;
    case 'no-trigger':return '请说「换到＋商品简称」或「换到＋编号」；未说触发词不会自动切换。';
    case 'incomplete-product':return `已识别商品口令，${result.number?`${result.number}号`:'目标商品'}缺少编号、名称或商品ID，已跳过。`;
    case 'ambiguous':return '听到多个商品或编号，已跳过。请只报名一个商品简称或编号。';
    case 'statement':return '这句话提到商品但不像操作指令，未切换。请说「换到X号」或「换到＋简称」。';
    case 'negated':return '听到否定词，本次未执行。';
    case 'no-match':return `当前商品列表里没有这个商品（无此商品），未切换。已听到「${result.text||''}」，请说「换到＋准确名称」或「换到＋编号」。`;
    default:return '没有匹配到商品。请核对「最近商品指令」，或直接说商品简称／编号。';
  }
}
export class Deduper{
  constructor(){this.last='';this.at=0;}
  accept(cmd,now=Date.now()){if(cmd.type==='none')return false;const key=[cmd.type,cmd.product?.id,cmd.product?.seq].join(':');if(this.last===key&&now-this.at<3500)return false;this.last=key;this.at=now;return true;}
}
const ALIAS_MODIFIERS=['轻奢','复古','精致','气质','女款','男款','百搭','通勤','爱心','镂空','镶钻','珍珠','毛衣链','耳钉','耳饰','项链','手链','戒指','新款','小众','高级','简约','法式','甜美','时尚','设计','爆款','日常','饰品','首饰','款'];
const ALIAS_CATEGORIES=['毛衣链','锁骨链','耳钉','耳饰','耳环','项链','手链','戒指','饰品','首饰'];
const CJK_RUN=/^[\u3400-\u9fff]+$/;
function legacySuggestAliases(name){
  const clean=String(name).replace(/^[a-zA-Z0-9·.\s]+/,'').replace(/[，,。；;].*$/,'').trim();
  const words=[...clean.matchAll(/[\u4e00-\u9fff]{2,8}/g)].map(m=>m[0]);
  return [...new Set([clean.slice(0,5),clean.slice(-3),clean.slice(-2),...words.filter(w=>w.length>=3&&w.length<=5),...['银链','锁骨链','耳环','耳钉','项链','手链','戒指'].filter(w=>clean.includes(w))].filter(w=>w&&w.length>=2&&w.length<=5))].slice(0,6);
}
export function suggestAliasInfo(name){
  const raw=String(name??'').normalize('NFKC').trim();
  const hasPrefix=/^rorf\b/i.test(raw)||/^rorf\s*[·•.\-]/i.test(raw);
  const stripped=hasPrefix?raw.replace(/^rorf\s*[·•.\-]?\s*/i,'').replace(/^[【\[（(][^】\]）)]*[】\]）)]\s*/,'').trim():'';
  const match=hasPrefix?stripped.match(/^([\u3400-\u9fff]+)/):null;
  if(match){
    const run=match[1];
    const stop=ALIAS_MODIFIERS.map(word=>({word,index:run.indexOf(word)})).filter(item=>item.index>=0).sort((a,b)=>a.index-b.index||b.word.length-a.word.length)[0];
    let main='',needsReview=false;
    if(stop&&stop.index>=4&&stop.index<=5){
      main=[...run].slice(0,stop.index).join('');
    }else if(!stop){
      const chars=[...run];
      if(chars.length===4||chars.length===5)main=run;
      else if(chars.length>5){main=chars.slice(0,4).join('');needsReview=true;}
    }else{
      main=[...run].slice(0,Math.min(5,[...run].length)).join('');
      needsReview=true;
    }
    if(main.length>=4&&main.length<=5&&CJK_RUN.test(main)){
      const extras=ALIAS_CATEGORIES.filter(word=>run.includes(word)&&word!==main);
      return {main,aliases:[...new Set([main,...extras])].slice(0,6),needsReview};
    }
  }
  const legacy=legacySuggestAliases(name);
  return {main:legacy[0]||'',aliases:legacy,needsReview:false};
}
export function suggestAliases(name){
  const info=suggestAliasInfo(name);
  return [...new Set([info.main,...info.aliases].filter(Boolean))].slice(0,6);
}
// Conflict report used when the side panel saves aliases. Auto-suggested labels are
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
// Pinyin-aware fuzzy matching. A product can be named anywhere in a long ASR
// sentence; we slide a short window over the text instead of requiring the
// whole sentence to equal the alias. Homophones are free, near sounds cost less
// than unrelated characters, and one or two ASR errors are tolerated by length.
function labelThreshold(label){
  const len=[...label].length;
  const errors=len<=2?0:len===3?1:len===4?1:2;
  return Math.max(.62,1-(errors+.18)/len);
}
function pinyinSubsequenceScore(text,label){
  const a=[...String(text??'')],b=[...String(label??'')];
  if(a.length<3||a.length>=b.length)return 0;
  let j=0,matched=0;
  for(const ch of a){
    const ar=readingsOf(ch)||[ch];
    while(j<b.length){
      const br=readingsOf(b[j])||[b[j]];
      if(ch===b[j]||ar.some(x=>br.includes(x))){j++;matched++;break;}
      j++;
    }
  }
  return matched===a.length?.86:0;
}
function bestLabelMatch(text,label){
  if(text.includes(label))return {score:1,mode:'exact',matched:label,same:label.length,index:text.indexOf(label)};
  const chars=[...text],len=[...label].length;
  let best={score:0,mode:'near',matched:'',same:0,index:-1};
  const min=Math.max(1,len-2),max=Math.min(chars.length,len+2);
  for(let n=min;n<=max;n++)for(let i=0;i+n<=chars.length;i++){
    const window=chars.slice(i,i+n).join('');
    const sub=pinyinSubsequenceScore(window,label);
    const score=Math.max(pinyinSimilarity(window,label),sub);
    if(score>best.score)best={score,mode:sub>pinyinSimilarity(window,label)?'subsequence':(score>=.999?'pinyin':'near'),matched:window,same:sameCharacterCount(window,label),index:i};
  }
  return best;
}
// Controlled fast-path for ASR partials: only a complete, very-high-confidence
// exact/ASR-alias product name may execute before final. Number commands and
// fuzzy pinyin/near matches always wait for final (a prefix can still grow to a
// different number/product). Never loosen this to all partials.
export function canCommitPartial(cmd,products=[]){
  if(!cmd||cmd.type!=='switch'||!cmd.product)return false;
  const text=normalize(cmd.text||'');
  const numericPhrase=/[0-9零〇一二两三四五六七八九十百千]+号/.test(text);
  if(numericPhrase){
    // Explicit “N号/链接” IS a complete number command; allow early commit only
    // with the real 换到 trigger, exact score 1 and a uniquely parsed product
    // (this is the common case and saves ~0.5s waiting for SenseVoice final).
    // Bare “换到七十” has no 号 and is rejected below (prefix of 七十二).
    return hasTriggerPhrase(cmd.text||'')&&cmd.mode==='exact'&&Number(cmd.score||0)>=1;
  }
  // Numeric prefixes without “号” are unsafe: “换到七十” can grow into
  // “换到七十二号”. Wait for final.
  if(/[0-9零〇一二两三四五六七八九十百千]+$/.test(text))return false;
  if(!['exact','asr-alias'].includes(cmd.mode||''))return false;
  if(Number(cmd.score||0)<.97)return false;
  const source=(products||[]).find(p=>p.id===cmd.product.id)||cmd.product;
  const alias=normalize(source.mainAlias||source.name||'');
  if(!alias||[...text].length>[...alias].length+2)return false;
  // Two products sharing the same mainAlias (e.g. 71/72 摩卡珠涟) are ambiguous by
  // voice; NEVER early-commit one on a partial. Final uses the same-name latest
  // policy (or an explicit number selects the older one).
  const shared=(products||[]).filter(p=>normalize(p.mainAlias||p.name||'')===normalize(source.mainAlias||source.name||'')).length>1;
  if(shared)return false;
  return [...text].length<=7;
}
// Deterministic, local "语境纠错" for talk-track: map known ASR mishearings
// (ASR_ALIASES) back to the canonical product term. No LLM, no network, no side
// effects. Longer aliases replace first to avoid partial overlap.
export function correctTalkTranscripts(raw=[]){
  const clean=(raw||[]).map(t=>String(t??'').replace(/<unk>/g,'').replace(/[\s，,。！？!?、；：;]+/g,' ').trim()).filter(Boolean);
  const pairs=[];
  for(const [canonical,aliases] of Object.entries(ASR_ALIASES))for(const a of aliases||[])if(a&&a!==canonical)pairs.push([a,canonical]);
  pairs.sort((a,b)=>b[0].length-a[0].length);
  let correctedCount=0;
  const texts=clean.map(t=>{let s=t;for(const [a,c] of pairs)if(s.includes(a)){s=s.split(a).join(c);correctedCount++;}return s;});
  return {texts,correctedCount};
}
// Read-only first slice of the "讲解话术生成" feature. It only assembles a
// structured brief from already-collected data; it never mutates runtime state,
// never switches/cards/lottery, and never fabricates metrics. The actual
// copywriting is done downstream by an agent/skill/service using `prompt`.
export function buildTalkTrackBrief({product=null,transcripts=[],metrics=null,history=null}={}){
  const name=product?.name||'';
  const alias=product?.mainAlias||name||'';
  const corr=correctTalkTranscripts(transcripts);
  const seen=new Set();const deduped=corr.texts.filter(t=>seen.has(t)?false:(seen.add(t),true));
  const points=[];
  for(const m of ALIAS_MODIFIERS)if(name.includes(m)&&!points.includes(m))points.push(m);
  for(const c of ALIAS_CATEGORIES)if(name.includes(c)&&!points.includes(c))points.push(c);
  const historyLine=history?`本场已讲解${history.explainCount||0}次/弹卡${history.cardCount||0}次/讲解时长${Math.round((history.explainDurationMs||0)/1000)}秒`:null;
  let prompt='';
  if(deduped.length&&alias){
    const lines=deduped.slice(-12).map((t,i)=>`${i+1}. ${t}`).join('\n');
    prompt=`请使用 qianfan-talk-track 技能，基于以下千帆助手讲解简报，先做语境纠错与事实核验（未知不编造），再按塑品四步法/FABE 为主播生成3条不同角度、口语化、不重复、可直接照读的讲解话术（每条15-40字）：\n商品：${alias}\n卖点：${points.join('、')||'从商品名与语境提炼'}${historyLine?`\n历史：${historyLine}`:''}\n主播近期原话（含ASR错字，已尽量清洗）：\n${lines}\n约束：不得编造成交/材质/功效；不重复形容词；三条分别偏场景共鸣、卖点可视化、解顾虑/促单。`;
  }
  return {
    product:product?{id:product.id,seq:product.seq,name,mainAlias:alias}:null,
    rawTranscripts:transcripts||[],
    cleanedTranscripts:deduped,
    correctionStatus:!deduped.length?'empty':corr.correctedCount?'local-dictionary':'local-normalized',
    correctedCount:corr.correctedCount,
    sellingPoints:points,
    metrics:metrics||null,
    history:history||null,
    prompt
  };
}
export function buildMultiTalkTrackBrief(briefs=[]){
  const list=(briefs||[]).filter(b=>b?.product?.seq&&(b.product.mainAlias||b.product.name));
  if(!list.length)return '';
  const lines=[`请使用 qianfan-talk-track 技能，处理以下本场已监听到的 ${list.length} 个商品简报。逐个商品：先做语境纠错与事实核验（未知不编造），再按塑品四步法/FABE 为主播各生成 1 条口语化、不重复、可直接照读的主推单句（15–40字），不分一二三、不堆形容词；不得编造成交/材质/功效。最终只输出一张 Markdown 表（商品号|简称|主推单句），表前最多一行纠错，不要逐品长段。`];
  for(let i=0;i<list.length;i++){
    const b=list[i],p=b.product,h=b.history||{};
    lines.push('',`【${i+1} ${p.seq}号 ${p.mainAlias||p.name}】`);
    if(b.sellingPoints?.length)lines.push(`卖点：${b.sellingPoints.join('、')}`);
    if(b.history)lines.push(`本场：讲解${h.explainCount||0}次 / 弹卡${h.cardCount||0}次 / 讲解${Math.round((h.explainDurationMs||0)/1000)}秒`);
    const tx=(b.cleanedTranscripts||[]).slice(-4);
    if(tx.length)lines.push(`主播原话：${tx.join(' / ')}`);
  }
  return lines.join('\n');
}
export function matchProductText(raw,products,{partial=false,allowStatement=false}={}){
  const text=normalize(raw),hits=[];
  let mentioned=false;
  for(const p of products||[]){
    if(!p?.id||!Number.isInteger(p.seq)||p.seq<1||!p.name)continue;
    let best=null;
    for(const label of new Set(productMatchLabels(p).map(normalize).filter(label=>label.length>=2))){
      const result=bestLabelMatch(text,label),len=[...label].length;
      let accept=result.mode==='exact';
      if(!accept&&result.mode==='pinyin')accept=len>=3||result.same>=1;
      if(!accept)accept=result.score>=labelThreshold(label);
      if(!accept)continue;
      const matched=result.matched||label;
      if(!allowStatement&&!hasIntent(text,result.index,matched,partial)){mentioned=true;continue;}
      const base=result.mode==='exact'?1:result.mode==='pinyin'?.97:result.score;
      // A tiny fragment such as 「蝴蝶」 must not beat a full-sounding product
      // name such as 「波点蝴蝶结」. Weight by how much of the spoken target the
      // label covers (target length is the trigger suffix, not the whole ASR line).
      const coverage=Math.min(1,[...label].length/Math.max(1,[...text].length));
      const score=base*(0.3+0.7*coverage);
      if(!best||score>best.score)best={product:p,score,mode:result.mode,label,matched};
    }
    if(best)hits.push(best);
  }
  hits.sort((a,b)=>b.score-a.score);
  // Extremely weak near "hits" (e.g. accidental similarity from filler words
  // like “这个/帮我”) must be treated as no such product. Exact/pinyin hits
  // in long sentences remain valid even if coverage-weighted score is low.
  if(hits.length&&hits[0].mode==='near'&&hits[0].score<.55)return {type:'none',reason:'no-match',text};
  // A low-confidence near hit is still risky when a similar-named product is
  // just below the accept threshold: “约回水地” matched 月光水滴 0.75 while
  // 鸢尾水滴 (the real target) scored 0.63. Require a clear margin over the
  // runner-up for sub-0.9 matches; otherwise wait for the correct final.
  if(hits.length===1&&hits[0].score<.9&&hits[0].mode==='near'){
    const top=hits[0];let runner=null;
    for(const p of products||[]){
      if(!p?.id||p.id===top.product.id)continue;
      for(const label of new Set(productMatchLabels(p).map(normalize).filter(item=>item.length>=2))){
        const r=bestLabelMatch(text,label);
        const base=r.mode==='exact'?1:r.mode==='pinyin'?.97:r.score;
        const coverage=Math.min(1,[...label].length/Math.max(1,[...text].length));
        const score=base*(0.3+0.7*coverage);
        if(!runner||score>runner.score)runner={product:p,score,label};
      }
    }
    if(runner&&top.score-runner.score<.15)return {type:'none',reason:'ambiguous',text,candidates:[top,runner]};
  }
  if(!hits.length&&[...text].length<=8){
    // ASR often drops the first syllable of a 4-character product name. First try
    // an exact suffix (e.g. 次金环 -> 蕾丝金环) or a pinyin prefix (钻向 -> 钻镶),
    // but only when that fragment identifies exactly one product.
    const suffix=[...text].slice(-2).join('');
    const suffixHits=[];
    const prefixHits=[];
    for(const p of products||[]){
      if(!p?.id||!Number.isInteger(p.seq)||p.seq<1||!p.name)continue;
      for(const label of new Set(productMatchLabels(p).map(normalize).filter(item=>item.length>=2))){
        if([...text].length>=2&&[...text].length<[...label].length&&label.endsWith(suffix))suffixHits.push({product:p,label});
        if([...text].length>=2&&[...label].length>=[...text].length&&pinyinSimilarity(text,[...label].slice(0,[...text].length).join(''))>=.999)prefixHits.push({product:p,label});
      }
    }
    const uniqueSuffix=[...new Map(suffixHits.map(x=>[x.product.id,x])).values()];
    if(uniqueSuffix.length===1){const p=uniqueSuffix[0].product,{id,seq,name}=p;if(id&&Number.isInteger(seq)&&seq>0&&name)return {type:'switch',product:{id,seq,name},text,score:.82,mode:'suffix'};}
    const uniquePrefix=[...new Map(prefixHits.map(x=>[x.product.id,x])).values()];
    if(uniquePrefix.length===1){const p=uniquePrefix[0].product,{id,seq,name}=p;if(id&&Number.isInteger(seq)&&seq>0&&name)return {type:'switch',product:{id,seq,name},text,score:.8,mode:'prefix'};}
    // ASR may replace a whole syllable but keep a distinctive two-character
    // stem (e.g. 难幸运气 -> 圣诞幸运星). Only accept when that stem is unique.
    if([...text].length>=3){
      const pairs=new Set();const chars=[...text];for(let i=0;i+2<=chars.length;i++)pairs.add(chars.slice(i,i+2).join(''));
      const keywordHits=[];
      for(const p of products||[]){
        if(!p?.id||!Number.isInteger(p.seq)||p.seq<1||!p.name)continue;
        for(const label of new Set([p.mainAlias,...(p.aliases||[])].map(normalize).filter(item=>item.length>=3))){
          if([...pairs].some(pair=>label.includes(pair)))keywordHits.push({product:p,label});
        }
      }
      const uniqueKeywords=[...new Map(keywordHits.map(x=>[x.product.id,x])).values()];
      if(uniqueKeywords.length===1){const p=uniqueKeywords[0].product,{id,seq,name}=p;if(id&&Number.isInteger(seq)&&seq>0&&name)return {type:'switch',product:{id,seq,name},text,score:.78,mode:'keyword'};}
    }
    // With only 100-200 products, an ASR token that missed the strict threshold
    // can still be corrected to the single nearest alias. Require both a usable
    // score and a margin over the runner-up so ordinary chatter cannot win.
    let best=null,runner=null;
    for(const p of products||[]){
      if(!p?.id||!Number.isInteger(p.seq)||p.seq<1||!p.name)continue;
      for(const label of new Set(productMatchLabels(p).map(normalize).filter(item=>item.length>=2))){
        const result=bestLabelMatch(text,label),score=Math.max(result.score,pinyinSimilarity(text,label));
        if(!best||score>best.score){runner=best;best={product:p,score,mode:'nearest',label,matched:result.matched||label};}
        else if(!runner||score>runner.score)runner={product:p,score};
      }
    }
    if(best&&best.score>=0.68&&(!runner||best.score-runner.score>=0.08)){
      const{id,seq,name}=best.product;
      if(id&&Number.isInteger(seq)&&seq>0&&name)return {type:'switch',product:{id,seq,name},text,score:best.score,mode:'nearest'};
    }
    return {type:'none',reason:mentioned?'statement':'no-match',text};
  }
  if(!hits.length)return {type:'none',reason:mentioned?'statement':'no-match',text};
  const ambiguityMargin=hits[0].mode==='near'&&hits[0].score<.9?.15:.05;
  if(hits.length>1&&hits[0].score-hits[1].score<ambiguityMargin){
    const tied=hits.filter(hit=>hits[0].score-hit.score<ambiguityMargin);
    const names=new Set(tied.map(hit=>normalize(hit.product.mainAlias||hit.product.name)));
    if(names.size===1){
      const pick=tied.slice().sort((a,b)=>(b.product.seq||0)-(a.product.seq||0))[0];
      const {id,seq,name}=pick.product;
      if(id&&Number.isInteger(seq)&&seq>0&&name)return {type:'switch',product:{id,seq,name},text,score:pick.score,mode:pick.mode};
    }
    // Near-identical phonetic candidates (e.g. 蕾丝金环 / 拉丝金环) with an exact
    // score tie: use the earlier product as the benign default; explicit numbers
    // still override. Only for high-confidence hits; a low-confidence 0.75 tie
    // must NOT pick a random “near” product (月光水滴 vs 鸢尾水滴).
    if((hits[0].score>=.9||hits[0].mode!=='near')&&hits[0].score-hits[1].score<1e-9){
      const pick=tied.slice().sort((a,b)=>(a.product.seq||0)-(b.product.seq||0))[0];
      const {id,seq,name}=pick.product;
      if(id&&Number.isInteger(seq)&&seq>0&&name)return {type:'switch',product:{id,seq,name},text,score:pick.score,mode:pick.mode};
    }
    return {type:'none',reason:'ambiguous',text,candidates:hits.slice(0,3)};
  }
  const hit=hits[0],{id,seq,name}=hit.product;
  if(!id||!Number.isInteger(seq)||seq<1||!name)return {type:'none',reason:'incomplete-product',text};
  if((products||[]).some(p=>p!==hit.product&&p.id&&Number.isInteger(p.seq)&&p.seq>0&&(p.id===id||p.seq===seq)))return {type:'none',reason:'ambiguous',text};
  return {type:'switch',product:{id,seq,name},text,score:hit.score,mode:hit.mode};
}
export function defaultRules(){return ['19:00','20:00','21:00','22:00'].map((time,i)=>({id:'default-'+i,days:[0,1,2,3,4,5,6],time,enabled:true}));}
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
// Second-stage analytics: fold the append-only event stream into a per-product
// summary and totals. explain-end events already carry durationMs from
// background pairing, so aggregation stays O(n) and side-effect free.
export function applyPlatformTotals(summary,totals={}){
  if(!totals||!Object.keys(totals).length)return summary;
  return {...summary,products:(summary.products||[]).map(p=>{const t=totals[p.id];if(!t)return p;const m={...(p.platform||{})};for(const k of ['click','exposure','payPeople','amount'])if(t[k]!=null)m[k]=t[k];return {...p,platform:m};})};
}
// Cross-session cumulative platform counters. A session's counter is reset on a
// new session, but we only add increases over the max seen in that session, so
// numbers that fluctuate (or a filter that changes) never subtract or double.
export function mergePlatformCumulative(totals={},sessionState=null,bySku=[],sessionId=null){
  const nextTotals={...(totals||{})};
  let st=sessionState&&sessionState.id===sessionId?{id:sessionId,byId:{...(sessionState.byId||{})}}:{id:sessionId,byId:{}};
  if(sessionId==null)return {totals:nextTotals,session:st};
  for(const item of bySku||[]){
    if(!item?.id)continue;const m=item.metrics||{},prev=st.byId[item.id]||{},cur={...prev},tot={...(nextTotals[item.id]||{})};
    for(const k of ['click','exposure','payPeople','amount']){
      const n=Number(m[k]);if(!Number.isFinite(n))continue;const p=Number(prev[k]||0);
      if(n>p){tot[k]=Number(tot[k]||0)+(n-p);cur[k]=n;}else cur[k]=p;
    }
    st.byId[item.id]=cur;nextTotals[item.id]=tot;
  }
  return {totals:nextTotals,session:st};
}
export function summarizeAnalytics(events){
  const rows=new Map(),totals={explainStarts:0,explainEnds:0,explainDurationMs:0,cardClicks:0,switches:0,platform:0,platformSku:0,lottery:{}};
  for(const e of events||[]){
    if(e.type==='explain-start')totals.explainStarts++;
    if(e.type==='explain-end'){totals.explainEnds++;totals.explainDurationMs+=Number(e.durationMs)||0;}
    if(e.type==='card')totals.cardClicks++;
    if(e.type==='switch')totals.switches++;
    if(e.type==='platform')totals.platform++;
    if(e.type==='platform-sku')totals.platformSku++;
    if(e.type==='lottery'){totals.lottery[e.status]=(totals.lottery[e.status]||0)+1;continue;}
    const seq=e.seq,id=e.id;
    if(!Number.isInteger(seq)||!id)continue;
    let row=rows.get(id);
    if(!row){row={seq,id,name:e.name||'',explainCount:0,explainDurationMs:0,cardClicks:0,switches:0,platform:{},firstAt:e.at,lastAt:e.at};rows.set(id,row);}
    row.lastAt=Math.max(row.lastAt,e.at||0);
    if(e.type==='explain-start')row.explainCount++;
    if(e.type==='explain-end')row.explainDurationMs+=Number(e.durationMs)||0;
    if(e.type==='card')row.cardClicks++;
    if(e.type==='switch')row.switches++;
    if(e.type==='platform-sku')for(const [k,v] of Object.entries(e.metrics||{}))if(Number.isFinite(v))row.platform[k]=v;
  }
  const products=[...rows.values()].sort((a,b)=>b.explainDurationMs-a.explainDurationMs||b.cardClicks-a.cardClicks);
  return {products,totals,count:(events||[]).length};
}
function bucketKey(at,bucket='day'){
  const d=new Date(Number(at)+8*3600000);
  if(bucket==='week'){
    const day=(d.getUTCDay()+6)%7;
    return 'W'+new Date(d.getTime()-day*86400000).toISOString().slice(0,10);
  }
  return bucket==='month'?d.toISOString().slice(0,7):d.toISOString().slice(0,10);
}
export function aggregateAnalytics(events,bucket='day'){
  const map=new Map();
  for(const e of events||[]){
    if(!e||!Number.isFinite(e.at))continue;
    const key=bucketKey(e.at,bucket);
    let b=map.get(key);
    if(!b){b={bucket:key,explainStarts:0,explainDurationMs:0,cardClicks:0,switches:0,network:0,products:{}};map.set(key,b);}
    if(e.type==='explain-start')b.explainStarts++;
    if(e.type==='explain-end')b.explainDurationMs+=Number(e.durationMs)||0;
    if(e.type==='card')b.cardClicks++;
    if(e.type==='switch')b.switches++;
    if(e.type==='network')b.network++;
    if(e.type==='platform')continue;
    if(e.type==='lottery')continue;
    if(!e.id||!Number.isInteger(e.seq))continue;
    let p=b.products[e.id];
    if(!p){p={seq:e.seq,name:e.name||'',explainStarts:0,explainDurationMs:0,cardClicks:0,switches:0};b.products[e.id]=p;}
    if(e.type==='explain-start')p.explainStarts++;
    if(e.type==='explain-end')p.explainDurationMs+=Number(e.durationMs)||0;
    if(e.type==='card')p.cardClicks++;
    if(e.type==='switch')p.switches++;
  }
  return [...map.values()].sort((a,b)=>a.bucket.localeCompare(b.bucket)).map(b=>({...b,products:Object.values(b.products).sort((a,b)=>b.explainDurationMs-a.explainDurationMs||b.cardClicks-a.cardClicks)}));
}
export function analyticsCsv(events,totals=null){
  const summary=applyPlatformTotals(summarizeAnalytics(events),totals||{});
  const hot=classifyHotProducts(summary);
  const lines=['商品ID,序号,商品名,讲解次数,讲解时长(秒),弹卡次数,语音切换次数,商品点击人数,商品曝光人数,支付金额,支付人数,售出,库存,曝光-点击率,点击-支付率,退款金额,退款率,加购,活跃分,判定,首次时间,最近时间'];
  for(const p of hot.products){
    const m=p.platform||{};
    lines.push([p.id,p.seq,`"${String(p.name||'').replace(/"/g,'""')}"`,p.explainCount,(p.explainDurationMs/1000).toFixed(1),p.cardClicks,p.switches,m.click??'',m.exposure??'',m.amount??'',m.payPeople??'',m.sold??'',m.stock??'',p.hotClickRate??m.clickRate??'',p.hotPayRate??m.payRate??'',m.refund??'',m.refundRate??'',m.addCart??'',p.hotScore.toFixed(1),p.levelText||'',p.firstAt?new Date(p.firstAt+8*3600000).toISOString().slice(0,19).replace('T',' '):'',p.lastAt?new Date(p.lastAt+8*3600000).toISOString().slice(0,19).replace('T',' '):''].join(','));
  }
  lines.push(`总计,,${summary.products.length} 个商品,${summary.totals.explainStarts},${(summary.totals.explainDurationMs/1000).toFixed(1)},${summary.totals.cardClicks},${summary.totals.switches},,,,,,,,,,,,,,,,,`);
  return lines.join('\n');
}
// 2026-12-25 boss-confirmed data logic:
// - 爆款：累计点击≥100，且点击率(点击/曝光)≥8%、支付转化率(支付人数/点击)≥8%
// - 潜在爆款：点击≥100，但两项中仅一项≥8%
// - 观察：点击≥100，两项均<8%
// - 数据不足：无平台指标、指标不全或点击<100（数据少不判断）
// 活跃分(hotScore)只用于讲解/弹卡/语音排序，不能单独判爆款。
export const HOT_RULES={minClicks:100,minClickRatePct:8,minPayRatePct:8};
export function classifyHotProducts(summary){
  const rows=(summary?.products||[]).map(p=>{
    const m=p.platform||{};
    const num=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))?Number(v):null;
    const hasPlatform=Object.values(m).some(v=>num(v)!=null);
    const click=num(m.click),exposure=num(m.exposure),payPeople=num(m.payPeople);
    const clickRate=click!=null&&exposure!=null&&exposure>0?click/exposure*100:(num(m.clickRate)!=null?num(m.clickRate):null);
    const payRate=click!=null&&click>0&&payPeople!=null?payPeople/click*100:(num(m.payRate)!=null?num(m.payRate):null);
    const activity=(p.explainCount||0)+(p.explainDurationMs||0)/60000*1.2+(p.cardClicks||0)*0.1+(p.switches||0)*0.5;
    let level='insufficient',levelText='数据不足',levelReason='缺少平台成交数据';
    if(!hasPlatform)levelReason='缺少平台数据（曝光/点击/支付人数），不判定';
    else if(click==null)levelReason='缺少商品点击人数，不判定';
    else if(click<HOT_RULES.minClicks)levelReason=`累计点击不足100（当前${click}），暂不判定`;
    else if(clickRate==null||payRate==null)levelReason='缺少点击率或支付转化率所需指标，暂不判定';
    else if(clickRate>=HOT_RULES.minClickRatePct&&payRate>=HOT_RULES.minPayRatePct){level='hot';levelText='爆款';levelReason=`点击≥100、点击率${clickRate.toFixed(1)}%≥8%、支付转化率${payRate.toFixed(1)}%≥8%`;}
    else if(clickRate>=HOT_RULES.minClickRatePct||payRate>=HOT_RULES.minPayRatePct){level='potential';levelText='潜在爆款';levelReason=clickRate>=HOT_RULES.minClickRatePct?`点击率达标（${clickRate.toFixed(1)}%），支付转化率${payRate.toFixed(1)}%待提升`:`支付转化率达标（${payRate.toFixed(1)}%），点击率${clickRate.toFixed(1)}%待提升`;}
    else {level='watch';levelText='观察';levelReason=`点击≥100，但点击率${clickRate.toFixed(1)}%、支付转化率${payRate.toFixed(1)}%均低于8%`;}
    return {...p,platform:m,hotScore:Math.round(activity*100)/100,hotClickRate:clickRate==null?null:Math.round(clickRate*100)/100,hotPayRate:payRate==null?null:Math.round(payRate*100)/100,level,levelText,levelReason};
  }).sort((a,b)=>b.hotScore-a.hotScore||(Number(b.platform?.click)||0)-(Number(a.platform?.click)||0));
  return {products:rows,totals:summary?.totals||{},count:summary?.count||0};
}
export class Clock{
  constructor(now){this.last=now;}
  due(rules,now){const before=this.last;this.last=now;if(now<before)return [];
    return occurrences(rules,before,now).map(x=>({...x,missed:now-before>5000||now-x.at>=5000}));}
}
// Cancellation never steals a held lock. Emergency stop invalidates the epoch;
// the running task unwinds before another is permitted to acquire it.
export function isActiveProductSwitch(q,p){
  return Boolean(q&&p&&q.activeKind==='switch'&&q.activeTask?.product?.id===p.id&&q.activeTask?.product?.seq===p.seq);
}
export class TaskQueue{
  constructor(){this.generation=0;this.stopEpoch=0;this.activeKind=null;this.busy=false;this.pendingSwitch=null;this.pendingLottery=null;this.current=null;this.paused=false;this.running=false;this.activeTask=null;}
  start(){if(this.busy)throw Error('上一次操作正在停止，请稍后。');this.generation++;this.running=true;this.paused=false;}
  stop(){this.stopEpoch++;this.generation++;this.running=false;this.current=null;this.pendingSwitch=null;this.pendingLottery=null;}
  switchTo(p){
    if(!this.running)return;
    // Idempotent for the same product: an early partial and its final, or any
    // duplicate caller, must not generation++ and cancel the in-flight click.
    if(isActiveProductSwitch(this,p)||(this.pendingSwitch?.id===p?.id&&this.pendingSwitch?.seq===p?.seq))return;
    this.pendingSwitch=p;this.current=null;this.generation++;
  }
  lottery(job){if(!this.running)return false;if(this.pendingLottery)return false;this.pendingLottery=job;return true;}
  async pump(run){if(this.busy||!this.running)return;let task;
    if(this.pendingLottery){task={kind:'lottery',job:this.pendingLottery};this.pendingLottery=null;}
    else if(this.pendingSwitch){task={kind:'switch',product:this.pendingSwitch};this.pendingSwitch=null;}
    else if(this.current&&!this.paused)task={kind:'card',product:this.current};else return;
    const generation=this.generation,stopEpoch=this.stopEpoch;this.busy=true;this.activeKind=task.kind;this.activeTask=task;
    const cancelled=()=>!this.running||stopEpoch!==this.stopEpoch||(task.kind!=='lottery'&&generation!==this.generation);
    try{const result=await run(task,cancelled);if(task.kind==='switch'&&!cancelled()&&result?.ok&&!result?.dry)this.current=task.product;return result;}
    finally{this.busy=false;this.activeKind=null;this.activeTask=null;}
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
