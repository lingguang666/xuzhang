const fs=require('fs'),assert=require('assert'),path=require('path');
const {chromium}=require(process.env.PLAYWRIGHT_PACKAGE||'playwright');
(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true});
try{
const page=await browser.newPage();
await page.setContent('<button data-action="color" data-color="B5463C">red</button><button data-action="color" data-color="">reset</button><div data-manuscript-preview="full" data-manuscript-node="n">甲乙丙丁</div>');
await page.addScriptTag({content:`
window.state={blueprint:{nodes:[{id:'n'}]},paperWorkflow:{nodes:{n:{introManuscript:{draft:'甲乙丙丁'}}}},events:[]};window.saves=0;window.legacy=0;window.messages=[];
window.currentId=()=> 'project';window.bpNode=()=>({id:'n'});
window.ResultsWorkspace={token:t=>t};window.ManuscriptPreview={render:t=>t};
window.FullManuscript={find:()=>({text:'甲乙丙丁'})};
window.save=()=>{saves++;window.persisted=JSON.stringify(state)};
window.toast=t=>messages.push(t);window.mwMount=window.imMount=window.rwMount=()=>{};
document.addEventListener('click',e=>{if(e.target.closest('[data-action="color"]'))legacy++});
`});
for(const file of ['text-strikes.js','text-colors.js','text-colors-ui.js'])await page.addScriptTag({content:fs.readFileSync(path.join(__dirname,'..',file),'utf8')});
const select=async()=>page.evaluate(()=>{
const host=document.querySelector('[data-manuscript-preview]'),w=document.createTreeWalker(host,NodeFilter.SHOW_TEXT),nodes=[];let n;while(n=w.nextNode())nodes.push(n);
const n2=nodes.find(n=>n.textContent.includes('乙丙')),r=document.createRange();r.setStart(n2,n2.textContent.indexOf('乙'));r.setEnd(n2,n2.textContent.indexOf('丙')+1);const s=getSelection();s.removeAllRanges();s.addRange(r);document.dispatchEvent(new MouseEvent('mouseup',{bubbles:true}));
});
await select();await page.locator('button').first().click();
assert.equal(await page.locator('[data-manuscript-preview] span').evaluate(e=>e.style.color),'rgb(181, 70, 60)');
assert.equal(await page.evaluate(()=>legacy),0);
await page.evaluate(()=>{state=JSON.parse(persisted);document.querySelector('[data-manuscript-preview]').innerHTML=pwColorPreview('甲乙丙丁','n','')});
assert.equal(await page.locator('[data-manuscript-preview] span').textContent(),'乙丙');
await select();await page.locator('button').last().click();
assert.equal(await page.locator('[data-manuscript-preview] span').count(),0);
assert.equal(await page.evaluate(()=>saves),2);
assert.equal(await page.locator('[data-manuscript-preview]').textContent(),'甲乙丙丁');
console.log('PASS manuscript color selection, toolbar click, persisted render, reset, legacy isolation');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
