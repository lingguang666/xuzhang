const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_PACKAGE || 'playwright');
const source = name => fs.readFileSync(path.join(__dirname,'..',name), 'utf8');

(async () => {
  const browser = await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH ||
    undefined});
  try {
    const page = await browser.newPage();
    await page.setContent('<article class="fm-paper"><section class="fm-chapter"><div data-manuscript-preview="full" data-manuscript-node="A"></div></section><div data-fm-references></div></article><aside id="sidepanel"><section class="pw-reading"></section></aside>');
    for (const name of ['manuscript-preview.js','paper-presets.js','presentation-workspace.js','full-manuscript.js','results-workspace.js','final-review.js','final-review-findings.js','terminology-analysis.js','terminology.js'])
      await page.addScriptTag({content:source(name)});
    const pnRange = source('comment-anchors-ui.js').split('function pnSelect')[0].split('function pnRange')[1];
    await page.addScriptTag({content:'function pnRange'+pnRange});
    await page.addScriptTag({content:`
      const state = {blueprint:{nodes:[{id:'A',title:'方法'}]},paperWorkflow:{nodes:{
        A:{methodsManuscript:{draft:'**测量**XXX（看箱体的名称）。本结果仅适用于本实验条件。需核实物件。'}}
      },references:'[1] 书目'}};
      const currentId=()=>'P', fmActive=()=>true, fmFlush=()=>true, toast=()=>{};
      const draw=()=>{document.querySelector('[data-manuscript-preview]').innerHTML=ManuscriptPreview.render(FullManuscript.find(state,'A').text);
        document.querySelector('[data-fm-references]').innerHTML=ManuscriptPreview.render(FullManuscript.references(state));};
      const evidence=FinalReviewFindings.sections(state)[0];
      const semantic='需核实物件';state.finalReviewFindings={items:[{nodeId:'A',sectionId:'',kind:'internal',message:'作者自用措辞',start:evidence.visible.indexOf(semantic),end:evidence.visible.indexOf(semantic)+semantic.length,quote:semantic,sourceVersion:evidence.sourceVersion}]};
      draw();`});
    await page.addScriptTag({content:source('final-review-ui.js')});
    await page.evaluate(() => {
      finalReviewRail(document.querySelector('#sidepanel .pw-reading'));
      finalReviewMount();
    });
    assert.equal(await page.locator('.fm-paper #fr-review, [data-action="fr-scan"]').count(),0);
    await page.waitForFunction(()=>CSS.highlights.has('fr-author-notes'));
    const getMarks = () => page.evaluate(() => Array.from(CSS.highlights.get('fr-author-notes') || [],r=>r.toString()));
    const initial = await getMarks();
    assert(initial.includes('XXX（看箱体的名称）') && initial.includes('需核实物件'));
    assert(!initial.some(s=>s.includes('仅适用于')));
    await page.locator('#sidepanel #fr-review summary').click();
    await page.getByRole('button',{name:/参考文献 ·/}).first().click();
    assert.match(await page.evaluate(()=>Array.from(CSS.highlights.get('fr-current'),r=>r.toString()).join('')),/1/);
    assert.match(await page.evaluate(()=>finalReviewExportNotice()),/包含这些原句/);
    await page.evaluate(()=>{
      state.paperWorkflow.nodes.A.methodsManuscript.draft='测量在试验箱内完成。文献[1]。';draw();finalReviewSync();
    });
    await page.waitForFunction(()=>!CSS.highlights.has('fr-author-notes'));
    assert.equal(await page.locator('#fr-review').isVisible(),false);
    assert.equal((await getMarks()).length,0);
    assert.equal(await page.evaluate(()=>finalReviewExportNotice()),'');
    console.log('PASS automatic review in reading panel: exact Markdown and reference offsets, blue overlays, source edits and optional export');
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
