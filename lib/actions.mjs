import {recommend} from './dispatch-guide.mjs'
import {board,workbench,workbenchNames} from './workbench.mjs'
import {requireDecision,verifyTransfer} from './decisions.mjs'
import {materials} from './policy.mjs'
import path from 'node:path'
import {insights,candidates,decide,forget,diagnose,overlap} from './insights.mjs'
import {setRegression,regressionPreview,runRegression} from './regression.mjs'
import {baseline,compare,fileComparison} from './baselines.mjs'
import {shippingPlan,deliver} from './delivery.mjs'
import {lineage,branch,markStable} from './lineage.mjs'
import {halls,plan} from './lanes.mjs'
import {pack,unpack} from './portable.mjs'
import {compactReceipt} from './receipt.mjs'
import {exists,openLocal,localPath,check,clean,id,safeError,root,mkdir,inside,samePath,verifyDir,reveal} from './core.mjs'
import {newProject,note} from './store.mjs'
import {prepareCommit,saveVersion} from './versions.mjs'
import {initialize,version,diff,historyDiff,copyVersion,openDesktop} from './git.mjs'
import {listFiles,readSource,sources,inspectDraft,applyDraft,undoDraft} from './files.mjs'
import {teamFor,locations} from './providers.mjs'
import {roundReport} from './round.mjs'
import {buildDescription} from './build.mjs'
import {addPoint,capture,restore} from './points.mjs'
import {preview,gallery,renderPdf} from './preview.mjs'
import {remember,memoryEntries,contextSummary,journal,configure,runStats} from './context.mjs'
import {busy,verifyWriter,findTask,groupTasks,quota,taskSummary,totalPrompt,create,review,receive,summarize,readPlan} from './tasks.mjs'
import {testFiles,previewTest,runProjectTest} from './test-runner.mjs'
import {automatic,manual,handoff,exportProject} from './reports.mjs'

function state(store,p,all){
 const team=teamFor(p,all)
 return {rev:store.revision,dark:store.pref('dark',false),team,projects:store.projects.map(x=>({id:x.id,name:x.name,folder:x.folder,hidden:x.hidden,running:x.tasks.filter(busy).length})),
  p:{sample:p.sample===true,board:board(p),pendingMerge:p.pendingMerge,regression:p.regression,baselines:p.baselines||[],flows:halls(p,all),stable:p.stable,releases:p.releases||[],insights:insights(p,team),candidates:candidates(p),preferred:recommend(p,team).key,points:(p.points||[]).map(({folder,digest,...x})=>x),memory:memoryEntries(p),journal:journal(p),stats:runStats(p),id:p.id,name:p.name,folder:p.folder,notes:p.notes,mode:p.mode,pause:p.pause,dailyCap:p.dailyCap,used:quota(p),missing:!exists(p.folder),
   tasks:p.tasks.map(taskSummary),events:p.events.slice(0,120).map(({detail,...rest})=>rest),
   artifacts:p.artifacts,reports:p.reports.map(({items,...r})=>r)}}
}
const recordArtifact=(p,name,folder)=>p.artifacts.unshift({id:id(),name,folder,time:Date.now()})
function selectedPath(store,p,b){
 if(b.kind==='project'){verifyDir(p.folder);return p.folder}
 if(b.kind==='draft')return findTask(p,b.t).draft?.place
 if(b.kind==='backup')return path.join(store.dir,'backups')
 if(b.kind==='data')return store.dir
 return p.artifacts.find(a=>a.id===b.id)?.folder
}
function targetFolder(store,b){
 const folder=localPath(b.folder)
 check(!store.projects.some(p=>samePath(p.folder,folder)),'这个项目已存在，请在项目列表内切换或恢复')
 check(!inside(folder,store.dir)&&!inside(store.dir,folder)&&!inside(root,folder),'请在天工工作目录外选择独立文件夹')
 check(!store.projects.some(p=>inside(p.folder,folder)||inside(folder,p.folder)),'为避免混用文件，请给不同项目使用独立目录')
 const protectedRoots=[process.env.SystemRoot,process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.APPDATA,process.env.LOCALAPPDATA,path.join(process.env.USERPROFILE||'','.codex')].filter(Boolean)
 check(!protectedRoots.some(d=>inside(d,folder)),'不能把系统或应用数据目录作为项目')
 check(!samePath(folder,process.env.USERPROFILE||root)&&!inside(folder,root),'请选择独立的项目目录')
 return folder
}
async function add(store,b){
 const name=clean(b.name,36,'项目名')
 const folder=targetFolder(store,b)
 const p=newProject(name,folder)
 if(b.create){
   check(!exists(folder),'目标已存在，请选择导入项目，或填写新目录名')
   mkdir(folder);verifyDir(folder)
   try{await initialize(p);note(p,'已新建项目和本地版本库')}
   catch{note(p,'已新建项目文件夹。Git 初始化未完成，请核对安装和目录权限。')}
 }else{
   verifyDir(folder)
   check(!samePath(folder,process.env.USERPROFILE||root),'请选择具体的项目文件夹')
   note(p,'已添加本地项目')
 }
 store.add(p);return p.id
}
export function actions(store,all,queue){
 const lock=new Set()
 const busyCount=()=>queue.jobs.size+queue.wait.length+lock.size+(queue.connection?.active?1:0)
 const exclusive=async(key,fn)=>{
  check(!lock.has(key),'上一项操作还未完成')
  lock.add(key);try{return await fn()}finally{lock.delete(key)}
 }
 async function action(b){
  check(b&&typeof b.a==='string','缺少操作')
  if(b.a==='ping')return {rev:store.revision,busy:busyCount()}
  if(b.a==='add')return exclusive('add',()=>add(store,b))
  if(b.a==='backup')return store.snapshot()
  if(b.a==='appearance'){store.set('dark',!!b.dark);return true}
  const p=b.p?store.get(b.p):(store.projects.find(p=>p.id===store.pref('active','')&&!p.hidden)||store.projects.find(p=>!p.hidden))
  check(p,'请先添加项目')
  const task=()=>findTask(p,b.t)
  if(p.pendingMerge)check(['state','task','version','report','receipt','lineage','round','diff','historyDiff','draft','open','recoveryPreview','recovery'].includes(b.a),'上次合并中断，请先核对或恢复这批文件')
  if(b.t&&['check','reply','review','skip','apply','undo','resume','schedule'].includes(b.a))check(!task().imported,'迁入记录只能查阅，请另建新任务')
  if(b.t&&['check','reply','review','skip','apply','undo','resume','schedule'].includes(b.a))check(!task().flowId,'请在协作大厅统一操作这轮任务')
  if(['commit','apply','undo','restore','branch','member'].includes(b.a)&&p.flows?.some(x=>x.authorized))check(false,'请先完成或结束并行协作')
  const done=(result=true)=>{store.save(p);return result}
  const group=g=>groupTasks(p,g).map(taskSummary)
  if(workbenchNames.has(b.a)){
   const run=()=>workbench({store,p,b,queue,all,done})
   return ['access','reassign','dispute','flagFailure','importPrefs','workReport'].includes(b.a)?exclusive(p.id,run):run()
  }
  if(b.a==='apply'||b.a==='review'&&b.ok===true)requireDecision(p,p.tasks.filter(j=>j.group===task().group).map(j=>j.id))
  if(b.a==='flowMerge')requireDecision(p,p.tasks.filter(t=>t.flowId===b.id).map(t=>t.id))
  if(b.a==='pack')verifyTransfer(p)
  switch(b.a){
   case 'state':return {...state(store,p,all),extensions:queue.extensions||[],connection:queue.connection?.state(p)}
   case 'recoveryPreview':case 'recovery':return exclusive(p.id,async()=>{
    const pending=p.pendingMerge
    check(pending,'没有中断的合并')
    const unchanged=pending.files.every(x=>readSource(p,x.name).hash===x.before)
    const data=unchanged?{changes:[],digest:pending.point}:await restore(store.dir,p,{point:pending.point})
    if(b.a==='recoveryPreview')return data
    check(b.confirmed===true&&b.digest===data.digest,'恢复范围已更改，请重新核对')
    if(!unchanged)await restore(store.dir,p,{point:pending.point,digest:data.digest,confirmed:true},true)
    delete p.pendingMerge;note(p,'已核对中断的合并，文件均已回到合并前')
    return done()
   })
   case 'regressionSet':return exclusive(p.id,async()=>done(await setRegression(p,b)))
   case 'regressionPreview':return regressionPreview(p)
   case 'regressionRun':return exclusive(p.id,async()=>done(await runRegression(store,p,b)))
   case 'baseline':return exclusive(p.id,async()=>done(await baseline(store.dir,p,b)))
   case 'compare':return compare(store.dir,p,b)
   case 'compareFile':return exclusive(p.id,()=>fileComparison(store.dir,p,b))
   case 'shippingPlan':return shippingPlan(p,b,all)
   case 'deliver':return exclusive(p.id,async()=>done(await deliver(store.dir,p,b,all)))
   case 'lineage':return lineage(p)
   case 'branch':return exclusive(p.id,async()=>done(await branch(p,b)))
   case 'stable':return exclusive(p.id,async()=>done(await markStable(p,b)))
   case 'flowPlan':return exclusive(p.id,async()=>done(await plan(p,b,all)))
   case 'flowStart':return exclusive(p.id,async()=>done(await queue.lanes.start(p,b)))
   case 'flowAdjust':return exclusive(p.id,async()=>done(queue.lanes.adjust(p,b)))
   case 'flowDiff':case 'flowMerge':return exclusive(p.id,async()=>{
    const write=b.a==='flowMerge'
    if(write&&b.post)check(b.post===p.regression?.id&&!p.regression.reviewRequired,'回归计划已改变，请重新核对')
    const r=await queue.lanes.merge(p,b,write)
    if(!write&&p.regression?.scripts.length&&!p.regression.reviewRequired)
     r.suite={id:p.regression.id,files:p.regression.scripts.map(x=>x.file)}
    if(write&&b.post){
     try{
      const view=await regressionPreview(p)
      const test=await runRegression(store,p,{confirmed:true,stamp:view.stamp})
      r.report=test.id
     }catch(e){r.problem=safeError(e);note(p,'已合并，回归未完成 · '+r.problem)}
     done()
    }
    return r
   })
   case 'pack':return exclusive(p.id,async()=>done(await pack(store.dir,p,b)))
   case 'unpackPreview':case 'unpack':return exclusive('add',async()=>{
    targetFolder(store,b)
    return unpack(store,b,b.a==='unpack')
   })
   case 'diagnose':return exclusive(p.id,async()=>done(await diagnose(store.dir,p)))
   case 'decide':decide(p,b);return done()
   case 'forget':forget(p,b);return done()
   case 'receipt':return compactReceipt(task(),p.reports)
   case 'duplicates':return overlap(p,task())
   case 'probe':return exclusive('probe',async()=>{
    check(!p.access?.localOnly,'本地模式不允许通道实测')
    const m=teamFor(p,all)[b.who]
    check(b.confirmed===true&&m?.enabled&&m.auto&&!m.limit.blocked&&busyCount()===1&&!p.pause&&quota(p)<p.dailyCap,'请先核对可用通道、额度并等待其他任务结束')
    const group=await create(p,all,{members:[m.key],kind:'task',title:'连接复测 · '+m.name,goal:'仅返回 TG_CHANNEL_OK'})
    const t=groupTasks(p,group)[0]
    t.probe=true;t.prompt='仅返回 TG_CHANNEL_OK'
    queue.send(p,[t.id])
    return t.id
   })
   case 'buddyCheck':{
    check(!p.access?.localOnly,'本地模式不允许通道实测')
    check(queue.connection,'未配置本机连接检查')
    queue.connection.start(p,b.confirmed);return true
   }
   case 'cancelCheck':queue.connection?.stop(p);return true
   case 'select':store.set('active',p.id);return true
   case 'media':return gallery(p)
   case 'preview':return exclusive('view',()=>preview(store.dir,p,b.file,b.page))
   case 'localPdf':return exclusive('view',()=>renderPdf(store.dir,b.bytes,b.page))
   case 'testFiles':return testFiles(p)
   case 'testSource':return previewTest(p,b.file)
   case 'runTest':return exclusive(p.id,async()=>done(await runProjectTest(store.dir,p,b)))
   case 'version':return version(p,true)
   case 'diff':return diff(p,b.file)
   case 'historyDiff':return historyDiff(p,b.hash)
   case 'desktop':return openDesktop(p)
   case 'codeEditor':{
    const editor=locations.editor
    check(all.codebuddy?.hasEditor&&exists(editor)&&b.confirmed===true,'请先确认要在本机 CodeBuddy CN 中打开的目录。')
    verifyDir(p.folder);await openLocal(editor,[p.folder]);return true
   }
   case 'open':{
    const folder=selectedPath(store,p,b);check(folder,'目录不存在')
    check(b.kind==='project'||inside(store.dir,folder),'不允许打开此路径');return reveal(folder)
   }
   case 'addGit':return exclusive(p.id,async()=>{await initialize(p);note(p,'已建立本地 Git 仓库');return done()})
   case 'clone':return exclusive(p.id,async()=>{
    const folder=await copyVersion(p,b.hash,path.join(store.dir,'versions',p.id))
    recordArtifact(p,'版本副本 '+b.hash.slice(0,8),folder)
    note(p,'已生成独立版本副本 '+b.hash.slice(0,8))
    return done(folder)
   })
   case 'snapshot':return exclusive(p.id,async()=>done(await capture(store.dir,p,b.title)))
   case 'restorePreview':return exclusive(p.id,async()=>restore(store.dir,p,b))
   case 'restore':return exclusive(p.id,async()=>done(await restore(store.dir,p,b,true)))
   case 'commitPreview':return prepareCommit(p)
   case 'commit':return exclusive(p.id,async()=>{
    const hash=await saveVersion(p,b)
    note(p,'已保存本地版本 '+hash.slice(0,8));return done(hash)
   })
   case 'notes':p.notes=clean(b.text,15000,'项目约定',true);note(p,'已更新项目约定');return done()
   case 'rename':p.name=clean(b.name,36,'项目名');return done()
   case 'hide':
    check(!b.hide||(!p.tasks.some(busy)&&queue.connection?.active?.p!==p&&store.projects.some(x=>!x.hidden&&x!==p)),'请先停止任务并保留至少一个可见项目')
    p.hidden=!!b.hide;return done()
   case 'settings':
    check(['标准','省额度','全员协作'].includes(b.mode)&&Number.isInteger(b.cap)&&b.cap>=0&&b.cap<=200,'模式或每日上限无效')
    p.mode=b.mode;p.dailyCap=b.cap;note(p,'已更新派工设置');return done()
   case 'member':{
    check(Object.hasOwn(all,b.who)&&!p.tasks.some(t=>t.who===b.who&&busy(t)),'请先结束该成员的任务')
    const role=clean(b.role,36,'职责')
    const preference=p.preferences[b.who]||{}
    if(b.modelPolicy!==undefined){
     check(teamFor(p,all)[b.who].modelPolicy&&['flash','native'].includes(b.modelPolicy),'请使用列表中的模型设置。')
     if(b.modelPolicy!==(preference.modelPolicy||'flash')){
      check(!p.tasks.some(t=>['等待额度','待续办'].includes(t.status)&&(t.who===b.who||p.tasks.some(j=>j.group===t.group&&j.routes?.[b.who]))),'该成员有已确认的续办任务，请先处理或取消。')
      check(!p.tasks.some(t=>busy(t)&&p.tasks.some(j=>j.group===t.group&&j.routes?.[b.who])),'本轮已确认模型，请在本轮完成后修改。')
     }
     preference.modelPolicy=b.modelPolicy
    }
    if(all[b.who].extension&&b.enabled){
     check(b.confirmed===true,'请明确确认扩展程序和额度来源')
     preference.approved=all[b.who].fingerprint
    }
    p.preferences[b.who]={...preference,role,enabled:!!b.enabled,primary:!!b.primary,manual:!!b.manual}
    note(p,all[b.who].name+' · 已更新项目分工')
    return done()
   }
   case 'pause':
    p.pause=!!b.pause;note(p,p.pause?'已暂停新派工，正在执行的任务继续':'已恢复派工')
    done();queue.lanes.tick(p);queue.pump();return true
   case 'files':return await listFiles(p)
   case 'sources':return sources(p,b.files)
   case 'localTask':return done(await create(p,{self:{key:'self',name:'本人',method:'manual',role:'本地手动记录'}},{kind:'task',members:['self'],title:b.title,goal:b.goal,files:[]}))
   case 'create':return done(await create(p,all,b))
   case 'round':return roundReport(p,task())
   case 'task':{
    const t=task()
    return {...t,materials:materials(t),receipt:compactReceipt(t,p.reports),duplicates:overlap(p,t),guide:buildDescription(t,teamFor(p,all)),full:totalPrompt(t),siblings:group(t.group)}
   }
   case 'plan':return readPlan(task(),p,all)
   case 'summary':return done(await summarize(p,all,b.group))
   case 'send':queue.send(p,b.ids,b.confirmedChain===true,false,{confirmedBuild:b.confirmedBuild===true,retryMinutes:b.retryMinutes});return true
   case 'resume':queue.resume(p,task(),b.confirmed);return true
   case 'schedule':check(b.confirmed===true,'请确认恢复时间');queue.schedule(p,task(),b.at);return true
   case 'configure':configure(p,b,all);return done()
   case 'remember':return done(remember(p,b))
   case 'context':return contextSummary(p)
   case 'skip':{
    const t=task()
    check(!busy(t)&&!t.chain&&['待派发','待返工','已停止','已中断','失败'].includes(t.status),'该任务目前不能跳过')
    note(p,t.title+' · 已跳过',t);t.status='已跳过';return done()
   }
   case 'stop':queue.stop(p,task());return true
   case 'stopAll':{
    p.pause=true
    for(const f of p.flows||[])if(f.authorized){f.authorized=false;f.issue='已停止派工，请核对后继续'}
    queue.connection?.stop(p)
    for(const t of p.tasks)if(busy(t)||['等待额度','待续办'].includes(t.status))queue.stop(p,t)
    return done()
   }
   case 'reply':receive(store.dir,p,task(),b.text,true);return done()
   case 'review':review(p,task(),b);return done()
   case 'draft':return await inspectDraft(p,task())
   case 'apply':return exclusive(p.id,async()=>{
    const t=task();verifyWriter(p,t)
    const backup=applyDraft(store.dir,p,t,b.key)
    addPoint(p,backup,'写入前 · '+t.title,t.id)
    recordArtifact(p,'原文件备份 · '+t.title,backup)
    note(p,'已将 '+t.draft.files.length+' 个文件写入工作目录，未提交版本',t,backup)
    return done(backup)
   })
   case 'undo':return exclusive(p.id,async()=>{
    const t=task();verifyWriter(p,t)
    check(b.confirmed===true,'请先确认撤回范围')
    const backup=undoDraft(store.dir,p,t,b.key)
    addPoint(p,backup,'撤回前 · '+t.title,t.id)
    recordArtifact(p,'撤回前备份 · '+t.title,backup)
    note(p,'已撤回草稿写入，未更改 Git 提交',t,backup)
    return done(backup)
   })
   case 'report':{
    const report=p.reports.find(r=>r.id===b.id);check(report,'找不到记录');return report
   }
   case 'check':return exclusive(p.id,async()=>done(await automatic(store.dir,p,b.t?task():null)))
   case 'record':return done(await manual(p,b))
   case 'handoff':return handoff(p,all,await version(p))
   case 'export':return exclusive(p.id,async()=>{
    const folder=exportProject(store.dir,p,all,await version(p))
    recordArtifact(p,'项目交接材料',folder);note(p,'已导出项目交接和测试记录')
    return done(folder)
   })
   default:check(false,'未知操作')
  }
 }
 return {action,busy:busyCount}
}
