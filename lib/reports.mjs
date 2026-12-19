import fs from 'node:fs'
import path from 'node:path'
import {clean,id,check,cnTime,mkdir,uniqueFolder,stamp} from './core.mjs'
import {head,isRepo} from './git.mjs'
import {contextSummary} from './context.mjs'
import {note} from './store.mjs'
import {projectChecks,checkDraft} from './files.mjs'

export function report(p,name,items,hash='',task=null){
 const time=Date.now()
 const value={id:id(),time,name,items,hash,task:task?.id||'',draftKey:task?.draft?.key||'',fail:items.filter(x=>x.ok===false).length,pass:items.filter(x=>x.ok===true).length,pending:items.filter(x=>x.ok===null).length}
 p.reports.unshift(value)
 note(p,name+' · '+value.pass+' 项通过，'+value.fail+' 项失败，'+value.pending+' 项待核对',task)
 return value
}
export async function automatic(dir,p,task){
 const hash=isRepo(p)?await head(p):''
 if(task){
  const draft=task.draft
  check(draft&&!draft.applied&&!draft.reverted,'请选择尚未应用的草稿')
  const items=await checkDraft(dir,p,task)
  check(task.draft===draft,'草稿发生变化，请重新检查')
  draft.checked=items.some(x=>x.ok===false)?'':draft.key
  return report(p,'草稿检查 · '+task.title,items,hash,task)
 }
 return report(p,'代码基础检查',await projectChecks(dir,p),hash)
}
export async function manual(p,b){
 const hash=isRepo(p)?await head(p):''
 return report(p,'手动记录 · '+clean(b.name,80),[{name:'记录人填写',ok:b.result==='pass'?true:b.result==='fail'?false:null,info:clean(b.text,30000)}],hash)
}
export function handoff(p,team,version){
 const lines=['# '+p.name+' · 项目交接','',cnTime(Date.now())+'（北京时间）','项目路径 '+p.folder,'分支 '+version.branch+'　版本 '+(version.head||'无'),'未提交文件 '+version.changes.length,'','## 项目约定',p.notes||'暂未填写','','## 最近的任务']
 for(const t of p.tasks.slice(0,40)){
  lines.push('','### '+t.title+' · '+(team[t.who]?.name||t.who)+' · '+t.status,'任务目标 '+t.goal.slice(0,2500),'最近记录 '+(t.history[0]?.detail||t.history[0]?.text||'').slice(0,1000))
  const verdict=t.history.find(e=>e.text.endsWith(' · 已验收')||e.text.endsWith(' · 待返工'))
  if(verdict&&verdict!==t.history[0])lines.push('最近验收意见 '+verdict.detail.slice(0,2000))
  if(t.reply)lines.push('回复摘录 '+t.reply.slice(0,1000))
  if(t.draft)lines.push('文件 '+t.draft.files.map(f=>f.name).join('、')+'（'+(t.draft.applied?'已应用':t.draft.reverted?'已撤回':'草稿')+'）')
 }
 lines.push('','## 最近的检查')
 for(const r of p.reports.slice(0,10)){
  lines.push('- '+r.name+' '+cnTime(r.time)+'，通过 '+r.pass+'，失败 '+r.fail+'，待查 '+r.pending)
  for(const item of r.items.filter(x=>x.ok!==true))lines.push('  - '+item.name+' '+item.info.slice(0,600))
 }
 lines.push('','回复仅表示交付。验收、文件写入和版本提交分别记录。')
 if(p.memory?.some(x=>!x.archived))lines.push('',contextSummary(p))
 return lines.join('\n')
}
export function exportProject(dir,p,team,v){
 const folder=uniqueFolder(mkdir(path.join(dir,'deliveries',p.id)),stamp())
 const write=(name,text)=>fs.writeFileSync(path.join(folder,name),text,{flag:'wx'})
 write('项目交接.md',handoff(p,team,v))
 write('项目记忆.md',contextSummary(p))
 write('测试报告.md',['# '+p.name+' · 检查记录',...p.reports.flatMap(r=>['','## '+r.name+' · '+cnTime(r.time),'对应提交 '+(r.hash||'无'),...r.items.map(i=>'- '+(i.ok===null?'待查':i.ok?'通过':'失败')+' / '+i.name+'\n\n'+i.info)])].join('\n'))
 write('工作记录.json',JSON.stringify({name:p.name,version:v,events:p.events,tasks:p.tasks,reports:p.reports},null,2))
 return folder
}
