'use strict';
const {diffText}=require('./text-diff');
const sentence=new Intl.Segmenter('zh',{granularity:'sentence'});
const grapheme=new Intl.Segmenter('zh',{granularity:'grapheme'});
const split=(s,by)=>Array.from(by.segment(s),part=>part.segment);
// Adjacent English paragraphs lose even the space after a full stop when
// rendered as textContent. Do not split decimal numbers or dotted initials.
const sentences=s=>split(s,sentence).flatMap(part=>part.split(/(?<=\S\.)(?=[A-Z][a-z])/u));

// Match whole sentences before looking inside them. Markdown previews can lose
// their line breaks, so a shared first character is not a safe paragraph anchor.
// The existing bounded diff operates on UTF-16 units. Give each distinct token
// one opaque unit, including compound emoji, and convert back at the boundary.
function align(a,b,onMatch,onChange){
 let start=0,end=0;
 while(start<a.length&&start<b.length&&a[start]===b[start])start++;
 while(end<a.length-start&&end<b.length-start&&a.at(-1-end)===b.at(-1-end))end++;
 if(start)onMatch(b.slice(0,start));
 const x=a.slice(start,a.length-end),y=b.slice(start,b.length-end);
 const ids=new Map();
 function key(token){
  if(!ids.has(token))ids.set(token,String.fromCharCode(ids.size));
  return ids.get(token);
 }
 if(x.length&&y.length){
  const left=x.map(key).join(''),right=y.map(key).join('');
  // Never alias two distinct tokens if an entire book is rewritten at once.
  if(ids.size>65536)onChange(x,y);
  else{
   let i=0,j=0,insertStart=0;
   for(const {added,text} of diffText(left,right).runs){
    if(added){j+=text.length;continue;}
    // The old diff coalesces unchanged runs on both sides of a deletion.
    // Recover each skipped interval by following their tokens in order.
    let matchStart=j;
    for(let k=0;k<text.length;k++){
     const oldStart=left.indexOf(text[k],i);
     if(i!==oldStart||insertStart!==j){
      if(matchStart<j)onMatch(y.slice(matchStart,j));
      onChange(x.slice(i,oldStart),y.slice(insertStart,j));
      matchStart=j;
     }
     i=oldStart+1;insertStart=++j;
    }
    onMatch(y.slice(matchStart,j));
   }
   if(i<x.length||insertStart<y.length)onChange(x.slice(i),y.slice(insertStart));
  }
 }else if(x.length||y.length)onChange(x,y);
 if(end)onMatch(b.slice(-end));
}

// A paragraph immediately before or after a deletion may itself be edited.
// Pair close sentence variants in order before comparing individual letters.
// Require a substantial shared opening/ending and bound the entire search.
function pairVariants(old,next){
 const n=old.length,m=next.length;
 if(!n||!m||n*m>16000)return [];
 const clean=parts=>parts.map(s=>Array.from(s.trim().replace(/[。！？!?.]+$/u,'')));
 const a=clean(old),b=clean(next),width=m+1,score=new Float64Array((n+1)*width);
 function weight(x,y){
  const len=Math.min(x.length,y.length),size=Math.max(x.length,y.length);
  if(len<2||2*len<size)return 0;
  let first=0,last=0;
  while(first<len&&x[first]===y[first])first++;
  while(last<len-first&&x.at(-1-last)===y.at(-1-last))last++;
  return first+last>=Math.max(2,size/2)?(first+last)/size:0;
 }
 for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--){
  const k=i*width+j;
  score[k]=Math.max(score[k+1],score[k+width],weight(a[i],b[j])+score[k+width+1]);
 }
 const pairs=[];
 for(let i=0,j=0;i<n&&j<m;){
  const k=i*width+j;
  if(score[k]===score[k+width])i++;
  else if(score[k]===score[k+1])j++;
  else pairs.push([i++,j++]);
 }
 return pairs;
}

// All coordinates refer to visible text in the NEW draft, as in DOM Range.
// Old text is separate display data. A replacement has one deletion at the
// beginning of its red range, including replacements at offset zero.
function revisionDiff(before,after){
 before=String(before??'');after=String(after??'');
 const ranges=[],deletions=[];
 let pos=0;
 function keep(parts){for(const part of parts)pos+=part.length;}
 function change(old,next){
  const tail=ranges.at(-1),adjacent=tail?.[1]===pos,at=adjacent?tail[0]:pos;
  if(old){
   if(deletions.at(-1)?.at===at)deletions.at(-1).text+=old;
   else deletions.push({at,text:old});
  }
  if(next){
   pos+=next.length;
   if(adjacent)tail[1]=pos;
   else ranges.push([at,pos]);
  }
 }
 function inside(old,next){
  if(old===next){pos+=next.length;return;}
  if(!old||!next){change(old,next);return;}
  align(split(old,grapheme),split(next,grapheme),keep,(x,y)=>change(x.join(''),y.join('')));
 }
 function passage(old,next){
  // Adjacent rewritten sentences still have positional identities when one
  // edit replaces each of them. Do not pair a split or merged sentence by index.
  if(old.length===next.length){
   for(let i=0;i<old.length;i++)inside(old[i],next[i]);
   return;
  }
  let i=0,j=0;
  for(const [a,b] of pairVariants(old,next)){
   inside(old.slice(i,a).join(''),next.slice(j,b).join(''));
   inside(old[a],next[b]);i=a+1;j=b+1;
  }
  inside(old.slice(i).join(''),next.slice(j).join(''));
 }
 if(before!==after){
  if(!before||!after)change(before,after);
  else align(sentences(before),sentences(after),keep,passage);
 }
 return {ranges,deletions};
}
module.exports={revisionDiff};
