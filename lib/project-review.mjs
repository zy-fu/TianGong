import fs from 'node:fs'
import path from 'node:path'
import {cnTime,id,stamp,mkdir,uniqueFolder,check,sha,clean} from './core.mjs'
import {git,version} from './git.mjs'
import {permitted,signals} from './policy.mjs'
import {scan,codeMeasures} from './impact.mjs'
import {note} from './store.mjs'
import {inbox,concerns} from './decisions.mjs'
import {inventory} from './regression.mjs'
import {matchMemory} from './memory-match.mjs'

const special=/^(?:失败|已中断|需人工核对|协作中止|待续办|待返工)$/
const safeText=x=>signals(x).length?'（检测到个人或敏感内容，已省略）':String(x||'').replace(/[\r\n]+/g,' ').replace(/[<>]/g,'').slice(0,260)
export function activity(p,b={}){
 const who=String(b.who||''),query=String(b.query||'').toLowerCase().slice(0,80),round=String(b.round||'')
 const byId=new Map(p.tasks.map(t=>[t.id,t]))
 const records=[]
 for(const item of p.events){
  const t=byId.get(item.task),key=t?.round||t?.group||''
  const names=(t?.draft?.files||t?.sources||[]).map(f=>f.name).filter(n=>permitted(p,n))
  if(who&&who!==item.who||round&&round!==key||query&&![item.text,...names].join(' ').toLowerCase().includes(query))continue
  const stage=item.text.split(' · ').at(-1)
  const record={time:item.time,task:item.task,who:item.who,round:key,files:names,title:item.text,stage,
   danger:special.test(stage),base:t?.base?.slice(0,8)||'',model:t?.modelInfo?.selected||t?.model||''}
  if(b.errors&&!record.danger)continue
  records.push(record)
 }
 const offset=Number.isInteger(b.offset)&&b.offset>0?b.offset:0
 const rounds=[...new Map(p.tasks.map(t=>[t.round||t.group,t.title])).entries()].slice(0,240)
 return {records:records.slice(offset,offset+150),total:records.length,rounds,offset}
}
export function testHistory(p){
 const categories=new Map(),trend=[]
 for(const r of p.reports){
  trend.push({id:r.id,name:r.name,time:r.time,base:r.hash?.slice(0,8)||'',pass:r.pass,fail:r.fail,pending:r.pending})
  for(const item of r.items||[]){
   const kind=r.regression&&item.name.includes(' · ')?item.name.split(' · ')[0]:r.name.startsWith('手动')?'人工记录':r.draftKey?'草稿检查':/脚本|测试/.test(r.name)?'测试脚本':'本地检查'
   if(!categories.has(kind))categories.set(kind,{kind,pass:0,fail:0,pending:0})
   categories.get(kind)[item.ok===true?'pass':item.ok===false?'fail':'pending']++
  }
 }
 return {categories:[...categories.values()],failures:concerns(p),trend:trend.slice(0,90)}
}
async function remoteState(p,v){
 if(!v.ready||!v.head)return {label:'尚未建立版本记录'}
 const remotes=await git(p.folder,['remote']).catch(()=>null)
 if(remotes===null)return {label:'未能读取远端配置'}
 if(!remotes.trim())return {label:'仅本地，未关联远端'}
 try{
  const ref=(await git(p.folder,['rev-parse','--abbrev-ref','--symbolic-full-name','@{u}'])).trim()
  const [ahead,behind]=(await git(p.folder,['rev-list','--left-right','--count','HEAD...@{u}'])).trim().split(/\s+/).map(Number)
  return {label:ref+' · 本地领先 '+ahead+'，落后 '+behind+'（本机缓存）',ahead,behind}
 }catch{return {label:'有远端，当前分支没有可比较的本地记录'}}
}
export async function gitAdvice(p,v=null){
 v??=await version(p)
 const paths=new Map()
 for(const t of p.tasks){
  if(!t.draft?.applied||t.draft.reverted)continue
  for(const f of t.draft.files)if(!paths.has(f.name))paths.set(f.name,{who:t.who,id:t.id,title:t.title,hash:f.hash})
 }
 const issues=[],changes=[]
 const snapshot=await scan(p,true)
 const indexed=new Map(snapshot.list.map(x=>[x.name,x]))
 const groups=new Set()
 for(const {file,code} of v.changes){
  if(!permitted(p,file)){issues.push('存在范围外的改动，请在 GitHub Desktop 中单独核对');continue}
  const fileData=indexed.get(file),source=paths.get(file)
  const verified=!!fileData?.hash&&source?.hash===fileData.hash
  if(verified)groups.add(source.title)
  const risks=signals(fileData?.text)
  if(/U|AA|DD/.test(code))issues.push('版本冲突 · '+file)
  if(code.includes('D'))issues.push('删除文件 · '+file)
  if(!permitted(p,file,true))issues.push('只读 · '+file)
  if(risks.length)issues.push(risks.map(x=>x.label).join('、')+' · '+file)
  if(!fileData&&!code.includes('D'))issues.push('未扫描内容 · '+file)
  changes.push({file,code,verified,who:source?.who,task:source?.id,title:source?.title})
 }
 const summary=groups.size?[...groups].join('、'):changes.length?'更新 '+changes.slice(0,3).map(x=>x.file.split('/').at(-1)).join('、')+(changes.length>3?' 等 '+changes.length+' 个文件':''):''
 let since=null
 if(v.head&&/^[a-f0-9]{40,64}$/.test(p.stable?.hash||'')){
  try{
   const paths=(await git(p.folder,['diff','--no-ext-diff','--no-textconv','--no-renames','--name-only','-z',p.stable.hash,v.head,'--'])).split('\0').filter(Boolean)
   since={count:paths.length,files:paths.filter(n=>permitted(p,n)).slice(0,50)}
  }catch{issues.push('稳定版本已无法比较')}
 }
 return {summary:summary.slice(0,135),changes:changes.slice(0,250),total:v.changes.length,issues:[...new Set(issues)].slice(0,80),
  remote:await remoteState(p,v),branch:v.branch,head:v.head,desktop:v.desktop,ready:v.ready,since,partial:snapshot.partial,measures:codeMeasures(snapshot.list)}
}
export async function health(p,dir){
 const v=await version(p)
 const advice=await gitAdvice(p,v)
 const last=p.reports[0],reg=p.reports.find(r=>r.regression),current=reg&&p.regression?.id===reg.regression&&!p.regression.reviewRequired
  &&reg.inventory===(await inventory(p)).key
 const memory=matchMemory(p.memory||[],'')
 const pending=inbox(p)
 const tests=testHistory(p)
 const points=p.points||[],backupDir=path.join(dir,'backups')
 let latest=null
 try{
  const entries=fs.readdirSync(backupDir,{withFileTypes:true}).filter(o=>o.isFile()&&o.name.endsWith('.sqlite'))
  for(const f of entries)latest=Math.max(latest||0,fs.statSync(path.join(backupDir,f.name)).mtimeMs)
 }catch{}
 const checks=[
  {name:'本地版本',ok:!v.ready||!v.head?null:!v.changes.some(c=>/U|DD|AA/.test(c.code)),text:v.issue||[v.branch,v.head.slice(0,8),v.changes.length+' 个改动'].join(' · ')},
  {name:'当前回归',ok:!current?null:reg.fail?false:reg.pending?null:true,text:!reg?'还没有回归记录':!current?'版本或计划已变，需要重测':reg.pass+' 项通过 · '+reg.fail+' 项失败 · '+reg.pending+' 项待查'},
  {name:'待决事项',ok:pending.length?null:true,text:pending.length+' 项待处理，含 '+pending.filter(x=>x.kind==='dispute').length+' 项分歧'},
  {name:'项目记忆',ok:memory.expired.length+memory.conflicts.length?null:true,text:memory.expired.length+' 条过期 · '+memory.conflicts.length+' 组可能冲突'},
  {name:'恢复准备',ok:p.pendingMerge?false:points.length&&latest?true:null,text:points.length+' 个还原点 · 记录库'+(latest?'上次备份于 '+cnTime(latest):'尚无本机快照')},
  {name:'稳定版本',ok:p.stable?.hash&&advice.since?true:null,text:p.stable?.hash?p.stable.title+' · '+p.stable.hash.slice(0,8):'尚未标记'}
 ]
 return {checks,advice,tests,memory,pending,last:last?.id||'',latest,current:!!current}
}
export function stageNote(p){
 const last=p.reports[0],decisions=(p.disputes||[]).filter(x=>x.resolved)
 const accepted=p.tasks.filter(t=>t.status==='已验收'&&!t.superseded&&!t.imported)
 const next=inbox(p)
 return [p.name+' · 当前进度（'+cnTime(Date.now()).slice(0,10)+'）',
  '近期已验收 '+(accepted.slice(0,6).map(t=>t.title).join('、')||'尚无记录'),
  '最近检查 '+(last?last.name+'，通过 '+last.pass+'，失败 '+last.fail+'，待查 '+last.pending:'暂无记录'),
  '近期决定 '+(decisions.slice(0,3).map(d=>d.title+' '+d.choice).join('、')||'尚无记录'),
  '待处理 '+(next.slice(0,6).map(t=>t.title+' '+t.status).join('、')||'没有待决事项'),
  '稳定版本 '+(p.stable?.hash?.slice(0,8)||'尚未标记')].join('\n').slice(0,2700)
}
export function workReport(dir,p,b,team){
 const isTest=b.kind==='tests'
 check(['tests','replay'].includes(b.kind),'请选择已有的报告类型')
 const name=isTest?'测试记录':'开发回放'
 const lines=['# '+safeText(p.name)+' · '+name,'','项目记录仅供本机核对，时间为北京时间。','']
 if(isTest){
  for(const r of p.reports){
   lines.push('## '+cnTime(r.time)+' '+safeText(r.name),'','版本 '+(r.hash?.slice(0,8)||'未保存')+' · 通过 '+r.pass+' · 失败 '+r.fail+' · 待查 '+r.pending,'')
   for(const item of r.items||[])lines.push('- '+(item.ok===false?'失败':item.ok?'通过':'待查')+' · '+safeText(item.name)+(item.doubt?'（疑似误报，仍为失败）':''))
   lines.push('')
  }
 }else{
  lines.push(...stageNote(p).split('\n').map(safeText),'','## 操作记录','')
  let offset=0
  do{
   const view=activity(p,{...b,offset})
   for(const r of view.records)lines.push('- '+cnTime(r.time)+' · '+safeText(team[r.who]?.name||r.who||'项目')+' · '+safeText(r.title)+' '+safeText(r.files.join('、')))
   offset+=view.records.length
   if(offset>=view.total)break
  }while(offset<5000)
  lines.push('','## 分歧处理','',...(p.disputes||[]).map(d=>'- '+safeText(d.title)+' · '+(d.resolved?d.choice+' · '+safeText(d.decision):'尚待你决定')))
 }
 const text=lines.join('\n')+'\n',digest=sha(text)
 if(!b.confirmed)return {text:text.slice(0,30000),partial:text.length>30000,digest}
 check(digest===b.digest,'报告内容已变，请重新预览')
 const folder=uniqueFolder(mkdir(path.join(dir,'reports',p.id)),name+'-'+stamp())
 fs.writeFileSync(path.join(folder,name+'.md'),text,{flag:'wx'})
 const record={id:id(),name,folder,time:Date.now()}
 p.artifacts.unshift(record);note(p,'已保存'+name+' · 仅在本机')
 return record
}
