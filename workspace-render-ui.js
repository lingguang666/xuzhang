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
function renderContent() {
  pwToolsObserver?.disconnect();
  if (page === 'thought-map') {
    document.body.classList.remove('paper-workspace');
    $('#content').innerHTML = tmView();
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
    tmMountEntry();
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
