import {today,sha} from './core.mjs'
import {skillTable} from './skill-table.mjs'
import {suggest} from './context.mjs'
import {modelRelation} from './models.mjs'
import {matchMemory} from './memory-match.mjs'

const faultTable=[
 [/已停止|用户取消|中止|已中断/,'任务中断','核对最后一次交付和可能已用的额度，再决定是否重派。'],
 [/没有返回可核对|未返回可用|没有收到.*答复/,'缺少回执','先查原软件有没有完成。可手动收回，避免再次调用。'],
 [/无权|未登录|未授权|登录失效|登录及账号|未获得调用授权|401|403/i,'账号授权','在相应软件内核对登录和权限，不在天工填写密码。'],
 [/额度|限流|429|配额|超出.*上限/i,'调用受限','检查提供方额度和本地上限，暂时跳过或选择其他成员。'],
 [/超时|timed?\s*out|timeout/i,'等待超时','查看软件运行状态，缩小任务后再决定是否继续。'],
 [/网络|连接失败|离线|ENOTFOUND|ECONN/i,'连接失败','先检查网络与软件状态，保留当前任务。'],
 [/程序不存在|未安装|程序已变化|找不到.*程序|ENOENT/i,'程序不可用','检查安装和版本，再打开天工核对通道。'],
 [/指定.*模型|模型.*不|不同模型/,'模型不符','核对模型回执。天工不会自行切到其他模型。'],
 [/过长|缩短|上下文|字数|字符|超过.*字/,'资料过长','改用交付摘要，只附相关文件或片段。'],
 [/密钥|凭据|个人资料|范围|本地模式|敏感/,'权限或隐私','删除敏感内容或核对项目允许的交接范围。'],
 [/文件.*变化|基线|冲突|已改变|已改动/,'版本变化','核对本地差异，基于最新版本重建任务。'],
 [/未通过|测试|检查失败|语法|用例|回归/,'检查未过','先查看失败项和复现条件，修复后重测。'],
 [/答复格式|草稿|格式|json|结构|解析/i,'交付格式','核对原文和文件列表，可手动更正交付，无需重新开发。']
]
export function classify(text){
 const rule=faultTable.find(([rx])=>rx.test(String(text||'')))
 return {label:rule?.[1]||'原因待查',action:rule?.[2]||'查看原始任务和本地证据，先查明原因，暂不重发。'}
}
export const needsAttention=t=>!t.imported&&!t.superseded&&['失败','已中断','协作中止','待续办','待返工','待验收','需人工核对'].includes(t.status)
export function faultOf(t){
 if(t.status==='需人工核对'&&(t.review?.kind==='unresolved'||t.reviewHold))return {label:'审查待核对',action:t.reviewHold||'核对审查原文和本机证据，确认有实际缺陷再退回开发。'}
 if(t.status==='待返工'&&t.review?.kind==='defect')return {label:'审查发现缺陷',action:'查看检查报告中的文件、触发条件和影响，核实后一次交给开发者。'}
 const detail=t.history?.find(e=>/ · (失败|已中断|待续办|等待额度|需人工核对|待返工|协作中止|已停止)$/.test(e.text))?.detail
 if(t.status==='待验收')return t.code&&!t.draft?classify('无有效草稿'):{label:'等待验收',action:'核对改动、检查与未验证项，选择通过或退回。'}
 return classify(t.issue||detail||t.status)
}
export function category(goal,kind,step){
 if(['audit','review'].includes(step)||/审阅|审查|挑错|复核|代码走查/.test(goal)&&kind!=='code')return '审查'
 if(step==='cases'||/编写测试|补测|测试用例|回归测试|^测试/.test(goal))return '测试'
 if(step==='lead'||kind==='summary'||kind==='plan'||/汇总|任务分解|拆解任务/.test(goal))return '统筹'
 if(/修复|排错|故障|修补|bug/i.test(goal))return '修复'
 if(kind==='code'||kind==='build')return '开发'
 if(/设计|架构|需求|原型|测评/.test(goal))return '设计'
 if(/文档|交付说明|整理/.test(goal))return '文档'
 return '开发'
}
export function usageRows(p){
 const tasks=new Map(p.tasks.map(t=>[t.id,t]))
 const last=new Map(p.usage.map(c=>[c.id,c]))
 const seen=new Map(), attempts=new Map(),next=new Map(),later=new Map()
 for(let i=p.usage.length-1;i>=0;i--){const c=p.usage[i];next.set(c,later.get(c.id)||Infinity);later.set(c.id,c.time)}
 return p.usage.map(c=>{
  const t=tasks.get(c.id)||{},final=last.get(c.id)===c&&t.channel!=='手动录入'
  const attempt=(attempts.get(c.id)||0)+1
  attempts.set(c.id,attempt)
  const failed=['失败','已中断','待续办','等待额度','协作中止'].includes(c.result||t.status)
  const accepted=final&&t.status==='已验收'&&!t.superseded&&!failed
  const reason=c.fault|| (failed&&final?faultOf(t).label:'')
  const returns=t.history?.filter(h=>h.text.endsWith(' · 待返工')||h.text.endsWith(' · 已退回'))||[]
  const returned=!!(c.returned||returns.some(h=>h.time>=c.time&&h.time<next.get(c)))&&!t.review
  const completed=!failed&&!c.formatError&&(c.received===true||['已交付','已审查','已汇总','待审查','待验收','已验收','已分工','待汇总'].includes(c.result||t.status))
  const model=c.model||(final&&t.modelInfo?.selected)||c.actual||'未报告'
  const key=c.digest|| (t.goal?sha(JSON.stringify([c.who,t.kind,t.goal,t.sources?.map(x=>[x.name,x.hash])])):null)
  const duplicate=!!key&&!t.probe&&seen.has(key)&&seen.get(key)!==c.id
  if(key)seen.set(key,c.id)
  return {...c,called:true,title:t.title||'原任务不可用',probe:!!t.probe||c.kind==='probe',model,reported:c.actual||(final?t.modelInfo?.reported:'')||'',
   category:category(t.title+' '+(t.goal||'').slice(0,240),t.kind,t.step||t.lane),completed,accepted,returned,
   firstPass:accepted&&!returns.length&&!t.reworkOf&&attempt===1,failed,timeout:reason==='等待超时',
   issues:final?t.verdict?.issues?.length??t.review?.issues?.length??null:null,tests:final?t.caseCount??null:null,
   fault:reason,duplicate,attempt,result:c.result||'未记录',retry:attempt>1||!!t.reworkOf,ms:c.ms??null,tokens:c.tokens??null}
 })
}
function tally(rows){
 const tokens=rows.filter(x=>Number.isSafeInteger(x.tokens)&&x.tokens>=0)
 return {calls:rows.length,tokens:tokens.length?tokens.reduce((a,c)=>a+c.tokens,0):null,metered:tokens.length,chars:rows.reduce((s,c)=>s+(c.chars||0),0),
  failed:rows.filter(x=>x.failed).length,retry:rows.filter(x=>x.retry).length,repeated:rows.filter(x=>x.duplicate).length,
  codex:rows.filter(x=>x.who==='codex').length,probes:rows.filter(x=>x.probe).length}
}
export function dashboard(p,projects){
 const rows=usageRows(p),day=today(),now=rows.filter(c=>c.day===day)
 const days=[...new Set(rows.map(c=>c.day))].sort().reverse().slice(0,30)
 const skills=skillTable(rows.filter(c=>!c.probe&&c.ms!==null)).sort((a,b)=>(b.score??-1)-(a.score??-1)||b.calls-a.calls)
 return {skills,day,current:tally(now),total:tally(rows),runs:rows.slice(-150).reverse(),
  projects:projects.filter(x=>!x.hidden||x===p).map(x=>({name:x.name,cap:x.dailyCap,...tally(x===p?now:usageRows(x).filter(c=>c.day===day))})),
  daily:days.map(day=>({day,...tally(rows.filter(c=>c.day===day))})),reports:p.reports.filter(r=>!r.name.startsWith('手动记录')).length}
}
// Local recommendations only. A new assignment always goes through normal confirmation.
export function recommend(p,team,goal='',kind='task',except='',files=[]){
 goal=String(goal||'').slice(0,8000)
 const save=p.mode==='省额度',base=suggest(team,goal,kind,save),intent=category(goal,kind)
 const hard=base.complexity==='复杂'||files.length>=4||/权限|数据迁移|发布|安全/.test(goal)
 const rows=usageRows(p).filter(c=>!c.probe),skills=skillTable(rows.filter(c=>c.category===intent&&c.ms!==null))
 const independent=intent==='审查'&&team[except]
 const reserved=p.tasks.filter(t=>t.status==='排队中').length
 const blocked=p.pause||p.access?.localOnly||p.usage.filter(x=>x.day===today()).length+reserved>=p.dailyCap
 const choices=blocked?[]:base.order.filter(k=>k!==except).map((key,i)=>{
  const m=team[key],model=m.modelId||'未报告'
  const stat=skills.find(s=>s.who===key&&s.model===model)
  const latest=rows.findLast(r=>r.who===key)
  const busy=p.tasks.some(t=>t.who===key&&['排队中','执行中','检查中'].includes(t.status))
  const concerns=independent&&modelRelation(m,team[except])==='same'
  const flash=m.modelPolicy==='flash'&&['开发','修复','文档'].includes(intent)
  const fit=intent==='修复'&&key==='codebuddy'||intent==='设计'&&!hard&&key==='deepseek'||intent==='统筹'&&key==='codex'||intent==='测试'&&key==='copilot'
  const weight=i*1.5+(m.limit?.cost==='优先省钱'&&!hard?-5:m.limit?.cost==='保留额度'&&!hard?5:0)+(busy?6:0)+(m.verified?0:3)+(latest?.failed?6:0)+(concerns?15:0)-
   (stat?.score!=null?(stat.score-50)/8:0)+(stat?.score!=null?Math.min(stat.avgMs/120000,2):0)-
   (fit?4:0)-(flash&&(!hard||save)?3:0)+(key==='codex'&&!hard&&intent!=='统筹'?4:0)
  const reason=[m.modelLabel||m.role,m.verified?'有历史回执':'尚待验证',stat?.score!=null?intent+'评分 '+stat.score+' · '+stat.accepted+' 次验收':'同类样本不足',
   busy?'正在执行其他任务':'',latest?.failed?'最近一次未完成':'',concerns?'同模型，不适合独立复核':'',m.limit?.cost==='优先省钱'?'节省偏好':''].filter(Boolean).join(' · ')
  return {key,weight,reason}
 }).sort((a,b)=>a.weight-b.weight)
 const best=choices[0],local=base.local
 const why=blocked?'本地模式、项目暂停或今日上限已阻止新派工。':!best?'没有可用的自动成员，可手动交接。':local?'可先运行本机检查，不需要模型。':intent+' · '+best.reason+'。只建议分工，实际由你确定。'
 const memory=goal?matchMemory(p.memory||[],goal):{matches:[]}
 const previous=goal?p.tasks.filter(t=>t.status==='已验收'&&!t.probe&&!t.superseded).slice(0,300):[]
 const reuse=matchMemory(previous.map(t=>({id:t.id,text:t.title+' '+String(t.goal||'').slice(0,300),updated:t.updated})),goal).matches.slice(0,3)
 return {...base,intent,key:best?.key||'',why,complexity:hard?'复杂':'常规',order:choices.map(x=>x.key),choices,reuse,memory:memory.matches}
}
