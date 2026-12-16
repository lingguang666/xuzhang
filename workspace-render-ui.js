// Own the complete page lifecycle here. Feature modules mount their content;
// they must not capture or replace renderContent. Ordering is explicit, not
// determined by the order in which scripts happen to be concatenated.
// Show a new writing task once when entering the project. Remember the view
// locally so chapter clicks, refreshes and comment-only saves remain usable.
function openNewManuscriptChanges(){
 const edit=state.latestAIEdit;
 if(!edit?.editBatchId||!edit.summary?.length||pw.shownEdit===edit.revision)return;
 if((edit.field==='latestPresentationMarks')!==Presentation.active(state))return;
 if(pw.briefEdits&&Object.keys(pw.briefEdits).length)return;
 pw.shownEdit=edit.revision;pw.fullPreview=true;pw.view='manuscript';pwSave();
 const project=currentId();
 requestAnimationFrame(()=>{
  if(project!==currentId()||!fmActive())return;
  document.querySelector('.paper [data-latest-deletion],.paper [data-latest-revision]')?.scrollIntoView({block:'center'});
 });
}
const wsPageClasses={outline:'outline-page','paper-language':'studio-language-page',rules:'rule-center-page'};
function openWorkspacePage(target){
 if(!Object.hasOwn(wsPageClasses,target)||softwareProject()||!fmFlush())return;
 if(target==='paper-language'&&TemplateFeatures.family(state)!=='paper')return;
 if(page===target)return;
 page=target;composer=false;shell();window.scrollTo(0,0);
}
document.addEventListener('click',event=>{
 const button=event.target.closest('[data-action]');
 if(!button)return;
 const target=({'org-outline':'outline','studio-language':'paper-language','wl-rules':'rules'})[button.dataset.action];
 if(target)openWorkspacePage(target);
});
function renderContent() {
  pwToolsObserver?.disconnect();
  if (Object.hasOwn(wsPageClasses,page)&&!softwareProject()) {
    document.body.classList.remove('paper-workspace','wl-chapter','mat-argument');
    const host=document.createElement('section');
    host.className='ws-page '+wsPageClasses[page];
    $('#content').replaceChildren(host);
    wlMount();wlCompactTools();presentationMount();
    if(page==='outline')renderPaperFrame(host);
    else if(page==='rules')renderRuleCenter(host);
    else studioLanguage(host);
    return;
  } else {
    pwPreparePage();
    if (softwareProject()) pw = pwPrefs();
    if (page === 'review' && !softwareProject()) {
      pw = pwPrefs();
      openNewManuscriptChanges();
      wlApplyChapterView();
    }
    renderBaseContent();
    pwMountPage();
    pwMountViewTools();
    pwMountToolsDock();
    ipMount();
    imMount();
    mwMount();
    pvMount();
    adMount();
    rwMount();
    snMount();
  }
  rjMount();
  fwMount();
  pwStrikeButtons();
  ccMount();
  cqMount();
  if (pw.view === 'manuscript') pwNoteButton();
  panel();
  fmMount();
  matMount();
  wlMount();
  wlCompactTools();
  finalReviewMount();
  presentationMount();
}
