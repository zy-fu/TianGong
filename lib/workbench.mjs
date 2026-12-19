import {reviewEvidence} from './review-evidence.mjs'
import {clean,check,sha} from './core.mjs'
import {permissions,setAccess,materials,signals,requireScope} from './policy.mjs'
import {teamFor} from './providers.mjs'
import {busy,findTask,quota,totalPrompt} from './tasks.mjs'
import {recommend,dashboard,usageRows} from './dispatch-guide.mjs'
import {inbox,reviewOptions,dispute,disputeAdvice,flagFailure,reassign,requireDecision} from './decisions.mjs'
import {health,gitAdvice,workReport,stageNote,activity,testHistory} from './project-review.mjs'
import {matchMemory} from './memory-match.mjs'
import {impact} from './impact.mjs'
import {note} from './store.mjs'

export function board(p){
 const entries=inbox(p),options=reviewOptions(p)
 return {access:permissions(p),inbox:entries,disputes:p.disputes||[],options,advice:disputeAdvice(p),memory:matchMemory(p.memory||[],''),
  digest:stageNote(p),recent:p.reports[0]?{pass:p.reports[0].pass,fail:p.reports[0].fail,pending:p.reports[0].pending}:null}
}
export function mcpRead(p,which){
 check(p.access?.mcp===true&&!p.hidden&&['tests','status'].includes(which),'请在本项目授权只读工具')
 if(which==='tests'){
  const latest=p.reports[0]
  return {reports:p.reports.length,latest:latest?{pass:Number(latest.pass)||0,fail:Number(latest.fail)||0,pending:Number(latest.pending)||0,time:Number(latest.time)||0}:null}
 }
 return {paused:!!p.pause,active:p.tasks.filter(busy).length,attention:inbox(p).length,accepted:p.tasks.filter(t=>t.status==='已验收'&&!t.imported).length,
  callsToday:quota(p),dailyLimit:Number(p.dailyCap)||0}
}
// Only non-executable preferences. No paths, team names, model settings, activation or permission grants.
export function preferences(p,team){
 return {format:'tiangong-preferences-1',mode:p.mode,cap:p.dailyCap,roster:Object.values(team).filter(m=>!m.extension).map(m=>({
  who:m.key,primary:m.primary,cost:m.limit.cost,cap:m.limit.cap}))}
}
function importPrefs(p,b,team){
 const record=b.data
 check(record?.format==='tiangong-preferences-1'&&Array.isArray(record.roster)&&record.roster.length<=40,'只接受天工的偏好设置')
 const valid=n=>Number.isInteger(n)&&n>=0&&n<=200
 check(['标准','省额度','全员协作'].includes(record.mode)&&valid(record.cap),'模式或上限不正确')
 const roster=[]
 for(const v of record.roster){
  if(!v||typeof v.who!=='string'||!Object.hasOwn(team,v.who)||team[v.who].extension)continue
  check((v.cap===null||valid(v.cap))&&['优先省钱','普通','保留额度','未知'].includes(v.cost)&&typeof v.primary==='boolean','成员偏好格式不正确')
  roster.push({who:v.who,primary:v.primary,cost:v.cost,cap:v.cap})
 }
 const values={mode:record.mode,cap:record.cap,roster}
 const stamp=sha(JSON.stringify([p.id,values,preferences(p,team)]))
 if(!b.confirmed)return {...values,stamp}
 check(b.stamp===stamp,'设置已变化，请重新预览')
 check(!p.tasks.some(t=>busy(t)||t.resumeAt)&&!p.flows?.some(f=>f.authorized),'还有任务执行或等待续办')
 p.mode=values.mode;p.dailyCap=values.cap
 for(const {who,...v} of roster)Object.assign(p.preferences[who]??={},v)
 note(p,'已导入分组与调用偏好 · 原通道、模型和权限保持不变')
 return true
}
export const workbenchNames=new Set(['reviewEvidence','access','mcpRead','usage','health','gitAdvice','testHistory','replay','workReport','stageNote','impact','dispute','flagFailure','reassign','preferences','importPrefs','search','outbound','alternatives','suggest'])
export async function workbench({store,p,b,queue,all,done}){
 const team=teamFor(p,all)
 switch(b.a){
  case 'reviewEvidence':{
   const f=p.flows?.find(x=>x.id===b.id&&!x.closed&&!x.merged)
   const n=f?.nodes.find(x=>x.id===b.node)
   check(n&&n.kind==='review','请先选择正在核对的审查分工')
   return reviewEvidence(p,f,n,b.report)
  }
  case 'access':
   check(!queue.connection?.active,'请等待连接测试结束')
   return done(setAccess(p,b))
  case 'mcpRead':return mcpRead(p,b.which)
  case 'usage':return dashboard(p,store.projects)
  case 'health':return health(p,store.dir)
  case 'gitAdvice':return gitAdvice(p)
  case 'replay':return activity(p,b)
  case 'testHistory':return testHistory(p)
  case 'workReport':{
   const r=workReport(store.dir,p,b,team)
   return b.confirmed?done(r):r
  }
  case 'stageNote':return stageNote(p)
  case 'impact':{
   const t=b.t?findTask(p,b.t):null
   return impact(p,t?t.sources.map(f=>f.name):b.files,t?.draft?.files||[])
  }
  case 'dispute':return done(dispute(p,b))
  case 'flagFailure':return done(flagFailure(p,b))
  case 'reassign':{
   requireDecision(p,[b.t])
   return done(await reassign(p,all,b))
  }
  case 'preferences':return preferences(p,team)
  case 'importPrefs':{
   const r=importPrefs(p,b,team)
   return b.confirmed?done(r):r
  }
  case 'outbound':{
   const t=findTask(p,b.t)
   for(const f of t.sources)requireScope(p,f.name)
   const info=materials(t),prompt=totalPrompt(t)
   return {...info,risk:signals(prompt),chars:prompt.length,digest:sha(prompt),calls:usageRows(p).filter(c=>c.id===t.id)}
  }
  case 'suggest':return recommend(p,team,b.goal,b.kind,'',Array.isArray(b.files)?b.files:[])
  case 'alternatives':{
   const t=findTask(p,b.t)
   return recommend(p,team,t.goal,t.kind,t.who,t.sources)
  }
  case 'search':{
   const text=clean(b.text,80,'关键词').toLowerCase()
   const found=list=>list.filter(x=>x.text?.toLowerCase().includes(text)).slice(0,24)
   return [
    ...found(p.tasks.map(t=>({id:t.id,kind:'task',text:t.title+' · '+t.status+' '+(t.sources||[]).map(f=>f.name).join(' ')}))),
    ...found(p.reports.map(t=>({id:t.id,kind:'report',text:t.name}))),
    ...found((p.memory||[]).filter(x=>!x.archived).map(t=>({id:t.id,kind:'memory',text:t.type+' · '+t.text}))),
    ...found((p.disputes||[]).map(d=>({id:d.id,kind:'dispute',text:d.title+' '+(d.choice||'待裁决')})))
   ].map(r=>({...r,text:r.text.slice(0,220)}))
  }
 }
}
