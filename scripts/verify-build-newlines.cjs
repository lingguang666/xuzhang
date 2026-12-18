'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),script=fs.readFileSync(path.join(__dirname,'build.cjs'),'utf8'),outputs=[];
for(const ending of ['\n','\r\n']){const shim={...fs,readFileSync(file,enc){return fs.readFileSync(file,enc).replace(/\r\n?/g,'\n').replace(/\n/g,ending)},writeFileSync(file,text){outputs.push(text)}};vm.runInNewContext(script,{require:n=>n==='node:fs'?shim:require(n),__dirname,console:{log(){}}});}
assert.equal(outputs[0],outputs[1]);for(const text of outputs){new vm.Script(text);assert(text.includes('function pwColorPreview'));assert(text.includes('const CHAPTER_CHECK_CATALOG'));assert(text.includes('function cqMount'));}
console.log('PASS LF/CRLF builds identical; required startup modules included; syntax valid');

const ctx={TextEncoder,structuredClone};vm.createContext(ctx);vm.runInContext('(function(){'+fs.readFileSync(path.join(root,'chapter-composition.js'),'utf8')+'\n'+fs.readFileSync(path.join(root,'results-workspace.js'),'utf8')+'\nglobalThis.probe=ChapterComposition.base({blueprint:{nodes:[]}}, {id:"fixture",logic:"test"});})()',ctx);assert.equal(typeof ctx.probe,'string');assert(outputs[0].indexOf('const ChapterComposition=')>outputs[0].indexOf('(function'));
console.log('PASS composition and results share browser lexical scope');
