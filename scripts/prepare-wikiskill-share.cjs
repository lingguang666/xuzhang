'use strict';
// Publish only the retained Markdown. Do not package the study or its project evidence.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),dest=path.resolve(process.argv[2]);
if(dest===root||!fs.existsSync(path.join(dest,'skills','argument-to-manuscript','SKILL.md')))throw Error('请选择已暂存的独立分享目录');
// Older release allowlists missed new local imports. Resolve the actual runtime closure.
const pending=fs.readdirSync(dest).filter(n=>/\.(c?js)$/.test(n)),seen=new Set();
while(pending.length){
  const name=pending.pop();if(seen.has(name))continue;seen.add(name);
  const source=fs.readFileSync(path.join(dest,name),'utf8');
  for(const m of source.matchAll(/require\(['"](\.\/[\w.-]+)['"]\)/g)){
    let dep=m[1].slice(2);if(!path.extname(dep))dep+='.js';
    if(!fs.existsSync(path.join(root,dep)))continue;
    if(!fs.existsSync(path.join(dest,dep)))fs.copyFileSync(path.join(root,dep),path.join(dest,dep));
    if(/\.c?js$/.test(dep))pending.push(dep);
  }
}
fs.writeFileSync(path.join(dest,'连接AI.cmd'),'@echo off\r\n"%~dp0runtime\\node\\node.exe" "%~dp0launcher.cjs" config\r\npause\r\n');
const privateCases=path.join(dest,'skills','argument-to-manuscript','references','mentor-cases');
// Distribute factory skills only. Adopted personal versions stay in the local WikiSkill store.
if(fs.existsSync(privateCases)){
  for(const name of fs.readdirSync(privateCases)){
    if(!name.endsWith('.md')||!fs.statSync(path.join(privateCases,name)).isFile())throw Error('分享目录含意外案例文件');
    fs.unlinkSync(path.join(privateCases,name));
  }
  fs.rmdirSync(privateCases);
}

// Verify generated bundles too. A legacy demo once embedded local paths and feedback.
for(const name of fs.readdirSync(dest).filter(n=>/\.(?:c?js|json|html)$/.test(n))){
 const body=fs.readFileSync(path.join(dest,name),'utf8');
 if(/(?:[A-Z]:[\\/]+Users[\\/]+[0-9]+[\\/]|02_workspace|原Word批注 W-|用户原话：|p-[a-f0-9]{16}\b)/i.test(body))
   throw Error('请检查分享文件中的本机路径、批注或项目标识 '+name);
}
