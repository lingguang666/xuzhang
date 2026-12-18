'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chromium}=require(process.env.PLAYWRIGHT_PACKAGE||'playwright');
const terms=require('../terminology'),review=require('../final-review-service'),full=require('../full-manuscript');
const title='面向消防机器人快装模块的二氧化碳水合物灭火性能试验研究';
const titleNouns=['消防机器人','快装模块','二氧化碳水合物','灭火性能'];
async function selectQuote(page,host,quote,mouse=false){
  const rect=await host.evaluate((el,{quote,mouse})=>{
    el.scrollIntoView({block:'center'});
    const start=el.textContent.indexOf(quote),end=start+quote.length;
    if(start<0)throw Error('Missing test quote');
    const w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT),r=document.createRange();let offset=0,text;
    while((text=w.nextNode())){
      const next=offset+text.length;
      if(offset<=start&&start<next)r.setStart(text,start-offset);
      if(offset<end&&end<=next){r.setEnd(text,end-offset);break;}
      offset=next;
    }
    if(!mouse){const s=getSelection();s.removeAllRanges();s.addRange(r);return;}
    const rect=r.getBoundingClientRect();return {left:rect.left+1,right:rect.right-1,y:(rect.top+rect.bottom)/2};
  },{quote,mouse});
  if(mouse){
    await page.mouse.move(rect.left,rect.y);await page.mouse.down();
    await page.mouse.move(rect.right,rect.y,{steps:8});await page.mouse.up();
  }
}
async function main(){
  const semantic=require('../terminology-analysis'),service=require('../terminology-service');
  const prose='二氧化碳水合物也写作CO₂水合物。测定水的质量，另外记录供液压力和喷射压力。TC1 和 TC10 记录。';
  const rows=semantic.identify([{nodeId:'one',kind:'body',text:prose,start:0}]),blockId=rows[0].blockId,book=terms.empty();
  const concept=(names,quote,scope='document')=>({preferred:names[0],meaning:'试验中所指的对象或指标',reason:'原文在同一语境中使用此叫法',names:names.map(name=>({name,scope,evidence:[{blockId,quote}]}))});
  assert.equal(terms.catalog(rows,book).size,0);
  const compounds=concept(['二氧化碳水合物','CO₂水合物'],'二氧化碳水合物也写作CO₂水合物。');
  const water=concept(['水'],'测定水的质量','quoted');
  book.analysis=semantic.checked(rows,[compounds,water,...['供液压力','喷射压力','TC1','TC10'].map(n=>concept([n],prose))]);
  const index=terms.catalog(rows,book);
  assert.equal(index.get('水').count,1);assert.equal(index.get('TC1').count,1);assert(!index.has('水合物')&&!index.has('二氧化碳'));
  assert.deepEqual(terms.suggestions(rows,index,book).map(c=>c.preferred),['二氧化碳水合物']);
  assert.throws(()=>semantic.checked(rows,[compounds,concept(['水'],'二氧化碳水合物','quoted')]),/完整名称/);
  assert.throws(()=>semantic.checked(rows,[concept(['水'],'水用于取样','quoted')]),/不在所引位置/);
  const edited=semantic.identify([{...rows[0],text:prose+'更新。'}]);assert.equal(terms.suggestions(edited,terms.catalog(edited,book),book).length,0);
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'term-ui-')),store=require('../store').openStore(root,{skipLegacyImport:true});
  const id='p-7733442288556677',draft='记录供液压力。**喷射压力**保持稳定。\n\n图1 喷射压力曲线\n\n| 工况 | 喷射压力 |\n|---|---|\n| 试验 | 高 |';
  const template=process.env.TEST_TERM_TEMPLATE||'writing-general',longQuote='前段记录。'+'这一处属于连续记录。'.repeat(12);
  store.addProject({id,name:'术语验收',root,input:{...require('../paper-presets').template(template),内容:[{名称:'方法'},{名称:'结果'}]}});
  store.mutate(id,1,'fixture-terminology',{},s=>{s.paperWorkflow={version:1,manuscriptTitle:title,active:'manuscript',nodes:{'I-0':{methodsManuscript:{draft}},'I-1':{methodsManuscript:{draft:'出口处的喷射压力。\n\n同种材料也称CO₂水合物。\n\n**前段**记录。\n\n'+longQuote.slice(5)}}},history:[]};});
  store.mutate(id,2,'fixture-terminology-analysis',{},s=>{
    const blocks=terms.blocks(s);
    const concepts=[...titleNouns,'供液压力','喷射压力'].map(name=>{
      const r=blocks.find(r=>r.text.includes(name));
      return {preferred:name,meaning:'用于当前测试的完整名词',reason:'出现在所引原句中',names:[{name,scope:'document',evidence:[{blockId:r.blockId,quote:r.text}]}]};
    });
    const pair=concepts.find(c=>c.preferred==='二氧化碳水合物'),r=blocks.find(r=>r.text.includes('CO₂水合物'));
    pair.names.push({name:'CO₂水合物',scope:'document',evidence:[{blockId:r.blockId,quote:r.text}]});
    service.save(s,{expectedVersion:semantic.version(blocks),concepts});
  });
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    const page=await browser.newPage({viewport:{width:1092,height:763}}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(8500);
    await page.route('https://terms.test/**',async route=>{
      const p=new URL(route.request().url()).pathname;
      if(['/','/app.js','/style.css'].includes(p)){
        return route.fulfill({contentType:p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'text/html',body:fs.readFileSync(path.join(__dirname,'..',p==='/'?'index.html':p.slice(1)))});
      }
      let data={};
      if(p==='/api/state'){
        try{data=route.request().method()==='POST'?store.save(route.request().postDataJSON()):{projects:store.list(),database:store.dbPath};}
        catch(e){errors.push(e.message);return route.fulfill({status:409,body:JSON.stringify({error:e.message})});}
      }else if(p==='/api/versions')data={projects:store.list().map(r=>({id:r.id,revision:r.revision}))};
      else if(p==='/api/projects')data=store.projects();
      else if(p==='/api/migrate')data={preserved:[],recovered:[]};
      else if(p==='/api/connection')data={clients:[]};
      else data=[];
      return route.fulfill({contentType:'application/json',body:JSON.stringify(data)});
    });
    const act=name=>page.locator('[data-term-action="'+name+'"]');
    const enter=async()=>{
      if(!await page.locator('[data-open-terms]').count())await page.locator('[data-action="wh-preview"]').click();
      await page.locator('[data-open-terms]').click();
      await page.locator('[data-term-query]').waitFor();
    };
    const saved=async check=>{await page.waitForFunction(()=>document.querySelector('#save-status')?.textContent.includes('已保存到 SQLite'));assert(check(store.get(id).state));};
    await page.goto('https://terms.test/?project='+id+'&chapter=I-0');
    await page.waitForFunction(()=>!document.querySelector('#app').inert&&document.querySelector('[data-action="wh-preview"]'));
    await enter();
    for(const noun of titleNouns)assert.equal(await page.locator('.term-row [data-term="'+noun+'"]').count(),1);
    assert.equal(await page.locator('.term-row [data-term="面向"]').count(),0);
    await page.locator('[data-term-query]').fill('模块');await act('confirm-all').click();await page.locator('[data-tab="confirmed"]').click();
    assert.match(await page.locator('.term-row').innerText(),/快装模块.*已确认/s);await page.locator('[data-term-query]').fill('');
    await page.locator('[data-tab="pairs"]').click();assert.match(await page.locator('.term-proposal').innerText(),/二氧化碳水合物/);
    await page.locator('.term-proposal summary').click();assert((await page.locator('.term-proposal [data-proof]').count())===2);
    await act('dismiss').click();assert.equal(await page.locator('.term-proposal').count(),0);await act('undo').click();
    await act('approve-all').click();assert.equal(await page.locator('.term-proposal').count(),0);
    await act('undo').click();await page.locator('[data-tab="pending"]').click();
    await act('confirm').filter({hasText:'确认名词'}).first().click();
    await act('close').click();
    await saved(s=>s.terminology.confirmed.length===2&&s.terminology.groups.length===0&&full.find(s,'I-0').text===draft);
    const annotate=page.locator('.pw-control-center button.primary[data-action="annotate"]');
    assert.equal(await page.locator('.pw-control-center [data-action="pw-note"], .toolbar [data-action="annotate"], .fm-paper [data-open-terms], [data-action="fr-scan"]').count(),0);
    assert.equal(await page.locator('.pw-control-center [data-action="annotate"] + [data-open-terms]').count(),1);
    for(const width of [814,1092]){
      await page.setViewportSize({width,height:763});
      const geometry=await annotate.evaluate(button=>{
        const note=button.getBoundingClientRect(),terms=button.nextElementSibling.getBoundingClientRect();
        return {sameRow:Math.abs(note.top+note.height/2-terms.top-terms.height/2)<2,fits:note.left>=0&&terms.right<=innerWidth};
      });
      assert(geometry.sameRow&&geometry.fits,'toolbar controls should stay together at '+width+'px');
    }
    await annotate.click();
    assert.equal(await annotate.getAttribute('aria-pressed'),'true');
    assert.match(await annotate.innerText(),/请划选/);
    const firstChapter=page.locator('.fm-paper [data-manuscript-preview][data-manuscript-node="I-0"]');
    const secondChapter=page.locator('.fm-paper [data-manuscript-preview][data-manuscript-node="I-1"]');
    await selectQuote(page,secondChapter.locator('p').first(),'喷射压力',true);
    assert.equal(await page.locator('#pw-reader-note blockquote').innerText(),'喷射压力');
    await page.locator('#pw-reader-note-text').fill('核对第二章的压力叫法');
    await page.locator('#pw-reader-note-form button[type="submit"]').click();
    await saved(s=>s.comments.some(c=>c.workflowNode==='I-1'&&c.quote==='喷射压力'&&c.workflowTarget.start===4&&c.workflowTarget.end===8&&c.text==='核对第二章的压力叫法'));
    assert.equal(await annotate.getAttribute('aria-pressed'),'false');
    const popup=page.getByRole('group',{name:'选中文字操作'}),quick=popup.getByRole('button',{name:'＋ 批注'}),term=popup.getByRole('button',{name:'加入术语表'});
    await page.setViewportSize({width:814,height:627});
    await selectQuote(page,firstChapter.locator('p').filter({hasText:'图1'}),'喷射压力',true);
    assert(await term.isVisible()&&await quick.isVisible());
    assert(await popup.evaluate(el=>{const box=el.getBoundingClientRect();return box.left>=0&&box.right<=innerWidth&&box.top>=0&&box.bottom<=innerHeight;}));
    assert.equal(await page.locator('#pw-reader-note-form:visible').count(),0,'selecting alone should offer both actions');
    await quick.click();
    assert.equal(await page.locator('#pw-reader-note blockquote').innerText(),'喷射压力');
    await page.locator('#pw-reader-note-text').fill('检查图题中的第二处用名');
    await page.locator('#pw-reader-note-form button[type="submit"]').click();
    const savedQuick=s=>s.comments.find(c=>c.text==='检查图题中的第二处用名');
    await saved(s=>{
      const c=savedQuick(s),t=c.workflowTarget,start=t.previewSnapshot.indexOf('图1 ')+3;
      return c.workflowNode==='I-0'&&t.start===start&&start>t.previewSnapshot.indexOf(c.quote)&&t.end===start+c.quote.length;
    });
    const quickId=savedQuick(store.get(id).state).id;
    const locateNote=page.locator('[data-rail="'+quickId+'"] .pn-link');
    await locateNote.click();
    assert(await firstChapter.locator('p').filter({hasText:'图1'}).locator('[data-pn-marker="'+quickId+'"]').count());
    await page.setViewportSize({width:1092,height:763});
    await selectQuote(page,secondChapter,longQuote);
    await quick.waitFor();assert.equal(await term.isVisible(),false);
    await quick.click();assert.equal(await page.locator('#pw-reader-note blockquote').textContent(),longQuote);
    await page.keyboard.press('Escape');assert.equal(await annotate.getAttribute('aria-pressed'),'false');
    const heading=page.locator('.fm-paper > h1');
    await selectQuote(page,heading,'快装模块');
    await quick.click();await page.locator('#pw-reader-note-text').fill('核对标题用名');
    await page.locator('#pw-reader-note-form button[type="submit"]').click();
    await saved(s=>s.comments.some(c=>c.text==='核对标题用名'&&c.workflowTarget.location.field==='title'&&c.workflowTarget.start===title.indexOf('快装模块')));
    await page.reload();await page.waitForFunction(()=>!document.querySelector('#app').inert);
    if(!await heading.count())await page.locator('[data-action="wh-preview"]').click();
    await locateNote.waitFor();assert.equal(await heading.locator('[data-pn-marker]').count(),1);
    const titleNote=store.get(id).state.comments.find(c=>c.text==='核对标题用名');
    const detail=require('../comment-feed').createReader(store).read({projectId:id,ids:[titleNote.id],context:'quote'});
    assert.equal(detail.items[0].anchor.start,title.indexOf('快装模块'));assert.equal(detail.contexts[0].text,title);
    await selectQuote(page,firstChapter.locator('p').first(),'记录供液');
    await page.locator('[data-add-selection-term]').click();
    assert.match(await page.locator('.term-columns section').last().textContent(),/记录供液/);
    await act('close').click();await enter();
    await page.locator('[data-term-query]').fill('压力');
    const first=page.locator('.term-row [data-term="喷射压力"]').first(),target=page.locator('.term-row [data-term="供液压力"]').first();
    await first.dragTo(target);
    assert.equal(await page.locator('[data-pref]').inputValue(),'供液压力');
    await act('undo').click();assert.equal(await page.locator('[data-pref]').count(),0);
    await first.dragTo(target);await page.locator('[data-allow="caption"]').check();
    const oneUse=page.locator('.term-columns article').filter({hasText:'出口处的'});
    await oneUse.locator('[data-exception]').selectOption('allow');
    await act('close').click();
    await saved(s=>s.terminology?.groups.length===1&&full.find(s,'I-0').text===draft);
    await page.reload();await page.waitForFunction(()=>!document.querySelector('#app').inert);
    await enter();await page.locator('[data-term-query]').fill('喷射压力');await first.click();
    const body=page.locator('.term-columns article').filter({hasText:'保持稳定'});
    await body.locator('[data-replace]').check();await act('apply').click();
    await saved(s=>full.find(s,'I-0').text.includes('**供液压力**保持稳定'));
    const updated=store.get(id),matches=review.read(updated,{view:'all',limit:25}).items.filter(x=>x.kind==='term');
    assert.equal(matches.length,1);assert.equal(matches[0].field,'draft');assert.equal(matches[0].quote,'喷射压力');
    assert.equal(review.read(updated,{view:'terms',nodeId:'I-1'}).items[0].preferred,'供液压力');
    const blocks=terms.blocks(updated.state),catalog=terms.catalog(blocks,updated.state.terminology);
    for(const e of catalog.values())assert.equal(e.count,terms.occurrences(blocks,e.name,catalog).length,e.name);
    store.mutate(id,updated.revision,'reintroduce-old-term',{},s=>full.revise(s,'I-1','',full.find(s,'I-1').text,'出口处的喷射压力。\n\n新段采用喷射压力。'));
    const again=review.read(store.get(id),{view:'all',limit:25}).items.filter(x=>x.kind==='term');
    assert.equal(again.length,2);assert(again.some(m=>m.nodeId==='I-1'&&m.start==='出口处的喷射压力。新段采用'.length));
    assert.equal(terms.replacement('[喷射压力](/喷射压力)与喷射压力',[{start:5,end:9,quote:'喷射压力',preferred:'供液压力'}]),'[喷射压力](/喷射压力)与供液压力');
    const repeated=blocks.filter(r=>r.kind==='body').slice(0,1).map(r=>({...r,text:'同一句旧称。',start:0}));
    repeated.push({...repeated[0],start:6});
    const uses=terms.occurrences(repeated,'旧称');
    assert.notEqual(uses[0].anchor,uses[1].anchor);
    assert.equal(terms.findings(repeated,{groups:[{id:'g',preferred:'新称',terms:['新称','旧称'],allowed:{}}],exceptions:[{term:'旧称',anchor:uses[0].anchor,allow:true}]}).length,1);
    assert.deepEqual(errors,[]);console.log('PASS '+template+': selection-first and toolbar annotations, repeated words, long formatted selections, title anchors, SQLite reload and glossary actions');
  }finally{await browser.close();store.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
