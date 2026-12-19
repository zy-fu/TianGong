import {check,clean,id,today,cnTime} from './core.mjs'
import {note} from './store.mjs'

export const types=['项目目标','已确认决定','经验与风险','个人要求','开发进度','待解决问题','修复记录','稳定版本','系统架构','代码规范','禁止事项','验收标准','关键接口']
export function memoryEntries(p){
 return (p.memory||[]).slice().sort((a,b)=>Number(b.star)-Number(a.star)||b.updated-a.updated)
}
export function remember(p,b){
 const entries=p.memory??=[]
 const old=b.id?entries.find(x=>x.id===b.id):null
 if(b.id)check(old&&old.updated===b.updated,'此条记忆已修改，请重新打开')
 if(old&&b.archive!==undefined){
  old.archived=!!b.archive;old.updated=Date.now()
  note(p,old.archived?'已归档项目记忆':'已恢复项目记忆')
  return old
 }
 const type=clean(b.type,12,'分类')
 check(types.includes(type),'请选择记忆分类')
 const text=clean(b.text,2800,'记忆')
 check(!entries.some(x=>x!==old&&!x.archived&&x.text===text),'相同内容已存在')
 if(b.t)check(p.tasks.some(t=>t.id===b.t),'未找到来源任务')
 const topic=clean(b.topic??old?.topic??'',64,'主题',true)
 const expires=b.expires??old?.expires??0
 check(Number.isSafeInteger(expires)&&expires>=0&&expires<8640000000000000,'请核对有效期')
 const source=clean(b.source??old?.source??'',160,'来源',true)
 const value={type,text,topic,source,expires,star:!!b.star,updated:Date.now()}
 if(old)Object.assign(old,value)
 else{
  check(entries.length<1200,'记忆条目过多，请先整理')
  entries.push({id:id(),created:Date.now(),task:b.t||'',archived:false,...value})
 }
 note(p,(old?'已更新':'已保存')+'项目记忆 · '+type)
 return old||entries.at(-1)
}
export function approvedNotes(p,b){
 const ids=b.memory||[]
 check(Array.isArray(ids)&&new Set(ids).size===ids.length&&ids.length<=20,'一次可附上 20 条不同的项目记忆')
 const lines=ids.map(k=>{
  const x=(p.memory||[]).find(i=>i.id===k&&!i.archived)
  check(x,'选中的记忆已变化，请重新选择')
  check(!x.expires||x.expires>Date.now(),'所选记忆已过期，请先核对或续期')
  return '【'+x.type+'】'+x.text
 })
 const notes=[b.includeNotes?p.notes:'',...lines].filter(Boolean).join('\n')
 check(notes.length<=18000,'本轮项目资料超过 18000 字，请减少勾选')
 return notes
}
export function journal(p){
 const rows=[]
 for(const t of p.tasks){
  const event=t.history.find(h=>h.text.endsWith(' · 已验收')||h.text.endsWith(' · 待返工')||h.text.endsWith(' · 失败'))
  if(!event)continue
  rows.push({time:event.time,task:t.id,title:t.title,who:t.who,result:event.text.split(' · ').at(-1),detail:event.detail.slice(0,550),base:t.base?.slice(0,8)||''})
 }
 return rows.sort((a,b)=>b.time-a.time).slice(0,30)
}
export function contextSummary(p){
 const rows=memoryEntries(p).filter(x=>!x.archived&&(!x.expires||x.expires>Date.now()))
 const lines=['# '+p.name+' · 项目记忆','',p.notes||'暂无项目约定']
 for(const k of types){
  const items=rows.filter(x=>x.type===k)
  if(items.length)lines.push('','## '+k,...items.map(x=>'- '+x.text))
 }
 lines.push('','## 最近验收与问题')
 for(const e of journal(p).slice(0,10))lines.push(cnTime(e.time)+'　'+e.title+'　'+e.result+'\n'+e.detail)
 lines.push('','## 尚待处理')
 for(const t of p.tasks.filter(t=>['待验收','待返工','等待额度','待续办','已中断','协作中止','待派发'].includes(t.status)).slice(0,12))lines.push('- '+t.title+' · '+t.who+' · '+t.status)
 return lines.join('\n')
}
export const used=(p,who)=>p.usage.filter(x=>x.day===today()&&(!who||x.who===who)).length
export function limits(p,who){
 const pref=p.preferences[who]||{}
 const n=used(p,who)
 const cap=Number.isInteger(pref.cap)?pref.cap:null
 const until=pref.until||0
 return {calls:n,cap,until,blocked:until>Date.now()||cap!==null&&n>=cap,cost:pref.cost||'未知',lastLimit:pref.lastLimit||0}
}
export function configure(p,b,all){
 check(Object.hasOwn(all,b.who)&&all[b.who].method!=='manual','请从本机自动成员中选择')
 check(['优先省钱','普通','保留额度','未知'].includes(b.cost),'用量偏好无效')
 check(b.cap===null||Number.isInteger(b.cap)&&b.cap>=0&&b.cap<=200,'每位成员每日上限为 0 至 200，留空使用项目上限')
 check(Number.isFinite(b.until)&&b.until>=0&&b.until<=Date.now()+31*86400000,'暂停截止时间无效')
 Object.assign(p.preferences[b.who]??={},{cost:b.cost,cap:b.cap,until:b.until})
 note(p,'已更新 '+all[b.who].name+' 的调用偏好')
}
export function suggest(team,goal='',kind='task',save=false){
 const hard=goal.length>480||/架构|跨文件|重构|联调|多模块|兼容|整体|复杂|审计|迁移|性能/.test(goal)
 const intent=/审查|审阅|挑错|复查|代码走查/.test(goal)?'审查':/回归|测试|补测|用例|边界/.test(goal)?'测试':/设计|评测|需求|测评/.test(goal)?'设计':'开发'
 const order=kind!=='build'&&kind!=='code'&&intent==='审查'?['grok','deepseek','codex','codebuddy','copilot','qoder']:
  kind!=='build'&&intent==='测试'&&!hard?['copilot','codebuddy','qoder','deepseek','grok','codex']:
  kind==='code'||kind==='build'?['qoder','codebuddy','copilot','codex','deepseek','grok']:
  hard?['codex','deepseek','qoder','grok','copilot','codebuddy']:
  /测评|评测|设计|需求/.test(goal)?['deepseek','qoder','codex','copilot','grok','codebuddy']:
  /审查|审阅|挑错/.test(goal)?['grok','deepseek','codebuddy','codex','copilot','qoder']:
  ['qoder','copilot','codebuddy','deepseek','codex','grok']
 const list=Object.values(team).filter(m=>m.enabled&&m.auto&&!m.limit?.blocked)
 const score=m=>{
   const i=order.indexOf(m.key)
   const price={'优先省钱':-9,'保留额度':9,'普通':0,'未知':0}[m.limit?.cost]||0
   return (i<0?8:i)+price*(save||!hard?1:0.28)+(m.verified?0:2)
 }
 list.sort((a,b)=>score(a)-score(b))
 const top=list[0]
 const local=/语法检查|重复文件|基础检查|冲突标记|检查语法|检查格式/.test(goal)
 const why=top?(local?'这项工作可先运行本地检查，无需调用模型。':('适合'+intent+'分工。'))+(hard?'任务涉及多项改动，优先考虑相应分工。':'先交给一位成员，可以减少重复调用。')+
   (top.limit?.cost==='优先省钱'?'已按你的省钱偏好排序。':'结合项目分工、可用状态与本机限额推荐。'):'没有可用的自动成员，可改用复制交接。'
 return {key:top?.key||'',why,local,intent,complexity:hard?'复杂':'常规',order:list.map(m=>m.key)}
}
export function problemReset(minutes,now=Date.now()){
 if(!Number.isInteger(minutes)||minutes<1||minutes>1440)return 0
 return now+minutes*60000
}
export function runStats(p){
 const group=new Map()
 const live=p.tasks.filter(t=>!t.imported&&!t.superseded&&!t.probe&&!p.flows?.some(f=>f.id===t.flowId&&f.closed))
 for(const t of live){
   const key=t.round||t.group
   if(!group.has(key))group.set(key,[])
   group.get(key).push(t)
 }
 const finished=['已验收','已跳过','已汇总','已分工','已交付','已审查','已修订','已退回','已完成']
 let done=0
 for(const jobs of group.values())if(jobs.every(t=>finished.includes(t.status))&&jobs.some(t=>t.status==='已验收'))done++
 const pending=live.filter(t=>['失败','已中断','待验收','待返工','协作中止','待续办','等待额度','需人工核对'].includes(t.status))
 return {total:group.size,done,pending:pending.length,active:p.tasks.filter(t=>['执行中','排队中','检查中'].includes(t.status)).length}
}
