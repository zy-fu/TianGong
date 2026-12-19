import {tourAction} from './tour.js'
import {control} from './controls.js'
import {english} from './navigation.js'
import {icon} from './icons.js'
import {$,$$,esc,fmt,duration,btn,link,field,area,input,opts,check,checked,val,picked,pill,state as s,busy,who,show,close,confirmBox,api,toast,copyText,diffHTML,modal} from './base.js'
import {render,taskList} from './pages.js'
import {roundPanel} from './round.js'
import {studioAction} from './studio.js'
import {qualityAction} from './quality.js'
import {hallAction} from './hall.js'
import {insightsAction} from './insights.js'
import {viewerAction} from './viewer.js'
import {budgetUpdate} from './compose.js'
import {flowAction,taskPanel,kindChange,fileToggle,listFiles,createDialog} from './flow.js'
let order=0,processing=false,online=true,lastGit=0
let settingsDirty=false
const cancel=()=>btn('close','取消')
async function refresh(reload=false,project=s.p.id){
 const seq=++order
 const data=await api('state',{p:project})
 if(seq!==order)return
 const v=(reload||s.p.id!==data.p.id)?await api('version',{p:data.p.id}):s.version
 if(seq!==order)return
 if(v!==s.version)lastGit=Date.now()
 Object.assign(s,data,{version:v})
 if(!settingsDirty||s.page!=='settings')render()
}
function go(page){
 close();s.page=page==='hall'?'monitor':page;s.search='';s.filter='';settingsDirty=false
 render();window.scrollTo({top:0})
}
function projectList(){
 show('切换项目',`<div class="list">${s.projects.filter(p=>!p.hidden).map(p=>`<button class="item ${p.id===s.p.id?'selected':''}" data-act="switch" data-id="${p.id}">${icon('folder',22)}<div class="grow"><b>${esc(p.name)}</b><p>${esc(p.folder)}</p></div>${p.running?pill('进行中 '+p.running):''}${p.id===s.p.id?icon('check'):icon('next')}</button>`).join('')}</div>
 ${s.projects.some(p=>p.hidden)?'<details><summary>已隐藏的项目</summary>'+s.projects.filter(p=>p.hidden).map(p=>`<div class="between"><span>${esc(p.name)}</span>${link('unhide','恢复到列表',p.id)}</div>`).join('')+'</details>':''}
 <p>切换项目不会中断其他项目已经发出的任务。</p>`,
 (s.projects.filter(p=>!p.hidden).length>1?btn('hide','隐藏当前项目','','ghost'):'')+btn('add','添加项目','plus','primary'))
}
function addProject(){
 show('添加项目',`<div class="choices"><label class="choice"><input type="radio" name="create" value="import" checked>导入已有文件夹</label><label class="choice"><input type="radio" name="create" value="new">新建本地项目</label></div>
 ${field('项目名称',input('name','','例如，个人网站',36))}
 <div class="field">项目文件夹<div class="row">${input('folder','','例如 D:\\项目\\个人网站',420)}${window.chrome?.webview?btn('browse','浏览','folder'):''}</div></div>
 <p id="pathInfo">导入现有文件夹不会修改里面的文件。请选择项目根目录。</p>`,cancel()+btn('doAdd','添加并打开','plus','primary'))
}
const activeForm=()=>$('[name="create"]:checked')?.value==='new'
function helper(){
 show('天工 · 使用说明',`<div class="stack">
 <h3>1　选择项目和成员</h3><p>从左上角切换项目，进入 AI 成员调整主力阵容和分工。标记「可派发」只表示找到了通道。默认使用独立的文字任务，不会接管已有聊天。</p>
 <h3>2　新建任务并核对内容</h3><p>可分别指派、让 Codex 拆分、选一键协作，或要求返回代码草稿。创建后先核对指令，再确认发送。需要手动交接时可复制指令、粘贴回复。</p>
 <h3>3　检查交付</h3><p>在「本轮分工」看每人做了什么，点「查看原文」核对交付和文件差异。代码草稿需要通过基本检查、填写验收依据，再单独确认写入。先写入的版本会阻止其他过期草稿覆盖同一文件。基础检查没有替代实际运行。</p>
 <h3>4　留存版本与成果</h3><p>代码版本可查看差异或另存指定提交。GitHub Desktop 可以选择文件和保存版本。成果中心可导出任务记录，里面可能含代码及资料，仅供本地保存。任务库备份不包含整个项目。</p>
 <h3>5　暂停和退出</h3><p>暂停只阻止后续派发。停止会尝试结束本机进程，已发到其他服务的内容无法撤回。关闭天工前请核对运行中的任务。</p></div>`,btn('close','知道了','','primary'))
}
async function action(a,k){
 if(a.startsWith('tour')&&s.p.sample){tourAction(a,k);render();return}
 if(await control(a,k,refresh,go)||await hallAction(a,k,refresh)||await qualityAction(a,k,refresh)||await insightsAction(a,k,refresh)||await viewerAction(a,k)||await studioAction(a,k,refresh)||await flowAction(a,k,refresh))return
 switch(a){
 case 'lang':localStorage.setItem('tg-nav',english()?'zh':'en');render();break
 case 'fold':{const name='tg-nav-'+k;localStorage.setItem(name,localStorage.getItem(name)==='folded'?'open':'folded');render();break}
 case 'dismissStart':localStorage.setItem('tg-start-'+s.p.id,'yes');render();break
 case 'round':await roundPanel(k);break
 case 'close':close();break
 case 'nav':go(k);if(['git','home','monitor','hall'].includes(k))await refresh(true);break
 case 'other':s.other=!s.other;render();break
 case 'refresh':await refresh(true);break
 case 'desktop':await api('desktop');toast('已请求 GitHub Desktop 打开当前项目');break
 case 'openProject':await api('open',{kind:'project'});break
 case 'openData':await api('open',{kind:'data'});break
 case 'projects':projectList();break
 case 'switch':await api('select',{p:k});close();s.other=false;s.page='home';settingsDirty=false;await refresh(true,k);window.scrollTo({top:0});break
 case 'hide':confirmBox('隐藏项目',`<p>只从列表隐藏「${esc(s.p.name)}」，保留项目文件和天工记录。</p>`,'隐藏','doHide','','projects');break
 case 'doHide':await api('hide',{hide:true});await action('switch','');break
 case 'unhide':await api('hide',{hide:false,p:k});await refresh();projectList();break
 case 'add':addProject();break
 case 'browse':window.chrome?.webview?.postMessage('folder');break
 case 'doAdd':{
  const id=await api('add',{name:val('name'),folder:val('folder'),create:activeForm()})
  await action('switch',id);toast('项目已添加');break
 }
 case 'rename':show('修改项目名称',field('只改变天工里的显示名称',input('name',s.p.name,'',36)),cancel()+btn('doRename','保存','','primary'));break
 case 'doRename':await api('rename',{name:val('name')});close();settingsDirty=false;await refresh();break
 case 'saveNotes':await api('notes',{text:val('notes')});settingsDirty=false;await refresh();toast('已保存项目约定');break
 case 'saveSettings':await api('settings',{mode:val('mode'),cap:Number(val('cap'))});settingsDirty=false;await refresh();toast('派工设置已保存');break
 case 'theme':{
  const dark=document.documentElement.classList.toggle('dark')
  await api('appearance',{dark});render();break
 }
 case 'pause':await api('pause',{pause:!s.p.pause});await refresh();toast(s.p.pause?'新派工已暂停，运行中的任务会继续':'已恢复派工');break
 case 'stopAll':confirmBox('停止本项目所有任务','<p>正在执行和排队的任务都会停止，本项目暂停新派工。已经发送的请求仍可能计费。</p>','停止并暂停','doStopAll');break
 case 'doStopAll':await api('stopAll');close();await refresh();break
 case 'diff':case 'historyDiff':{
  const history=a==='historyDiff'
  const text=history?await api('historyDiff',{hash:k}):await api('diff',{file:k})
  s.explain={title:history?'版本 '+k.slice(0,8):k,text}
  const explain=s.team.codex?.enabled?btn('explain','用大白话解释','note'):''
  show(history?'历史版本 · '+k.slice(0,8):k,diffHTML(text),btn('close','关闭')+explain+(history?btn('clone','另存副本','copy','primary',k):''),true)
  break
 }
 case 'explain':{
  const {title,text}=s.explain
  createDialog({members:['codex'],title:('解释改动 · '+title).slice(0,90),goal:'请用不需要编程知识也能看懂的中文解释下列改动。先说用户能感受到什么，再说有什么风险、如何验证。区分代码中确认的事实和推测。'+(text.length>30000?'以下仅包含前 3 万字。':'')+'\n\n'+text.slice(0,30000)})
  break
 }
 case 'clone':confirmBox('另存历史版本',`<p>在天工数据目录中生成 ${k.slice(0,8)} 的独立本地副本。只包含这次提交已保存的文件，不会切换分支或修改当前代码。</p>`,'创建副本','doClone',k);break
 case 'doClone':{
  const dir=await api('clone',{hash:k});await refresh();show('历史副本已生成','<pre>'+esc(dir)+'</pre>',btn('nav','前往成果中心','box','primary','assets'));break
 }
 case 'init':confirmBox('建立本地版本库',`<p>在以下目录新建 Git 仓库。不会自动提交已有文件。</p><pre>${esc(s.p.folder)}</pre>`,'确认建立','doInit');break
 case 'doInit':await api('addGit');close();await refresh(true);break
 case 'commit':{
  const [v,hint]=await Promise.all([api('commitPreview'),api('gitAdvice')])
  const rows=v.items.map(c=>'<label class="choice"><input type="checkbox" name="commitFile" value="'+esc(c.file)+'" '+(v.onlyStaged?'disabled checked':c.blocked?'disabled':'')+'><span class="grow">'+esc(c.file)+(c.blocked?'<br><small>'+esc(c.blocked)+'</small>':'')+'</span>'+pill(c.code==='??'||c.code.includes('A')?'新增':c.code.includes('D')?'删除':'修改')+'</label>').join('')
  const desc=v.onlyStaged?'已发现暂存内容。这次只提交已暂存的部分，保留文件的其他改动。':'勾选本次要保留的文件。请排除个人资料、密码和密钥。'
  show('保存本地版本','<div class="tip">'+desc+' 不会自动上传。保存时将执行仓库原有的本地提交检查。建议说明按当前全部改动生成，勾选后请自行核对。</div>'+(hint.issues.length?'<p class="warn">'+hint.issues.slice(0,8).map(esc).join('<br>')+'</p>':'')+field('版本说明',input('description',hint.summary,'用一句话概括这次修改',140))+'<div class="list">'+rows+'</div>',cancel()+btn('doCommit','确认本地提交','check','primary',v.stamp),true);break
 }
 case 'doCommit':{
  const hash=await api('commit',{description:val('description'),stamp:k,files:picked('commitFile')});close();await refresh(true);toast('已保存本地版本 '+hash.slice(0,8));break
 }
 case 'handoff':{
  const text=await api('handoff')
  show('项目交接预览','<pre id="handoff">'+esc(text)+'</pre>',btn('copyHandoff','复制交接','copy')+btn('export','导出项目记录','tray','primary'),true);break
 }
 case 'copyHandoff':await copyText($('#handoff').textContent);break
 case 'export':confirmBox('导出到本机','<p>包含项目交接、测试记录、派工指令、所选资料和完整回复。请妥善保管这些文件。</p>','本地导出','doExport');break
 case 'doExport':{
  const folder=await api('export');close();go('assets');await refresh();toast('已导出至 '+folder);break
 }
 case 'artifact':await api('open',{kind:'artifact',id:k});break
 case 'backup':{
  const file=await api('backup');show('任务库已备份','<p>包含全部项目的任务记录和设置。项目源码请另行保存。</p><pre>'+esc(file)+'</pre>',btn('openBackup','打开备份目录','folder'));break
 }
 case 'openBackup':await api('open',{kind:'backup'});break
 case 'checkBuddy':confirmBox('检查 WorkBuddy 桌面连接','<p>只向本机 WorkBuddy 桌面版自带的程序发一条确认文字，指定 DeepSeek Flash 并使用它自己的登录，不会切换到其他账号。会计入本项目今日调用次数，可能消耗一次服务额度。</p><pre>请只回复这一行，不添加任何其他内容：TG_WORKBUDDY_OK</pre><p>不附带项目文件、任务或聊天记录。成功后自动加入主力。</p>','确认检查一次','startBuddy');break
 case 'startBuddy':await api('buddyCheck',{confirmed:true});close();await refresh();toast('正在检查 WorkBuddy…');break
 case 'cancelCheck':await api('cancelCheck');await refresh();break
 case 'help':helper();break
 default:throw Error('无法识别操作，请刷新窗口')
 }
}
document.addEventListener('click',async e=>{
 const el=e.target.closest('button[data-act]')
 if(!el||processing)return
 processing=true
 document.body.setAttribute('aria-busy','true')
 const label=el.innerHTML,delay=setTimeout(()=>{if(el.isConnected){el.disabled=true;el.textContent='处理中…'}},450)
 try{await action(el.dataset.act,el.dataset.id||'')}
 catch(err){toast(err.message,true)}
 finally{processing=false;document.body.removeAttribute('aria-busy');clearTimeout(delay);if(el.isConnected&&el.disabled){el.innerHTML=label;el.disabled=false}}
})
document.addEventListener('input',e=>{
 if(['mode','cap','notes'].includes(e.target.name))settingsDirty=true
 if(e.target.name==='search'){s.search=e.target.value;taskList()}
 if(e.target.name==='findFile')listFiles()
})
document.addEventListener('change',e=>{
 const n=e.target.name
 if(['developer','designer','reviewer','tester','repair'].includes(n))budgetUpdate()
 if(n==='filter'){s.filter=e.target.value;taskList()}
 if(n==='kind'||n==='members')kindChange(n==='kind')
 if(n==='file')fileToggle(e.target)
 if(n==='create')$('#pathInfo').textContent=activeForm()?'填写尚未创建的新文件夹路径，天工会建立本地 Git 仓库。':'请使用已有项目根目录的完整路径。'
})
window.chrome?.webview?.addEventListener('message',e=>{
 const field=$('[name="folder"]')
 if(field&&e.data?.folder){
  field.value=activeForm()&&val('name')?e.data.folder.replace(/[\\/]+$/,'')+'\\'+val('name'):e.data.folder
  if(!val('name')&&!activeForm())$('[name="name"]').value=field.value.split('\\').pop()
 }
})
async function poll(){
 if(processing||!online)return
 try{
  const r=await api('ping')
  if(processing)return
  const changed=s.rev!==r.rev
  const readGit=!modal.open&&['git','home'].includes(s.page)&&!document.hidden&&Date.now()-lastGit>20000
  if(changed||readGit){
   const old=s.p.tasks?.filter(busy)||[],selected=s.selected
   if(readGit&&!changed){
    const v=await api('version')
    lastGit=Date.now()
    if(!processing&&!modal.open&&JSON.stringify(v)!==JSON.stringify(s.version)){s.version=v;render()}
   }else{
    const checking=s.connection?.busy
    await refresh(readGit)
    if(processing)return
    if(checking&&!s.connection?.busy)toast(s.team.workbuddy?'WorkBuddy 已接入主力':s.connection?.message||'WorkBuddy 未启用',!s.team.workbuddy)
    if(selected&&selected===s.selected&&modal.open){
     if(selected.startsWith('round:'))await roundPanel(selected.slice(6),true)
     else await taskPanel(selected,true)
    }
    for(const t of old){
     const now=s.p.tasks.find(x=>x.id===t.id)
     if(now&&!busy(now)){
      const msg=who(t.who)+' · '+now.status
      toast(msg);window.chrome?.webview?.postMessage('notice:'+msg)
     }
    }
   }
  }
 }catch(err){if(online){online=false;toast('服务连接中断，请重新打开天工',true)}}
}
setInterval(()=>{$$('[data-started]').forEach(el=>el.textContent=duration(Date.now()-Number(el.dataset.started)))},1000)
async function tick(){await poll();setTimeout(tick,s.page==='monitor'||s.p.tasks?.some(busy)?1250:2800)}
try{
 await refresh(true)
 document.documentElement.classList.toggle('dark',!!s.dark)
 render();setTimeout(tick,2200)
}catch(e){
 online=false
 $('#page').innerHTML='<div class="panel"><h2>无法连接本地工作台</h2><p>'+esc(e.message)+'</p></div>'
}
