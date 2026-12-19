import {canReassign} from './centers.js'
import {icon} from './icons.js'
import {attachmentChoices,buildSettings,readBuild,budgetUpdate,retryChoice,buildNote,confirmBuild,recommend} from './compose.js'
import {$,$$,esc,fmt,elapsed,btn,link,field,area,input,opts,check,checked,val,picked,logoFor,pill,empty,state as s,busy,canSend,who,taskRow,show,close,confirmBox,api,toast,copyText,diffHTML} from './base.js'
export const flow={draft:null,task:null,files:[],allFiles:[],outbox:[],preview:null}
function deliveryNote(t){
 if(!t.delivery)return ''
 const current=t.draft?.applied?'已写入项目':t.draft?.reverted?'已撤回':t.status==='已验收'?'已验收，等待写入':'尚未写入'
 const text=esc(t.delivery.trim()).replace(/^#{1,6}\s*交付说明\s*/,'').replace(/^\s*#{1,6}\s*([^\n]+)/gm,'<strong>$1</strong>').replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>').replace(/\x60([^\x60\n]+)\x60/g,'<code>$1</code>')
 return '<details '+(t.status==='待验收'?'open':'')+'><summary>交付说明 · 汇总时的记录</summary><div class="tip"><p>'+text+'</p></div></details><small>当前状态　'+current+'</small>'
}
const cancel=()=>btn('close','取消')
const back=t=>btn('task','返回任务','back','',t)
const nameWithModel=k=>who(k)+(s.team[k]?.modelLabel?'（'+s.team[k].modelLabel+'）':'')
const names=keys=>keys.map(nameWithModel).join('、')
function modelInfo(m){
 if(!m.modelPolicy||!m.auto)return ''
 const checked=m.modelPolicy==='flash'&&m.modelVerifiedAt
 return '<div class="tip"><b>本项目派工　'+esc(m.modelLabel)+'</b><p>'+esc(m.modelId||'由软件选择')+(checked?'　·　'+fmt(checked,true)+' 收到验证回复':'')+'</p><small>只在天工发出新任务时生效，保留桌面软件原有设置。</small></div>'
}
function taskModel(t){
 if(!t.model)return ''
 const a=t.modelInfo
 const label=a?'程序回报　'+(a.selected||a.reported||'未注明'):'指定模型　'+t.model
 const extra=a?.reported&&a.selected!==a.reported?'　·　用量标识 '+a.reported:''
 return '<small>'+esc(label+extra)+'</small>'
}
export function memberPanel(k){
 const m=s.team[k],tasks=s.p.tasks.filter(t=>t.who===k)
 if(!m)return
 show(m.name,`<div class="row">${logoFor(m)}<div class="grow"><h3>${esc(m.role)}</h3><p>${esc(m.info)}</p></div></div>${modelInfo(m)}
 <div class="tip">${m.enabled?m.auto?m.verified?(m.probeOnly?'本机文字验证通过　':'最近一次程序回复　')+fmt(m.verifiedAt,true):'已找到调用程序，尚未收到该项目的回复。':'使用复制交接。把任务粘贴到对应软件后，再带回答复。':'此项目已停用该成员。'}</div>
 <div class="between wrap"><h3>近期任务</h3><small>本项目已发起 ${tasks.reduce((n,t)=>n+t.attempts,0)} 次调用</small></div>
 <div class="list">${tasks.slice(0,8).map(taskRow).join('')||'<p>还没有派给这位成员的任务。</p>'}</div>`,
 (m.hasEditor?btn('editorCheck','打开 CodeBuddy CN','folder','',k):'')+btn('editMember',m.modelLabel?'分工与模型':'修改分工','gear','',k)+(m.enabled?btn('assign','单独指派','plus','primary',k):''))
}
function editMember(k){
 const m=s.team[k]
 show('修改分工 · '+m.name,field('项目职责',input('role',m.role,'',36))+
 (m.modelPolicy?field('本项目默认模型','<select name="modelPolicy">'+opts({flash:'DeepSeek Flash',native:'软件默认'},m.modelPolicy)+'</select>')+'<small>只用于本项目的新派工。指定 Flash 时若程序没有确认所选模型，天工将停止。不会自动切换到其他账号。</small>':'')+
 (m.extension?check('extensionConfirmed','我已核对本机扩展的程序、数据接收方和额度来源',false):'')+check('primary','显示为主力成员',m.primary)+check('enabled','在此项目启用',m.enabled)+
 (m.method!=='manual'?check('manual','仅复制交接，不允许程序派工',!m.auto):'<p>这位成员使用复制交接。</p>'),
 btn('member','返回','','',k)+btn('saveMember','保存','','primary',k))
}
export function createDialog(preset={}){
 const members=Object.values(s.team).filter(m=>m.enabled)
 if(!members.length){show('记录本地任务','<p>没有启用的成员。可以自己填写任务和交付记录，或前往成员页核对本机通道。</p>'+field('任务标题',input('localTitle'))+field('目标与验收要求',area('localGoal')),btn('nav','管理成员','users','','members')+btn('localTask','保存本地任务','check','primary'));return}
 const selected=s.p.mode==='全员协作'?members:members.filter(m=>m.key===s.p.preferred)
 flow.draft={title:'',goal:'',kind:'task',members:(selected.length?selected:members.slice(0,1)).map(m=>m.key),files:[],includeNotes:false,instructions:{},...preset}
 renderDraft()
}
function renderDraft(){
 const d=flow.draft,team=Object.values(s.team).filter(m=>m.enabled)
 const kinds={task:'分别指派',code:'代码草稿'}
 if(s.team.codex?.enabled&&s.team.codex.auto)kinds.build='自动开发 · 写代码、检查和审查'
 if(s.team.codex?.enabled)kinds.plan='让 Codex 先拆分'
 if(s.team.codex?.enabled&&s.team.codex?.auto)kinds.chain='一键协作 · 自动分工与汇总'
 const options=team.map(m=>`<label class="choice"><input type="checkbox" name="members" value="${m.key}" ${d.members.includes(m.key)?'checked':''}>${logoFor(m,true)}<span class="grow">${esc(m.name)}<br><small>${esc(m.role)}</small></span></label>`).join('')
 const instructions=team.map(m=>`<div data-instruction="${m.key}">${field(m.name,area('inst-'+m.key,d.instructions[m.key]||'',2,'留空时按项目职责分工',30000))}</div>`).join('')
 show('新建任务',`<div class="grid2">${field('任务标题',input('title',d.title,'例如，改进设置页面'))}${field('派工方式',`<select name="kind">${opts(kinds,d.kind)}</select>`)}</div>
 ${field('目标和验收要求',area('goal',d.goal,4,'要解决什么问题？怎样算完成？不要填写密码或密钥。'))}
 <div class="tip" id="chainTip" hidden>Codex 先规划，选中成员各执行一次，最后由 Codex 汇总。只列出可自动接收的协作成员。创建任务后会先显示名单、资料和最多调用次数。</div>
 <div class="tip" id="planTip" hidden>先为 Codex 准备一条规划任务。收到方案后，你可以调整每位成员的指令，再决定发给谁。</div>
 ${buildSettings(d)}
 <div id="assignees" class="stack tight"><div class="between"><h3>选择成员</h3><div class="row"><small>${esc(s.p.mode)}模式</small>${link("recommend","智能推荐一人")}</div></div><small id="advice"></small><div class="choices">${options}</div>
 <details id="individual" ${Object.keys(d.instructions).length?'open':''}><summary>分别补充指令</summary><div class="stack">${instructions}</div></details></div>
 <div id="codeTip" class="tip" hidden>选择一位开发者和允许修改的文件。检查与验收后才可写入项目。多人分工请到协作大厅。当前支持 UTF-8 文本。</div>
 <div class="between wrap"><div class="grow"><h3>附带资料</h3><p class="fileSelection">${d.files.length?esc(d.files.join('、')):'默认只交接这次填写的内容。'}</p></div>${btn('chooseFiles',d.files.length?'调整文件':'选择文件','file','small')}</div>
 ${attachmentChoices(d)}${s.p.notes?check('includeNotes','附上项目约定',d.includeNotes):''}<p>创建后先核对完整指令，再决定是否发送。需要时可选择同轮批量派发。</p>`,cancel()+btn('make','创建并核对','arrow','primary'),true)
 kindChange()
}
export function kindChange(changed=false){
 const kind=val('kind')
 const choices=$$('[name="members"]')
 const selected=picked('members')
 const preferred=selected.length===1?selected[0]:choices.find(el=>el.value===s.p.preferred)?.value||choices[0]?.value
 for(const el of choices){
  const m=s.team[el.value]
  el.type=kind==='code'?'radio':'checkbox'
  if(kind==='code')el.checked=el.value===preferred
  else if(changed&&kind==='chain'){
   el.checked=m.auto&&el.value!=='codex'&&(s.p.mode==='全员协作'||(s.p.mode==='标准'?m.primary:el.value===preferred))
  }else if(changed&&kind==='task'&&s.p.mode==='标准'&&selected.length!==1)el.checked=el.value===preferred
 }
 if(changed&&kind==='chain'&&!picked('members').length){
  const first=choices.find(el=>el.value!=='codex'&&s.team[el.value].auto)
  if(first)first.checked=true
 }
 $('#planTip').hidden=kind!=='plan'
 $('#chainTip').hidden=kind!=='chain'
 $('#individual').hidden=kind==='chain'
 $$('[name="members"]').forEach(el=>{el.closest('label').hidden=kind==='chain'&&(el.value==='codex'||!s.team[el.value]?.auto)})
 $('#codeTip').hidden=kind!=='code'
 $('#assignees').hidden=kind==='plan'||kind==='build'
 $('#buildSettings').hidden=kind!=='build';budgetUpdate()
 $('[data-act="recommend"]').hidden=kind==='chain'
 const chosen=picked('members')
 $$('[data-instruction]').forEach(el=>el.hidden=!chosen.includes(el.dataset.instruction))
}
function capture(submit=false){
 const d=flow.draft
 d.kind=val('kind');readBuild(d,submit);d.goal=val('goal');d.title=val('title')||d.goal.split('\n')[0].slice(0,34)
 d.members=picked('members').filter(k=>d.kind!=='chain'||(k!=='codex'&&s.team[k].auto));d.includeNotes=checked('includeNotes')
 for(const k of Object.keys(s.team)){const ins=val('inst-'+k);if(ins)d.instructions[k]=ins;else delete d.instructions[k]}
}
async function chooseFiles(){
 capture()
 flow.files=flow.draft.files.slice()
 flow.allFiles=await api('files')
 show('选择项目文件',`<div class="tip">只发送勾选的文件。一次最多 8 个，共 4 万字。请先排除个人信息、密钥和未获授权的资料。</div>
 <div class="row">${input('findFile','','搜索文件名或填写新文件相对路径',235)}${btn('appendFile','新增路径','plus')}</div>
 <div id="selection" class="row wrap"></div><div id="fileList" class="stack tight"></div>`,btn('filesCancel','取消')+btn('filesDone','确认文件','check','primary'),true)
 listFiles()
}
export function listFiles(){
 const term=val('findFile').toLowerCase()
 const list=flow.allFiles.filter(f=>f.toLowerCase().includes(term))
 $('#selection').innerHTML=flow.files.map(f=>btn('detachFile',f,'close','small',f)).join('')||'<p>还未勾选文件</p>'
 $('#fileList').innerHTML=list.slice(0,120).map(f=>`<label class="checkbox"><input name="file" type="checkbox" value="${esc(f)}" ${flow.files.includes(f)?'checked':''}>${esc(f)}</label>`).join('')+(list.length>120?'<p>已展示前 120 项，请输入关键词缩小范围。</p>':'')||'<p>未匹配文件。新文件请填写含扩展名的相对路径，再点「新增路径」。</p>'
}
export function fileToggle(el){
 flow.files=flow.files.filter(f=>f!==el.value)
 if(el.checked)flow.files.push(el.value)
 listFiles()
}
export async function taskPanel(key,keep=false){
 const t=await api('task',{t:key})
 if(keep&&s.selected!==key)return
 flow.task=t
 const m=s.team[t.who]
 const waiting=['等待额度','待续办'].includes(t.status)
 const live=busy(t),can=!s.p.board.access.localOnly&&!t.flowId&&!t.imported&&canSend(t)&&m?.enabled&&m.auto&&t.failures<2&&(!t.chain||t.status==='待派发')
 const chain=t.chain==='plan'&&!t.imported,wave=t.chain||t.flowId
 const chainNote=chain?'<div class="tip"><strong>一键协作 · 最多 '+(t.targets.length+2)+' 次调用</strong><p>Codex 分工 → '+esc(names(t.targets))+' → Codex 汇总</p></div>':''
 const ready=t.siblings.filter(x=>canSend(x)&&s.team[x.who]?.auto&&s.team[x.who].enabled)
 const sendButtons=can?btn('confirmSend',t.guide?'核对自动开发':chain?'核对一键协作':'发送给 '+m.name,'send','primary',key):''
 const group=t.siblings.length>1?`<details ${t.siblings.length<=3?'open':''}><summary>同轮分工 · ${t.siblings.length} 项</summary><div class="list">${t.siblings.map(x=>x.id===t.id?'':taskRow(x)).join('')}</div>
 <div class="actions">${!wave&&ready.length>1?btn('confirmGroup','核对并发送 '+ready.length+' 项','send','small',key):''}${!wave&&t.siblings.some(x=>x.status==='待验收'||x.status==='已验收')&&!t.siblings.some(busy)&&s.team.codex?.enabled?btn('summary','准备 Codex 汇总','note','small',t.group):''}</div></details>`:''
 const logs=t.history.map(e=>`<details><summary><small>${fmt(e.time,true)}</small>　${esc(e.text)}</summary>${e.detail?'<pre>'+esc(e.detail)+'</pre>':'<p>状态变更</p>'}</details>`).join('')
 const reply=t.reply?`${t.step==='cases'||t.draft?'<details><summary>原始回复 · '+esc(t.channel||'回复')+'</summary>':''}<div class="between"><h3>${['待返工','执行中','失败','已停止','已中断'].includes(t.status)?'上次回复':esc(t.channel||'回复')}</h3>${link('copyReply','复制回复',key)}</div><pre>${esc(t.reply)}</pre>${t.step==='cases'||t.draft?'</details>':''}
 ${t.code&&!t.draft&&t.status==='待验收'?'<p class="warn">未识别到符合格式的修改，原文件未变。可以退回要求按指令中的 JSON 格式重新交付。</p>':''}
 ${t.draft?btn('draft',t.draft.applied?'查看已应用的草稿':t.draft.reverted?'查看已撤回的修改':'对比代码草稿','branch','',key):''}
 ${t.kind==='plan'&&!wave?btn('usePlan','按这份方案准备分工','users','',key):''}`:''
 const canReply=!t.superseded&&!t.probe&&!t.imported&&!live&&!wave&&!['已验收','已跳过'].includes(t.status)
 const offset=keep?$('.modalBody')?.scrollTop:0
 show(t.title,`<div class="row wrap">${logoFor(m,true)}<b>${esc(who(t.who))}</b>${pill(t.status)}<small>${fmt(t.created,true)} ${t.base?' · '+t.base.slice(0,8):''}</small>${link('round','本轮分工',t.id)}</div>${taskModel(t)}
 ${live?`<div class="tip">${esc(t.progress||'正在排队')}${t.status==='执行中'?`　<span data-started="${t.started}">${elapsed(t)}</span>`:''}</div>`:''}
 ${['失败','已中断','待返工','已验收','已停止','协作中止','需人工核对'].includes(t.status)?`<div class="tip">${esc(t.history.find(h=>h.text.endsWith(' · '+t.status))?.detail||'')}${t.failures>=2?'　连续失败两次，请先排查问题。':''}</div>`:''}
 ${waiting?'<div class="tip">'+esc(t.history[0]?.detail||'已保存进度')+(t.resumeAt?'　预计 '+fmt(t.resumeAt,true):'')+'</div>':''}
 ${t.flowId?'<div class="tip">并行任务 · '+esc(t.lane)+(t.superseded?' · 已由新任务替换':'')+'　'+link('nav','协作大厅','hall')+'</div>':''}
 ${t.imported?'<div class="tip">迁入的历史记录 · 原状态 '+esc(t.originalStatus)+'。需要继续时请另建任务。</div>':''}
 ${t.duplicates?.length?'<div class="tip">已有相同目标和文件的任务，先核对是否需要重复调用。'+t.duplicates.map(j=>link('task',who(j.who)+' · '+j.status,j.id)).join('')+'</div>':''}
 ${t.reply&&!t.probe?'<details open><summary>交付回执</summary><p class="receipt">'+esc(t.receipt)+'</p>'+link('receipt','复制简短回执',t.id)+'</details>':''}
 ${deliveryNote(t)}
 ${t.report?link('report','查看这版草稿的实测结果',t.report):''}
 ${buildNote(t)}${chainNote}${group}
 <details ${!t.reply&&!live?'open':''}><summary>完整派工指令</summary><pre>${esc(t.full)}</pre></details>
 ${reply}
 <details><summary>工作记录 · ${t.history.length} 条</summary><div class="stack tight">${logs}</div></details>
 <div class="row wrap">${link('auditV4','交接核对',key)}${t.sources.length?link('impactV4','文件影响',key):''}${canReassign(t)?link('reassignV4','转交',key):''}${link('copyPrompt','复制指令',key)}${canReply?link('reply','粘贴答复',key):''}${canReply&&canSend(t)?link('skip','跳过本项',key):''}${t.reply&&!live?link('follow','继续追问',key)+link('memorize','记入项目',key):''}</div>`,
 waiting?btn('stop','取消续办','stop','danger',key)+(t.attempts<2?btn('reschedule','指定时间','clock','',key)+btn('resumeNow','确认续办','play','primary',key):''):live?btn('stop',t.chain?'停止本轮':'停止任务','stop','danger',key):t.status==='待验收'?(!wave?btn('reject','退回修改','','',key):'')+btn('approve','验收','check','primary',key):sendButtons+(canReply&&!can?btn('reply','录入回复','note','primary',key):'')+(t.status==='已验收'&&t.draft&&!t.draft.applied&&!t.draft.reverted?btn('draft','查看并应用','branch','primary',key):''),true,key)
 if(offset)$('.modalBody').scrollTop=offset
}
async function sendView(keys,repeat=false){
 const tasks=await Promise.all(keys.map(t=>api('task',{t})))
 flow.outbox=keys
 const parent=tasks[0]
 const risks=[...new Set(tasks.flatMap(t=>t.materials?.risks||[]))]
 const prior=tasks.flatMap(t=>t.duplicates||[])
 if(!repeat&&prior.length)return confirmBox('已有相同任务','<p>目标与附带文件内容相同。可以先查看以下记录，继续派发会再次使用额度。</p>'+prior.map(x=>link('task',x.title+' · '+who(x.who)+' · '+x.status,x.id)).join(''),'仍要核对派工','repeatSend',parent.id,'task',parent.id)

 flow.confirmedChain=parent.chain==='plan'
 flow.confirmedBuild=!!parent.guide
 if(flow.confirmedBuild)return confirmBuild(parent)
 if(flow.confirmedChain){
  const count=parent.targets.length+2
  return confirmBox('确认一键协作','<div class="tip"><strong>最多 '+count+' 次程序调用</strong><p>Codex 负责规划与汇总，各调用一次。中间各调用一次 '+esc(names(parent.targets))+'。本项目今天已用 '+s.p.used+' / '+s.p.dailyCap+' 次。</p></div><p>下列目标、项目约定和选中资料会交给以上成员。Codex 分工后立即派发，成员的精简回执会返回 Codex 汇总。失败停止，结果保留待验收。不会自动改文件。</p>'+retryChoice()+'<pre>'+esc(parent.full)+'</pre>','确认并启动协作','doSend',parent.id,'task',parent.id,true)
 }
 confirmBox('确认派工',`<div class="tip">将以下指令和所选资料交给 ${esc(names(tasks.map(t=>t.who)))}。会使用对应软件的登录和额度。今日已发起 ${s.p.used} / ${s.p.dailyCap} 次。</div>
 ${risks.length?'<p class="warn">请核对资料　'+esc(risks.join('、'))+'</p>':''}
 ${tasks.length===1?retryChoice():''}
 ${tasks.map(t=>`<details open><summary>${esc(nameWithModel(t.who))} · ${t.full.length} 字</summary><pre>${esc(t.full)}</pre></details>`).join('')}`,'确认发送 '+keys.length+' 项','doSend',keys[0],'task',flow.task.id,true)
}
export function reportPanel(r){
 show(r.name,`<p>${fmt(r.time,true)}　${r.hash?'基于 '+r.hash.slice(0,8):''}</p>
 <div class="tip">${r.pass} 项通过，${r.fail} 项失败，${r.pending} 项待核对。检查结果仅对应运行当时的文件。</div>
 ${r.items.map(i=>`<div><div class="row">${pill(i.ok===true?'通过':i.ok===false?'失败':'待核对')}<b>${esc(i.name)}</b></div><p>${esc(i.info)}</p></div>`).join('')}`,(r.task?back(r.task):'')+btn('close','关闭'),true)
}
async function draftPanel(key){
 const t=await api('task',{t:key}),d=await api('draft',{t:key});flow.preview=d
 const ok=t.status==='已验收'&&t.draft.checked===d.key&&!d.applied&&!d.reverted&&!d.files.some(f=>f.conflict)
 const info=d.reverted?'写入已经撤回。此处仅保留原始差异。':d.applied?'已应用到工作目录，原文件备份保留在成果中心。':d.files.some(f=>f.conflict)?'原文件已变化。为避免覆盖，请按最新文件重新派工。':'先检查修改，再返回任务填写验收意见。两项完成后才可写入原目录。'
 show('代码草稿 · '+t.title,`<div class="tip">${info}</div>
 ${d.files.map(f=>`<h3>${esc(f.name)}　${f.created?pill('新增'):''}${f.conflict?pill('文件有变化'):''}</h3>${diffHTML(f.diff)}`).join('')}`,
 back(key)+btn('openDraft','草稿目录','folder','',key)+((t.imported||t.flowId)?'':(d.applied&&!d.files.some(f=>f.conflict)?btn('confirmUndo','撤回这次写入','','danger',key):'')+(!d.applied&&!d.reverted?btn('check','运行草稿检查','test','',key):'')+(ok?btn('confirmApply','应用到项目','check','primary',key):'')),true)
}
export async function flowAction(a,k,refresh){
 const t=flow.task
 switch(a){
 case 'new':createDialog();break
 case 'buildNew':createDialog({kind:'build'});break
 case 'recommend':await recommend();kindChange();break
 case 'localTask':{
  const g=await api('localTask',{title:val('localTitle'),goal:val('localGoal')});await refresh();await taskPanel(s.p.tasks.find(t=>t.group===g).id);break
 }
 case 'assign':createDialog({members:[k]});break
 case 'member':memberPanel(k);break
 case 'editorCheck':confirmBox('在 CodeBuddy CN 打开项目','<p>打开当前目录，保留项目现有内容。本次操作不在天工里派发任务。</p><pre>'+esc(s.p.folder)+'</pre>','打开编辑器','editorOpen',k,'member',k);break
 case 'editorOpen':await api('codeEditor',{confirmed:true});close();toast('已请求 CodeBuddy CN 打开当前目录');break
 case 'editMember':editMember(k);break
 case 'saveMember':
  await api('member',{who:k,confirmed:checked('extensionConfirmed'),role:val('role'),primary:checked('primary'),enabled:checked('enabled'),manual:checked('manual'),modelPolicy:val('modelPolicy')||undefined})
  close();await refresh();toast('已更新分工');break
 case 'chooseFiles':await chooseFiles();break
 case 'appendFile':{
  const name=val('findFile').replaceAll('\\','/')
  if(flow.files.includes(name))throw Error('已选择该文件')
  await api('sources',{files:[...flow.files,name]})
  flow.files.push(name);$('[name="findFile"]').value='';listFiles();break
 }
 case 'detachFile':flow.files=flow.files.filter(n=>n!==k);listFiles();break
 case 'filesCancel':renderDraft();break
 case 'filesDone':await api('sources',{files:flow.files});flow.draft.files=flow.files;renderDraft();break
 case 'make':{
  capture(true)
  const d=flow.draft
  const group=await api('create',{...d,members:d.kind==='plan'?['codex']:d.members,instructions:d.kind==='plan'?{}:d.instructions})
  await refresh();await taskPanel(s.p.tasks.find(t=>t.group===group).id);break
 }
 case 'task':await taskPanel(k);break
 case 'copyPrompt':await copyText(t.full);break
 case 'copyReply':await copyText(t.reply);break
 case 'follow':createDialog({members:[t.who],title:('追问 · '+t.title).slice(0,90),goal:'原任务：'+t.goal.slice(0,3500)+'\n上次回复：'+t.reply.slice(0,20000)+'\n\n补充问题：',files:t.sources.map(f=>f.name),kind:t.code?'code':'task'});break
 case 'repeatSend':await sendView(flow.outbox,true);break
 case 'confirmSend':await sendView([k]);break
 case 'confirmGroup':await sendView(t.siblings.filter(x=>canSend(x)&&s.team[x.who]?.auto&&s.team[x.who].enabled).map(x=>x.id));break
 case 'doSend':await api('send',{ids:flow.outbox,confirmedChain:flow.confirmedChain,confirmedBuild:flow.confirmedBuild,retryMinutes:Number(val('retryMinutes')||0)});await refresh();await taskPanel(k);break
 case 'skip':await api('skip',{t:k});close();await refresh();toast('已跳过，记录仍保留');break
 case 'reschedule':show('指定一次续办时间','<p>使用北京时间。只续办没有完成的这一步，下一步仍按已确认的分工执行。电脑需要开机且天工保持运行。</p>'+field('恢复时间','<input type="datetime-local" name="resumeAt">'),back(k)+btn('setSchedule','确认一次','clock','primary',k));break
 case 'setSchedule':await api('schedule',{t:k,at:Date.parse(val('resumeAt')+':00+08:00'),confirmed:true});await refresh();await taskPanel(k);break
 case 'resumeNow':confirmBox('继续这一步','<p>将原指令重发给 '+esc(who(t.who))+' 一次。已经完成的步骤不会重发。</p><pre>'+esc(t.full)+'</pre>','确认续办','resumeOne',k,'task',k,true);break
 case 'resumeOne':await api('resume',{t:k,confirmed:true});await refresh();await taskPanel(k);break
 case 'stop':await api('stop',{t:k});await refresh();await taskPanel(k);break
 case 'reply':show('手动录入 · '+who(t.who),field('粘贴实际回复',area('reply','',9,'手动录入会在历史记录里单独标明。',250000)),back(k)+btn('doReply','提交答复','check','primary',k));break
 case 'doReply':await api('reply',{t:k,text:val('reply')});await refresh();await taskPanel(k);break
 case 'approve':case 'reject':{
  const ok=a==='approve'
  const pending=ok&&t.reviewPending?.length?'<div class="tip warn">'+t.reviewPending.map(esc).join('<br>')+'</div>'+check('reviewVerified','我已逐项核实以上要求，结果记录在验收依据中'):''
  show(ok?'验收交付':'退回修改',`<p>${ok?'验收会记录你的结论，不会自动写入代码或保存版本。':'修改意见将附在指令后，等待你确认再次发送。'}</p>`+pending+field(ok?'验收依据':'需要修正的地方',area('reason','',4,'请填写实际检查结果',4000)),back(k)+btn(ok?'doApprove':'doReject',ok?'确认通过':'保存意见','check','primary',k));break
 }
 case 'doApprove':case 'doReject':await api('review',{t:k,ok:a==='doApprove',reason:val('reason'),verified:checked('reviewVerified')});await refresh();await taskPanel(k);break
 case 'usePlan':{
  const instructions=await api('plan',{t:k})
  createDialog({members:Object.keys(instructions),title:t.title,goal:t.goal,instructions,fromTask:t.id});break
 }
 case 'summary':{
  const group=await api('summary',{group:k});await refresh();await taskPanel(s.p.tasks.find(t=>t.group===group).id);break
 }
 case 'draft':await draftPanel(k);break
 case 'openDraft':await api('open',{kind:'draft',t:k});break
 case 'confirmUndo':confirmBox('撤回这次写入','<p>会先备份当前内容，原有文件还原到写入前，新建文件从项目移到备份中。不会修改 Git 历史。如果应用后文件已变动，操作会停止。</p><pre>'+esc(s.p.folder+'\n'+flow.preview.files.map(f=>(f.created?'移到备份　':'还原　')+f.name).join('\n'))+'</pre>','确认撤回','undo',k,'draft',k);break
 case 'undo':await api('undo',{t:k,key:flow.preview.key,confirmed:true});await refresh(true);await taskPanel(k);toast('已撤回，可在成果中心查看备份');break
 case 'confirmApply':confirmBox('写入项目文件',`<p>将先保留原文件，再写入以下内容。不会自动提交或上传。请确认检查结果和文件范围。</p><pre>${esc(s.p.folder+'\n'+flow.preview.files.map(f=>f.name).join('\n'))}</pre>`,'确认写入','apply',k,'draft',k);break
 case 'apply':await api('apply',{t:k,key:flow.preview.key});await refresh(true);await taskPanel(k);toast('已写入，原文件备份可在成果中心查看');break
 case 'testFiles':{
  const files=await api('testFiles')
  show('选择 Node 测试脚本','<p>仅列出支持的 JavaScript 测试脚本。先查看源码，再决定是否运行。</p><div class="list">'+(files.map(f=>btn('previewTest',f,'file','item',f)).join('')||'<p>未找到测试脚本。可使用 test 目录内的 .js、.mjs、.cjs 文件或以 .test、.spec 标记的脚本。</p>')+'</div>',cancel(),true);break
 }
 case 'previewTest':{
  const script=await api('testSource',{file:k})
  flow.test=script
  confirmBox('确认在独立副本运行','<div class="tip"><strong>请只运行你信任的测试。</strong> 将复制项目内可选的源码和文本，在副本里运行 Node 测试。默认不复制依赖目录和密钥、不允许启动子进程。副本不提供完整安全隔离，脚本仍可能联网。单次最多 45 秒。</div><h3>'+esc(k)+'</h3><pre>'+esc(script.text)+'</pre>','我已核对，开始测试','runTest',k,'testFiles','',true);break
 }
 case 'runTest':{
  const r=await api('runTest',{file:k,hash:flow.test.hash,confirmed:true})
  await refresh();reportPanel(r);break
 }
 case 'check':{
  toast('正在运行检查…')
  const r=await api('check',{t:k});await refresh(true);reportPanel(r);toast('检查结束，结果已保存');break
 }
 case 'record':show('补充实际验证',field('项目',input('name','','例如，打开导出的讲义',80))+field('结果','<select name="result"><option value="pending">待核对</option><option value="pass">通过</option><option value="fail">失败</option></select>')+field('执行步骤和结果',area('text','',6,'记录实际操作和看到的结果',30000)),cancel()+btn('doRecord','保存记录','check','primary'));break
 case 'doRecord':{const r=await api('record',{name:val('name'),result:val('result'),text:val('text')});await refresh();reportPanel(r);break}
 case 'report':reportPanel(await api('report',{id:k}));break
 default:return false
 }
 return true
}
