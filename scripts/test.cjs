'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..');
// Discover both conventions. Default includes every verification, including HTTP.
const inventory=['','scripts'].flatMap(dir=>fs.readdirSync(path.join(root,dir)).filter(file=>/^verify[-_].*\.cjs$/.test(file)).map(file=>(dir?dir+'/':'')+file)).sort();
const integration=new Set(['verify_drama.cjs','verify_workstation.cjs','scripts/verify-distribution.cjs']);
const args=process.argv.slice(2);
if(args.some(a=>!['--list','--offline'].includes(a)))throw Error('Supported flags: --list, --offline');
if(args.includes('--list')){console.log(inventory.map(f=>`${integration.has(f)?'integration':'local'} ${f}`).join('\n'));process.exit(0);}
fs.mkdirSync(path.join(root,'验证数据'),{recursive:true});
const temp=path.join(root,'.build','test-temp');fs.mkdirSync(temp,{recursive:true});
const env={...process.env,TEMP:temp,TMP:temp,TMPDIR:temp},results=[];
function run(file){
 const start=Date.now();console.log('\nRUN '+file);
 const catalog=fs.mkdtempSync(path.join(temp,'catalog-'));
 const r=spawnSync(process.execPath,[path.join(root,file)],{cwd:root,stdio:'inherit',env:{...env,XUZHANG_CATALOG_ROOT:catalog},timeout:120000});
 const result={file,status:r.status===0?'passed':'failed',exitCode:r.status,error:r.error?.message,ms:Date.now()-start};
 results.push(result);console.log(result.status.toUpperCase()+' '+file);return result.status==='passed';
}
if(run('scripts/build.cjs'))for(const file of inventory){
 if(args.includes('--offline')&&integration.has(file)){results.push({file,status:'skipped',reason:'explicit --offline; requires local HTTP process'});continue;}
 run(file);
}
const report=path.join(root,'.build',args.includes('--offline')?'test-results-offline.json':'test-results.json');
fs.writeFileSync(report,JSON.stringify({at:new Date().toISOString(),mode:args.includes('--offline')?'offline':'all',inventory,results},null,2));
for(const status of ['passed','failed','skipped'])console.log(`${status}: ${results.filter(r=>r.status===status).length}`);
console.log('Report: '+report);process.exitCode=results.some(r=>r.status==='failed')?1:0;
