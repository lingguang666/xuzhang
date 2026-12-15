'use strict';
// Run from the repository with node scripts/measure-discussion.cjs [--tokens].
// Only the client policy and the data are scripted. The transport, server,
// material imports, revision checks and conditional reads are real.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {Client} = require('@modelcontextprotocol/sdk/client/index.js');
const {StdioClientTransport} = require('@modelcontextprotocol/sdk/client/stdio.js');

const repo = path.resolve(__dirname, '..');
const build = path.join(repo, '.build');
const report = path.join(build, 'measure-discussion.json');
const projectId = 'p-' + '4'.repeat(16);
const nodeId = 'I-0';
const steps = [];
const payloads = []; // In memory only. The on-disk report contains aggregate sizes.
const wantTokens = process.argv.includes('--tokens');

function total(calls) {
  const result = {calls: calls.length};
  const keys = ['requestBytes', 'responseBytes'];
  if (wantTokens) keys.push('requestTokens', 'responseTokens');
  for (const key of keys) result[key] = calls.reduce((n, x) => n + x[key], 0);
  return result;
}

function writeReport() {
  const calls = steps.flatMap(step => step.requests);
  if (wantTokens) {
    const proc = spawnSync(process.env.XUZHANG_PYTHON || 'python',
      ['-X', 'utf8', path.join(__dirname, 'measure-discussion-tokens.py')],
      {input: JSON.stringify(payloads), encoding: 'utf8', timeout: 45000});
    if (proc.status !== 0) throw Error('Token estimate failed. Check Python, tiktoken and cached o200k_base data, or run without --tokens.');
    const counts = JSON.parse(proc.stdout);
    assert.equal(counts.length, 2 * calls.length);
    calls.forEach((call, i) => {
      call.requestTokens = counts[i * 2];
      call.responseTokens = counts[i * 2 + 1];
    });
  }
  const totals = {};
  for (const kind of ['scenario', 'control']) {
    totals[kind] = total(steps.filter(step => step.kind === kind).flatMap(step => step.requests));
  }
  const measured = steps.map(step => ({...step, ...total(step.requests)}));
  const result = {
    mode: 'scripted MCP replay', liveModel: false, liveGrill: false,
    note: '脚本使用合成数据和本机 MCP。追问次数与调用策略由脚本指定，无法代表模型自主行为或实际计费。对照调用单独统计。',
    units: '每次工具调用的请求为 name、arguments 序列化的 JSON，响应为返回的 JSON 文本。按 UTF-8 字节计，不含协议封装、握手、工具列表、模型推理和对话正文。',
    tokenizer: wantTokens ? 'o200k_base (estimated)' : null,
    totals, steps: measured
  };
  fs.writeFileSync(report, JSON.stringify(result, null, 2) + '\n');
  console.log(result.note);
  console.table(measured.map(({name, kind, requests, ...others}) => ({name, kind, ...others})));
  console.log('PASS', totals, '.build/measure-discussion.json');
}

async function replay(dir) {
  Object.assign(process.env, {
    XUZHANG_DATA_ROOT: dir, XUZHANG_CATALOG_ROOT: dir,
    XUZHANG_WIKI_ROOT: path.join(dir, 'wiki'), XUZHANG_NO_BROWSER: '1',
    XUZHANG_MCP_PROFILE: '', XUZHANG_MCP_RELAY: '0'
  });
  const store = require('../store').openStore(dir, {skipLegacyImport:true});
  const client = new Client({name:'discussion-replay', version:'1.0'});
  const section = {nodeId};
  const short = '三组读数均随时间增加。';
  const paragraph = short + '第一组各时刻之间的增量保持一致，第二组在末次测量时增幅最大。第三组各时刻之间的增量也保持一致。';
  function step(name, kind = 'scenario') {
    const row = {name, kind, requests: []};
    steps.push(row);
    return async function call(tool, args = {}) {
      const request = {name:tool, arguments:{projectId, ...args}};
      const response = await client.callTool(request);
      assert(!response.isError, name + ' / ' + tool + ' failed');
      const body = response.content[0].text;
      const sent = JSON.stringify(request);
      row.requests.push({tool, requestBytes:Buffer.byteLength(sent), responseBytes:Buffer.byteLength(body)});
      if (wantTokens) payloads.push(sent, body);
      return JSON.parse(body);
    };
  }
  async function importCSV(call, name, readings) {
    const file = path.join(dir, name + '.csv');
    fs.writeFileSync(file, 't,value\n' + readings.map((y,i) => i + ',' + y).join('\n') + '\n');
    const reply = await call('import_material_file', {path:file});
    assert(reply.assetId && reply.sha256 && !reply.points && !reply.readVersion);
    return reply.assetId;
  }
  async function preview(call, id, expected) {
    const packet = await call('read_material_preview', {materialId:id});
    assert(packet.readVersion && packet.sourceHash && !packet.sampled);
    assert.equal(packet.totalPoints, expected.length);
    assert.deepEqual(packet.points.map(p => p.slice(0,2)), expected.map((v,i) => [i,v]));
    return packet.points.map(point => point[1]);
  }
  try {
    store.addProject({id:projectId, name:'合成读数', root:dir, input:{
      目标:'比较三组读数', workflowMode:'flexible', 内容:[{名称:'引言',草稿:paragraph}]
    }});
    store.mutate(projectId, 1, 'fixture-replay', {}, state => {
      state.paperWorkflow = {version:1, active:'argument', history:[], nodes:{
        [nodeId]:{writingBrief:{recognition:'比较三组增量'},introManuscript:{draft:paragraph + '\n\n后续段落。'}}
      }};
    });
    await client.connect(new StdioClientTransport({
      command:process.execPath, args:[path.join(repo, 'mcp-server.js')], cwd:repo,
      env:{...process.env}, stderr:'ignore'
    }));
    const selected = await step('选择模拟项目')('select_project');
    assert.equal(selected.projectId, projectId);

    const rows = [[2,4,6,8], [2,4,5,7], [3,6,9,12]];
    const ids = [], cached = [];
    const upload = step('导入三份 CSV');
    for (const [i,v] of rows.entries()) ids.push(await importCSV(upload,'group-' + i,v));
    const read = step('首次读取三份预览');
    for (const [i,id] of ids.entries()) cached.push(await preview(read,id,rows[i]));

    const query = {materialLimit:40};
    const initial = await step('按需查材料目录')('read_task_context', query);
    const evidence = x => x.items.filter(row => row.kind === 'evidence-index');
    assert(initial.complete && initial.readVersion);
    const initialRows = evidence(initial);
    for (const id of ids) assert(initialRows.some(row => row.content.id === id));
    const oldRow = initialRows.find(row => row.content.id === ids[1]);

    // Verify ten deterministic answers from the data actually returned by MCP.
    // This does not prompt a model and cannot test whether one chooses to call tools.
    const [a,b,c] = cached;
    const followups = [
      ['第一组起点', () => a[0], 2], ['第二组终点', () => b.at(-1), 7],
      ['第三组峰值', () => Math.max(...c), 12], ['第一组增量', () => a.at(-1)-a[0], 6],
      ['第二组增量', () => b.at(-1)-b[0], 5], ['第三组增量', () => c.at(-1)-c[0], 9],
      ['第一组均值', () => a.reduce((n,v)=>n+v,0)/a.length, 5],
      ['第一、二组终点差', () => a.at(-1)-b.at(-1), 1],
      ['第三、一组终点差', () => c.at(-1)-a.at(-1), 4],
      ['终点最高组号', () => cached.findIndex(x => x.at(-1)===Math.max(...cached.map(y=>y.at(-1))))+1, 3]
    ];
    for (const [topic,answer,expected] of followups) {
      step('模拟追问 · ' + topic);
      assert.equal(answer(),expected);
    }
    const check = await step('核对未变目录')('read_task_context',{...query,knownVersion:initial.readVersion});
    assert(check.notModified && !check.items.length);

    // Files are immutable. Replace one CSV with a revised version via the same
    // relation the UI uses. No second read of the other two files is needed.
    const edit = step('替换第二份 CSV');
    const corrected = [2,4,5,13];
    const updated = await importCSV(edit,'group-1-v2',corrected);
    assert(!ids.includes(updated));
    const fresh = await edit('read_materials',{materialId:updated});
    fresh.record.links = [{kind:'replaces',targetId:ids[1],label:'更新读数'}];
    const saved = await edit('save_material',{
      baseRevision:fresh.revision, requestId:'replace-material-v2', reason:'修订一组读数',
      document:JSON.stringify(fresh.record), expectedBase:fresh.expectedBase
    });
    const delta = await step('只获取变更目录项')('read_task_context',{...query,knownVersion:initial.readVersion});
    assert(delta.complete && delta.readVersion && delta.revision===saved.revision);
    assert.deepEqual(delta.noLongerInScope,[oldRow.id]);
    assert.deepEqual(evidence(delta).map(row=>row.content.id),[updated]);
    assert.equal(delta.items.length,1);
    cached[1] = await preview(step('只补读新版预览'), evidence(delta)[0].content.id, corrected);
    assert.deepEqual(cached.map(v=>v.at(-1)),[8,13,12]);

    const summary = '三组终点读数依次为' + cached.map(v=>v.at(-1)).join('、') + '，第二组最高。';
    const noted = await step('记录一条结论')('submit_discussion',{
      baseRevision:delta.revision,requestId:'note-after-change',reason:'记录讨论结果',
      title:'终点读数比较',summary,noteOnly:true
    });
    assert.equal(noted.revision,delta.revision+1);
    assert.equal(store.get(projectId).state.discussions.at(-1).summary,summary);

    for (const [name, text] of [['正文短句',short],['正文整段',paragraph]]) {
      const row = await step(name)('read_manuscript_section',{...section,limit:text.length});
      assert.equal(row.text,text);
      assert(!row.complete && row.nextOffset===text.length && !row.paperPlan && !row.paragraphDesign);
    }
    const compose = {...section,trigger:'compose'};
    const first = await step('获取正式成稿依据')('read_chapter_workflow',compose);
    assert(first.readVersion && first.paperRules && first.paragraphDesign && first.writingInputs);
    const again = await step('核对成稿依据版本')('read_chapter_workflow',{...compose,knownVersion:first.readVersion});
    assert(again.unchanged && !again.paperRules && !again.paragraphDesign);

    // These calls measure what would be sent if the same query were repeated.
    // Keep them separate from the user scenario and use identical data on both sides.
    const full = await step('对照 · 不带版本查询目录','control')('read_task_context',query);
    const unchanged = await step('对照 · 带版本查询目录','control')('read_task_context',{...query,knownVersion:delta.readVersion});
    assert(full.complete && evidence(full).some(row=>row.content.id===updated));
    assert(!evidence(full).some(row=>row.content.id===ids[1]));
    assert(unchanged.notModified && !unchanged.items.length);
    for (const row of steps) row.verified = true;
  } finally {
    await client.close();
    store.close();
  }
}

(async()=>{
  assert(process.argv.slice(2).every(x=>x==='--tokens'),'Usage: node scripts/measure-discussion.cjs [--tokens]');
  fs.mkdirSync(build,{recursive:true});
  const parent = fs.realpathSync(build);
  const scratch = fs.mkdtempSync(path.join(parent, 'discussion-fixture-'));
  try {
    await replay(scratch);
  } finally {
    assert.equal(fs.realpathSync(scratch),scratch);
    assert.equal(path.dirname(scratch),parent);
    await fs.promises.rm(scratch,{recursive:true,maxRetries:3});
  }
  writeReport();
})().catch(error=>{ console.error(error); process.exitCode=1; });
