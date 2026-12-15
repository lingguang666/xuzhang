// Own the complete page lifecycle here. Feature modules mount their content;
// they must not capture or replace renderContent. Ordering is explicit, not
// determined by the order in which scripts happen to be concatenated.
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
