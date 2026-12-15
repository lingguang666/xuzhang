'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const localFile=path.join(__dirname,'runtime.local.json');
const local=fs.existsSync(localFile)?JSON.parse(fs.readFileSync(localFile,'utf8')):{};
const dataRoot=path.resolve(process.env.XUZHANG_DATA_ROOT||local.dataRoot||path.join(process.env.LOCALAPPDATA||path.join(os.homedir(),'.local','share'),'Xuzhang','data'));
const bundledPython=path.join(__dirname,'runtime','python','python.exe');
const catalogRoot=path.resolve(process.env.XUZHANG_CATALOG_ROOT||local.catalogRoot||local.dataRoot||path.join(process.env.LOCALAPPDATA||path.join(os.homedir(),'.local','share'),'Xuzhang','data'));
const wikiRoot=local.wikiRoot&&catalogRoot===path.resolve(local.catalogRoot||local.dataRoot||catalogRoot)?path.resolve(local.wikiRoot):path.join(catalogRoot,'WikiSkill');
module.exports={catalogRoot,wikiRoot,dataRoot,instance:crypto.createHash('sha256').update(dataRoot.toLowerCase()).digest('hex').slice(0,20),python:process.env.XUZHANG_PYTHON||(fs.existsSync(bundledPython)?bundledPython:(process.platform==='win32'?'python':'python3'))};
