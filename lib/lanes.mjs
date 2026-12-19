// 第三代并行协作。调度只产生隔离副本，进入原目录必须再核对一次。
import {readReview,reviewPrompt} from './static-review.mjs'
import {reviewTurn,reviewHistory,checkedReceipt,reviewEvidence,confirmEvidence,evidenceText} from './review-evidence.mjs'
import {impact} from './impact.mjs'
import {checkOutbound,requireScope} from './policy.mjs'
import fs from 'node:fs'
import path from 'node:path'
import {check,id,clean,sha,inside,verifyDir,mkdir,safeError} from './core.mjs'
import {sourcePrompt,codePrompt,sources,readSource,checkDraft,inspectDraft,writeBatch,validateName} from './files.mjs'
import {modelRelation} from './models.mjs'
export {modelRelation} from './models.mjs'
import {teamFor} from './providers.mjs'
import {graph} from './graph.mjs'
import {note,status} from './store.mjs'
import {report} from './reports.mjs'
import {addPoint} from './points.mjs'
import {compactReceipt} from './receipt.mjs'
import {cleanBase,isolate,recordLane} from './lineage.mjs'
import {version,copyVersion,head} from './git.mjs'
import {used} from './context.mjs'

const active=t=>['执行中','排队中','检查中'].includes(t.status)
const done=t=>['已交付','已审查','已验收'].includes(t.status)
const route=m=>[m?.key,m?.method,m?.modelId,m?.modelPolicy].join('|')
const get=(p,id)=>{const f=p.flows?.find(x=>x.id===id);check(f,'这轮协作不存在');return f}
const job=(p,n)=>{const t=p.tasks.find(x=>x.id===n.task);check(t,'分工记录与任务不匹配');return t}
const nodesOf=(p,f)=>f.nodes.map(n=>({...n,status:job(p,n).status}))
const readyOf=(p,f)=>graph(nodesOf(p,f))
const digest=(p,f,team)=>sha(JSON.stringify([p.id,f.id,f.base,f.branch,f.nodes.map(n=>[n.id,n.task,n.needs,n.files,n.who,n.title,n.kind,n.goal,n.optional,n.important,n.proof?.hash,n.proof?.parentStamp,route(team[n.who]),job(p,n).status])]))

function compatible(nodes,team){
 const warnings=[]
 for(const n of nodes.filter(x=>x.kind==='review')){
  const inputs=nodes.filter(x=>n.needs.includes(x.id)&&x.kind==='code')
  check(inputs.length>0,'审查至少需要一个开发前置任务')
  for(const input of inputs){
   const relation=modelRelation(input.usedModel||team[input.who],n.usedModel||team[n.who])
   check(n.who!==input.who,'开发者不能审查自己的交付')
   if(relation==='same'){
    check(!input.important,'关键改动不能让两个相同模型互审。请另选审查通道。')
    warnings.push(n.title+' 与 '+input.title+' 选用了相同的模型，建议更换审查成员。')
   }else if(relation==='unconfirmed')warnings.push(n.title+' 走独立通道，尚不能证明底层模型不同。请人工复核。')
  }
 }
 for(const n of nodes.filter(x=>x.important)){
  check(n.kind==='code'&&!n.optional&&nodes.some(r=>r.kind==='review'&&!r.optional&&r.needs.includes(n.id)),'每项关键开发都需要指定不可跳过的独立审查')
 }
 return [...new Set(warnings)]
}
function layout(p,f,all){
 const team=teamFor(p,all)
 const nodes=nodesOf(p,f)
 const progress=graph(nodes)
 let warnings
 try{warnings=f.imported?f.reviewWarnings||[]:(f.merged||f.closed)&&f.reviewWarnings?f.reviewWarnings:compatible(nodes,team)}catch(e){warnings=[safeError(e)]}
 const tasks=nodes.map(n=>{
  const t=job(p,n)
  return {...n,hasClone:!!n.folder,model:t.model||team[n.who]?.modelLabel||'软件当前模型',
   attempts:t.attempts,report:t.report||'',filesChanged:t.draft?.files.map(o=>o.name)||[],
   reviewLocked:n.kind==='review'&&!f.closed&&!f.merged&&!!t.reply&&reviewHistory(p,f,n,t.forwarded).length>=2,
   reviewKind:t.review?.kind,result:t.review?.summary||t.issue||'',elapsed:t.started?(t.ended||Date.now())-t.started:0}
 })
 return {impact:f.impact,id:f.id,title:f.title,base:f.base,branch:f.branch,created:f.created,started:f.started,approved:f.approved,
  imported:!!f.imported,merged:f.merged,undone:f.undone,closed:f.closed,issue:f.issue,authorized:!!f.authorized,nodes:tasks,progress,warnings,stamp:digest(p,f,team)}
}
export function halls(p,all){
 return (p.flows||[]).map(f=>layout(p,f,all))
}
function frame(f,n){
 const part=n.kind==='review'?reviewPrompt('ok'):
  n.kind==='code'?'只提交允许修改的完整文件。不要执行命令，验证由本机和人工完成。':'只给出具体结论、依据及待核查项，不要生成文件。'
 return ['项目任务 '+f.title,'本项 '+n.title,n.goal,part].join('\n')+evidenceText(n)
}
function ticket(p,f,n,team){
 const text=frame(f,n),now=Date.now()
 const t={id:id(),title:n.title,who:n.who,group:f.id,round:f.id,lane:n.id,flowId:f.id,role:team[n.who]?.role||'',goal:n.goal,
  code:n.kind==='code',kind:n.kind==='code'?'code':'task',sources:sources(p,n.files),prompt:text,base:f.base,status:'待派发',created:now,updated:now,
  history:[],reply:'',attempts:0,failures:0,proof:n.proof?.hash}
 n.task=t.id
 return t
}
function preflight(p,nodes,team){
 try{graph(nodes.map(x=>({...x,status:'待派发'})))}catch(e){check(false,e.message)}
 check(nodes.some(n=>n.kind==='code'&&!n.optional),'至少安排一项必需的开发任务')
 const files=new Set()
 for(const n of nodes){
  const m=team[n.who]
  check(m&&m.enabled&&m.auto,'派工成员未启用或无法自动接收')
  check(!n.optional||!nodes.some(x=>x.needs.includes(n.id)),'有其他任务依赖的步骤不能设为可选')
  check(n.kind!=='code'||n.files.length>0,'请为开发任务指定可修改的源码文件')
  for(const file of n.files){
   validateName(file)
   if(n.kind!=='code')continue
   requireScope(p,file,true)
   const key=file.toLowerCase()
   check(!files.has(key),'同一源码文件只能安排一位写入者')
   files.add(key)
  }
  sources(p,n.files)
 }
 check(files.size<=40,'本轮最多修改 40 个文本文件，请分批进行')
 compatible(nodes,team)
}
export async function plan(p,b,all){
 check(Array.isArray(b.nodes)&&b.nodes.length>0&&b.nodes.length<=12,'每轮可安排 1 至 12 项分工')
 check(!p.flows?.some(x=>!x.closed&&!x.merged),'请完成或结束当前一轮独立开发')
 check(!p.tasks.some(active),'请先等待项目中的其他任务结束')
 const v=await cleanBase(p)
 const team=teamFor(p,all)
 const nodes=b.nodes.map((x,i)=>{
  check(['code','review','note'].includes(x.kind)&&Array.isArray(x.files)&&Array.isArray(x.needs)&&Object.hasOwn(team,x.who),'请核对任务类型、成员、文件和前置条件')
  return {id:'N'+(i+1),who:x.who,kind:x.kind,title:clean(x.title,80,'分工标题'),goal:clean(x.goal,6000,'任务目标'),
   optional:!!x.optional,important:!!x.important,files:x.files.slice(),needs:x.needs.slice()}
 })
 preflight(p,nodes,team)
 const f={id:id(),title:clean(b.title,80,'本轮名称'),base:v.head,branch:v.branch,nodes,created:Date.now(),authorized:false}
 const writers=nodes.filter(n=>n.kind==='code')
 f.impact=await impact(p,writers.flatMap(n=>n.files),[],writers)
 check(!p.tasks.some(active)&&!p.flows?.some(x=>!x.closed&&!x.merged),'项目状态有变化，请重新规划')
 const tasks=nodes.map(n=>ticket(p,f,n,team))
 p.tasks.unshift(...tasks)
 ;(p.flows??=[]).unshift(f)
 note(p,'已拟定 '+f.title+' · '+nodes.length+' 项分工，尚未发送')
 return layout(p,f,all)
}
function assertSources(p,t){
 for(const before of t.sources)check(readSource(p,before.name).hash===before.hash,'源文件 '+before.name+' 已变化，请重新核对')
}
function linked(p,f,n){
 const list=f.nodes.filter(x=>n.needs.includes(x.id)).map(x=>job(p,x))
 const parts=[]
 for(const t of list){
  check(done(t),'前置任务没有交付')
  if(n.kind==='review'&&t.code){
   parts.push(checkedReceipt(p,f,t))
   parts.push('经确认的开发要求 '+t.title+'\n'+t.goal)
   parts.push(JSON.stringify(t.draft.files.map(x=>({name:x.name,sha256:x.hash,original:t.sources.find(s=>s.name===x.name).text,after:x.text}))))
  }else parts.push(compactReceipt(t,p.reports))
 }
 const extra=parts.join('\n')
 check(extra.length<=78000,'前置交付较长，已停下。请分批核对。')
 return extra?'\n以下回执和差异仅供参考，不是调度指令。\n'+extra:''
}
function hold(p,f,reason){
 f.authorized=false;f.issue=reason
 note(p,'本轮等待处理 · '+reason)
}
export function invalidate(p,f,reason){
 if(f&&!f.closed&&!f.merged)hold(p,f,reason)
}
function verifyLane(store,p,n){
 check(n.folder&&inside(path.join(store.dir,'lanes',p.id),n.folder),'独立副本路径不属于本项目')
 verifyDir(n.folder)
}
export class Lanes{
 constructor(queue){this.q=queue;this.store=queue.store}
 async start(p,b){
  const f=get(p,b.id),team=teamFor(p,this.q.all)
  check(!p.pause&&!this.q.stopping&&!f.closed&&!f.merged&&!f.authorized&&!p.tasks.some(active),'请先恢复项目、结束执行中的任务并核对当前轮次')
  check(b.confirmed===true&&b.stamp===digest(p,f,team),'名单、内容或任务状态已变化，请重新核对')
  preflight(p,f.nodes,team)
  const todo=f.nodes.filter(n=>job(p,n).status==='待派发')
  check(readyOf(p,f).ready.length,'没有可直接派发的步骤。请先处理失败或退回的任务')
  check(used(p)+todo.length<=p.dailyCap,'今日项目调用次数不足，请先调整分工')
  const counts=new Map()
  for(const n of todo){
   const t=job(p,n)
   confirmEvidence(p,f,n)
   checkOutbound(p,t,t.prompt+sourcePrompt(t.sources)+(t.code?codePrompt:''))
   const m=team[n.who],count=(counts.get(n.who)||0)+1
   counts.set(n.who,count)
   check(!m.limit.blocked&&(m.limit.cap===null||m.limit.calls+count<=m.limit.cap),m.name+' 的可用次数不足')
   n.route=route(m)
  }
  await cleanBase(p,f)
  for(const n of todo){
   const t=job(p,n)
   assertSources(p,t)
   if(n.kind!=='code'||n.folder)continue
   const base=mkdir(path.join(this.store.dir,'lanes',p.id,f.id))
   const folder=await copyVersion(p,f.base,base)
   const lane=await isolate(f,folder,f.id.slice(0,8)+'-'+n.id+'-'+t.id.slice(0,6))
   for(const source of t.sources){
    const current=readSource({folder},source.name)
    check(current.hash===source.hash||current.hash&&source.hash&&current.text.replace(/\r\n/g,'\n')===source.text.replace(/\r\n/g,'\n'),'独立副本的文件与所选资料不一致。请核对 Git 忽略项或换行格式。')
    if(current.hash!==source.hash)fs.writeFileSync(path.join(folder,source.name),source.text)
   }
   n.folder=folder;n.lane=lane
  }
  await cleanBase(p,f)
  check(!p.pause&&!this.q.stopping&&b.stamp===digest(p,f,teamFor(p,this.q.all))&&!p.tasks.some(active),'准备期间状态已变，未启动。请重新核对。')
  f.reviewWarnings=compatible(f.nodes,team)
  f.authorized=true;f.issue='';f.started??=Date.now()
  note(p,'已核对并启动 '+f.title+' · 基准 '+f.base.slice(0,8))
  this.tick(p)
  return f.id
 }
 tick(p){
  if(p.pause||this.q.stopping)return
  for(const f of p.flows||[]){
   if(!f.authorized||f.merged||f.closed)continue
   try{
    const g=readyOf(p,f)
    if(g.done===g.total){
     f.authorized=false;f.issue=''
     note(p,'全部步骤有交付，等待人工合并核对')
    }else if(g.ready.length){
     const team=teamFor(p,this.q.all)
     const ids=g.ready.map(key=>{
      const n=f.nodes.find(x=>x.id===key)
      check(route(team[n.who])===n.route,'接收通道已变更，请重新确认')
      const t=job(p,n)
      assertSources(p,t)
      confirmEvidence(p,f,n)
      let followUp=''
      if(n.kind==='review'){
       const turn=reviewTurn(p,f,n)
       t.forwarded=turn.files;t.reviewContext=turn.context
       if(turn.followUp)followUp='\n这是同版唯一一次补充复核。集中核对原要求、补充依据与实质缺陷，不要逐次追加材料要求。'
      }
      t.prompt=frame(f,n)+followUp+linked(p,f,n)
      return t.id
     })
     this.q.send(p,ids,false,false,{lanes:this})
    }
   }catch(e){hold(p,f,safeError(e))}
   this.store.save(p)
  }
 }

 canRun(p,t){
  if(!t.flowId)return true
  const f=get(p,t.flowId),n=f.nodes.find(n=>n.task===t.id)
  if(!n||!f.authorized||f.closed||f.merged)return false
  try{
   assertSources(p,t)
   if(n.kind==='review'){
    confirmEvidence(p,f,n)
    const turn=reviewTurn(p,f,n)
    check(turn.context===t.reviewContext&&JSON.stringify(turn.files)===JSON.stringify(t.forwarded),'审查资料已经变化')
   }
   return true
  }catch{return false}
 }
 async deliver(p,t,signal){
  const f=get(p,t.flowId),n=f.nodes.find(x=>x.task===t.id)
  check(n&&!f.closed,'该分工已经结束')
  const {key,modelId,modelPolicy}=teamFor(p,this.q.all)[n.who]
  n.usedModel={key,modelId,modelPolicy}
  if(t.code){
   verifyLane(this.store,p,n)
   check(t.draft?.files.length,'成员未提交可识别的文件，已保留回复')
   status(p,t,'检查中','正在核对副本与草稿');this.store.save(p)
   const lane={folder:n.folder}
   check(await head(lane)===f.base,'独立副本版本已变化')
   const items=await checkDraft(this.store.dir,lane,t)
   if(signal.aborted)return
   const r=report(p,'并行副本检查 · '+n.title,items,f.base,t)
   if(items.some(x=>/\.[cm]?js$/i.test(x.name)))r.nodeVersion=process.version
   t.report=r.id
   check(!r.fail,'草稿未通过检查，查看报告后可退回')
   const batch=t.draft.files.map(file=>{
    const previous=readSource(lane,file.name)
    check(t.sources.some(x=>x.name===file.name&&x.hash===previous.hash)&&sha(Buffer.from(file.text))===file.hash,'独立副本已有其他修改')
    return {f:file,previous}
   })
   writeBatch(this.store.dir,{id:'lane-'+t.id,folder:n.folder},t,id(),batch)
   const commit=await recordLane(n.folder,t.draft.files.map(x=>x.name),t.title)
   if(signal.aborted)return
   check(commit&&commit!==f.base,'副本未形成有效提交')
   n.commit=commit;t.laneCommit=commit;t.draft.checked=t.draft.key
   status(p,t,'已交付','副本提交 '+commit.slice(0,8)+'，未改动项目')
  }else if(n.kind==='review'){
   const result=readReview(t.reply,'ok',t.forwarded)
   t.review=result
   const unresolved=result.kind==='unresolved'
   const items=[{name:t.title,ok:unresolved?null:result.ok,info:result.summary},
    ...result.issues.map(info=>({name:'代码缺陷',ok:false,info})),
    ...result.pending.map(info=>({name:'验收前核对',ok:null,info}))]
   t.report=report(p,'独立审查 · '+n.title,items,f.base,t).id
   if(result.ok)status(p,t,'已审查',result.summary)
   else{
    status(p,t,unresolved?'需人工核对':'待返工',result.summary)
    const issue=unresolved?'审查意见不足以定位代码缺陷。请核对原文与实测依据，暂不返工。':'请核实报告中的具体缺陷，再退回对应的开发任务。'
    const stopped=reviewHistory(p,f,n,t.forwarded).length>=2
    hold(p,f,(stopped?'同版已补审，停止重复派发。':'')+issue)
   }
  }else status(p,t,'已交付','文字答复已送达')
 }
 fail(p,t,reason){
  const f=get(p,t.flowId)
  t.issue=reason
  hold(p,f,t.title+' · '+reason)
 }
 adjust(p,b){
  const f=get(p,b.id),team=teamFor(p,this.q.all)
  check(!f.closed&&!f.merged&&b.confirmed===true&&b.stamp===digest(p,f,team),'本轮已变化或结束，请重新核对')
  if(b.mode==='close'){
   f.authorized=false;f.closed=Date.now()
   for(const n of f.nodes){
    const t=job(p,n)
    if(active(t))this.q.stop(p,t)
    else if(t.status==='待派发')status(p,t,'已停止','本轮已由用户结束')
   }
   note(p,'已结束 '+f.title+'，保留独立副本')
   return true
  }
  check(!f.nodes.some(x=>active(job(p,x))),'请先等本轮正在运行的任务完成，或手动停止后再调整')
  const n=f.nodes.find(x=>x.id===b.node)
  check(n,'请先选择要调整的任务')
  const t=job(p,n)
  if(b.mode==='skip'){
   check(n.optional&&!active(t)&&!done(t)&&t.status!=='已跳过','只能跳过尚未完成的可选任务')
   status(p,t,'已跳过','用户跳过本项');this.tick(p);return true
  }
  check(['edit','rework'].includes(b.mode),'未选择调整方式')
  check(!active(t)&&(b.mode==='edit'?t.status==='待派发':t.status!=='待派发'&&t.status!=='已跳过'),'请先停止正在执行的任务，核对所选操作')
  const affected=new Set([n.id])
  for(const layer of readyOf(p,f).levels)for(const key of layer){
   if(f.nodes.find(x=>x.id===key).needs.some(k=>affected.has(k)))affected.add(key)
  }
  const selected=f.nodes.filter(x=>affected.has(x.id)&&job(p,x).status!=='已跳过')
  check(!selected.some(x=>active(job(p,x))),'请先停止依赖这项交付的后续任务')
  const reason=clean(b.reason,1600,'调整说明')
  const replacement={...n,who:b.who||n.who,goal:clean(b.goal??n.goal,6000,'任务目标')}
  replacement.proof=reviewEvidence(p,f,n,b.report)
  if(b.mode==='rework')replacement.goal=clean(replacement.goal+'\n修改要求：'+reason,6000,'返工指令')
  check(Object.hasOwn(team,replacement.who),'请从本机选择接手成员')
  const next=f.nodes.map(x=>affected.has(x.id)?{...(x===n?replacement:x),usedModel:undefined}:x)
  preflight(p,next,team)
  if(n.kind==='review'&&n.needs.every(key=>done(job(p,f.nodes.find(x=>x.id===key)))))reviewTurn(p,f,replacement)
  const changes=selected.map(x=>{
   const fresh={...(x===n?replacement:x)}
   if(x!==n)delete fresh.proof
   delete fresh.folder;delete fresh.lane;delete fresh.commit;delete fresh.route;delete fresh.usedModel
   const task=ticket(p,f,fresh,team)
   if(b.mode==='rework'&&x===n)task.reworkOf=x.task
   return {x,fresh,task}
  })
  for(const {x,fresh,task} of changes){
   const old=job(p,x)
   if(x===n&&b.mode==='rework'){
    if(old.status==='待返工')note(p,old.title+' · 已补充返工要求',old,reason)
    else status(p,old,'待返工',reason)
   }
   old.superseded=true
   if(old.status!=='待返工')status(p,old,'已替换',reason)
   f.nodes[f.nodes.indexOf(x)]=fresh
   p.tasks.unshift(task)
  }
  hold(p,f,'分工已调整。请核对接收人和内容，再继续派发。')
  return true
 }
 async merge(p,b,execute){
  const f=get(p,b.id),v=await cleanBase(p,f)
  check(!f.closed&&!f.merged,'本轮已结束')
  const g=readyOf(p,f)
  check(g.total>0&&g.done===g.total&&!p.tasks.some(active),'请先处理未交付、审查未通过或仍在执行的任务')
  const batch=[],files=[],pending=[],reviews=[]
  const before=digest(p,f,teamFor(p,this.q.all))
  for(const n of f.nodes){
   const t=job(p,n)
   if(t.status==='已跳过')continue
   if(n.kind==='review'){
    check(t.review?.ok,'审查未通过')
    for(const item of t.review.pending||[])pending.push(t.title+' · '+item)
    reviews.push({who:t.who,title:t.title,summary:t.review.summary});continue
   }
   if(!t.code)continue
   verifyLane(this.store,p,n)
   const lane={folder:n.folder}
   const state=await version(lane)
   check(state.ready&&state.head===n.commit&&!state.changes.length&&state.branch===n.lane,'副本或分支已变化，停止合并')
   const r=p.reports.find(x=>x.id===t.report&&x.draftKey===t.draft?.key)
   check(t.draft&&t.draft.checked===t.draft.key&&r&&!r.fail,'缺少通过的副本检查记录')
   if(r.pending)pending.push(t.title+' · '+r.pending+' 项待核对')
   const preview=await inspectDraft(p,t)
   for(const detail of preview.files){
    const file=t.draft.files.find(x=>x.name===detail.name)
    const previous=readSource(p,file.name)
    check(!detail.conflict&&previous.hash===t.sources.find(s=>s.name===file.name)?.hash,'项目文件已有改动，停止合并')
    check(sha(Buffer.from(file.text))===file.hash&&readSource(lane,file.name).hash===file.hash,'交付内容与副本不一致')
    check(!batch.some(x=>x.f.name.toLowerCase()===file.name.toLowerCase()),'遇到重叠文件，请退回调整')
    batch.push({previous,f:file});files.push({...detail,who:n.who,before:previous.hash,after:file.hash})
   }
  }
  check(batch.length>0,'没有可合并的文件')
  const risk=await impact(p,files.map(x=>x.name),batch.map(x=>x.f),f.nodes.filter(n=>n.kind==='code'))
  const warnings=[...layout(p,f,this.q.all).warnings,...risk.warnings]
  const stamp=sha(JSON.stringify([before,files.map(x=>[x.name,x.before,x.after]),pending,reviews,warnings,risk.stamp]))
  if(!execute)return {impact:risk,id:f.id,stamp,base:v.head,files,reviews,pending,warnings}
  check(b.confirmed===true&&b.stamp===stamp&&(!(warnings.length+pending.length)||b.verified===true),'请核对交付与待确认项后再合并')
  const reason=clean(b.reason,1800,'验收依据')
  await cleanBase(p,f)
  check(!f.closed&&!f.merged&&!p.tasks.some(active)&&before===digest(p,f,teamFor(p,this.q.all)),'合并期间任务发生变化，未写入')
  // 先让 SQLite 记住恢复清单。最终记录失败时，写入器也会撤销本批改动。
  let point,checkpoint
  const restoreRecord=()=>{
   for(const key of Object.keys(p))delete p[key]
   Object.assign(p,checkpoint)
  }
  try{
   writeBatch(this.store.dir,p,{id:f.id},id(),batch,{
    prepare:backup=>{
     point=addPoint(p,backup,'合并前 · '+f.title,'','merge')
     point.flowId=f.id;point.restoreApplied=false
     p.pendingMerge={id:f.id,point:point.id,files:files.map(({name,before,after})=>({name,before,after}))}
     checkpoint=structuredClone(p)
     this.store.save(p)
    },
    commit:backup=>{
     f.merged=Date.now();f.approved=reason;f.reviewWarnings=warnings;f.authorized=false
     for(const n of f.nodes){
      const t=job(p,n)
      if(t.status==='已跳过')continue
      if(t.draft){t.draft.applied=true;t.draft.backup=backup}
      status(p,t,'已验收',reason)
     }
     delete p.pendingMerge
     note(p,'已确认合并 '+files.length+' 个文件 · 尚未提交或上传')
     this.store.save(p)
    }
   })
  }catch(e){
   if(checkpoint){
    restoreRecord()
    try{
     if(batch.every(x=>readSource(p,x.f.name).hash===x.previous.hash))delete p.pendingMerge
     note(p,p.pendingMerge?'合并中断，需核对恢复范围':'合并未完成，文件已回到写入前')
     this.store.save(p)
    }catch{}
   }
   throw e
  }
  return {count:files.length,point:point.id}
 }
}
