import {$,$$,btn,link,head,state as s,fmt,esc,who,logoFor,pill,empty,show,close,field,input,area,opts,checked,check,val,api,toast,confirmBox,duration,busy,diffHTML} from './base.js'
import {impactSummary} from './controls.js'
import {icon} from './icons.js'
import {monitor} from './overview.js'

const kinds={code:'开发文件',review:'独立审查',note:'方案或测试建议'}
const current=()=>s.p.flows.find(f=>f.id===s.flowID)||s.p.flows[0]
const recent=()=>s.p.flows.find(f=>!f.closed&&!f.merged)
const people=()=>Object.values(s.team).filter(m=>m.auto&&m.enabled)
const names=()=>Object.fromEntries(people().map(m=>[m.key,m.name+(m.modelLabel?' · '+m.modelLabel:'')]))
const cancel=()=>btn('close','取消')
const tools=f=>f.closed||f.merged?'':btn('pause',s.p.pause?'恢复派工':'暂停派工',s.p.pause?'play':'pause','small')+btn('endFlow','结束本轮','','small',f.id)
const stage=f=>f.imported?'迁入回看':f.undone?'已撤回写入':f.merged?'已确认合并':f.closed?'已结束':f.progress.done===f.progress.total?'等待合并':s.p.pause?'已暂停':f.issue?'需要处理':f.authorized?'协作中':'等待确认'
const sub=n=>n.kind==='code'?n.files.join('、'):n.kind==='review'?'核对前置任务提交的差异':'按约定提交结论与依据'
export function hallChip(){
 const f=recent()
 if(!f)return ''
 return `<button class="hallChip" data-act="nav" data-id="hall">${icon('branch')}<b class="clamp">${esc(f.title)}</b><span>${esc(stage(f))}</span><progress max="100" value="${f.progress.percent}"></progress><strong>${f.progress.done} / ${f.progress.total} 交付</strong>${icon('next')}</button>`
}
function nodeCard(f,n){
 const t=s.p.tasks.find(x=>x.id===n.task)
 const running=busy(t),open=!f.merged&&!f.closed,wait=n.status==='待派发',on=running||f.progress.ready.includes(n.id)
 const metric=running?(t.progress||'等待程序返回'):n.result||n.commit&&(n.filesChanged.join('、')+'　·　副本 '+n.commit.slice(0,8))||n.filesChanged.join('、')||sub(n)
 const tag=wait&&n.needs.length&&!on?'等待前置':n.status
 const color=running?'active':['已交付','已审查','已验收'].includes(n.status)?'delivered':['失败','待返工','需人工核对','已停止','已中断'].includes(n.status)?'issue':''
 return `<article id="step-${n.id}" class="laneCard ${color}" data-who="${esc(n.who)}" data-status="${esc(n.status)}" data-from="${n.needs.join(',')}">
 <button class="laneBody" data-act="task" data-id="${n.task}">
 <div class="between"><small>${n.id} · ${kinds[n.kind]}${n.important?' · 关键':''}${n.optional?' · 可选':''}</small>${pill(tag)}</div>
 <div class="row">${logoFor(s.team[n.who])}<div class="grow"><h3>${esc(who(n.who))}</h3><p>${esc(n.title)}</p></div></div>
 <span class="laneText">${esc(metric)}</span>
 <small class="nodeInfo">${esc(n.model)} · ${t.modelInfo?.tokens==null?'用量未回报':t.modelInfo.tokens+' Token'}</small>
 ${n.files.length?'<small class="nodeInfo">'+esc(n.files.join('、'))+'</small>':''}
 <small>${n.needs.length?'依赖 '+n.needs.join('、'):'可独立执行'}${t.started?'　·　'+duration(n.elapsed):''}</small></button>
 <div class="laneActions">${link('task','详情',n.task)}${n.report?link('report','检查',n.report):''}${n.filesChanged.length?link('draft','差异',n.task):''}
 ${open&&running?btn('stopLane','停止','','link danger',n.task):open&&n.reviewLocked?'<small>同版已补审</small>':open&&n.status!=='已跳过'?link('changeLane',wait?'修改 / 换人':n.reviewKind==='unresolved'?'补充依据':'退回 / 换人',n.id):''}
 ${open&&n.optional&&!running&&['待派发','失败','已停止','待返工','需人工核对','已中断'].includes(n.status)?link('skipLane','跳过',n.id):''}</div></article>`
}
export function hall(){
 const f=current(),add=!recent()?btn('planNew','新建并行协作','plus','primary'):''
 const title=head('协作大厅','按依赖关系查看分工。点成员看交付、源码差异和检查依据。',btn('nav','全部任务进度','pulse','','timeline')+add)
 if(!f)return title+`<div class="stack"><section class="panel welcome"><h2>分开开发，一起验收</h2><p>从干净的 Git 版本出发，每位开发者有自己的副本。天工先检查草稿，再按你确认的顺序交接。只有你确认合并后，项目目录才会改变。</p><div class="actions">${btn('planNew','安排第一轮','branch','primary')}${btn('nav','查看代码版本','','','git')}</div></section>${monitor()}</div>`
 const g=f.progress
 const go=f.imported?'':f.undone?btn('nav','查看还原点','history','small','backups'):f.merged?btn('nav','验证合并结果','test','primary','reports'):f.closed?'':g.done===g.total?btn('mergePreview','核对合并','branch','primary',f.id):
  !f.authorized&&g.ready.length&&!s.p.pause&&!f.nodes.some(n=>busy(n))?btn('authorize','核对派工','send','primary',f.id):''
 const tabs=s.p.flows.length>1?'<div class="actions wrap">'+s.p.flows.slice(0,12).map(x=>btn('selectFlow',x.title.slice(0,22),'','small '+(x===f?'primary':''),x.id)).join('')+'</div>':''
 return title+`<div class="stack">${tabs}
 <section class="panel stack hallSummary"><div class="between wrap"><div class="grow"><div class="row wrap"><h2>${esc(f.title)}</h2>${pill(stage(f))}</div><small>${esc(f.branch)} · ${f.base.slice(0,8)}　${fmt(f.created,true)}</small></div><div class="actions">${tools(f)}${go}</div></div>
 <div class="row"><progress max="100" value="${g.percent}"></progress><b>${g.percent}%</b></div>
 <div class="between wrap"><p>${g.done} / ${g.total} 项已交付${g.skipped?' · 已跳过 '+g.skipped+' 项':''}　${f.imported?'历史分工只供回看，未带入独立副本':f.undone?'改动已撤回，保留当时的验收记录':f.merged?'已写入项目 · 可在代码版本核对提交':'交付后还需人工验收'}</p>${link('flowInfo','成员、文件和副本',f.id)}</div>
 ${f.issue&&!f.closed?'<div class="tip warn">'+esc(f.issue)+'</div>':''}
 ${f.merged?'<p>验收依据　'+esc(f.approved)+'</p>':''}</section>
 ${impactSummary(f.impact)}${graphControls(f)}<div class="graphWindow"><div class="flowDiagram"><svg class="edges" aria-hidden="true"></svg>
 ${g.levels.map(layer=>'<div class="laneLevel">'+layer.map(key=>nodeCard(f,f.nodes.find(x=>x.id===key))).join('')+'</div>').join('')}</div>
 </div><small id="visibleSteps" class="muted" aria-live="polite"></small>
 ${f.warnings.length?'<div class="tip">'+f.warnings.map(esc).join('<br>')+'</div>':''}
 <div class="between wrap"><small>开发任务在独立的本地分支保存。最多两位成员同时运行，省额度模式依次运行。</small>${link('nav','协作分析','analysis')}</div></div>`
}
export function drawGraph(){
 const frame=$('.flowDiagram')
 if(!frame)return
 const zoom=view.scale/100
 frame.style.zoom=String(zoom)
 frame.style.minWidth=zoom>1?'100%':''
 const container=frame.parentElement
 if(!container.dataset.bound)bindPan(container)
 let visible=0
 for(const cell of $$('.laneCard')){
  cell.hidden=!!((view.who&&cell.dataset.who!==view.who)||(view.status&&cell.dataset.status!==view.status))
  if(!cell.hidden)visible++
 }
 for(const layer of $$('.laneLevel'))layer.hidden=![...layer.children].some(x=>!x.hidden)
 $('#visibleSteps').textContent='当前显示 '+visible+' / '+$$('.laneCard').length+' 项 · 可拖动空白处查看其他位置'
 const svg=frame.querySelector('svg'),r=frame.getBoundingClientRect()
 svg.replaceChildren()
 for(const cell of $$('.laneCard[data-from]')){
  if(cell.hidden)continue
  const b=cell.getBoundingClientRect()
  for(const id of cell.dataset.from.split(',').filter(Boolean)){
   const a=$('#step-'+id)?.getBoundingClientRect()
   if(!a?.width)continue
   const x=(a.left+a.width/2-r.left)/zoom,y=(a.bottom-r.top)/zoom,u=(b.left+b.width/2-r.left)/zoom,v=(b.top-r.top)/zoom
   const line=document.createElementNS('http://www.w3.org/2000/svg','path')
   line.setAttribute('d',`M${x} ${y} C${x} ${(y+v)/2} ${u} ${(y+v)/2} ${u} ${v} m-4 -6 l4 5 l4 -5`)
   svg.append(line)
  }
 }
}
window.addEventListener('resize',drawGraph)

let draft,selection,merge,revision
function defaultNode(kind,i){
 const pool=people(),preferred=kind==='review'?['copilot','grok','deepseek','codex']:i===0?['qoder','codebuddy','deepseek']:['codebuddy','qoder','deepseek']
 const key=preferred.find(k=>pool.some(m=>m.key===k&&!m.limit.blocked))||pool[0]?.key
 return {kind,who:key,title:kind==='review'?'检查改动与边界情况':'',goal:kind==='review'?'核对功能、异常输入、已有行为和未验证项。':'',needs:kind==='review'?Array.from({length:i},(_,j)=>'N'+(j+1)):[],files:[],important:false,optional:false}
}
function readPlan(){
 draft.title=val('hallTitle')
 for(const [i,x] of draft.nodes.entries()){
  const parts=v=>v.split(/[\n,，、\s]+/).map(t=>t.trim()).filter(Boolean)
  x.kind=val('laneKind'+i);x.who=val('laneWho'+i)
  x.title=val('laneTitle'+i);x.goal=val('laneGoal'+i)
  x.needs=parts(val('laneNeeds'+i).toUpperCase())
  x.files=val('laneFiles'+i).split(/\r?\n/).map(n=>n.trim().replaceAll('\\','/')).filter(Boolean)
  x.optional=checked('optional'+i);x.important=checked('important'+i)
 }
}
function planDialog(){
 const rows=draft.nodes.map((x,i)=>`<section class="laneForm stack tight"><div class="between"><h3>任务 N${i+1}</h3>${i===draft.nodes.length-1&&i>0?link('dropLane','移除末项'):''}</div>
 <div class="grid2">${field('分工类型','<select name="laneKind'+i+'">'+opts(kinds,x.kind)+'</select>')}${field('接收人','<select name="laneWho'+i+'">'+opts(names(),x.who)+'</select>')}</div>
 <div class="grid2">${field('标题',input('laneTitle'+i,x.title,'例如，完善设置页',80))}${field('等待哪些任务完成',input('laneNeeds'+i,x.needs.join(', '),'无依赖时留空，如 N1, N2'))}</div>
 ${field('任务要求和验收方法',area('laneGoal'+i,x.goal,2,'只写这一项要交付的内容',6000))}
 ${field('文件路径 · 每行一个，开发任务必填',area('laneFiles'+i,x.files.join('\n'),2,'相对项目根目录，如 lib/format.js，可填写待创建文件',2000))}
 <div class="row wrap">${check('important'+i,'关键开发，必须独立审查',x.important)}${check('optional'+i,'可选，无后续依赖时可跳过',x.optional)}</div></section>`).join('')
 show('安排并行协作',field('本轮目标',input('hallTitle',draft.title,'例如，改进导出流程并补回归测试',80))+
 '<div class="tip">已有 Git 提交且目录干净时才能启动。每个开发任务用单独的副本，文件范围不可重叠。审查会收到前置开发的确认要求和修改前后内容，其他依赖只传精简回执。</div>'+
 '<details><summary>查看项目可选文件</summary><pre>'+esc(draft.files.join('\n')||'无可选文本')+'</pre></details>'+rows,
 btn('addLane','加一项','plus')+btn('addReviewer','加审查','test')+btn('savePlan','生成分工，暂不发送','','primary'),true)
}
const flowInfo=f=>`<div class="tip">基准 ${esc(f.branch)} · ${f.base.slice(0,10)}。${f.imported?'这是迁入的历史记录，保留当时的分工和依据。':'待发 '+f.nodes.filter(n=>n.status==='待派发').length+' 项，每项最多调用一次。派工会使用所选软件的登录和额度。文件或通道变化时暂停，不自动上传。'}</div>
 ${f.warnings.map(x=>'<p class="warn">'+esc(x)+'</p>').join('')}
 ${f.nodes.map(n=>`<div class="panel stack tight"><div class="between wrap"><h3>${n.id} · ${esc(n.title)}</h3>${pill(n.status)}</div>
 <p>${esc(who(n.who))}　${esc(n.model)}　${kinds[n.kind]}　${n.needs.length?'依赖 '+n.needs.join('、'):'独立执行'}</p>
 <p>${esc(n.goal)}</p>${n.proof?'<details open><summary>所选本机检查 · 仅发给这位复核者</summary><pre>'+esc(n.proof.text)+'</pre>'+(n.proof.risks.length?'<p class="warn">请核对 '+n.proof.risks.map(esc).join('、')+'</p>':'')+'</details>':''}<small>${n.files.length?'附带文件 '+esc(n.files.join('、')):'无额外文件'}${n.kind==='review'?'。另接收前置开发的确认要求、完整差异和本机基础检查结果。':n.needs.length?'。另接收精简回执。':''}</small>
 ${n.folder?'<small>副本 '+esc(n.lane)+'　'+esc(n.folder)+'</small>':''}${link('task','核对本项资料',n.task)}</div>`).join('')}`
function adjustPanel(f,n){
 const change=n.status==='待派发'
 revision={id:f.id,node:n.id,stamp:f.stamp,mode:change?'edit':'rework'}
 show((change?'修改分工':n.reviewKind==='unresolved'?'补充审查依据':'退回或重派')+' · '+n.title,
 '<p>原交付和检查会保存。依赖这一项的下游任务需重新确认。正在执行的任务请先停止或等待完成。</p>'+
 field('接手成员','<select name="laneWho">'+opts(names(),n.who)+'</select>')+field('新的要求',area('laneGoal',n.goal,5,'',6000))+
 (n.kind==='review'?field('补充本机报告 · 仅发送预览范围','<select name="laneReport">'+opts({'':'不附报告',...Object.fromEntries(s.p.reports.filter(r=>!r.hash||r.hash===f.base).map(r=>[r.id,fmt(r.time)+' · '+r.name]))},'')+'</select>')+'<div id="reportEvidence"></div><p>同一份代码有新依据时最多补审一次。修改后仍需确认派发，上游重做后需重新选择报告。</p>':'')+
 field('说明或返工要求',area('laneReason','',3,'将写入本轮记录',1600)),cancel()+btn('saveLane','保存，等待重新核对','','primary'))
}
export async function hallAction(a,k,refresh){
 const f=current()
 switch(a){
 case 'planNew':{
  if(!people().length)throw Error('请先启用本机可派发的成员')
  draft={title:'',nodes:[defaultNode('code',0),defaultNode('code',1),defaultNode('review',2)],files:await api('files')}
  planDialog();break
 }
 case 'addLane':case 'addReviewer':case 'dropLane':{
  readPlan()
  if(a==='dropLane')draft.nodes.pop()
  else{
   if(draft.nodes.length>=12)throw Error('一轮最多安排 12 项')
   const next=defaultNode(a==='addReviewer'?'review':'code',draft.nodes.length)
   if(a==='addReviewer')next.needs=draft.nodes.flatMap((n,i)=>n.kind==='code'?['N'+(i+1)]:[])
   draft.nodes.push(next)
  }
  planDialog();$('.modalBody').scrollTop=$('.modalBody').scrollHeight;break
 }
 case 'savePlan':{
  readPlan()
  const r=await api('flowPlan',{nodes:draft.nodes,title:draft.title})
  s.flowID=r.id;close();s.page='monitor';await refresh(true);toast('已生成分工，请核对后发送');break
 }
 case 'zoomGraph':view.scale=k==='reset'?100:Math.max(60,Math.min(180,view.scale+Number(k)));$('#graphScale').textContent=view.scale+'%';if(k==='reset')$('.graphWindow').scrollTo(0,0);drawGraph();break
 case 'selectFlow':s.flowID=k;await refresh();break
 case 'flowInfo':show(f.title,flowInfo(f),btn('close','完成'),true);break
 case 'authorize':
  selection={id:f.id,stamp:f.stamp}
  confirmBox('核对接收人和资料',flowInfo(f)+impactSummary(f.impact)+'<p>同意按以上依赖顺序发出任务，提交只保存在独立副本。项目写入需要你另行确认。</p>','按此安排派工','startFlow',k,'close','',true);break
 case 'startFlow':await api('flowStart',{...selection,confirmed:true});close();await refresh(true);break
 case 'changeLane':adjustPanel(f,f.nodes.find(x=>x.id===k));break
 case 'saveLane':await api('flowAdjust',{...revision,report:val('laneReport'),confirmed:true,who:val('laneWho'),goal:val('laneGoal'),reason:val('laneReason')});close();await refresh();break
 case 'skipLane':case 'endFlow':{
  const skip=a==='skipLane'
  revision={id:f.id,node:skip?k:'',mode:skip?'skip':'close',stamp:f.stamp}
  confirmBox(skip?'跳过 '+k:'结束这一轮',skip?'<p>进度会从分母中移除这一项。</p>':'<p>停止本轮剩余工作，保留独立副本和所有回执。已发出的调用可能仍计费。项目原文件保持不变。</p>',skip?'确认跳过':'停止并结束','adjustFlow');break
 }
 case 'adjustFlow':await api('flowAdjust',{...revision,confirmed:true});close();await refresh();break
 case 'stopLane':confirmBox('停止这一项','<p>停止后将保留记录，其他已经发出的任务可继续完成。后续步骤等你重新确认。</p>','确认停止','laneStopped',k);break
 case 'laneStopped':await api('stop',{t:k});close();await refresh();break
 case 'mergePreview':{
  const r=await api('flowDiff',{id:k})
  merge={id:k,stamp:r.stamp,suite:r.suite}
  const warnings=[...r.pending,...r.warnings]
  show('核对合并 · '+f.title,`<div class="tip">将把 ${r.files.length} 个文件写入当前项目，提前保留还原点。保留当前分支，不自动提交或上传。</div>
  <pre>${esc(s.p.folder)}　·　${r.base.slice(0,8)}</pre>
  ${impactSummary(r.impact)}${r.reviews.map(x=>'<h3>'+esc(who(x.who))+' · '+esc(x.title)+'</h3><p>'+esc(x.summary)+'</p>').join('')}
  ${r.files.map(x=>'<details open><summary>'+esc(x.name)+' · '+esc(who(x.who))+'</summary>'+diffHTML(x.diff)+'</details>').join('')}
  ${warnings.length?'<div class="tip warn">'+warnings.map(esc).join('<br>')+'</div>'+check('verified','我已核对上方提示及需人工检查的内容'):''}
  ${r.suite?check('runAfterMerge','合并后立即在受限副本复测已核对的脚本　'+r.suite.files.join('、')+'。人工项留待核对。'):''}
  ${field('验收依据',area('mergeReason','',3,'核对了什么，哪些还需要在合并后实测',1800))}`,cancel()+btn('commitFlow','确认合并到本地','check','primary'),true);break
 }
 case 'commitFlow':{
  const r=await api('flowMerge',{id:merge.id,stamp:merge.stamp,post:checked('runAfterMerge')?merge.suite?.id:'',reason:val('mergeReason'),confirmed:true,verified:checked('verified')});await refresh(true)
  const record=s.p.reports.find(x=>x.id===r.report)
  const detail=r.problem?'<div class="tip warn">回归未完成　'+esc(r.problem)+'</div>':record?'<p>合并后回归　'+record.pass+' 项通过 · '+record.fail+' 项失败 · '+record.pending+' 项待核对</p>':'<p>下一步可以验证合并结果。</p>'
  show('已合并到工作目录','<p>已写入 '+r.count+' 个文件，并创建合并前还原点。</p>'+detail,btn('nav','看改动','branch','','git')+(record?btn('report','查看复测结果','test','primary',record.id):btn('nav','进入测试报告','test','primary','reports')));break
 }
 case 'recoverMerge':{
  const v=await api('recoveryPreview')
  confirmBox('核对中断的合并',v.changes.length?'<p>仅恢复下列本次合并已写入的内容。再次修改过的文件会停止恢复。</p><pre>'+esc(v.changes.map(x=>x.name).join('\n'))+'</pre>':'<p>文件已经与合并前一致，无需重写。</p>','确认核对并恢复','recoverGo',v.digest);break
 }
 case 'recoverGo':await api('recovery',{digest:k,confirmed:true});close();await refresh(true);break
 default:return false
 }
 return true
}

const view={id:'',scale:100,who:'',status:'',left:0,top:0}
function graphControls(f){
 if(view.id!==f.id)Object.assign(view,{id:f.id,scale:100,who:'',status:'',left:0,top:0})
 const statuses=Object.fromEntries(f.nodes.map(n=>[n.status,n.status]))
 if(!statuses[view.status])view.status=''
 const members=Object.fromEntries(f.nodes.map(n=>[n.who,who(n.who)]))
 if(!members[view.who])view.who=''
 return `<div class="between wrap graphTools"><div class="row wrap"><select aria-label="按成员筛选" name="graphWho">${opts({'':'所有成员',...members},view.who)}</select><select aria-label="按状态筛选" name="graphStatus">${opts({'':'所有状态',...statuses},view.status)}</select></div><div class="actions">${btn('zoomGraph','缩小','','small','-20')}<small id="graphScale">${view.scale}%</small>${btn('zoomGraph','放大','','small','20')}${btn('zoomGraph','复位','','small','reset')}</div></div>`
}
function bindPan(box){
 box.dataset.bound='yes'
 let drag=null
 const restore=()=>{if(box.isConnected){box.scrollLeft=view.left;box.scrollTop=view.top}}
 requestAnimationFrame(restore)
 box.addEventListener('scroll',()=>{view.left=box.scrollLeft;view.top=box.scrollTop},{passive:true})
 box.addEventListener('pointerdown',e=>{
  if(e.button!==0||e.pointerType==='touch'||e.target.closest('.laneCard'))return
  drag={x:e.clientX+box.scrollLeft,y:e.clientY+box.scrollTop}
  box.setPointerCapture(e.pointerId)
 })
 box.addEventListener('pointermove',e=>{
  if(!drag||!box.hasPointerCapture(e.pointerId))return
  box.scrollLeft=drag.x-e.clientX;box.scrollTop=drag.y-e.clientY
 })
 box.addEventListener('lostpointercapture',()=>{drag=null})
}
document.addEventListener('change',e=>{
 if(!['graphWho','graphStatus'].includes(e.target.name))return
 view[e.target.name==='graphWho'?'who':'status']=e.target.value
 drawGraph()
})

document.addEventListener('change',async e=>{
 if(e.target.name!=='laneReport')return
 const id=e.target.value,el=$('#reportEvidence')
 if(!el)return
 el.innerHTML=''
 if(!id)return
 try{
  const proof=await api('reviewEvidence',{...revision,report:id})
  if(el.isConnected&&val('laneReport')===id)el.innerHTML='<pre>'+esc(proof.text)+'</pre>'+(proof.risks.length?'<p class="warn">'+proof.risks.map(esc).join('、')+'</p>':'')
 }catch(err){if(el.isConnected&&val('laneReport')===id){e.target.value='';toast(err.message,true)}}
})
