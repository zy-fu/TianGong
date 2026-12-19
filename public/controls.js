import {$,$$,esc,fmt,btn,link,field,input,area,check,checked,opts,val,picked,pill,who,state as s,show,close,modal,api,toast,copyText,duration} from './base.js'
import {loadCenter,replayQuery,updateReplay} from './centers.js'
const cancel=()=>btn('close','取消')
const list=x=>x.map(n=>'<li>'+esc(n)+'</li>').join('')
const lines=name=>val(name).split(/\r?\n/).map(x=>x.trim()).filter(Boolean)
const select=(name,options,value)=>'<select name="'+name+'">'+opts(options,value)+'</select>'
const taskLinks=ids=>ids.map(k=>{const t=s.p.tasks.find(t=>t.id===k);return t?link('task',who(t.who)+' · '+t.title,k):''}).join('')
const detail=(label,content,open=false)=>'<details '+(open?'open':'')+'><summary>'+esc(label)+'</summary>'+content+'</details>'
const record=(name,text)=>'<div class="tip"><b>'+esc(name)+'</b><p class="preserve">'+esc(text)+'</p></div>'
let handoff,reportRequest,flag,chosenRound,importData
function permissions(){
 const a=s.p.board.access
 const range=(k,label)=>field(label,area(k,a[k].join('\n'),3,'每行一个相对文件或目录，如 src/ui',18000))
 show('项目权限 · '+s.p.name,'<p>每行一个文件或目录。留空表示不额外限制。只允许写入读取范围内的文件，禁止访问优先于其他设置。</p><div class="grid2">'+
 range('read','允许读取')+range('write','允许写入')+'</div>'+range('deny','禁止访问')+
 check('localOnly','本地模式，禁止程序派工和连接复测',a.localOnly)+check('blockPersonal','疑似个人路径、联系方式或聊天资料也禁止交接',a.blockPersonal)+
 check('mcp','允许本机 MCP 工具只读查询本项目统计',a.mcp)+
 '<p>不会修改外部应用权限，历史记录仍保留。切换前请先结束正在执行的任务。</p>',cancel()+btn('saveAccess','确认保存','check','primary'),true)
}
function conflict(round){
 const option=s.p.board.options.find(x=>x.round===round)
 chosenRound=option?.round||''
 const first=option?.views.find(x=>x.decision),other=option?.views.find(x=>!x.decision)
 const opinions=option?.views||[]
 const preset=v=>v?who(v.who)+' · '+v.summary:''
 const tasks=s.p.tasks.filter(t=>!t.imported&&!t.superseded)
 const choices=tasks.map(t=>check('decisionTask',who(t.who)+' · '+t.title,opinions.some(x=>x.task===t.id),'value="'+esc(t.id)+'"')).join('')
 show('整理分歧',field('需要决定什么',input('decisionTitle',first?.title||'','一句话概括区别'))+
 '<div class="grid2">'+field('意见甲',area('left',preset(first),5,'方案、依据和风险',1800))+field('意见乙',area('right',preset(other),5,'方案、依据和风险',1800))+'</div>'+
 field('已有证据和建议的验证方法',area('why','',3,'可先用相同数据测试两种方案',1400))+
 field('关联测试报告',select('decisionReport',{'':'暂不关联',...Object.fromEntries(s.p.reports.map(r=>[r.id,fmt(r.time)+' · '+r.name]))},''))+
 (choices?detail('关联任务 · 裁决前暂缓验收和写入','<div class="stack tight pickTasks">'+choices+'</div>',!!option):''),
 cancel()+btn('saveConflict','登记为待裁决','check','primary'),true)
}
function resolve(id){
 const d=s.p.board.disputes.find(x=>x.id===id)
 const evidence=d.report?link('report','查看测试证据',d.report):''
 const text='<div class="grid2">'+record('意见甲',d.left)+record('意见乙',d.right)+'</div>'+record('证据与复核建议',d.evidence||s.p.board.advice)+
 '<div class="actions wrap">'+evidence+taskLinks(d.tasks)+'</div>'
 show(d.title,text+(d.resolved?record(d.choice+' · '+fmt(d.resolved,true),d.decision):
 field('我的决定',select('choice',{'':'请选择',...Object.fromEntries(['采用甲','采用乙','综合调整','暂缓实施'].map(x=>[x,x]))},''))+
 field('裁决依据',area('decisionReason','',4,'写下取舍与下一步',1800))+'<p>只记录你的决定。不会触发派工、合并或发布。</p>'),
 d.resolved?btn('close','关闭'):cancel()+btn('decideV4','确认记录','','primary',d.id),true)
}
async function reassign(id){
 const [t,r]=await Promise.all([api('task',{t:id}),api('alternatives',{t:id})])
 handoff=t
 const others=Object.values(s.team).filter(m=>m.enabled&&m.key!==t.who)
 if(!others.length)throw Error('没有其他已启用的成员')
 show('转交任务 · '+t.title,record('保留原任务和用量',who(t.who)+' · '+t.status+'。转交会重读当前文件，原有附加记忆和原始答复不自动转发。')+
 (r.choices.length?detail('可用通道建议','<ul>'+list(r.choices.map(x=>who(x.key)+' · '+x.reason))+'</ul>',true):'')+
 field('接手成员',select('replacement',Object.fromEntries(others.map(x=>[x.key,x.name])),r.key))+
 field('交接目标',area('reassignGoal',t.goal,6,'只保留必要的上下文',30000))+
 '<p>原文件范围　'+esc(t.sources.map(x=>x.name).join('、')||'无')+'</p>'+
 field('转交原因，仅留在本机',input('handoffWhy','','例如原通道暂时不可用',1300)),cancel()+btn('doReassign','生成待派发任务','check','primary',id),true)
}
function impactOutput(r,key=''){
 const details=[['可能受影响',r.affected],['建议复测',r.tests],['公共模块',r.shared],['函数变化',r.signatures.map(x=>x.file+' · '+x.name+' · '+x.kind)],['引用方向',r.edges.map(x=>x.from+' → '+x.to)]]
 show('文件影响范围',record('已检查 '+r.count+' 个文件',r.files.join('、'))+
 r.warnings.map(x=>'<p class="warn">'+esc(x)+'</p>').join('')+details.map(([title,items])=>detail(title+' · '+items.length,items.length?'<ul>'+list(items)+'</ul>':'<p>未识别到记录。</p>',items.length>0&&items.length<14)).join('')+
 '<p>本地静态分析覆盖常见 JS、TS 和 Python 引用。动态路径、运行时注册或别名可能遗漏。请以测试和人工复核为准。</p>',
 (key?btn('task','回到任务','','',key):btn('impactV4','更换文件'))+btn('nav','测试报告','test','primary','reports'),true)
}
export function impactSummary(r){
 if(!r?.files?.length)return ''
 return detail('文件影响 · '+r.affected.length+' 个调用方 · '+r.tests.length+' 个相关测试',
  '<p>'+esc(r.files.join('、'))+'</p>'+r.warnings.map(x=>'<p class="warn">'+esc(x)+'</p>').join('')+
  '<p>受影响的文件　'+esc(r.affected.join('、')||'没有静态命中')+'</p><p>建议复测　'+esc(r.tests.join('、')||'仍需按功能核对')+'</p>',!!r.warnings.length)
}
async function audit(id){
 const data=await api('outbound',{t:id})
 const state=s.p.tasks.find(t=>t.id===id)
 const calls=data.calls.slice().reverse().map(c=>record(fmt(c.time,true)+' · '+who(c.who)+' · '+c.result,
  [c.method||'旧记录未保留通道','请求模型 '+(c.model||'未记录'),'回报模型 '+(c.reported||'未报告'),(c.chars??'—')+' 字',
   c.tokens==null?'用量未回报':c.tokens+' Token',c.ms!=null?duration(c.ms):'尚未结束',c.fault,
   c.proof?'所选检查 SHA-256 '+c.proof:'',c.digest?'指令 SHA-256 '+c.digest:'旧记录未保留指纹',
   ...(c.files||[]).map(f=>f.name+' · '+f.length+' 字 · '+(f.hash||'新建')),
   ...(c.risks||[])].filter(Boolean).join('\n'))).join('')
 show('交接核对 · '+state.title,record('当前指令 · '+data.chars+' 字',data.risk.length?data.risk.map(x=>x.label+(x.block?' · 拦截':'')).join('、'):'未命中内置敏感模式，仍需自行复核')+
 '<ul>'+list(data.files.map(x=>x.name+' · '+x.length+' 字 · '+(x.hash||'新建')))+'</ul><h3>实际调用记录</h3>'+(calls||'<p>尚无程序调用。</p>'),btn('task','回到任务','','',id)+btn('nav','权限设置','gear','primary','access'),true)
}
function openSearch(){
 show('搜索当前项目',field('任务、文件、报告、记忆或分歧',input('searchV4','','输入关键词后按 Enter',80))+'<div id="searchResults" class="stack"></div>',btn('findV4','搜索','search','primary'),true)
 $('[name="searchV4"]').focus()
}
async function find(){
 const data=await api('search',{text:val('searchV4')})
 const names={task:['task','任务'],report:['report','检查'],memory:['editMemory','记忆'],dispute:['resolveV4','分歧']}
 const el=$('#searchResults')
 if(el)el.innerHTML=data.map(x=>btn(names[x.kind][0],names[x.kind][1]+'　'+x.text,'','item',x.id)).join('')||'<p>没有找到相关记录。</p>'
}
export async function control(a,k,refresh,go){
 switch(a){
 case 'reloadV4':await loadCenter();break
 case 'editAccess':permissions();break
 case 'saveAccess':
  await api('access',{confirmed:true,read:lines('read'),write:lines('write'),deny:lines('deny'),localOnly:checked('localOnly'),blockPersonal:checked('blockPersonal'),mcp:checked('mcp')})
  close();await refresh();toast('权限已保存');break
 case 'mcpV4':show('MCP 只读统计',record(s.p.board.access.mcp?'当前项目已允许':'当前项目未开放','需由你配置本机客户端，天工必须保持打开。只返回任务和检查数量、最近检查时间及本地用量上限，不能查看文件、发任务或改动项目。')+
  '<p>命令为 node，按顺序传入以下两个参数。第一个使用天工安装目录中的脚本。</p><pre>tools/mcp.mjs\n'+esc(s.p.id)+'</pre>',btn('editAccess','核对权限','gear'));break
 case 'extensionsV4':show('接入现有工具',record('本机扩展','在天工数据目录的 adapters.local.json 写入已核对的本机命令或兼容接口，重启后按项目启用。请参阅 docs/扩展通道.md。不要把密钥写进文件。')+
  '<p>命令行程序按你当前账号的权限运行。网络接口可能消耗提供方额度。项目文件、偏好设置和迁移包不能替你添加通道。</p>',btn('openData','打开数据目录','folder'));break
 case 'exportPrefs':await copyText(JSON.stringify(await api('preferences'),null,2));break
 case 'importPrefs':show('导入分组和偏好',field('粘贴天工设置',area('importText','',9,'仅接受天工导出的偏好设置',16000)),cancel()+btn('previewPrefs','核对变化','next','primary'));break
 case 'previewPrefs':{
  try{importData=JSON.parse(val('importText'))}catch{throw Error('请粘贴完整的 JSON 设置')}
  const r=await api('importPrefs',{data:importData})
  show('核对项目偏好',record(r.mode,'每日项目上限 '+r.cap+' 次。未安装的成员会被忽略。')+'<ul>'+list(r.roster.map(x=>who(x.who)+' · '+(x.primary?'主力':'其他')+' · '+x.cost+' · '+(x.cap??'跟随项目上限')))+'</ul>',cancel()+btn('doImportPrefs','确认保存','','primary',r.stamp));break
 }
 case 'doImportPrefs':await api('importPrefs',{data:importData,confirmed:true,stamp:k});close();await refresh();toast('分组和偏好已更新');break
 case 'conflictV4':conflict(k);break
 case 'saveConflict':await api('dispute',{confirmed:true,title:val('decisionTitle'),tasks:picked('decisionTask'),left:val('left'),right:val('right'),evidence:val('why'),report:val('decisionReport'),round:chosenRound});close();await refresh();break
 case 'resolveV4':resolve(k);break
 case 'decideV4':await api('dispute',{id:k,confirmed:true,choice:val('choice'),reason:val('decisionReason')});close();await refresh();toast('裁决已记录，未自动派工');break
 case 'reassignV4':await reassign(k);break
 case 'doReassign':{
  const id=await api('reassign',{t:k,who:val('replacement'),reason:val('handoffWhy'),goal:val('reassignGoal'),confirmed:true,updated:handoff.updated})
  close();await refresh();go('tasks');toast('已转交，等待你核对新任务')
  const target=$('#taskList [data-id="'+id+'"]');if(target)target.focus()
  break
 }
 case 'auditV4':await audit(k);break
 case 'impactV4':{
  if(k){impactOutput(await api('impact',{t:k}),k);break}
  const files=await api('files')
  show('本地分析影响范围','<p>选择一个或多个文件，不会调用 AI。</p><div class="stack tight pickTasks">'+files.map(n=>check('impactFile',n,false,'value="'+esc(n)+'"')).join('')+'</div>',cancel()+btn('checkImpact','开始分析','branch','primary'),true);break
 }
 case 'checkImpact':{
  const files=picked('impactFile')
  if(!files.length)throw Error('请先选择文件')
  impactOutput(await api('impact',{files}));break
 }
 case 'replayFilter':updateReplay({who:val('replayWho'),round:val('replayRound'),query:val('replayQuery'),offset:0});await loadCenter();break
 case 'replayReset':updateReplay({who:'',round:'',query:'',offset:0});await loadCenter();break
 case 'replayPage':updateReplay({offset:Number(k)});await loadCenter();window.scrollTo(0,0);break
 case 'flagV4':{
  const [id,index]=k.split(':')
  const r=await api('report',{id}),item=r.items[Number(index)]
  flag={id,index:+index,disputed:!item.doubt}
  show(item.doubt?'撤销疑似误报':'标注疑似误报',record(item.name,item.info)+field('复核原因',area('doubtReason','',3,'保留原始失败结果，修复后重新运行',680))+'<p>这一项仍然按失败计算，不能绕过验收。</p>',cancel()+btn('confirmFlag','保存复核记录','','primary'));break
 }
 case 'confirmFlag':await api('flagFailure',{...flag,confirmed:true,reason:val('doubtReason')});close();await refresh();break
 case 'exportV4':{
  reportRequest={kind:k,...(k==='replay'?replayQuery():{})}
  const r=await api('workReport',reportRequest)
  show('导出预览 · 仅在本机',(r.partial?'<p>内容较长，预览只展示前 3 万字。</p>':'')+'<pre>'+esc(r.text)+'</pre>',cancel()+btn('saveReportV4','保存 Markdown','note','primary',r.digest),true);break
 }
 case 'saveReportV4':{
  const result=await api('workReport',{...reportRequest,confirmed:true,digest:k})
  close();await refresh();show('报告已保存','<pre>'+esc(result.folder)+'</pre>',btn('openArtifact','打开目录','folder','primary',result.id));break
 }
 case 'copySummaryV4':await copyText((await api('gitAdvice')).summary);break
 case 'stageNoteV4':show('阶段小结',field('核对后可保存为本项目记忆',area('stageText',s.p.board.digest,11,'',2800)),cancel()+btn('saveStage','确认记住','check','primary'));break
 case 'saveStage':await api('remember',{type:'开发进度',text:val('stageText'),source:'由本机任务和检查记录整理'});close();await refresh();break
 case 'searchV4':openSearch();break
 case 'findV4':await find();break
 case 'openArtifact':await api('open',{id:k});break
 default:return false
 }
 return true
}
document.addEventListener('keydown',e=>{
 if(e.ctrlKey&&e.key.toLowerCase()==='k'&&!modal.open){e.preventDefault();openSearch()}
 if(e.key==='Enter'&&e.target.name==='searchV4'){e.preventDefault();find().catch(err=>toast(err.message,true))}
})
