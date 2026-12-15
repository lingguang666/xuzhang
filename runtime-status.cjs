'use strict';
const path=require('node:path');
function inspect(health,{sourceRoot,workflowVersion}){
 const normalize=p=>{const x=path.resolve(p);return process.platform==='win32'?x.toLowerCase():x;};
 const known=typeof health.sourceRoot==='string'&&typeof health.workflowVersion==='string';
 const sameSource=typeof health.sourceRoot==='string'?normalize(health.sourceRoot)===normalize(sourceRoot):null;
 const sameWorkflow=typeof health.workflowVersion==='string'?health.workflowVersion===workflowVersion:null;
 const status=sameSource===false||sameWorkflow===false?'outdated':known?'current':'unknown';
 return {status,sourceRoot:health.sourceRoot||null,workflowVersion:health.workflowVersion||null,expectedSourceRoot:sourceRoot,expectedWorkflowVersion:workflowVersion,needsRestart:status==='outdated',message:status==='current'?'服务源码位置与流程版本匹配；页面显示和操作仍需验收':status==='outdated'?'服务仍使用其他源码或流程版本，请保存页面修改后重启工作站':'服务未提供完整版本信息，尚不能确认已加载新版'};
}
module.exports={inspect};
