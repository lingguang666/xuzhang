const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const listeners={},host={dataset:{resultsSection:'2.1'},textContent:'第一句。第二句。',contains:()=>true,getClientRects:()=>[],classList:{toggle(){}}},rail={querySelector:()=>null,insertAdjacentHTML(){}},button={dataset:{action:'pw-note'},setAttribute(){}},input={value:'建议修改',focus(){}},node={id:'N'},state={comments:[],blueprint:{nodes:[node]}};let project='P',quote='第一句',offset=0,saves=0;
const context={state,reviewHintControls:()=>'',reviewHintValue:()=>({}),pw:{view:'manuscript'},currentId:()=>project,bpNode:()=>node,globalThis:{},esc:x=>x,btn:()=>'',panel(){},pwSave(){},pwApply(){},allComments:()=>[],toast(){},save:()=>saves++,crypto:{randomUUID:()=>String(saves)},selected:null,composer:false,$:s=>s==='#sidepanel'?rail:s==='#pw-reader-note-text'?input:null,document:{querySelectorAll:s=>s==='[data-inline-note]'?[]:[host],querySelector:s=>s.includes('pw-control-center')?button:host,addEventListener:(k,f)=>{(listeners[k]||=[]).push(f)}},window:{getSelection:()=>({rangeCount:1,isCollapsed:false,toString:()=>quote,getRangeAt:()=>({toString:()=>quote,startContainer:{parentElement:{closest:()=>host}},endContainer:{},startOffset:0,cloneRange:()=>({selectNodeContents(){},setEnd(){},toString:()=>host.textContent.slice(0,offset)})})})}};
vm.createContext(context);vm.runInContext(fs.readFileSync(path.join(__dirname,'../ui.js'),'utf8').split('// Shared shortcuts fill an instruction; submission remains explicit.')[1].split("document.addEventListener")[0],context);vm.runInContext(fs.readFileSync(path.join(__dirname,'../intro-manuscript-ui.js'),'utf8').split('// Persistent rendered-manuscript annotation mode. No manuscript text is mutated.')[1],context);
const emit=(type,e={})=>(listeners[type]||[]).forEach(f=>f(e)),click=()=>emit('click',{target:{closest:()=>button},preventDefault(){},stopImmediatePropagation(){}}),submit=()=>emit('submit',{target:{id:'pw-reader-note-form'},preventDefault(){}}),value=s=>vm.runInContext(s,context);
emit('mouseup',{target:{closest:()=>host}});assert.equal(value('pwReaderNote'),null);
click();assert.equal(value('pwReaderMode'),true);assert.equal(value('pwReaderNote'),null);emit('mousedown',{target:{closest:()=>host}});emit('mouseup',{target:{closest:()=>host}});assert.equal(value('pwReaderNote.quote'),quote);
const pending=value('pwReaderNote');emit('mouseup',{target:{closest:()=>null}});assert.equal(value('pwReaderNote'),pending);
submit();assert.equal(saves,1);assert.equal(value('pwReaderMode'),false);assert.equal(value('pwReaderNote'),null);
quote='第二句';offset=4;emit('mouseup',{target:{closest:()=>host}});assert.equal(value('pwReaderNote'),null,'selection alone must not open another editor');click();emit('mousedown',{target:{closest:()=>host}});emit('mouseup',{target:{closest:()=>host}});submit();assert.equal(saves,2);assert.equal(state.comments[1].workflowTarget.start,4);assert.equal(button.textContent,'＋ 添加批注');
click();emit('mousedown',{target:{closest:()=>host}});emit('mouseup',{target:{closest:()=>host}});emit('input',{target:{id:'pw-reader-note-text',value:'未保存'}});const draft=value('pwReaderNote');click();assert.equal(value('pwReaderNote'),draft,'button must preserve pending input');
project='other';submit();assert.equal(saves,2);project='P';host.textContent+='改动';submit();assert.equal(saves,2);
button.dataset.action='pw-reader-cancel';click();assert.equal(value('pwReaderMode'),false);assert.equal(value('pwReaderNote'),null);
console.log('PASS single-shot annotation: click required for each note, save closes editor, pending input and stale guards, cancel');

// Verify the actual results renderer exposes each section to selection handlers.
const resultsSource=fs.readFileSync(path.join(__dirname,'../results-workspace-ui.js'),'utf8');
const renderContext={state:{paperWorkflow:{nodes:{R:{sectionManuscripts:{'3.1':{document:{draft:'First',review:''},confirmation:{quote:''}},'3.2':{document:{draft:'Second',review:''},confirmation:{quote:''}}}}}}},ResultsWorkspace:{config:()=>({sections:[{id:'3.1',title:'First',enabled:true},{id:'3.2',title:'Second',enabled:true}]}),sectionWriting:()=>({stale:false})},esc:x=>x,pwColorPreview:x=>x,ManuscriptPreview:{render:x=>x}};
vm.createContext(renderContext);vm.runInContext(resultsSource.slice(resultsSource.indexOf('function rwSectionManuscripts')),renderContext);
const html=vm.runInContext("rwSectionManuscripts({id:'R'},'legacy')",renderContext);
for(const section of ['3.1','3.2'])assert.ok(html.includes('data-manuscript-preview="results" data-results-section="'+section+'"'),'results section must expose annotation target: '+section);
assert.equal((html.match(/data-manuscript-preview="results"/g)||[]).length,2);
console.log('PASS actual results renderer: separate annotation targets for section manuscripts');

// Even a browser highlight failure must leave the editor available.
let inserted=0;rail.insertAdjacentHTML=()=>inserted++;
vm.runInContext("pwReaderHighlights=function(){throw Error('unsupported highlight')};pwReaderMode=true;pwReaderNote={...pwReaderEmpty(),quote:'第一句'};pwReaderNotePanel()",context);
assert.equal(inserted,1,'highlight failure cannot prevent the editor');
console.log('PASS highlight failure isolation');

