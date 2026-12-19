import {id,check,clean,sha} from './core.mjs'
import {note,status} from './store.mjs'
import {needsAttention,faultOf} from './dispatch-guide.mjs'
import {createTasks,findTask,busy} from './tasks.mjs'
import {version} from './git.mjs'
import {permitted} from './policy.mjs'
import {candidateKey} from './static-review.mjs'

export function inbox(p){
 const closed=new Set((p.flows||[]).filter(f=>f.closed||f.merged).map(f=>f.id))
 const issues=p.tasks.filter(t=>!closed.has(t.flowId)&&needsAttention(t)).map(t=>({
  id:t.id,kind:'task',title:t.title,who:t.who,status:t.status,time:t.updated,flow:t.flowId,...faultOf(t)
 }))
 for(const d of p.disputes||[])if(!d.resolved)issues.push({kind:'dispute',id:d.id,title:d.title,time:d.created,status:'待裁决',label:'意见分歧',action:'核对证据和备选方案，记录最终决定。'})
 for(const f of p.flows||[])if(!f.closed&&!f.merged&&!f.authorized&&!issues.some(x=>x.flow===f.id)){
  const mergedReady=f.nodes.every(n=>['已验收','已交付','已审查','已跳过'].includes(p.tasks.find(t=>t.id===n.task)?.status))
  issues.push({id:f.id,kind:'flow',title:f.title,status:mergedReady?'等待合并':'等待核对',label:'并行协作',action:f.issue||'核对名单、验收材料和所需次数。',time:f.started||f.created})
 }
 if(p.pendingMerge)issues.push({kind:'recovery',id:p.id,title:'有一次未结束的合并',time:Date.now(),label:'优先处理',status:'需恢复',action:'核对已写入文件后再继续。'})
 return issues.sort((a,b)=>b.time-a.time)
}
export function reviewOptions(p){
 const rounds=new Map()
 for(const t of p.tasks){
  if(t.imported||t.superseded||(t.review||t.verdict)?.kind==='unresolved')continue
  const decision=t.review?.ok??t.verdict?.pass
  if(typeof decision!=='boolean')continue
  // 只比较同一版交付的意见。修复前后、不同文件的结论不构成相互否定。
  const round=t.round||t.group
  const key=t.flowId&&t.forwarded?.length?candidateKey(t.forwarded):t.revision??0
  if(!rounds.has(round))rounds.set(round,new Map())
  const groups=rounds.get(round)
  if(!groups.has(key))groups.set(key,[])
  groups.get(key).push({task:t.id,who:t.who,title:t.title,decision,summary:(t.review||t.verdict)?.summary?.slice(0,700)||''})
 }
 return [...rounds].filter(([round])=>!p.disputes?.some(d=>d.round===round))
  .map(([round,groups])=>({round,views:[...groups.values()].find(r=>r.some(x=>x.decision)&&r.some(x=>!x.decision))}))
  .filter(x=>x.views).slice(0,24)
}
export function dispute(p,b){
 check(b.confirmed===true,'请确认登记或裁决')
 if(b.id){
  const d=p.disputes?.find(d=>d.id===b.id)
  check(d&&!d.resolved,'记录已变化，请重新查看')
  check(['采用甲','采用乙','综合调整','暂缓实施'].includes(b.choice),'选择要保留的方案')
  const decision=clean(b.reason,1800,'裁决理由')
  Object.assign(d,{choice:b.choice,decision,resolved:Date.now()})
  note(p,'已裁决 · '+d.title+' · '+d.choice)
  return d.id
 }
 check((p.disputes?.length||0)<600,'分歧记录过多')
 const left=clean(b.left,1800,'方案甲'),right=clean(b.right,1800,'方案乙')
 check(left!==right,'两种意见相同，请核对差异')
 const tasks=b.tasks||[]
 check(Array.isArray(tasks)&&tasks.length<=8&&tasks.every(k=>p.tasks.some(t=>t.id===k)),'请核对关联任务')
 if(b.report)check(p.reports.some(r=>r.id===b.report),'请核对测试依据')
 const round=b.round||''
 if(round)check(tasks.length&&tasks.every(id=>p.tasks.some(t=>t.id===id&&(t.round||t.group)===round)),'关联轮次不一致')
 const value={id:id(),title:clean(b.title,90,'分歧标题'),left,right,round,tasks:[...new Set(tasks)],report:b.report||'',
  evidence:clean(b.evidence||'',1400,'证据与验证建议',true),created:Date.now()}
 ;(p.disputes??=[]).unshift(value)
 note(p,'新分歧等待你决定 · '+value.title)
 return value.id
}
export function requireDecision(p,tasks){
 check(!p.disputes?.some(d=>!d.resolved&&d.tasks?.some(id=>tasks.includes(id))),'关联任务仍有待裁决的分歧，请先在决策中心处理')
}
const movable=t=>!t.flowId&&!t.chain&&!t.probe&&!t.imported&&!t.superseded&&!t.draft?.applied&&['失败','已中断','已停止','待返工','待派发','待续办'].includes(t.status)&&['code','task'].includes(t.kind)
export async function reassign(p,all,b){
 const t=findTask(p,b.t)
 check(b.confirmed===true&&movable(t)&&t.updated===b.updated,'仅可转交尚未派发、已停止、失败或待返工的普通任务，请先核对')
 check(t.who!==b.who&&Object.hasOwn(all,b.who),'请选择另一位现有成员')
 const reason=clean(b.reason,1300,'转交原因')
 const goal=clean(b.goal??t.goal,30000,'交接目标')
 const v=await version(p)
 check(movable(t)&&t.updated===b.updated&&!p.tasks.some(x=>busy(x)&&x.group===t.group),'任务有变化，请重新核对')
 const group=createTasks(p,all,{members:[b.who],title:t.title,goal,kind:t.kind,fromTask:t.id,files:t.sources.map(x=>x.name)},v.head)
 const next=p.tasks.find(j=>j.group===group)
 next.reworkOf=t.id
 t.superseded=true;t.replacedBy=next.id;t.resumeAt=0;delete t.resumePrompt
 status(p,t,'已替换',reason)
 note(p,'已转交给 '+all[b.who].name+' · 等待人工核对后派发',next,reason)
 return next.id
}
export function concerns(p){
 const result=new Map()
 for(const r of p.reports){
  for(const [index,item] of (r.items||[]).entries()){
   if(item.ok!==false)continue
   const what=String(item.info||'').split(/\r?\n/).find(Boolean)?.trim().slice(0,260)||''
   const normalized=what.replace(/(?:\b[0-9a-f]{8,}\b|:\d+:\d+|\d+(?:\.\d+)?\s*ms\b)/ig,'#')
   const key=sha([item.name,normalized].join('\n'))
   if(!result.has(key))result.set(key,{key,name:item.name,reason:what,count:0,time:r.time,report:r.id,index,suspect:item.doubt||null,history:[]})
   const row=result.get(key)
   row.count++
   if(row.history.length<10)row.history.push({id:r.id,time:r.time,suspect:item.doubt||null})
  }
 }
 return [...result.values()].sort((a,b)=>b.count-a.count||b.time-a.time)
}
export function flagFailure(p,b){
 const r=p.reports.find(r=>r.id===b.id)
 const item=Number.isInteger(b.index)&&r?.items?.[b.index]
 check(item?.ok===false&&b.confirmed===true,'仅能标注已失败的检查，结果保持不变')
 const record={time:Date.now(),reason:clean(b.reason,680,'复核原因'),disputed:b.disputed===true}
 ;(item.annotations??=[]).unshift(record)
 item.doubt=record.disputed?record:null
 note(p,(record.disputed?'已标注疑似误报':'已撤销误报标注')+' · '+item.name)
 return true
}
export function verifyTransfer(p){
 for(const t of p.tasks){
  for(const f of [...(t.sources||[]),...(t.draft?.files||[])])check(permitted(p,f.name),'迁移包涉及禁读内容，请核对范围')
 }
}
export function disputeAdvice(p){
 const report=p.reports.find(r=>r.regression)
 return report?'优先复现失败项，再用同一组用例比对两种方案。最近回归有 '+report.fail+' 项失败、'+report.pending+' 项待查。':'建议用同一输入分别复现两种意见，记录预期与实际结果，再由你裁决。'
}
