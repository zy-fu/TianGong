import {icon} from './icons.js'
import {$,$$,btn,link,head,state as s,fmt,esc,who,logoFor,pill,empty,show,close,field,input,area,opts,check,checked,val,api,toast,confirmBox,copyText} from './base.js'
const types=['项目目标','已确认决定','经验与风险','个人要求','开发进度','待解决问题','修复记录','稳定版本','系统架构','代码规范','禁止事项','验收标准','关键接口']
const cancel=()=>btn('close','取消')
let editing=null,source='',restoreRequest
function memoryCard(x){
 return `<div class="panel stack tight memoryItem"><div class="between wrap"><div class="row">${pill(x.type)}${x.star?'<small class="ink">已置顶</small>':''}</div><small>${fmt(x.updated,true)}</small></div>
 <p>${esc(x.text)}</p><small>${esc([x.topic,x.source,x.expires?(x.expires<=Date.now()?'已过期 · ':'有效至 ')+fmt(x.expires,true):'',s.p.board.memory.conflicts.some(ids=>ids.includes(x.id))?'同主题存在相反表述':''].filter(Boolean).join('　'))}</small><div class="actions">${x.task?link('task','来源任务',x.task):''}${x.archived?'':link('editMemory','编辑',x.id)}${link('archiveMemory',x.archived?'恢复':'归档',x.id)}${link('forget','移除',x.id)}</div></div>`
}
export function memory(){
 const all=s.p.memory,on=all.filter(x=>!x.archived),off=all.filter(x=>x.archived)
 const recent=s.p.journal.map(x=>`<button class="item" data-act="memorize" data-id="${x.task}"><div class="grow"><b>${esc(x.title)}</b><p>${esc(x.detail)}</p><small>${esc(who(x.who))}　${fmt(x.time,true)}</small></div>${pill(x.result)}${icon('plus')}</button>`).join('')
 return head('项目记忆',s.p.name+' · 已保存 '+on.length+' 条，仅在派工时勾选的内容会交给成员。',btn('stageNoteV4','阶段小结','history')+btn('context','查看交接摘要','note')+btn('editMemory','新增记忆','plus','primary'))+
 `<div class="stack">
 ${s.p.board.memory.expired.length||s.p.board.memory.conflicts.length?'<div class="tip warn">'+s.p.board.memory.expired.length+' 条已过期，派工时自动排除。'+s.p.board.memory.conflicts.length+' 组同主题意见可能冲突，请人工复核。'+s.p.board.memory.conflicts.map(pair=>'<div class="actions">'+pair.map((key,i)=>link('editMemory','核对'+(i?'乙':'甲'),key)).join('')+'</div>').join('')+'</div>':''}
 <div class="tip">把设计决定、发现的问题和个人要求留在这个项目里。切换对话后，可以复制交接摘要继续工作。</div>
 ${s.p.candidates.length?'<section class="panel stack"><div class="between wrap"><h2>待确认的记忆</h2><small>来自项目约定与任务记录 · 仅保留在本机</small></div>'+s.p.candidates.slice(0,6).map(x=>'<div class="between wrap"><div class="grow">'+pill(x.type)+'<p>'+esc(x.text.slice(0,170))+'</p></div><div class="actions">'+(x.task?link('task','查看来源',x.task):'')+btn('consider','核对','','small',x.key)+'</div></div>').join('')+'</section>':''}
 ${s.p.notes?`<div class="panel stack tight memoryItem"><div class="between"><h3>项目约定</h3>${link('nav','修改约定','settings')}</div><p>${esc(s.p.notes)}</p></div>`:''}
 ${on.length?`<div class="grid2">${on.map(memoryCard).join('')}</div>`:empty('从一条项目约定开始','例如，哪些功能必须保留，哪些文件不能动。',btn('editMemory','记录一条','plus'))}
 <section class="panel stack"><div class="between wrap"><h2>近期经验</h2><small>来自验收、返工和失败记录。点选后可以编辑保存。</small></div>${recent||'<p>有了实际验收意见后，这里会自动整理。</p>'}</section>
 ${off.length?`<details class="panel"><summary>已归档的记忆 · ${off.length}</summary><div class="list">${off.map(memoryCard).join('')}</div></details>`:''}</div>`
}
function editMemory(x={},preset={}){
 editing=x.id?x:null;source=preset.t||''
 show(x.id?'编辑项目记忆':'新增项目记忆',field('分类',`<select name="memoryType">${opts(Object.fromEntries(types.map(k=>[k,k])),x.type||preset.type||types[0])}</select>`)+
 '<div class="grid2">'+field('主题 · 可选',input('memoryTopic',x.topic,'相同主题会核对相反意见',64))+field('有效至 · 可选','<input name="memoryUntil" type="date" value="'+(x.expires?fmt(x.expires,true).slice(0,10):'')+'">')+'</div>'+field('来源 · 可选',input('memorySource',x.source,'例如验收记录或设计会议',160))+
 field('要记住的内容',area('memoryText',x.text||preset.text,7,'写下以后开发要遵守的约定。请勿记录口令。',2800))+check('star','在本项目置顶',x.star)+
 '<p>保存在这个项目里，不会直接发送给任何成员。</p>',cancel()+btn('saveMemory','保存记忆','check','primary'))
}
function limitsPanel(){
 const cards=Object.values(s.team).filter(m=>m.auto&&m.enabled).map(m=>{
  const l=m.limit
  return `<button class="item" data-act="configure" data-id="${m.key}">${logoFor(m,true)}<div class="grow"><b>${esc(m.name)}</b><p>${esc(l.cost==='未知'?'未设费用偏好':l.cost)}　${l.until>Date.now()?'暂停到 '+fmt(l.until,true):l.lastLimit?'上次受限 '+fmt(l.lastLimit):''}</p></div>
   <small>${l.calls} / ${l.cap===null?'跟随项目':l.cap+' 次'}</small>${pill(l.blocked?'暂缓':'可安排')}${icon('next',16)}</button>`
 }).join('')
 show('用量与推荐顺序',`<div class="tip">本项目今天已调用 ${s.p.used} / ${s.p.dailyCap} 次。这里记录天工实际发出的请求，失败也计次。各平台的剩余额度未知。设置偏好后，可用「智能推荐一人」选择合适的成员。</div><div class="list">${cards||'<p>当前没有自动成员。</p>'}</div>`,btn('nav','项目上限与模式','gear','','settings')+btn('close','关闭'),true)
}
function preferences(k){
 const m=s.team[k],l=m.limit
 const date=l.until>Date.now()?new Date(l.until+8*3600000).toISOString().slice(0,16):''
 show('用量设置 · '+m.name,field('费用偏好',`<select name="cost">${opts({'未知':'尚未了解费用','优先省钱':'优先使用 · 有可用免费额度','普通':'正常使用','保留额度':'保留额度 · 尽量少用'},l.cost)}</select>`)+
 field('每天最多发起多少次',`<input type="number" min="0" max="200" name="memberCap" placeholder="留空跟随项目上限" value="${l.cap??''}">`)+
 field('暂停使用到 · 北京时间，可留空',`<input type="datetime-local" name="until" value="${date}">`)+
 '<p>偏好只影响推荐顺序。不会在后台把你的任务改发给别的账号。</p>',btn('limits','返回')+btn('storeLimit','保存设置','check','primary',k))
}
export function pointCards(){
 const list=s.p.points.map(point=>`<button class="item" data-act="restorePoint" data-id="${point.id}">${icon('history',21)}<div class="grow"><b>${esc(point.title)}${point.locked?' · 迁入锁定':''}</b><p>${fmt(point.time,true)}　${point.count} 个文件${point.skipped?' · 未包含 '+point.skipped+' 项':''}</p></div><small>查看恢复范围</small>${icon('next')}</button>`).join('')
 return `<section class="panel stack"><div class="between wrap"><h2>本机还原点</h2>${btn('snapshot','保存还原点','plus','small')}</div><p>天工写入代码、撤回和恢复前会自动保存受影响的文件。恢复只改变工作目录，保留 Git 历史。</p>${list?'<div class="list">'+list+'</div>':'<small>暂时没有还原点。</small>'}</section>`
}
async function showRestore(b){
 const r=await api('restorePreview',b)
 restoreRequest={...b,digest:r.digest,confirmed:true}
 const rows=r.changes.map(x=>`<div class="row">${pill(x.action)}<span>${esc(x.name)}</span></div>`).join('')
 const tip=r.kind==='snapshot'?'将覆盖下列文件的当前内容，快照之外的新文件保留。':'只有全部文件一致才会恢复。'
 confirmBox('恢复到「'+r.title+'」','<div class="tip">'+tip+' 恢复前先保存当前文件，可再次撤回。保留提交历史和暂存区，不上传或切换分支。</div><b>'+r.changes.length+' 项内容会变化</b><div class="list">'+rows+'</div>','确认恢复','restoreNow','','close','',true)
}
export async function studioAction(a,k,refresh){
 switch(a){
 case 'limits':limitsPanel();break
 case 'configure':preferences(k);break
 case 'storeLimit':{
  const cap=val('memberCap'),raw=val('until')
  await api('configure',{who:k,cost:val('cost'),cap:cap===''?null:Number(cap),until:raw?Date.parse(raw+':00+08:00'):0})
  await refresh();limitsPanel();toast('已保存成员用量偏好');break
 }
 case 'editMemory':editMemory(s.p.memory.find(x=>x.id===k));break
 case 'memorize':{
  const t=await api('task',{t:k}),j=s.p.journal.find(x=>x.task===k)
  editMemory({}, {t:k,type:j&&j.result!=='已验收'?'经验与风险':'开发进度',text:(t.title+'\n'+(j?.detail||t.delivery||t.reply||'')).slice(0,2500)})
  break
 }
 case 'saveMemory':
  await api('remember',{id:editing?.id,updated:editing?.updated,t:source,type:val('memoryType'),text:val('memoryText'),topic:val('memoryTopic'),source:val('memorySource'),expires:val('memoryUntil')?Date.parse(val('memoryUntil')+'T23:59:59+08:00'):0,star:checked('star')})
  close();await refresh();toast('项目记忆已保存');break
 case 'archiveMemory':{
  const entry=s.p.memory.find(x=>x.id===k)
  await api('remember',{id:k,updated:entry.updated,archive:!entry.archived});await refresh();break
 }
 case 'context':{
  const text=await api('context')
  show('继续这个项目','<p>请先核对摘要，复制后可以在新对话接着做。</p><pre id="contextText">'+esc(text)+'</pre>',cancel()+btn('copyContext','复制摘要','copy','primary'),true);break
 }
 case 'copyContext':await copyText($('#contextText').textContent);break
 case 'snapshot':show('保存还原点',field('名称',input('pointName','','例如，调整界面之前',80))+'<p>只保留当前可选的普通源码和文本，单个文件上限 96 KB。跳过隐藏目录、敏感路径、超限文件和二进制资源。本功能不替代项目备份。</p>',cancel()+btn('capture','保存到本机','check','primary'));break
 case 'capture':{
  const point=await api('snapshot',{title:val('pointName')})
  close();await refresh();toast('已保存 '+point.count+' 个文件'+(point.skipped?'，跳过 '+point.skipped+' 项':''));break
 }
 case 'restorePoint':await showRestore({point:k});break
 case 'restoreVersion':await showRestore({hash:k});break
 case 'restoreNow':{
  const r=await api('restore',restoreRequest);close();await refresh(true);toast('已恢复 '+r.count+' 个文件。上一版仍在还原点里。');break
 }
 default:return false
 }
 return true
}
