// Presentation only: retain exact report text; no fixed question schema.
const MethodsReview=(()=>{
 function blocks(text){const lines=text.split('\n'),out=[];let i=0;const cells=s=>s.trim().replace(/^\|/,'').replace(/\|$/,'').split(/(?<!\\)\|/).map(x=>x.trim());while(i<lines.length){const start=i,line=lines[i];if(!line.trim()){i++;continue}if(line.trim().startsWith('|')&&i+1<lines.length&&/^\s*\|?[\s:|\-]+\|\s*$/.test(lines[i+1])){const headers=cells(line);i+=2;while(i<lines.length&&lines[i].trim().startsWith('|')){const values=cells(lines[i]);out.push({kind:'row',line:i+1,key:'line-'+(i+1),label:values.slice(0,2).join(' · '),headers,values,raw:lines[i]});i++}continue}if(/^#{1,6}\s/.test(line)){out.push({kind:'heading',level:line.match(/^#+/)[0].length,label:line.replace(/^#+\s*/,''),raw:line,line:i+1,key:'line-'+(i+1)});i++;continue}i++;while(i<lines.length&&lines[i].trim()&&!/^#{1,6}\s|^\s*\|/.test(lines[i]))i++;out.push({kind:'text',raw:lines.slice(start,i).join('\n'),line:start+1,key:'line-'+(start+1),label:'报告第 '+(start+1)+' 行'})}return out}
 return {blocks};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=MethodsReview;
