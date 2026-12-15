(function(root){'use strict';
// Common ends keep typical edits small; bounded LCS avoids freezing on long rewrites.
// Follow matching runs between sparse edits without allocating a matrix for the whole chapter.
function sparseDiff(a,b){
 const limit=128,offset=limit+1,front=new Int32Array(2*limit+3),history=[];
 front.fill(-1);front[offset+1]=0;
 for(let depth=0;depth<=limit;depth++){
  history.push(front.slice());
  for(let k=-depth;k<=depth;k+=2){
   const index=offset+k;
   let x=k===-depth||(k!==depth&&front[index-1]<front[index+1])?front[index+1]:front[index-1]+1;
   let y=x-k;
   while(x<a.length&&y<b.length&&a[x]===b[y]){x++;y++;}
   front[index]=x;
   if(x!==a.length||y!==b.length)continue;
   const runs=[],removed=[];
   for(let d=depth;d>0;d--){
    const prev=history[d],diagonal=x-y,i=offset+diagonal;
    const insertion=diagonal===-d||(diagonal!==d&&prev[i-1]<prev[i+1]);
    const lastX=prev[i+(insertion?1:-1)],lastY=lastX-(diagonal+(insertion?1:-1));
    const matchStart=lastY+(insertion?1:0);
    if(matchStart<y)runs.push({text:b.slice(matchStart,y),added:false});
    if(insertion)runs.push({text:b[lastY],added:true});else removed.push(a[lastX]);
    x=lastX;y=lastY;
   }
   if(y)runs.push({text:b.slice(0,y),added:false});
   return {runs:runs.reverse(),removed:removed.reverse().join('')};
  }
 }
 return null;
}
// Split a large edit at a surviving, unambiguous passage before marking the middle.
function commonPassage(a,b){
 const size=40,steps=Math.min(64,Math.floor(b.length/size));
 for(let i=0;i<steps;i++){
  const slot=i%2?Math.floor(steps/2)-(i+1)/2:Math.floor(steps/2)+i/2;
  const j=Math.floor((b.length-size)*slot/Math.max(1,steps-1)),sample=b.slice(j,j+size);
  const k=a.indexOf(sample);
  if(k<0||a.indexOf(sample,k+1)>=0||b.indexOf(sample)!==j||b.indexOf(sample,j+1)>=0)continue;
  let left=0,right=size;
  while(k>left&&j>left&&a[k-left-1]===b[j-left-1])left++;
  while(k+right<a.length&&j+right<b.length&&a[k+right]===b[j+right])right++;
  return {old:k-left,next:j-left,length:left+right};
 }
 return null;
}
function diffText(before,after,depth=0){before=String(before??'');after=String(after??'');if(before===after)return {runs:[{text:after,added:false}],removed:'',coarse:false};
 let start=0,end=0;while(start<before.length&&start<after.length&&before[start]===after[start])start++;while(end<before.length-start&&end<after.length-start&&before[before.length-1-end]===after[after.length-1-end])end++;
 const a=before.slice(start,before.length-end),b=after.slice(start,after.length-end),runs=[];const push=(text,added,uncertain=false)=>{if(!text)return;if(runs.at(-1)?.added===added&&!!runs.at(-1).uncertain===uncertain)runs.at(-1).text+=text;else runs.push(uncertain?{text,added,uncertain}:{text,added})};push(after.slice(0,start),false);let removed='',coarse=false;
 if(a.length*b.length>1500000){const sparse=sparseDiff(a,b);if(sparse){for(const run of sparse.runs)push(run.text,run.added,run.uncertain);removed=sparse.removed;}else{
  const anchor=depth<16&&commonPassage(a,b);
  if(anchor){
   const left=diffText(a.slice(0,anchor.old),b.slice(0,anchor.next),depth+1);
   const right=diffText(a.slice(anchor.old+anchor.length),b.slice(anchor.next+anchor.length),depth+1);
   for(const run of left.runs)push(run.text,run.added,run.uncertain);
   push(b.slice(anchor.next,anchor.next+anchor.length),false);
   for(const run of right.runs)push(run.text,run.added,run.uncertain);
   removed=left.removed+right.removed;coarse=left.coarse||right.coarse;
  }else{push(b,true,true);removed=a;coarse=true;}
 }}else{const width=b.length+1,dp=new Uint32Array((a.length+1)*width);for(let i=a.length-1;i>=0;i--)for(let j=b.length-1;j>=0;j--)dp[i*width+j]=a[i]===b[j]?1+dp[(i+1)*width+j+1]:Math.max(dp[(i+1)*width+j],dp[i*width+j+1]);let i=0,j=0;while(i<a.length||j<b.length){if(i<a.length&&j<b.length&&a[i]===b[j]){push(b[j++],false);i++}else if(j<b.length&&(i===a.length||dp[i*width+j+1]>=dp[(i+1)*width+j]))push(b[j++],true);else removed+=a[i++]}}
 push(end?after.slice(-end):'',false);return {runs,removed,coarse};
}
if(typeof module!=='undefined'&&module.exports)module.exports={diffText};else root.XuzhangDiff={diffText};
})(typeof globalThis!=='undefined'?globalThis:this);
