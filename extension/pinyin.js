// Pinyin-aware fuzzy matching. The syllable table is a compact snapshot of
// pinyin-match 1.2.5 (MIT); the similarity code below is local and deliberately
// small so it can run inside the MV3 service worker on every ASR segment.
import {PINYIN} from './pinyin-data.js';

const READINGS=new Map();
for(const [syllable,chars] of Object.entries(PINYIN)){
  for(const ch of chars){
    let list=READINGS.get(ch);
    if(!list)READINGS.set(ch,list=[]);
    if(!list.includes(syllable))list.push(syllable);
  }
}

const INITIAL_ALIAS={zh:'z',ch:'c',sh:'s',n:'l',f:'h',r:'l'};
const FINAL_ALIAS={ang:'an',eng:'en',ing:'in',iang:'ian',uang:'uan'};

export function readingsOf(ch){return READINGS.get(ch)||null;}
export function toPinyin(text){return [...String(text??'')].map(ch=>READINGS.get(ch)?.[0]||ch).join(' ');}

function splitSyllable(s){
  const initial=/^(zh|ch|sh)/.exec(s)?.[0]||s[0]||'';
  return [initial,s.slice(initial.length)];
}
function fuzzyInitial(initial){return INITIAL_ALIAS[initial]||initial;}
function fuzzyFinal(final){return FINAL_ALIAS[final]||final;}

function pairCost(a,b){
  if(a===b)return 0;
  const ra=READINGS.get(a),rb=READINGS.get(b);
  if(!ra||!rb)return 1;
  let best=1;
  for(const x of ra)for(const y of rb){
    if(x===y){best=0;continue;}
    const [ix,fx]=splitSyllable(x),[iy,fy]=splitSyllable(y);
    const sameInitial=ix===iy,sameFinal=fx===fy;
    const sameFuzzyInitial=fuzzyInitial(ix)===fuzzyInitial(iy);
    const sameFuzzyFinal=fuzzyFinal(fx)===fuzzyFinal(fy);
    let cost=1;
    if(sameFuzzyInitial&&sameFuzzyFinal)cost=.15;
    else if(sameInitial||sameFinal)cost=.35;
    else if(sameFuzzyInitial||sameFuzzyFinal)cost=.55;
    if(cost<best)best=cost;
  }
  return best;
}

// 1 = identical pronunciation, 0 = unrelated. Character substitutions between
// homophones cost nothing, which is exactly the ASR failure mode we see most.
export function pinyinSimilarity(a,b){
  const left=[...String(a??'')],right=[...String(b??'')];
  if(!left.length||!right.length)return 0;
  let prev=Array.from({length:right.length+1},(_,j)=>j);
  for(let i=1;i<=left.length;i++){
    const row=[i];
    for(let j=1;j<=right.length;j++)row[j]=Math.min(prev[j]+1,row[j-1]+1,prev[j-1]+pairCost(left[i-1],right[j-1]));
    prev=row;
  }
  return 1-prev[right.length]/Math.max(left.length,right.length);
}

export function sameCharacterCount(a,b){
  const left=[...String(a??'')],right=[...String(b??'')];
  const n=Math.min(left.length,right.length);let same=0;
  for(let i=0;i<n;i++)if(left[i]===right[i])same++;
  return same;
}
