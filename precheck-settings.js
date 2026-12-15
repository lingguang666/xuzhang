'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawn}=require('node:child_process');
const file=()=>path.join(process.env.LOCALAPPDATA||path.join(os.homedir(),'.config'),'Xuzhang','ai-precheck-key.dpapi');
const fail=m=>{throw Object.assign(new Error(m),{status:400})};
function protect(value,decrypt=false){if(process.platform!=='win32')fail('此系统请使用 XUZHANG_OPENAI_API_KEY 环境变量');return new Promise((resolve,reject)=>{
 const script="$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; $v=[Console]::In.ReadToEnd(); "+(decrypt?"$b=[Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($v),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Text.Encoding]::UTF8.GetString($b))":"$b=[Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($v),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($b))");
 const p=spawn('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,stdio:['pipe','pipe','pipe']});let out='';p.stdout.on('data',b=>out+=b);p.stderr.resume();p.on('error',()=>reject(Object.assign(new Error('无法使用 Windows 本地密钥保护'),{status:400})));p.on('close',c=>c===0?resolve(out):reject(Object.assign(new Error('无法读取或保存密钥，请在当前 Windows 账户重新配置'),{status:400})));p.stdin.end(value);
 })}
function status(){return {model:'gpt-5.6-luna',configured:!!process.env.XUZHANG_OPENAI_API_KEY||fs.existsSync(file()),source:process.env.XUZHANG_OPENAI_API_KEY?'environment':'Windows 用户加密存储',note:'密钥不进入项目、接续资料或导出包。每次主动运行才调用 API。'}}
async function key(){if(process.env.XUZHANG_OPENAI_API_KEY)return process.env.XUZHANG_OPENAI_API_KEY;if(!fs.existsSync(file()))return null;return protect(fs.readFileSync(file(),'utf8'),true)}
async function save(a){if(a.remove===true){if(fs.existsSync(file()))fs.unlinkSync(file());return status()}if(typeof a.apiKey!=='string'||a.apiKey.length<20||a.apiKey.length>500||/\s/.test(a.apiKey))fail('请输入有效 API Key');const encrypted=await protect(a.apiKey);fs.mkdirSync(path.dirname(file()),{recursive:true});const temp=file()+'.'+process.pid+'.tmp';fs.writeFileSync(temp,encrypted,{mode:0o600});fs.renameSync(temp,file());return status()}
module.exports={status,key,save};
