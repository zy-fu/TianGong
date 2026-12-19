import {tour} from './tour.js'
import {rail,welcome,english} from './navigation.js'
import {centers,loadCenter,homeSignals} from './centers.js'
import {hall,hallChip,drawGraph} from './hall.js'
import {planCard,comparison,deliveryCard,versionCard} from './quality.js'
import {analysis,backups,connections} from './insights.js'
import {icon,logo} from './icons.js'
import {monitor,highlighted,currentStage,dashboard,quickActions,cardUpdate} from './overview.js'
import {pointCards,memory} from './studio.js'
import {previewCard} from './viewer.js'
import {$,esc,fmt,btn,link,field,area,input,opts,logoFor,pill,mood,head,empty,state as s,busy,who,taskRow} from './base.js'
export function chrome(){
 $('#rail').innerHTML=rail()
 $('#bar').innerHTML=`<div class="row"><button class="projectName" data-act="projects" title="切换项目"><span>${esc(s.p.name)}</span>${icon('down',19)}</button>${s.p.pause?pill('已暂停'):''}</div><div class="actions"><button class="searchKey" data-act="searchV4" title="搜索项目 · Ctrl+K" aria-label="搜索项目">${icon("search",18)}<span>Ctrl K</span></button>${s.version.desktop&&s.version.ready?`<button data-act="desktop" class="desktopOpen" title="在 GitHub Desktop 打开当前项目">${icon('branch',19)}<span class="desktopLabel">打开 GitHub Desktop</span></button>`:''}${btn('new','新建任务','plus','primary')}</div>`
 document.title='天工 · '+s.p.name
}
function member(m){
 const t=s.p.tasks.find(t=>t.who===m.key&&busy(t))||s.p.tasks.find(t=>t.who===m.key)
 const label=t?t.status:'待命'
 return `<button class="member" data-act="member" data-id="${m.key}">${logoFor(m)}<div class="grow"><h3>${esc(m.name)}</h3><div class="memberRole"><p class="clamp">${esc(m.role)}</p>${m.auto&&m.modelLabel?'<span class="modelTag" title="本项目默认模型">'+esc(m.modelLabel)+'</span>':''}</div><div class="muted"><i class="dot ${mood(label)}"></i><span class="clamp">${esc(label+(t?' · '+(t.step?t.title.replace(/^(设计|汇总|测试设计|审查|返工) · /,''):t.title):''))}</span></div>${cardUpdate(t)}</div>${icon('next',16)}</button>`
}
function grid(list){
 return `<div class="cards ${list.length===4?'four':list.length===2?'two':''}">${list.map(member).join('')}</div>`
}
function hero(){
 const focus=highlighted()
 const stage=currentStage(focus)
 const wave=s.p.flows.find(f=>f.id===focus?.flowId)
 const title=wave?.title||focus?.title||'开始第一项任务'
 return `<div class="hero"><div class="heroBody"><div class="eyebrow">${focus?'本轮任务　·　'+(s.p.pause?'派工暂停':wave?.undone?'已撤回写入':wave&&wave.progress.done===wave.progress.total&&!wave.merged?'等待合并':esc(focus.status)):'本轮任务　·　等待派工'}${wave?btn('nav','查看分工','users','roundOpen small','monitor'):focus?btn('round','本轮分工','users','roundOpen small',focus.id):quickActions()}</div>
 <h1 class="${title.length>13?'long':''}"><button title="${esc(title)}" data-act="${wave?'nav':focus?'task':'new'}" data-id="${wave?'monitor':focus?.id||''}">${esc(title)}</button></h1>
 <div class="stages">${['分工','开发','审查','验收'].map((label,i)=>`<div class="step ${i<stage?'done':i===stage&&focus?'on':''}"><i>${i<stage?icon('check',12):''}</i>${label}</div>`).join('')}</div></div></div>`
}
function activities(){
 const lines=s.p.events.slice(0,4).map(e=>`<button class="activity" data-act="${e.task?'task':'nav'}" data-id="${e.task||'tasks'}"><i class="dot"></i><time>${fmt(e.time)}</time><span class="clamp">${esc(e.who?who(e.who)+'　':'')}${esc(e.text)}</span></button>`)
 if(!lines.length)for(const h of s.version.history.slice(0,3))lines.push(`<button class="activity" data-act="historyDiff" data-id="${h.hash}" title="${esc(h.title)}"><i class="dot"></i><time>${esc(h.date)}</time><span class="clamp">Git　${esc(h.title)}</span></button>`)
 return lines.join('')||empty('还没有动态','创建任务后，会在这里显示成员的交付进度。')
}
function home(){
 if(s.p.sample&&s.tourVisible!==false&&!s.p.tasks.length)return tour()
 const all=Object.values(s.team).filter(m=>m.enabled),primary=all.filter(m=>m.primary),more=all.filter(m=>!m.primary)
 const v=s.version
 const action=s.p.tasks.some(busy)||s.p.pause?btn('pause',s.p.pause?'恢复派工':'暂停派工',s.p.pause?'play':'pause','small'):s.p.tasks.length?quickActions():''
 return `${hero()}${s.p.sample?'<div class="between wrap tip"><span>当前是纸舟入门示例，初始仅限本机。添加自己的项目即可正式派工。</span>'+(s.p.tasks.length?'':link('tourOpen','返回演示'))+'</div>':welcome()}${hallChip()}${dashboard()}${homeSignals()}<div class="sectionHead between"><h2>主力成员</h2><div class="row">${action}${link('nav','管理成员','members')}</div></div>
 ${primary.length?grid(primary):empty('还没有设置主力成员','在 AI 成员里设置主页显示的人选')}
 ${more.length?`<button class="other" data-act="other" aria-expanded="${s.other}">${icon('users',21)}其他 AI <span class="badge">${more.length}</span><span class="trailing">${icon(s.other?'down':'next')}</span></button>${s.other?'<div class="otherGrid">'+grid(more)+'</div>':''}`:''}
 <div class="homeBottom"><div class="panel"><div class="between"><h2>最新动态</h2>${link('nav','查看全部',s.p.events.length?'tasks':'git')}</div><div class="activities">${activities()}</div></div>
 <div class="panel summary"><div class="between"><h2>代码版本</h2>${link('nav','查看详情','git')}</div>
 ${v.ready?`<div class="row"><span class="branch">${icon('branch',17)}<span class="clamp">${esc(v.branch)}</span></span><code class="muted">${v.head?.slice(0,8)||'还未提交'}</code></div>
 <div class="row"><i class="dot ${v.changes.length?'wait':'live'}"></i><span>${v.changes.length?v.changes.length+' 项改动尚未提交':'没有未提交的改动'}</span></div>`:`<p>${esc(v.issue||'还没有本地版本库。可以在代码版本页建立。')}</p>`}</div></div>`
}
export function taskList(){
 const tasks=s.p.tasks.filter(t=>(!s.filter||t.status===s.filter)&&(!s.search||(t.title+' '+who(t.who)).toLowerCase().includes(s.search.toLowerCase())))
 $('#taskList').innerHTML=tasks.map(taskRow).join('')||empty('没有匹配的任务','新建一项任务，或调整搜索条件。',btn('new','新建任务','plus','primary'))
}
function tasks(){
 const active=s.p.tasks.filter(busy).length
 const by=Object.fromEntries([...new Set(s.p.tasks.map(t=>t.status))].map(k=>[k,k]))
 return head('任务记录',s.p.tasks.length+' 项任务，'+active+' 项执行或排队中',btn('pause',s.p.pause?'恢复派工':'暂停派工',s.p.pause?'play':'pause')+(active?btn('stopAll','全部停止','stop','danger'):''))+
 `<div class="stack"><div class="row">${input('search',s.search,'搜索任务或成员')}<select name="filter" class="compact">${opts({'':'全部状态',...by},s.filter)}</select></div>
 <div id="taskList" class="list"></div>
 <details class="panel"><summary>项目动态 · 最近 120 条</summary><div class="list">${s.p.events.map(e=>`<div><small>${fmt(e.time,true)}　${esc(who(e.who))}</small>　${esc(e.text)}</div>`).join('')||'<p>暂无动态</p>'}</div></details></div>`
}
function members(){
 return head('AI 成员','每个项目可以分别设置分工。收到真实回复后才会标记已验证。',btn('nav','连接管理','pulse','','connections')+btn('nav','派工设置','gear','','settings'))+
 '<div class="list">'+Object.values(s.team).map(m=>`<button class="item" data-act="member" data-id="${m.key}">${logoFor(m)}<div class="grow"><b>${esc(m.name)}　<small>${esc(m.role)}</small></b><p>${esc(m.info)}</p>${m.auto&&m.modelLabel?'<small>默认模型　'+esc(m.modelLabel)+'</small>':''}</div>${m.enabled?pill(m.primary?'主力':'其他 AI'):''}${pill(!m.enabled?'已停用':m.auto?m.verified?'已验证':'可派发 · 待验证':'复制交接')}${icon('next')}</button>`).join('')+'</div>'
}
function versions(){
 const v=s.version
 const header=head('代码版本',s.p.folder,btn('nav','版本核对','branch','','gitCenter')+btn('refresh','刷新','refresh')+btn('openProject','项目文件夹','folder'))
 if(!v.ready)return header+pointCards()+`<div class="panel">${empty('暂时没有版本记录',v.issue||'创建 Git 仓库后即可在这里查看本地改动。',v.issue?'':btn('init','建立本地版本库','branch','primary'))}</div>`
 return header+`<div class="stack">${versionCard()}<div class="panel stack"><div class="between wrap"><div class="row"><span class="branch">${icon('branch')}<span class="clamp">${esc(v.branch)}</span></span><span class="muted">${v.head.slice(0,10)}</span></div>${v.changes.length?btn('commit','保存本地版本','check','primary'):''}</div>
 <h3>未提交的改动　${v.changes.length}</h3>
 ${v.changes.length?'<div class="list">'+v.changes.map(c=>`<button class="item" data-act="diff" data-id="${esc(c.file)}"><span class="badge">${esc(c.code==='??'?'新增':c.code.includes('D')?'删除':c.code.includes('A')?'新增':'修改')}</span><span class="grow">${esc(c.file)}</span>${icon('next',16)}</button>`).join('')+'</div>':'<p>工作目录没有待提交的改动。</p>'}</div>
 ${pointCards()}<div class="panel stack"><h2>本地历史</h2><p>可将某次提交另存为独立副本。未提交的文件不会进入副本，原目录保持不变。</p>
 ${v.history.map(h=>`<div class="between wrap"><div class="grow"><h3>${esc(h.title)}</h3><small>${h.date}　${h.hash.slice(0,8)}</small></div><div class="actions">${link('historyDiff','查看改动',h.hash)}${h.hash!==v.head?btn('restoreVersion','恢复到这版','history','small',h.hash):''}${btn('clone','另存副本','copy','small',h.hash)}</div></div>`).join('')||'<p>暂无提交。首次保存可使用 GitHub Desktop。</p>'}</div></div>`
}
export const reportRow=r=>`<button class="item" data-act="report" data-id="${r.id}">${icon('test',22)}<div class="grow"><b>${esc(r.name)}</b><p>${fmt(r.time,true)}　${r.pass} 项通过 · ${r.fail} 项失败 · ${r.pending} 项待核对</p></div>${pill(r.fail?'失败':r.pending?'待核对':'通过')}${icon('next')}</button>`
function reports(){
 return head('测试报告','自动检查和手动验证分开留存。',btn('nav','测试中心','test','','testCenter')+btn('diagnose','本地体检','gauge')+btn('record','补充记录','plus')+btn('testFiles','运行副本测试','play')+btn('check','运行基础检查','test','primary'))+
 `<div class="stack">${planCard()}<div class="tip">基础检查会核对 Git 改动、JavaScript、Python 语法和 JSON 格式。它不会运行项目脚本，也不能证明软件功能正确。</div>
 <div class="list">${s.p.reports.map(reportRow).join('')||empty('还没有测试记录','选择运行基础检查，或者记录实际操作结果。')}</div></div>`
}
function assets(){
 return head('交付中心','集中查看代码草稿、版本副本和本地交接文件。',btn('handoff','交接预览','note')+btn('export','导出项目记录','tray','primary'))+
 `<div class="stack">${deliveryCard()}${previewCard()}<h2>代码草稿</h2><div class="list">${s.p.tasks.filter(t=>t.draft).map(taskRow).join('')||'<p>还没有提交的代码草稿。</p>'}</div>
 <h2>本地文件</h2><div class="list">${s.p.artifacts.map(a=>`<button class="item" data-act="artifact" data-id="${a.id}">${icon('folder',22)}<div class="grow"><b>${esc(a.name)}</b><p>${fmt(a.time,true)}　${esc(a.folder)}</p></div>${icon('external')}</button>`).join('')||'<p>导出项目记录、生成副本或应用草稿后，可在这里找到对应的文件夹。</p>'}</div></div>`
}
function connectionPanel(){
 const c=s.connection
 if(!c?.available)return ''
 const actions=c.busy?c.own?btn('cancelCheck','停止检查','stop','small'):pill('其他项目正在检查'):btn('checkBuddy','检查 WorkBuddy','refresh','small')
 return '<div class="panel stack"><div class="between wrap"><h2>本机连接检查</h2>'+actions+'</div>'+(s.team.codebuddy?'<p>已找到 WorkBuddy Code 独立通道。下方单独检查 WorkBuddy 桌面程序，不会借用 CodeBuddy 的登录。</p>':'')+'<p>'+
  (c.busy?'正在等待 WorkBuddy 桌面版自带程序回复。':c.message?esc(c.at+'　'+c.message)+'。未加入主力。':'需要 WorkBuddy 时，可在桌面版登录后单独检查。只有收到正确回复才会加入主力。')+
  '</p></div>'
}
function settings(){
 const p=s.p
 return head('设置','当前项目 · '+p.name,btn('theme',document.documentElement.classList.contains('dark')?'浅色外观':'深色外观','moon'))+
 `<div class="stack"><div class="panel stack"><h2>派工与额度</h2><div class="grid2">${field('派工模式',`<select name="mode">${opts({'标准':'标准 · 优先一人，可并行','省额度':'省额度 · 默认单人，依次执行','全员协作':'全员协作 · 默认全选'},p.mode)}</select>`)}
 ${field('每日调用上限（今天已发起 '+p.used+' 次）',`<input type="number" min="0" max="200" name="cap" value="${p.dailyCap}">`)}</div>
 <p>按北京时间零点重计，只统计天工实际发起的程序调用。失败也计入，未读取平台余额。其他软件的额度可能另行计算。</p>
 <div class="actions">${btn('limits','成员用量偏好','gauge')}${btn('saveSettings','保存设置','','primary')}</div></div>
 <div class="panel stack"><div class="between"><h2>项目约定</h2>${link('rename','修改项目名')}</div><p>${esc(p.folder)}</p>
 ${area('notes',p.notes,5,'记录目标、已确认的决定和不能改动的范围。派工时可选择附上。',15000)}<div class="actions">${btn('saveNotes','保存约定','','primary')}</div></div>
 ${connectionPanel()}<div class="panel stack"><h2>本机数据</h2><p>任务、回复和勾选的文件内容保存在本机。只有点击发送后才会将指令交给所选服务。请勿粘贴密钥或口令。</p>
 <div class="row wrap">${btn('backup','备份任务库','copy')}${btn('openData','数据目录','folder')}${btn('nav','权限与隐私','shield','','access')}${btn('lang',english()?'中文导航':'English navigation')}${btn('help','使用说明','help')}</div></div></div>`
}
export function render(){
 chrome()
 $('#page').innerHTML=(s.p.pendingMerge?'<div class="panel between wrap"><b>上次合并中断，请先检查文件</b>'+btn('recoverMerge','核对恢复范围','history','primary')+'</div>':'')+({...centers,home,analysis,connections,backups,monitor:hall,hall,timeline:monitor,comparison,memory,tasks,members,git:versions,reports,assets,settings}[s.page]||home)()
 if(Object.hasOwn(centers,s.page))loadCenter()
 if(s.page==='tasks')taskList()
 if(s.page==='monitor'||s.page==='hall')requestAnimationFrame(drawGraph)
}
