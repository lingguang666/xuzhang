'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {Client} = require('@modelcontextprotocol/sdk/client/index.js');
const {StdioClientTransport} = require('@modelcontextprotocol/sdk/client/stdio.js');

async function verify() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'writing-cases-'));
  const registry = path.join(root,'registry');
  const folder = path.join(root,'portable');
  fs.mkdirSync(folder);
  const client = new Client({name:'writing-cases-acceptance',version:'1'});
  await client.connect(new StdioClientTransport({
    command:process.execPath,args:[path.join(__dirname,'../mcp-server.js')],
    env:{...process.env,XUZHANG_DATA_ROOT:registry,XUZHANG_CATALOG_ROOT:registry},stderr:'pipe'
  }));
  let projectId;
  async function call(name,args) {
    const response = await client.callTool({name,arguments:args});
    assert.ok(!response.isError,response.content[0].text);
    return JSON.parse(response.content[0].text);
  }
  const read = args=>call('read_writing_cases',{projectId,...args});
  try {
    ({projectId} = await call('create_project',{requestId:'accept-writing-cases',name:'案例读取验收',projectDirectory:folder,storageConfirmed:true,workflowMode:'flexible'}));
    const capabilities = await call('read_template_capabilities',{view:'paper'});
    assert.equal(capabilities.writingCases,'read_writing_cases');
    assert.ok(capabilities.capabilities.writingCaseReferences && capabilities.common.includes('read_writing_cases'));
    await call('read_template_capabilities',{view:'interfaces',groups:['learning']});
    const catalog = await read({limit:4});
    assert.equal(catalog.mode,'index');
    assert.ok(catalog.total>4 && !catalog.complete && catalog.nextOffset===4);
    assert.ok(catalog.items.every(item=>item.id && item.title && item.topic && item.indexVersion && !item.text && !item.version));
    const sampleIds = catalog.items.map(item=>item.id);
    const first = catalog.items[0];
    const indexedVersions = Object.fromEntries(catalog.items.map(item=>[item.id,item.indexVersion]));
    // A title already read must never cause newly requested body text to be suppressed.
    const body = await read({caseIds:sampleIds,knownVersions:indexedVersions,limit:25});
    assert.ok(!body.complete && body.nextOffset===3);
    assert.deepEqual(body.items.map(item=>item.id),sampleIds.slice(0,3));
    assert.ok(body.items.every(item=>item.text.includes('### '+item.id) && !item.text.includes('<!-- case:')));
    const last = await read({caseIds:sampleIds,offset:body.nextOffset});
    assert.ok(last.complete && last.nextOffset===null && last.items[0].id===sampleIds[3]);
    const known = {[first.id]:body.items[0].version};
    const repeat = await read({caseIds:[first.id],knownVersions:known});
    assert.deepEqual(repeat.items,[{id:first.id,version:known[first.id],unchanged:true}]);
    const topic = await read({topic:first.topic,limit:2});
    assert.ok(topic.items.every(item=>item.topic===first.topic && !item.text));
    const mixed = await client.callTool({name:'read_writing_cases',arguments:{projectId,caseIds:['absent-case-id',first.id]}});
    assert.ok(mixed.isError);
    console.log('PASS writing cases: portable project routing, compact index, topic selection, whole-case pages and version reuse');
  } finally {await client.close();}
}
verify().catch(error=>{console.error(error);process.exitCode=1;});
