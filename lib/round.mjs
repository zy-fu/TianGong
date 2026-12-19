import {check} from './core.mjs'
import {casesSummary,excerpt} from './tasks.mjs'

function shortText(text,count=165){
 const value=(text||'').replace(/\s+/g,' ').trim()
 return value.length>count?value.slice(0,count)+'…':value
}
function replyExcerpt(t){
 if(!t.reply)return ''
 if(t.verdict)return shortText(t.verdict.summary)
 if(t.step==='cases')return casesSummary(t)
 if(t.kind==='plan'||t.code){
  try{
   const result=JSON.parse(t.reply.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''))
   if(t.kind==='plan'&&Array.isArray(result.tasks)){
    const prompts=result.tasks.slice(0,9).map(o=>o?.prompt).filter(s=>typeof s==='string')
    if(prompts.length)return shortText(prompts.join(' · '))
   }
   if(t.code&&typeof result.summary==='string'&&result.summary.trim())return shortText(result.summary)
  }catch{}
  if(t.code&&t.draft)return '交付了 '+t.draft.files.length+' 份文件草稿。'
 }
 return shortText(excerpt(t.reply))
}
export function roundReport(p,task){
 const round=task.round||task.group
 const rank=t=>t.kind==='plan'?0:t.kind==='summary'?2:1
 const jobs=p.tasks.filter(t=>(t.round||t.group)===round).sort((a,b)=>a.created-b.created||rank(a)-rank(b))
 check(jobs.length,'未找到本轮任务')
 const rows=jobs.map(t=>{
  const d=t.draft
  const r=d&&p.reports.find(r=>r.task===t.id&&r.draftKey===d.key)
  const verdict=['已验收','待返工','失败','协作中止','已停止','已中断','已退回','等待额度','待续办','需人工核对'].includes(t.status)
    ?t.history.find(h=>h.text.endsWith(' · '+t.status)):null
  return {id:t.id,who:t.who,role:t.kind==='plan'?'分工':t.kind==='summary'?'汇总':t.role,kind:t.kind,
    status:t.superseded?'已被替换':t.status,model:t.model,updated:t.updated,started:t.started,ended:t.ended,attempts:t.attempts,channel:t.channel,
    progress:t.progress,excerpt:replyExcerpt(t),previous:['执行中','失败','排队中','已停止','待返工','已中断'].includes(t.status),
    reason:shortText(verdict?.detail,100),files:d?.files.map(f=>f.name)||[],
    write:d?(d.reverted?'已撤回':d.applied?'已写入':'仅草稿'):'',
    check:r?{id:r.id,pass:r.pass,fail:r.fail,pending:r.pending}:null}
 })
 return {title:p.flows?.find(x=>x.id===task.flowId)?.title||jobs[0].title,goal:shortText(jobs[0].goal,130),rows}
}
