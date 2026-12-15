'use strict';
const workflowVersion='workspace-20261125-project-archive-v1';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
function read(){
 const skillPaths={},versions={};
 const catalog=require('./template-skill-catalog'),wiki=require('./wikiskill-workstation');
 for(const name of catalog.families.paper.skills){
  const dir=path.dirname(catalog.factory(name)),entryFile=wiki.effective(null,'',name,'paper').file;
  const h=crypto.createHash('sha256');
  function walk(directory){
   for(const entry of fs.readdirSync(directory,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
    const file=path.join(directory,entry.name);
    if(entry.isDirectory())walk(file);
    else if(/\.(md|json)$/.test(entry.name)){
     const relative=path.relative(dir,file).replace(/\\/g,'/');
     h.update(relative);
     h.update(fs.readFileSync(relative==='SKILL.md'?entryFile:file));
    }
   }
  }
  walk(dir);
  skillPaths[name]=entryFile;
  versions[name]=h.digest('hex');
 }
 return {schemaVersion:1,templateFeatures:'read_template_capabilities',deliveryPolicy:require('./template-features').policy,migrationGuide:path.join(__dirname,'docs','project-migration.md'),projectMigration:['preview_project_migration','migrate_project','read_project_migration','verify_project_migration'],chapterWorkflow:'read_chapter_workflow',materialAnalysis:{read:'read_material_analysis',save:'save_material_analysis'},materialRecords:'read_materials / save_material',writingCases:'read_writing_cases',workflowVersion,skillPaths,versions,presentation:{read:'read_presentation',save:'save_presentation',exports:['pptx','docx'],preview:'wireframe-with-notes'},capabilities:{writingCaseReferences:true,redStrikethrough:true,workflowChoice:true,chapterNavigationPersistence:true,argumentCheckAnnotations:true,latestComments:true,incrementalComments:true,commentReadGuards:true,aiTextColors:true,mentorBatchDelete:true,wordImportPreview:true,wordImport:true,planBeforeDraft:true,scopedConfirmation:true,sectionManuscripts:true,selectedWritingPacket:true,databaseImages:true,legacyDraftReadable:true,chapterCompletionChecks:true,classroomReadOnly:true,focusedReads:true,fieldReads:true,conditionalItemReads:true,conditionalWorkspaceReads:true,scopedRelatedFigures:true,referenceValidity:true},canonical:'本机论文模板当前生效技能；参考文件位于配套目录',adapters:{results:'read_results_workspace / confirm_results_plan',otherChapters:'read_task_context(writing=composition) / save_chapter_plan / confirm_chapter_plan'},common:['preview_project_migration','migrate_project','read_project_migration','verify_project_migration','read_writing_cases','read_final_review','save_final_review_findings','read_materials','save_material','read_material_preview','read_chapter_workflow','read_text_marks','set_text_marks','read_comments','preview_paper_docx','import_paper_docx','read_workspace_item','read_chapter_checks','save_chapter_checks','read_task_context(writing=sources)','read_task_context(writing=packet)','read_section_manuscript','save_section_manuscript']};}
module.exports={read,workflowVersion};
