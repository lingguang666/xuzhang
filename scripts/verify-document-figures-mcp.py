"""Mixed folder + single source through the actual stdio protocol in a new database."""
from pathlib import Path
import os
import runpy
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
JS = r"""
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {Client}=require('@modelcontextprotocol/sdk/client/index.js');
const {StdioClientTransport}=require('@modelcontextprotocol/sdk/client/stdio.js');
const base=process.env.XUZHANG_DATA_ROOT,directory=process.env.FIXTURE_SOURCES;
const projectId='p-00000000000aa010',other='p-00000000000aa012';
const store=require('./store').openStore(base,{skipLegacyImport:true});
for(const id of [projectId,other]){
 const root=path.join(base,id);
 fs.mkdirSync(root,{recursive:true});
 store.addProject({id,root,name:'test',input:require('./paper-presets').template('paper-research')});
}
const get=()=>store.get(projectId);
const client=new Client({name:'document-test',version:'1'});
async function invoke(name,fields={}){
 const res=await client.callTool({name,arguments:{projectId,...fields}});
 assert(!res.isError,name+' '+res.content[0].text.slice(0,500));
 return JSON.parse(res.content[0].text);
}
(async()=>{
 await client.connect(new StdioClientTransport({command:process.execPath,args:[path.resolve('mcp-server.js')],env:{...process.env},stderr:'inherit'}));
 const before=get(),untouched=store.get(other);
 await invoke('select_project');
 const preview=await invoke('import_paper_image',{directory,previewOnly:true});
 assert.equal(preview.failed,0,JSON.stringify(preview));
 assert.equal(preview.planned,1);assert.equal(preview.groups[0].source,"ref.pdf");
 assert.equal(preview.documents,2);assert.equal(preview.documentImages,4);
 const loose=await invoke('import_paper_image',{directory,includeDocuments:false,previewOnly:true});
 assert.equal(loose.requested,1);
 assert.deepEqual(get(),before);assert.equal(store.assets(projectId).length,0);
 const args={directory,baseRevision:preview.revision,requestId:'mixed-documents-001',reason:'测试文内图集'};
 const saved=await invoke('import_paper_image',args);
 assert.equal(saved.failed,0,JSON.stringify(saved));assert.equal(saved.albumCount,1,JSON.stringify(saved));
 assert.equal(saved.imported,5);assert.equal(saved.documentImages,4);
 assert.equal(store.assets(projectId).length,7);
 assert.equal((await invoke('import_paper_image',args)).revision,saved.revision);
 const previewAgain=await invoke('import_paper_image',{directory,previewOnly:true});
 assert.equal(previewAgain.planned,0);
 const {documentFigures}=get().state;
 const pdf=Object.values(documentFigures).find(d=>d.name==='ref.pdf');
 assert.deepEqual(pdf.items.map(i=>i.page),[1,2,3]);
 const detail=await invoke('read_materials',{materialId:pdf.items[1].assetId});
 assert.equal(detail.record.figureSources[0].page,2);
 for(const name of ['ref.pdf','table.docx']){
  const result=await invoke('import_material_file',{path:path.join(directory,name),baseRevision:saved.revision,requestId:'test-path-'+name});
  assert.equal(result.figures?.added,0,JSON.stringify(result));
  assert.equal(result.revision,saved.revision);
  const repeat=await invoke('import_material_file',{sourceId:result.assetId,baseRevision:saved.revision,requestId:'test-id-'+name});
  assert.equal(repeat.added,0);assert.equal(repeat.revision,saved.revision);
 }
 const fromExisting=await invoke('import_material_file',{sourceId:Object.keys(documentFigures)[0],previewOnly:true});
 assert(fromExisting.previewOnly && fromExisting.found>0);
 const stale=await client.callTool({name:'import_material_file',arguments:{projectId,sourceId:Object.keys(documentFigures)[0],
  baseRevision:1,requestId:'stale-sources'}});
 assert(stale.isError);assert.equal(get().revision,saved.revision);
 const invalid=await client.callTool({name:'import_material_file',arguments:{projectId,sourceId:'a-aaaaaaaaaaaaaaaa',previewOnly:true}});
 assert(invalid.isError);
 const legacy=await invoke('import_material_file',{path:path.join(directory,'..','old.doc')});
 assert(legacy.extractionFailed&&legacy.warnings[0].includes('.docx'));
 assert.equal(store.assets(projectId).length,8);
 assert.deepEqual(get().state.blueprint,before.state.blueprint);
 assert.deepEqual(store.get(other),untouched);assert.equal(store.assets(other).length,0);
 console.log('PASS real MCP folder preview, mixed upload, provenance, replay, backfill, old DOC warning, isolation');
})().catch(error=>{console.error(error);process.exitCode=1}).finally(async()=>{await client.close();store.close()});
"""

if __name__ == "__main__":
    fixtures = runpy.run_path(str(ROOT / "scripts" / "verify-document-figures-ui.py"))
    with tempfile.TemporaryDirectory(prefix="xuzhang-doc-mcp-") as tmp:
        folder = Path(tmp, "fixtures")
        folder.mkdir()
        (folder / "ref.pdf").write_bytes(fixtures["mixed_pdf"]())
        (folder / "table.docx").write_bytes(fixtures["word_file"]("test", "#329341"))
        (folder / "loose.png").write_bytes(fixtures["raster"]("#603040"))
        Path(tmp, "old.doc").write_bytes(b"legacy test")
        env = {k: v for k, v in os.environ.items() if not k.startswith("XUZHANG_")}
        env.update(XUZHANG_DATA_ROOT=tmp, XUZHANG_CATALOG_ROOT=tmp, XUZHANG_WIKI_ROOT=tmp,
                   FIXTURE_SOURCES=str(folder), XUZHANG_PYTHON=sys.executable, NODE_NO_WARNINGS="1")
        subprocess.run(["node", "-e", JS], env=env, cwd=ROOT, check=True)
