'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const {Readable} = require('node:stream');

async function main() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'export-confirmation-'));
  process.env.XUZHANG_DATA_ROOT = process.env.XUZHANG_CATALOG_ROOT = root;
  const host = '127.0.0.1:4318';
  process.env.PORT = '4318';
  let handleRequest;
  http.createServer = handler => { handleRequest = handler; return {on(){}, listen(){}}; };
  require('../server');
  const store = require('../store').openStore(root, {skipLegacyImport:true});
  const projectId = 'p-1345678123456789';
  store.addProject({id:projectId, name:'确认导出测试', root, input:require('../paper-presets').template('writing-general')});
  const revision = store.get(projectId).revision;
  async function request(url, data, headers = {}) {
    const req = Readable.from(data === undefined ? [] : [Buffer.from(JSON.stringify(data))]);
    Object.assign(req, {url, method:data === undefined ? 'GET' : 'POST', headers:{
      host, origin:'http://'+host, 'content-type':'application/json', 'x-xuzhang-client':'local-ui', ...headers
    }});
    const result = {headers:{}};
    await handleRequest(req, {
      setHeader(key,value){result.headers[key] = value;},
      writeHead(status,values){result.status = status;Object.assign(result.headers,values);},
      end(bytes){result.bytes = bytes;}
    });
    return result;
  }
  try {
    assert.equal((await request('/api/presentation',{projectId},{origin:'http://other.test'})).status,403);
    for (const [route,format] of [['/api/export-word','docx'],['/api/presentation-export','pptx'],['/api/presentation-export','docx']]) {
      const input = {projectId,format,revision};
      assert.equal((await request(route+'?project='+projectId+'&revision='+revision+'&confirmed=true&format='+format)).status,405);
      assert.equal((await request(route,{...input,confirmed:true},{origin:'http://other.test'})).status,403);
      assert.equal((await request(route,{...input,confirmed:true,document:'替换整个稿件'})).status,400);
      assert.equal((await request(route,{...input,revision:revision+1,confirmed:true})).status,409);
    }
    const output = await request('/api/export-word',{projectId,revision});
    assert.equal(output.status,200);
    assert.equal(output.headers['X-Xuzhang-Revision'],String(revision));
    assert.equal(output.bytes.subarray(0,2).toString(),'PK');
    assert.equal(store.get(projectId).revision,revision);
    assert.equal((await request('/api/presentation-export',{projectId,revision,format:'pptx',confirmed:true})).status,409);
    const generating = require('../word-export').exportWord(store,projectId,revision,true);
    store.mutate(projectId,revision,'edit-during-export',{},s=>{s.blueprint.goal='新版本的目标';});
    await assert.rejects(generating,e=>e.status===409);
    store.mutate(projectId,revision+1,'switch-to-ppt-export',{},s=>{s.workspaceFormat='presentation';});
    assert.equal((await request('/api/export-word',{projectId,revision:revision+2,confirmed:true})).status,409);
    console.log('PASS export confirmation: all three formats require same-origin POST, and saved revision; superseded Word snapshot withheld');
  } finally {store.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
