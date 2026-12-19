import {check,sha} from './core.mjs'
import {remember} from './context.mjs'
import {note} from './store.mjs'
import {projectChecks,readSource,listFiles} from './files.mjs'
import {version} from './git.mjs'
import {report} from './reports.mjs'
import {testFiles} from './test-runner.mjs'
import {analytics} from './analytics.mjs'

const norm=v=>String(v||'').replace(/\s+/g,' ').trim()
const signature=t=>sha(JSON.stringify([t.kind,norm(t.goal),t.sources?.map(x=>[x.name,x.hash]).sort()]))
export function overlap(p,t){
 if(!t.goal||t.probe||t.attempts||t.imported)return []
 const tag=signature(t)
 return p.tasks.filter(j=>j!==t&&j.group!==t.group&&j.attempts>0&&!['已跳过','已停止','失败'].includes(j.status)&&signature(j)===tag)
  .slice(0,4).map(j=>({id:j.id,status:j.status,title:j.title,who:j.who}))
}
export function insights(p,team){
 const result=analytics(p)
 const channels={}
 for(const k of Object.keys(team)){
  const jobs=p.tasks.filter(t=>t.who===k&&t.attempts&&!t.imported).sort((a,b)=>b.started-a.started)
  const j=jobs[0]
  const latest=jobs.find(t=>t.channel==='程序返回'&&t.reply&&!t.probeError)
  const error=j?.history?.find(h=>/ · (失败|待续办|等待额度|已中断)$/.test(h.text))
  channels[k]={verified:latest?.ended||team[k].verifiedAt||0,last:j?.started||0,status:j?.status||'',
    issue:j?.probeError||(!j?.reply&&error?norm(error.detail).slice(0,220):''),model:latest?.modelInfo?.selected||''}
 }
 return {...result,channels,chars:p.usage.reduce((n,x)=>n+(x.chars||0),0)}
}
// 本地事实和人工确认的长期记忆分开。候选不会进入任何请求。
export function candidates(p){
 const rows=[]
 const add=(type,text,key,task='',time=0)=>{
  text=norm(text).slice(0,480)
  if(!text||p.decisions?.[key]||p.memory?.some(x=>x.text===text))return
  rows.push({type,text,key,task,time})
 }
 if(p.stable?.hash&&!p.stable.imported)add('稳定版本',p.stable.hash.slice(0,10)+' · '+p.stable.title,'stable-'+p.stable.hash,'',p.stable.time)
 if(p.notes)add('个人要求',p.notes,'notes-'+sha(p.notes))
 for(const t of p.tasks){
  if(t.probe||t.imported||t.superseded)continue
  const key=t.id+'-'+t.status+'-'+(t.attempts||0)
  const reason=t.history.find(h=>h.text.endsWith(' · '+t.status))?.detail||''
  if(t.status==='已验收'){
   const fixed=t.reworkOf||t.history.some(h=>/ · (失败|待返工)$/.test(h.text))
   add(fixed?'修复记录':'开发进度',t.title+' 已验收。'+reason,key,t.id,t.updated)
  }else if(['待返工','已中断','失败','协作中止','待续办'].includes(t.status)){
   add(t.status==='失败'?'经验与风险':'待解决问题',t.title+' · '+t.status+'。'+reason,key,t.id,t.updated)
  }else if(t.goal&&t.kind!=='summary'&&!t.chain)add('项目目标',t.goal,'goal-'+sha(t.goal),t.id,t.created)
  if(rows.length>=40)break
 }
 return [...new Map(rows.map(x=>[x.key,x])).values()]
}
export function decide(p,b){
 const item=candidates(p).find(x=>x.key===b.key)
 check(item,'来源已变化，请重新查看')
 if(!b.dismiss)remember(p,{type:b.type||item.type,text:b.text??item.text,t:item.task,star:b.star})
 ;(p.decisions??={})[item.key]=b.dismiss?'dismissed':'confirmed'
 note(p,b.dismiss?'已忽略一条记忆建议':'已核对并保留一条记忆')
}
export function forget(p,b){
 const x=p.memory?.find(x=>x.id===b.id)
 check(b.confirmed===true&&x&&x.updated===b.updated,'请核对要删除的项目记忆')
 p.memory=p.memory.filter(i=>i!==x)
 note(p,'已移除项目记忆，保留原始任务记录')
}
export async function diagnose(dir,p){
 const v=await version(p)
 const items=await projectChecks(dir,p)
 const duplicates=new Map(),skipped=[],empty=[]
 const names=await listFiles(p)
 for(const name of names.slice(0,600)){
  try{
   const f=readSource(p,name)
   if(!f.hash){skipped.push(name);continue}
   if(!f.text.trim()){empty.push(name);continue}
   if(!duplicates.has(f.hash))duplicates.set(f.hash,[])
   duplicates.get(f.hash).push(name)
  }catch{skipped.push(name)}
 }
 const matches=Array.from(duplicates.values()).filter(a=>a.length>1)
 const conflict=v.changes.filter(c=>/U|AA|DD/.test(c.code))
 const add=(name,ok,info)=>items.push({name,ok,info:info.slice(0,8000)})
 add('文件完整性',names.length&&!skipped.length&&!empty.length&&names.length<=600?true:null,
   '检查普通文本 '+Math.min(600,names.length)+' / '+names.length+' 项。空文件 '+empty.length+'，未能读取 '+skipped.length+'。\n'+empty.concat(skipped).join('\n'))
 add('内容重复',matches.length||!duplicates.size||skipped.length||names.length>600?null:true,matches.length?matches.map(x=>x.join(' = ')).join('\n'):'可读取的非空文本中没有完全相同的内容')
 add('版本差异',!v.ready?null:!conflict.length,v.ready?v.branch+' · '+(v.head.slice(0,8)||'无提交')+'，未提交 '+v.changes.length+' 项，冲突 '+conflict.length+' 项\n'+v.changes.map(c=>c.code+' '+c.file).join('\n'):'未能核对本地版本')
 const tests=await testFiles(p)
 add('可用测试脚本',null,tests.length?'找到 '+tests.length+' 个候选脚本，需选定可信脚本后运行。\n'+tests.join('\n'):'未发现可在副本中运行的 Node 测试')
 const problems=p.tasks.filter(t=>['失败','已中断','待续办','协作中止','待返工'].includes(t.status))
 add('尚未解决的任务',problems.length?null:true,problems.map(t=>t.title+' · '+t.status+' '+norm(t.history[0]?.detail).slice(0,100)).join('\n')||'未发现未处理的异常任务')
 const after=await version(p)
 if(after.head!==v.head||JSON.stringify(after.changes)!==JSON.stringify(v.changes))add('版本变化',null,'检查期间工作目录发生变化，请再次运行')
 return report(p,'本地体检',items,v.head)
}
