import {esc,state as s} from './base.js'
import {icon,logo} from './icons.js'
const groups=[
 ['',['home','home','工作台','Home'],['monitor','pulse','协作大厅','Collaboration'],['decisions','inbox','决策中心','Decisions'],['tasks','history','任务记录','Tasks']],
 ['项目管理',['memory','book','项目记忆','Memory'],['git','branch','代码版本','Versions'],['replay','clock','开发回放','Activity'],['backups','copy','项目备份','Backups']],
 ['质量管理',['health','heart','项目体检','Project health'],['reports','test','测试报告','Tests'],['comparison','picture','成果对比','Comparison'],['assets','box','交付中心','Delivery']],
 ['团队管理',['members','users','AI 成员','Team'],['usage','gauge','用量与表现','Usage'],['analysis','lines','协作分析','Insights'],['access','shield','权限与隐私','Privacy']]
]
const anyActive=page=>({testCenter:'reports',gitCenter:'git',connections:'members',timeline:'monitor'}[page]||page)
const groupName=['','Projects','Quality','Team']
export const english=()=>localStorage.getItem('tg-nav')==='en'
function nav([id,ic,cn,en]){
 const name=english()?en:cn
 const active=anyActive(s.page)===id
 const badge=id==='decisions'?s.p.board?.inbox?.length:0
 return `<button class="nav ${active?'selected':''}" data-act="${id==='add'?'add':'nav'}" data-id="${id}" title="${esc(name)}" aria-label="${esc(name)}" ${active?'aria-current="page"':''}>${icon(ic,20)}<span>${esc(name)}</span>${badge?'<small class="navCount">'+badge+'</small>':''}</button>`
}
export function rail(){
 const menu=groups.map(([label,...items],i)=>{
  const folded=label&&localStorage.getItem('tg-nav-'+i)==='folded'&&!items.some(r=>r[0]===anyActive(s.page))
  const caption=label?`<button class="railSection" data-act="fold" data-id="${i}" aria-expanded="${!folded}">${english()?groupName[i]:label}${icon(folded?'next':'down',14)}</button>`:''
  return caption+'<div class="railGroup'+(folded?' folded':'')+'">'+items.map(nav).join('')+'</div>'
 }).join('')
 return `<div class="brand">${logo}<span>天工</span><small class="release">4.0</small></div>${menu}<div class="railspace"></div><div class="railfoot"></div>${nav(['add','add','添加项目','Add project'])}${nav(['settings','gear','设置','Settings'])}`
}
export function welcome(){
 if(s.p.tasks.length||s.p.reports.length||s.p.memory?.length||localStorage.getItem('tg-start-'+s.p.id))return ''
 const available=Object.values(s.team).filter(m=>m.enabled&&m.auto).length
 return `<div class="newHere"><div class="grow"><b>${english()?'Start with a local project':'从本机项目开始'}</b><p>${english()?'Choose a folder, check available tools and review each handoff. Your approval comes before writes.':
  available?'找到 '+available+' 个可用程序通道。新建任务后先核对内容，验收后再写入。':'未发现自动通道。可以管理任务、登记检查、使用本地版本和手动交接。'}</p></div><div class="actions">${nav(['members','users','查看成员','Team'])}<button type="button" data-act="dismissStart" class="link">${english()?'Got it':'知道了'}</button></div></div>`
}
