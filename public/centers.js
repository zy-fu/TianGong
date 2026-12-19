import {$,esc,fmt,duration,btn,link,field,input,opts,pill,head,empty,state as s,who,logoFor,api} from './base.js'
import {icon} from './icons.js'
const nav=(page,label)=>link('nav',label,page)
const num=n=>n==null?'未回报':n.toLocaleString('zh-CN')
const pct=(a,b)=>b?Math.round(a/b*100)+'%':'—'
const stat=(title,n,tip='')=>`<div><small>${esc(title)}</small><b>${esc(n)}</b><small>${esc(tip)}</small></div>`
const title=(label,tools='')=>`<div class="between wrap"><h2>${esc(label)}</h2><div class="actions">${tools}</div></div>`
const panel=(caption,body,actions='')=>'<section class="panel stack compact">'+title(caption,actions)+body+'</section>'
const rows=(cols,data,blank='暂无记录')=>data.length?'<div class="tableFrame"><table class="facts"><thead><tr>'+cols.map(c=>'<th>'+esc(c)+'</th>').join('')+'</tr></thead><tbody>'+data.map(row=>'<tr>'+row.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p class="muted">'+esc(blank)+'</p>'
const item=(text,detail,actions='',bad=false)=>`<div class="factLine"><div class="grow"><b class="${bad?'dangerText':''}">${esc(text)}</b><p>${esc(detail)}</p></div><div class="actions">${actions}</div></div>`
const member=key=>'<span class="row nowrap">'+logoFor(s.team[key],true)+esc(who(key))+'</span>'
const linkTask=(key,text='任务详情')=>link('task',text,key)
const actionsOf=x=>x.kind==='task'?linkTask(x.id)+(x.flow?nav('monitor','查看分工'):['失败','已停止','已中断','待返工','待续办'].includes(x.status)&&canReassign(s.p.tasks.find(t=>t.id===x.id))?link('reassignV4','转交',x.id):''):
 x.kind==='dispute'?btn('resolveV4','核对意见','','small',x.id):x.kind==='flow'?nav('monitor','核对分工'):link('recoverMerge','恢复')
export function canReassign(t){
 return t&&!t.chain&&!t.flowId&&!t.probe&&!t.imported&&!t.superseded&&!t.applied&&['code','task'].includes(t.kind)&&['失败','已停止','待派发','待返工','已中断','待续办'].includes(t.status)
}
export function homeSignals(){
 const {board:b,stable}=s.p
 const n=b.inbox.length,latest=b.recent
 return `<div class="quickFacts"><button data-act="nav" data-id="decisions" class="${n?'hasAction':''}">${icon(n?'clock':'check',16)}<strong>${n?'等你处理 '+n+' 项':'当前无需决策'}</strong><span class="clamp">${esc(n?b.inbox[0].label:'决策中心')}</span></button><button data-act="nav" data-id="health">${icon('pulse',16)}<strong>最近检查</strong><span class="clamp">${latest?latest.pass+' 通过 · '+latest.fail+' 失败 · '+latest.pending+' 待查':'尚未检查'}</span></button><button data-act="nav" data-id="access">${icon('shield',16)}<span>${b.access.localOnly?'本地模式':'权限与隐私'}</span></button></div>`
}
function decisions(){
 const {inbox,disputes,options,advice}=s.p.board
 const blocked=inbox.filter(x=>x.kind==='task'&&x.status!=='待验收')
 const issues=inbox.filter(x=>x.kind!=='dispute').map(x=>item(x.title,(x.who?who(x.who)+' · ':'')+x.label+'　'+x.action,pill(x.status)+actionsOf(x),['失败','已中断'].includes(x.status))).join('')
 const propose=options.map(x=>item('同一轮出现不同审查结论',x.views.map(r=>who(r.who)+' · '+(r.decision?'通过':'有异议')).join('　'),link('conflictV4','整理两种意见',x.round))).join('')
 const waiting=disputes.filter(x=>!x.resolved).map(d=>item(d.title,d.evidence||'核对两种意见及关联任务',btn('resolveV4','由我裁决','','small primary',d.id))).join('')
 const history=disputes.filter(x=>x.resolved).map(d=>item(d.title,d.choice+' · '+d.decision,link('resolveV4','查看记录',d.id))).join('')
 return head('决策中心','先看证据，再决定转交、返工或验收。',btn('conflictV4','记录分歧','plus','primary'))+
  '<div class="stack"><div class="metrics">'+stat('待你验收',inbox.filter(x=>x.status==='待验收').length)+stat('需要处理',blocked.length)+stat('未决分歧',disputes.filter(x=>!x.resolved).length)+stat('已裁决',disputes.filter(x=>x.resolved).length)+'</div>'+
  panel('待办事项',issues||'<p>没有待处理的交付或异常。</p>',nav('monitor','协作大厅'))+
  panel('意见分歧',propose+waiting+'<p class="tip">'+esc(advice)+'</p>',nav('reports','查看测试'))+
  (history?panel('裁决记录',history):'')+'</div>'
}
function access(){
 const a=s.p.board.access
 const label=items=>items.length?items.join('、'):'未额外限制'
 return head('权限与隐私','按项目保存。文件规则作用于天工管理的源码交接和写入。',btn('editAccess','调整权限','gear','primary'))+
 '<div class="stack"><div class="grid2">'+panel('文件范围',item('允许读取',label(a.read))+item('允许写入',label(a.write))+item('禁止访问',label(a.deny))+'<p>禁用路径优先。已存档的历史记录、Git 自身、外部软件和手动复制的内容由你另行管理。</p>')+
 panel('派工与隐私',item('程序派工',a.localOnly?'已关闭，只在本机查看和核对':'确认后交给所选软件，可能经过它的云服务')+item('敏感信息检查',a.blockPersonal?'疑似凭据和个人信息都拦截':'疑似凭据会拦截，个人资料给出提示')+item('MCP 只读统计',a.mcp?'本项目已允许读取数量和状态':'未开放',link('mcpV4','查看范围')))+
 '</div>'+panel('交接记录','<p>查看派给谁、哪种模型、哪些文件及其指纹。旧记录缺失的字段会保持空白。请在交接前自行核对内容，自动识别可能漏检。</p>',nav('usage','查看调用明细'))+
 panel('通道与设置',item('扩展通道','仅加载本机配置，默认不参与项目。使用你自己的账号与额度。',link('extensionsV4','查看接入说明'))+
 item('复用项目偏好','仅含分组、模式、调用上限和费用偏好。不会复制账号、文件或权限。',link('exportPrefs','复制设置')+link('importPrefs','导入设置'))+
 (s.extensions||[]).map(x=>'<p class="dangerText">'+esc(x)+'</p>').join(''))+'</div>'
}
function auditRows(data){
 return rows(['时间','成员与模型','任务','结果','输入字数','用量','核对'],data.map((r,i)=>[fmt(r.time),member(r.who)+'<small>'+esc(r.model)+'</small>',esc(r.title)+(r.retry?' · 再次调用':'')+(r.duplicate?' · 疑似重复':''),pill(r.result)+(r.fault?'<small>'+esc(r.fault)+'</small>':''),num(r.chars),num(r.tokens),link('auditV4','详情',r.id)]))
}
export function usage(result){
 const {skills,projects,daily,runs,current:c,total}=result
 const metrics='<div class="metrics">'+stat('今日调用',c.calls+' / '+s.p.dailyCap,'含失败和连接复测')+stat('其中 Codex',c.codex,'不包含桌面对话')+stat('已回报 Token',num(c.tokens),c.metered+' 次提供用量')+stat('疑似重复',c.repeated,c.retry+' 次再调用 · '+c.failed+' 次失败')+'</div>'
 const distribution=rows(['项目','今日调用','本地上限','Codex','已回报 Token','有用量记录'],projects.map(x=>[esc(x.name),x.calls,x.cap,x.codex,num(x.tokens),x.metered+' / '+x.calls]))
 const table=rows(['成员','模型与工种','交付 / 调用','验收','首次通过','退回','超时 / 失败','平均耗时','问题 / 用例','参考分'],
 skills.map(g=>[member(g.who),esc(g.model)+'<small>'+esc(g.category)+'</small>',g.completed+' / '+g.calls,g.accepted,pct(g.firstPass,g.accepted),g.returned,g.timeout+' / '+g.failed,g.avgMs==null?'—':duration(g.avgMs),(g.issues??'—')+' / '+(g.tests??'—'),g.sampleSmall?'样本不足':g.score]),'有已结束的自动任务后，在这里按模型和工种分别统计。')
 return '<div class="stack">'+metrics+'<p class="tip">只统计天工发起的调用。Token 是软件回报的处理量，无法据此读取平台余额或计算节省比例。疑似重复也可能是有意复核。</p>'+
 panel('今天各项目用量',distribution,link('limits','成员偏好'))+
 panel('成员表现',table+'<p>只统计有结束记录的开发和协作调用。首次通过按验收数计算。相同模型与工种满 5 次验收后，平滑交付率和首次通过率各占一半。未提供问题和测试数量的记录显示为 —。</p>')+
 panel('调用明细 · 最近 150 次',auditRows(runs),nav('access','权限与隐私'))+
 panel('每日记录 · 最多 30 个有调用的日期',rows(['日期','调用','其中 Codex','失败','重试或返工','用量覆盖','已回报 Token'],daily.map(d=>[esc(d.day),d.calls,d.codex,d.failed,d.retry,d.metered+' / '+d.calls,num(d.tokens)]))+
 '<p>本项目累计发起 '+total.calls+' 次，含 '+total.probes+' 次连接复测。留有 '+result.reports+' 份非手填检查记录。</p>')+'</div>'
}
export function qualityView(t){
 const groups=t.failures.slice(0,35).map(r=>item(r.name+' · '+r.count+' 次',r.reason+(r.suspect?'　疑似误报 · '+r.suspect.reason:''),link('report','查看记录',r.report)+link('flagV4',r.suspect?'撤销标注':'标记疑似误报',r.report+':'+r.index),true)).join('')
 const history=rows(['时间','检查','通过','失败','待查','版本'],t.trend.slice(0,30).map(r=>[fmt(r.time),link('report',r.name,r.id),r.pass,r.fail,r.pending,esc(r.base||'—')]))
 return panel('测试分类',rows(['类别','累计通过','累计失败','待查'],t.categories.map(x=>[esc(x.kind),x.pass,x.fail,x.pending])),btn('exportV4','导出记录','note','small','tests'))+
 panel('历史失败归类',groups||'<p>没有历史失败项。</p>','<small>标注不改变测试结论，修复后需重测</small>')+panel('近期检查',history,nav('reports','全部报告'))
}
export function gitView(g){
 return '<div class="stack">'+panel('本地版本与同步',item((g.branch||'本地')+' · '+(g.head?.slice(0,8)||'尚未提交'),g.remote.label,g.desktop&&g.ready?link('desktop','打开 GitHub Desktop'):'')+
 (g.since?item('相比稳定版本',g.since.count+' 个已提交文件变化　'+g.since.files.slice(0,8).join('、')):'')+
 (g.summary?item('建议提交说明',g.summary,link('copySummaryV4','复制建议')):'')+
 '<p>仅比较本机已有记录。天工不会自动拉取、推送或公开项目。</p>')+
 panel('当前改动来源',rows(['文件','状态','关联交付','依据'],g.changes.map(x=>[esc(x.file),esc(x.code),x.task?linkTask(x.task,who(x.who)):'—',x.verified?'内容指纹一致':x.task?'同名文件 · 内容已变':'来源未确认']))+
 (g.issues.length?'<details><summary>需要留意 · '+g.issues.length+' 项</summary><p>'+g.issues.map(esc).join('<br>')+'</p></details>':''))+'</div>'
}
function health(h){
 const {measures:m}=h.advice
 const statuses=h.checks.map(r=>item(r.name,r.text,pill(r.ok===null?'待核对':r.ok?'通过':'需要处理'),r.ok===false)).join('')
 const code=rows(['文件','行数','条件和循环标记'],m.complex.map(x=>[esc(x.name),x.lines,x.branches]),'未发现超过当前观察阈值的源码文件。')
 const todos=m.markers.map(x=>esc(x.name)+' · '+x.count).join('<br>')
 const copies=m.copies.map(x=>x.map(esc).join('、')).join('<br>')
 return '<div class="stack">'+panel('当前项目',statuses,nav('decisions','处理待办')+nav('backups','查看备份'))+
 panel('源码体检',code+'<p>扫描约 '+m.lines+' 行可读 JS、TS 与 Python。按 350 行或 65 个分支标记提示，仅供定位，不能替代代码审查。'+(h.advice.partial?'部分文件未读取。':'')+'</p>'+
 (copies?'<details><summary>内容相同的源码</summary><p>'+copies+'</p></details>':'')+
 (todos?'<details><summary>代码里的待办标记</summary><p>'+todos+'</p></details>':''),btn('impactV4','分析文件影响','branch','small'))+
 gitView(h.advice)+qualityView(h.tests)+'</div>'
}
let filter={},replayProject=''
export function replayQuery(){return {...filter}}
export function updateReplay(values){filter={...filter,...values}}
function replay(data){
 const toolbar='<div class="filterRow">'+field('成员','<select name="replayWho">'+opts({'':'全部成员',...Object.fromEntries(Object.entries(s.team).map(([k,m])=>[k,m.name]))},filter.who)+'</select>')+
 field('轮次','<select name="replayRound">'+opts({'':'全部轮次',...Object.fromEntries(data.rounds)},filter.round)+'</select>')+field('文件或关键词',input('replayQuery',filter.query,'输入关键词',80))+
 btn('replayFilter','筛选','search','primary')+btn('replayReset','清除')+'</div>'
 const events=data.records.map(x=>`<article class="playEvent ${x.danger?'problem':''}"><time>${fmt(x.time,true)}</time><span class="point"></span><div class="grow"><small>${esc([x.who?who(x.who):'项目',x.model,x.base].filter(Boolean).join(' · '))}</small><h3>${esc(x.title)}</h3><p>${esc(x.files.join('、'))}</p></div><div class="actions">${x.task?linkTask(x.task,'查看依据')+link('round','本轮分工',x.task):''}</div></article>`).join('')
 return '<div class="stack">'+panel('查看记录',toolbar,nav('comparison','对比截图与文件'))+
 panel('共 '+data.total+' 条记录',events||'<p>还没有匹配的记录。</p>',(data.offset?link('replayPage','上一页',String(data.offset-150)):'')+
 (data.total>data.offset+150?link('replayPage','下一页',String(data.offset+150)):''))+'</div>'
}
const asyncPages={
 usage:['用量与表现','按北京时间统计。每个模型分别记录，缺失项保持空白。','usage',usage],
 replay:['开发回放','按轮次查看任务、文件和验收记录。','replay',replay],
 health:['项目体检','用版本、回归和待办记录判断当前状态。','health',health],
 testCenter:['测试中心','累计记录和历史问题，重测前保留原始结果。','testHistory',qualityView],
 gitCenter:['版本核对','按文件追踪来源，核对稳定版本以来的变化。','gitAdvice',gitView]
}
function dynamic(){
 const [label,desc]=asyncPages[s.page]
 const extra=s.page==='replay'?btn('exportV4','导出回放','note','','replay'):s.page==='usage'?btn('limits','成员偏好','gauge'):s.page==='testCenter'?btn('nav','测试报告','test','','reports'):s.page==='gitCenter'?btn('nav','代码版本','branch','','git'):''
 return head(label,desc,extra+btn('reloadV4','刷新','refresh'))+'<div id="v4Data" aria-live="polite"><p>正在读取本机记录…</p></div>'
}
export const centers={decisions,access,...Object.fromEntries(Object.keys(asyncPages).map(k=>[k,dynamic]))}
let serial=0
export async function loadCenter(){
 const element=$('#v4Data'),page=s.page,token=++serial
 if(!element||!asyncPages[page])return
 if(replayProject!==s.p.id){filter={};replayProject=s.p.id}
 const [,,method,render]=asyncPages[page]
 try{
  const data=await api(method,page==='replay'?filter:{})
  if(element.isConnected&&s.page===page&&serial===token)element.innerHTML=render(data)
 }catch(err){if(element.isConnected&&serial===token)element.innerHTML=empty('没有读取到项目数据',err.message,btn('reloadV4','再试一次'))}
}
