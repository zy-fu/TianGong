import {btn,link,head,state as s,fmt,esc,who,logoFor,pill,empty,show,close,field,input,area,opts,checked,check,val,api,toast,confirmBox,copyText,duration} from './base.js'
import {reportPanel,taskPanel} from './flow.js'
import {pointCards} from './studio.js'

const rate=(n,total)=>total?Math.round(n/total*100)+'%':'—'
export const metric=(label,value,sub)=>`<div class="metric"><small>${esc(label)}</small><strong>${esc(value)}</strong><p>${esc(sub)}</p></div>`
export function analysis(){
 const {members,tests,chars}=s.p.insights
 const sum=k=>members.reduce((n,m)=>n+m[k],0)
 const known=tests.pass+tests.fail
 const rows=members.slice().sort((a,b)=>b.calls-a.calls).map(m=>`<tr><td><button data-act="member" data-id="${esc(m.who)}" class="link">${logoFor(s.team[m.who],true)}${esc(who(m.who))}</button></td>
 <td>${m.calls}</td><td>${m.completed} / ${m.tasks}</td><td>${m.accepted}</td><td>${rate(m.firstPass,m.accepted)}</td><td>${m.reworks}</td>
 <td>${m.timed?duration(m.durationMs/m.timed):'—'}<small>${m.timed?' · '+m.timed+' 次':''}</small></td><td>${m.metered?m.tokens.toLocaleString()+' · '+m.metered+' 次':'—'}</td></tr>`).join('')
 return head('协作分析',s.p.name+' · 本项目累计，按天工收到的实际记录统计。',btn('limits','用量偏好','gauge')+btn('nav','查看任务','history','','tasks'))+
 `<div class="stack"><div class="metrics">
 ${metric('程序调用',sum('calls'),'今日 '+s.p.used+' / '+s.p.dailyCap+' 次')}
 ${metric('完成任务',rate(sum('completed'),sum('tasks')),sum('completed')+' / '+sum('tasks')+' 项')}
 ${metric('首次验收通过',rate(sum('firstPass'),sum('accepted')),sum('accepted')+' 项已验收 · '+sum('reworks')+' 次返工')}
 ${metric('已判定检查通过',rate(tests.pass,known),tests.pass+' 通过 · '+tests.fail+' 失败 · '+tests.pending+' 待核对')}</div>
 <section class="panel stack"><h2>成员表现</h2>${rows?`<div class="tableScroll"><table class="dataTable"><thead><tr><th>成员</th><th>调用</th><th>完成 / 分配</th><th>验收</th><th>首次通过</th><th>返工</th><th>平均用时</th><th>Token 合计</th></tr></thead><tbody>${rows}</tbody></table></div>`:empty('还没有协作数据','从一个小任务开始，数据会随实际回执更新。')}
 <small>首次通过率以已验收任务为分母。已完成包含分工、审查与交付等已结束的步骤。复测只计调用，替换的旧任务保留调用与返工次数。</small></section>
 <section class="panel stack tight"><h3>用量依据</h3><p>有记录的指令共 ${chars.toLocaleString()} 字符。${sum('metered')} 次调用返回了可用的 Token 数，包含明确报告的总数或输入与输出之和。没有数据的地方显示「—」。</p><p>本地统计无法推算 GPT 余额、费用或节省比例。检查计数包含手动记录和历次复测。</p></section></div>`
}
export function connections(){
 const {channels}=s.p.insights
 return head('连接管理','只显示本机已发现的成员。复测会使用一次对应工具的额度。',btn('nav','成员列表','users','','members')+btn('limits','设置上限','gauge'))+
 '<div class="stack">'+Object.values(s.team).map(m=>{
  const c=channels[m.key]
  const state=!m.enabled?'已停用':!m.auto?'复制交接':m.limit.blocked?'已暂停':c.issue?'最近异常':c.verified?'曾验证':'待验证'
  return `<section class="panel between wrap"><div class="row grow">${logoFor(m)}<div class="grow"><h3>${esc(m.name)}　${pill(state)}</h3><p>${esc(m.role)}　${esc(m.modelId||(m.auto?'软件当前模型':''))}</p>
  <small>${c.verified?'上次验证 '+fmt(c.verified,true):'尚无验证记录'}${m.auto?'　今日 '+m.limit.calls+' / '+(m.limit.cap??'项目上限'):''}${c.model?'　曾回报 '+esc(c.model):''}</small>
  ${c.issue?'<p class="warn">'+esc(c.issue)+'</p>':''}</div></div><div class="actions">${btn('member','详情','','small',m.key)}${m.auto?btn('configure','限额','','small',m.key):''}${m.auto&&m.enabled?btn('probe','复测','refresh','small',m.key):''}</div></section>`
 }).join('')+'</div>'
}
export function backups(){
 const recent=s.p.artifacts.filter(x=>x.name==='加密项目迁移包')
 return head('项目备份','本机保留还原点。换电脑时请同时拷贝项目文件夹和加密迁移包。',btn('backup','备份任务库','copy'))+
 `<div class="stack"><div class="grid2">
 <section class="panel stack"><h2>带走项目记录</h2><p>包含项目记忆、任务与回复、偏好、检查报告、草稿和还原点。保留所选源码，妥善保管口令。</p><div class="actions">${btn('pack','导出加密包','box','primary')}</div></section>
 <section class="panel stack"><h2>在这里接续</h2><p>把记录关联到独立的本地项目文件夹。保留原项目，迁入后暂停派工，历史任务只能查阅。</p><div class="actions">${btn('unpack','预览迁移包','folder')}</div></section></div>
 ${recent.length?'<div class="panel stack"><h3>近期迁移包</h3>'+recent.slice(0,5).map(x=>'<div class="between wrap"><p>'+esc(x.folder)+'</p>'+link('artifact','打开位置',x.id)+'</div>').join('')+'</div>':''}
 ${pointCards()}</div>`
}
const pw=name=>'<input autocomplete="new-password" type="password" name="'+name+'" maxlength="256">'
const cancel=()=>btn('close','取消')
let migration=null
export async function insightsAction(a,k,refresh){
 if(a!=='importPack')migration=null
 switch(a){
 case 'diagnose':{
  toast('正在本机核对代码和项目记录')
  const r=await api('diagnose');await refresh(true);reportPanel(r);toast('体检已完成');break
 }
 case 'probe':confirmBox('复测 '+who(k),'<div class="tip">仅发送「仅返回 TG_CHANNEL_OK」，不带源码或项目记忆。计入 1 次程序调用。请先确认对应成员的账号与额度。</div>','确认复测','probeGo',k);break
 case 'probeGo':{const id=await api('probe',{who:k,confirmed:true});await refresh();await taskPanel(id);break}
 case 'receipt':await copyText(await api('receipt',{t:k}));break
 case 'forget':{
  const item=s.p.memory.find(x=>x.id===k)
  confirmBox('移除这条项目记忆','<p>'+esc(item.text)+'</p><small>移除后仅保留原始任务记录和此前备份。</small>','移除','forgetGo',k+'|'+item.updated);break
 }
 case 'forgetGo':{
  const [id,u]=k.split('|');await api('forget',{id,updated:Number(u),confirmed:true});close();await refresh();break
 }
 case 'consider':{
  const row=s.p.candidates.find(x=>x.key===k)
  const types=['项目目标','已确认决定','经验与风险','个人要求','开发进度','待解决问题','修复记录','稳定版本']
  show('确认项目记忆',field('分类','<select name="category">'+opts(Object.fromEntries(types.map(t=>[t,t])),row.type)+'</select>')+field('内容',area('candidate',row.text,6,'',2800))+'<small>保留来源。只有派工时勾选这条记忆才会发送。</small>',btn('dismiss','忽略这条','','',k)+btn('decide','确认保存','check','primary',k));break
 }
 case 'dismiss':case 'decide':await api('decide',{key:k,type:val('category'),text:val('candidate'),dismiss:a==='dismiss'});close();await refresh();break
 case 'pack':show('导出加密迁移包','<div class="tip">不读取软件账号、会话文件或登录凭据。任务原文、附带资料和还原点可能有私人内容。加密口令丢失后无法找回。</div>'+field('设置口令，至少 10 个字符',pw('pass'))+field('确认口令',pw('again')),cancel()+btn('packGo','加密并检查','check','primary'));break
 case 'packGo':{
  const pass=val('pass')
  if(pass!==val('again'))throw Error('两次口令不一致')
  const r=await api('pack',{pass,confirmed:true});await refresh()
  show('迁移包已校验','<p>请同时保留原项目目录。已生成以下文件。</p><pre>'+esc(r.file)+'</pre><small>SHA-256　'+esc(r.digest)+'</small>',btn('artifact','打开位置','folder','',r.id)+btn('close','完成','','primary'));break
 }
 case 'unpack':show('预览迁移包','<p>仅使用自己的可信备份。先将对应项目文件夹放到本机独立目录。</p>'+field('迁移包完整路径',input('transfer','','D:\\备份\\项目.tgpack',420))+field('本机项目目录',input('destination','','D:\\项目\\副本',420))+field('迁移口令',pw('pass')),cancel()+btn('previewPack','读取并核对','check','primary'));break
 case 'previewPack':{
  const b={file:val('transfer'),pass:val('pass'),folder:val('destination')}
  const r=await api('unpackPreview',b)
  migration={...b,stamp:r.stamp}
  confirmBox('迁入 '+r.name,'<p>'+esc(b.folder)+'</p><p>'+r.tasks+' 份任务 · '+r.flows+' 张分工图 · '+r.memories+' 条记忆 · '+r.reports+' 份报告 · '+r.points+' 个还原点</p><p>原有 '+r.pending+' 项待办仅供查阅，保留原状态。不会自动续跑或覆盖目标源码。</p>'+(r.locked?check('ack','文件缺失、超限或不匹配。我同意只迁入记录并锁定旧还原点。'):'<div class="tip">受支持的文本文件与导出时一致。请确认目录正确。</div>'),'作为新项目迁入','importPack');break
 }
 case 'importPack':{
  if(!migration)throw Error('请重新预览')
  await api('unpack',{...migration,confirmed:true,acknowledge:checked('ack')});migration=null;close();await refresh();toast('迁入成功，在左上角切换项目查看');break
 }
 default:return false
 }
 return true
}
