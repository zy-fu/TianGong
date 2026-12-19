import {icon} from './icons.js'
import {btn,link,head,state as s,fmt,esc,busy,who,logoFor,elapsed,pill,empty} from './base.js'

const pending=t=>!t.imported&&!t.probe&&!t.superseded&&!s.p.flows.some(f=>f.id===t.flowId&&f.closed)&&['待验收','待返工','已中断','等待额度','待续办','需人工核对','协作中止','失败'].includes(t.status)
const done=t=>['已验收','已汇总','已退回','已分工','已交付','已审查','已跳过','已完成'].includes(t.status)
export function highlighted(){
 const tasks=s.p.tasks.filter(t=>!t.superseded&&!t.probe&&!t.imported&&!s.p.flows.some(f=>f.id===t.flowId&&f.closed))
 return tasks.find(busy)||tasks.find(pending)||tasks.find(t=>t.status==='待派发')||tasks.find(t=>t.status==='已验收')||tasks[0]
}
export function currentStage(t){
 if(!t)return 0
 const flow=s.p.flows.find(f=>f.id===t.flowId)
 if(flow){
  if(flow.merged)return 4
  if(flow.progress.done===flow.progress.total)return 3
  if(flow.nodes.some(n=>n.kind==='review'&&n.status!=='待派发'))return 2
  return flow.started?1:0
 }
 if(t.step){
  if(t.status==='已验收')return 4
  if(t.status==='待验收'||t.step==='wrap')return 3
  if(['待审查','检查中','待汇总'].includes(t.status)||t.step==='audit')return 2
  return ['code','fix'].includes(t.step)?1:0
 }
 const siblings=s.p.tasks.filter(j=>j.group===t.group&&!['已分工','已交付','已跳过'].includes(j.status))
 if(!siblings.length)return 0
 if(siblings.every(j=>j.status==='已验收'))return 4
 if(siblings.some(busy))return 1
 if(siblings.every(j=>['已验收','待验收'].includes(j.status))&&s.p.reports.some(r=>siblings.some(x=>r.task===x.id)&&r.fail===0))return 3
 return siblings.some(j=>['待返工','待验收','已验收'].includes(j.status))?2:0
}
export function dashboard(){
 const {stats:x,dailyCap:cap,used:n}=s.p
 const watch=s.p.tasks.find(pending)
 return `<section class="dashboard" aria-label="项目进度">
  <button data-act="nav" data-id="monitor">${icon('pulse',20)}<span>进行中</span><b>${x.active}</b></button>
  <button data-act="${watch?'task':'nav'}" data-id="${watch?.id||'tasks'}">${icon('clock',20)}<span>待处理</span><b class="${x.pending?'amber':''}">${x.pending}</b></button>
  <button data-act="nav" data-id="tasks">${icon('check',20)}<span>已验收轮次</span><b>${x.done}<small> / ${x.total}</small></b></button>
  <button data-act="limits">${icon('gauge',20)}<span>今日调用</span><b>${n}<small> / ${cap}</small></b></button>
 </section>`
}
export function quickActions(){
 const active=s.p.tasks.filter(busy)
 const title=active.length?'查看实时进度':'自动开发'
 const go=active.length?btn('nav',title,'pulse','small roundOpen','monitor'):s.team.codex?.auto&&s.team.codex.enabled?btn('buildNew',title,'play','small roundOpen'):''
 return go
}
export function cardUpdate(t){
 if(!t)return ''
 const line=t.progress||(t.status==='等待额度'&&t.resumeAt?'预计 '+fmt(t.resumeAt)+' 续办':t.applied?'已写入 '+t.files.length+' 个文件':t.brief)
 return `<div class="memberLine">${busy(t)&&t.started?`<span data-started="${t.started}">${elapsed(t)}</span>`:''}<span class="clamp">${esc(line||'查看任务记录')}</span></div>`
}
export function monitor(){
 const active=s.p.tasks.filter(busy)
 const waiting=s.p.tasks.filter(pending)
 const group=[...new Set(s.p.tasks.filter(t=>!t.superseded).map(t=>t.round))].slice(0,10)
 const rank=m=>active.some(t=>t.who===m.key)?0:waiting.some(t=>t.who===m.key)?1:s.p.tasks.some(t=>t.who===m.key)?2:3
 const watch=Object.values(s.team).filter(m=>m.enabled).sort((a,b)=>rank(a)-rank(b)).map(m=>{
  const t=active.find(t=>t.who===m.key)||waiting.find(t=>t.who===m.key)||s.p.tasks.find(t=>t.who===m.key)
  const files=t?.files?.length?t.files:t?.selected||[]
  const scope=files.length?((t.applied?'已写入':t.files.length?'草稿':'已选')+'　'+files.join('、')):''
  return `<button class="monitorLine ${busy(t)?'working':''}" data-act="${t?'task':'member'}" data-id="${t?.id||m.key}">
   <div class="row">${logoFor(m,true)}<div><b>${esc(m.name)}</b>${t?.model?'<small class="taskModel">'+esc(t.model)+'</small>':''}</div></div>
   <div class="grow"><strong>${esc(t?.title||m.role)}</strong>
    <p class="clamp">${esc(t?.progress||t?.brief||scope||(!m.auto?'复制交接':t?.resumeAt?'等待续办':'暂无新消息'))}</p>
    ${scope&&(t?.progress||t?.brief&&!t.files.length)?`<small>${esc(scope)}</small>`:''}
   </div><div class="monTime"><small ${busy(t)&&t.started?'data-started="'+t.started+'"':''}>${t?.started?elapsed(t):'—'}</small><small>${m.limit.calls} 次调用</small></div>
   ${pill(t?.status||'待命')}${icon('next',16)}</button>`
 }).join('')
 const inbox=waiting.map(t=>`<button class="item" data-act="task" data-id="${t.id}">${logoFor(s.team[t.who],true)}<div class="grow">${esc(t.title)}<p>${esc(who(t.who))}${t.resumeAt?' · '+fmt(t.resumeAt,true):''}</p></div>${pill(t.status)}</button>`).join('')
 const recent=group.map(g=>{
  const jobs=s.p.tasks.filter(t=>t.round===g&&!t.superseded)
  const first=jobs.at(-1),n=jobs.filter(done).length
  return `<button data-act="round" data-id="${first.id}" class="rowRound"><div class="between"><b class="clamp">${esc(first.title)}</b><small>${n} / ${jobs.length} 步</small></div>
   <progress max="${jobs.length}" value="${n}" aria-label="本轮已完成步骤"></progress>
   <p>${new Set(jobs.map(t=>t.who)).size} 位成员　·　${jobs.reduce((a,b)=>a+b.attempts,0)} 次调用</p></button>`
 }).join('')
 return head('协作进度','只展示天工已收到的状态和答复，耗时按本机启动时间计算。',
  btn('pause',s.p.pause?'恢复派工':'暂停派工',s.p.pause?'play':'pause')+(active.length||waiting.some(t=>t.status==='等待额度')?btn('stopAll','全部停止','stop','danger'):'')+btn('limits','用量设置','gauge'))+
  `<div class="stack">${dashboard()}<div class="panel stack"><div class="between"><h2>每位成员在做什么</h2><small class="row"><i class="dot live"></i>自动更新</small></div><div class="monitorList">${watch}</div></div>
   <div class="grid2"><div class="panel stack"><h2>等你处理</h2>${inbox||'<p>当前没有待处理事项。</p>'}</div>
   <div class="panel stack"><h2>最近轮次</h2>${recent||'<p>派工后会在这里展示每轮进展。</p>'}<small>按已经创建的步骤统计。后续分工和返工会增加步骤。</small></div></div></div>`
}
