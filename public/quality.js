import {$,$$,btn,link,head,state as s,fmt,esc,who,logoFor,pill,empty,show,close,field,input,area,opts,checked,check,val,api,toast,confirmBox,diffHTML} from './base.js'
import {drawHistory} from './history.js'
import {reportPanel} from './flow.js'
const categories=['功能','界面','输入输出','异常','性能','兼容性']
const menu=Object.fromEntries(categories.map(k=>[k,k]))
const cancel=()=>btn('close','取消')
const localName='项目代码和测试应来自可信来源。每个脚本只在单独的受限源码副本运行，保留本机输出记录。'
let edit,run,compareKeys,delivery,gitStart
export function planCard(){
 const r=s.p.regression
 const tests=s.p.reports.filter(x=>x.regression)
 return `<section class="panel stack"><div class="between wrap"><div class="grow"><h2>项目回归</h2><p>${r?r.scripts.length+' 个脚本 · '+r.manual.length+' 项人工检查 · '+fmt(r.updated,true):'保存常用检查项目，开发后用同一套标准复测。'}</p></div>
 <div class="actions">${btn('editSuite',r?'编辑计划':'建立测试计划','gear')}${r&&!r.reviewRequired?btn('suitePreview','核对并复测','play','primary'):''}</div></div>
 ${r?.reviewRequired?'<p class="warn">迁入的脚本需在本机重新核对后才可运行。</p>':''}
 ${r?'<div class="row wrap">'+[...new Set([...r.scripts,...r.manual].map(x=>x.category))].map(pill).join('')+'</div>':''}
 ${tests[0]?'<div class="between wrap"><span>上次回归　'+tests[0].pass+' 项通过 · '+tests[0].fail+' 项失败 · '+tests[0].pending+' 项待核对</span>'+link('report','查看上次报告',tests[0].id)+'</div>':''}</section>`
}
function updateEdit(){
 for(const [i,x] of edit.scripts.entries())x.category=val('scriptType'+i)
 for(const [i,x] of edit.manual.entries()){x.category=val('manualType'+i);x.text=val('manualText'+i)}
}
function suiteForm(){
 const available=edit.files.filter(f=>!edit.scripts.some(s=>s.file===f))
 const select=(name,selected)=>'<select name="'+name+'">'+opts(menu,selected)+'</select>'
 show('项目回归计划','<div class="tip">'+localName+' 脚本改变后需要重新查看。</div><h3>可重复执行的 Node 测试</h3>'+
 (available.length?'<div class="row wrap"><select class="grow" name="addScript">'+opts(Object.fromEntries(available.map(x=>[x,x])))+'</select>'+btn('readScript','查看内容','file')+'</div>':'<small>没有其他可选的 Node 测试脚本。</small>')+
 edit.scripts.map((x,i)=>'<div class="qualityRow">'+select('scriptType'+i,x.category)+'<span>'+esc(x.file)+'</span>'+link('removeScript','移除',i)+'</div>').join('')+
 '<div class="between"><h3>人工检查</h3>'+link('addManual','添加一项')+'</div>'+
 edit.manual.map((x,i)=>'<div class="qualityRow">'+select('manualType'+i,x.category)+input('manualText'+i,x.text,'例如，检查窄屏下按钮有无遮挡',240)+link('removeManual','移除',i)+'</div>').join('')+
 '<p>保存只记录文件指纹与检查要求，执行前仍会展示清单。</p>',cancel()+btn('saveSuite','保存计划','check','primary'),true)
}
function renderSuite(){
 show('核对回归计划',`<div class="tip">${esc(localName)}${run.partial?'　部分文件超出可检查范围。':''}</div>
 ${run.scripts.map(x=>'<details><summary>'+esc(x.category+' · '+x.file)+'</summary><pre>'+esc(x.text)+'</pre></details>').join('')}
 ${run.manual.map((x,i)=>'<div class="panel stack tight"><h3>'+esc(x.category+' · '+x.text)+'</h3><select name="result'+i+'">'+opts({pending:'等待核对',pass:'实测通过',fail:'发现问题'},'pending')+'</select>'+area('proof'+i,'',2,'选择通过或失败时填写实际依据',1200)+'</div>').join('')}`,
 cancel()+btn('runSuite',run.scripts.length?'确认在副本运行':'保存实测结果','play','primary'),true)
}
const labels=recs=>Object.fromEntries(recs.map(x=>[x.id,fmt(x.time)+' · '+x.title]))
export function comparison(){
 const list=s.p.baselines
 const selector=(key,label,id)=>field(label,'<select name="'+key+'">'+opts(labels(list),id)+'</select>')
 return head('成果对比','用真实截图、测试记录和同一单位的测量值对照变化。',btn('media','图片与 PDF','picture')+btn('newBaseline','保存当前成果','plus','primary'))+
 `<div class="stack">${list.length>1?`<section class="panel stack"><div class="grid2">${selector('before','改动前',list[1].id)}${selector('after','改动后',list[0].id)}</div><div class="actions">${btn('compareNow','对比这两次','branch','primary')}</div></section>`:empty('先留一份改动前的记录','修改前、验收后各保存一次，可以保留过程中的多次对照。')}
 <div class="grid2">${list.map(x=>`<section class="panel stack tight"><div class="between wrap"><h3>${esc(x.title)}</h3>${x.image?pill('有截图'):''}</div><p>${fmt(x.time,true)}　${esc(x.base.slice(0,8))}</p>
 ${x.partial?'<small>部分文件超出范围</small>':''}${x.report?'<div>'+link('report','查看回归',x.report)+'</div>':''}</section>`).join('')}</div></div>`
}
async function collect(){
 const files=(await api('media')).items.filter(x=>!x.pdf)
 const reports=s.p.reports.filter(x=>x.regression)
 show('保存当前成果','<div class="tip">保留最多 900 个可读取的项目文本文件，总计不超过 32 MB。可附上项目中的图片和本次回归结果。汇总和截图只存本机。</div>'+
 field('名称',input('resultTitle','','例如，改版前的首页',70))+field('功能说明',area('resultSummary','',3,'本次可见变化',2000))+
 field('项目内截图','<select name="resultImage">'+opts({'':'不附图片',...Object.fromEntries(files.map(x=>[x.name,x.name]))},'')+'</select>')+
 field('回归结果','<select name="resultReport">'+opts({'':'不附回归结果',...Object.fromEntries(reports.map(x=>[x.id,fmt(x.time)+' '+x.name]))},'')+'</select>')+
 '<details><summary>附加一项实测指标</summary><div class="grid2">'+field('指标',input('metric','','例如，首次打开',48))+field('数值',input('measured','','例如，350'))+field('单位',input('unit','','例如，ms',12))+'</div></details>',cancel()+btn('saveBaseline','保存到本机','check','primary'),true)
}
async function comparePanel(){
 const r=await api('compare',compareKeys)
 const panel=(x,label)=>`<section class="panel stack tight"><small>${label} · ${fmt(x.time,true)}</small><h3>${esc(x.title)}</h3>${x.src?'<img class="capture" src="'+esc(x.src)+'" alt="成果截图">':''}<p>${esc(x.summary||'未填说明')}</p>${x.partial?'<small>未包含超限文件</small>':''}</section>`
 const checked=x=>x===true?'通过':x===false?'失败':'待核对'
 show('两次成果对比',`<div class="grid2">${panel(r.before,'之前')}${panel(r.after,'之后')}</div>
 <h3>回归检查</h3>${r.checks.map(x=>'<div class="between wrap"><span>'+esc(x.name)+'</span><span>'+checked(x.before)+' → '+checked(x.after)+'　'+pill(x.label)+'</span></div>').join('')||'<p>没有附带可核对的检查。</p>'}
 <h3>测量记录</h3>${r.metrics.map(x=>'<div class="between wrap"><b>'+esc(x.name)+'</b><span>'+esc(x.before+' → '+x.after+' '+x.unit+'　变化 '+(x.delta>0?'+':'')+Number(x.delta.toPrecision(6)))+'</span></div>').join('')||'<p>没有同名同单位的测量值。</p>'}
 <h3>变动文件 · ${r.changes.length}</h3><div class="list">${r.changes.map(c=>'<div class="between wrap"><span>'+pill(c.kind)+' '+esc(c.name)+'</span>'+link('compareFile','查看差异',c.name)+'</div>').join('')}</div>`,btn('close','关闭'),true)
}
export function versionCard(){
 const r=s.p.stable
 return `<section class="panel between wrap"><div class="grow"><h3>稳定版本</h3><p>${r?esc(r.hash.slice(0,8)+' · '+r.title+(r.imported?' · 来自迁移记录，需本地复核':'')):'人工核对后，可在天工标记当前的本地提交。'}</p></div>
 <div class="actions">${btn('lineage','版本图','branch')}${btn('newBranch','新建分支','plus')}${btn('stable','标记稳定','check')}</div></section>`
}
async function gitGraph(){
 const v=await api('lineage')
 const list=v.history.map(x=>`<div class="commitRow"><div class="grow"><h3>${esc(x.title)}</h3><small>${esc(x.date)} · ${x.hash.slice(0,8)}${x.parents.length?'　源自 '+x.parents.map(k=>k.slice(0,8)).join('、'):'　初始版本'}</small>
 <div class="row wrap">${x.hash===v.head?pill('当前'):''}${x.hash===v.stable?.hash?pill('稳定'):''}${x.refs.map(pill).join('')}</div></div>
 ${link('historyDiff','看改动',x.hash)}</div>`).join('')
 show('本地版本图','<div class="tip">'+(v.conflicts.length?'需先解决冲突　'+esc(v.conflicts.map(x=>x.file).join('、')):'当前分支 '+esc(v.branch)+' · '+v.branches.length+' 个本地分支'+(v.truncated?'以上':'')+'。连线指向来源版本'+(v.more?'，只显示最近 80 次提交':'')+'。')+'</div><div class="historyMap"><svg class="commitGraph" aria-hidden="true"></svg><div class="commits">'+(list||'请先保存一个本地版本。')+'</div></div>',(s.version.desktop?btn('desktop','打开 GitHub Desktop','external'):'')+btn('close','关闭'),true)
 drawHistory(v.history,v.head)
}
export function deliveryCard(){
 return `<section class="panel between wrap"><div class="grow"><h2>准备交付</h2><p>核对当前版本、团队、回归和待办。所有文件都保存在本机。</p></div>${btn('prepareDelivery','核对交付清单','box','primary')}</section>`
}
async function shipment(){
 delivery={profile:val('profile'),summary:val('releaseNotes'),product:val('product')}
 const r=await api('shippingPlan',delivery)
 delivery.stamp=r.stamp
 show('交付前核对',`<div class="tip">${esc(r.branch)} · ${r.base.slice(0,8)||'未提交'}　${r.report?r.report.pass+' 项通过 · '+r.report.fail+' 项失败 · '+r.report.pending+' 项待核对':'当前版本尚未回归'}</div>
 <b>${esc(r.audit.label)} · 已扫描 ${r.audit.scanned} 个版本文件</b><p>${esc(r.summary)}</p>
 ${r.audit.blocked.concat(r.audit.notices).map(x=>'<p class="warn">'+esc(x.name)+' · '+esc(x.issues.join('、'))+'</p>').join('')}
 <details><summary>依赖与许可 · ${r.audit.dependencies.length} 项</summary><pre>${esc(r.audit.dependencies.join('\n'))}</pre></details>
 ${r.audit.manual.map(x=>'<p>□ '+esc(x)+'</p>').join('')}
 ${!r.reasons.length&&(r.audit.manual.length||r.audit.notices.length)?check('verifiedShipping','我已核对以上手动项目及成品内容'):''}<p>项目协作成员　${esc(r.members.join('、')||'无')}</p>
 ${r.reasons.length?'<h3>需要处理</h3><p class="warn">'+r.reasons.map(esc).join('<br>')+'</p><pre>'+esc(r.tasks.concat(r.blocked).join('\n'))+'</pre>':'<p>已满足打包条件。请核对源码范围和成品对应的版本。</p>'}
 <details><summary>Git 保存的文件 · ${r.names.length}</summary><pre>${esc(r.names.join('\n'))}</pre></details>
 ${r.product?'<p>附带 '+esc(r.product.name)+'<br>'+esc(r.product.hash)+'</p>':'<p>没有选择成品文件。打包只附源码和清单。</p>'}`,
 btn('prepareDelivery','返回')+btn('shipNotes','只存清单','','',r.stamp)+(r.reasons.length?'':btn('ship','生成本机交付包','box','primary',r.stamp)),true)
}
export async function qualityAction(a,k,refresh){
 switch(a){
 case 'editSuite':{
  const r=s.p.regression
  edit={scripts:r?.reviewRequired?[]:structuredClone(r?.scripts||[]),manual:structuredClone(r?.manual||[]),files:await api('testFiles')}
  suiteForm();break
 }
 case 'readScript':{
  updateEdit()
  edit.wait=await api('testSource',{file:val('addScript')})
  show('核对测试文件','<p>'+esc(edit.wait.name)+'</p><pre>'+esc(edit.wait.text)+'</pre><small>仅添加你信任的脚本。</small>',btn('suiteBack','返回')+btn('addToSuite','加入计划','plus','primary'),true);break
 }
 case 'suiteBack':suiteForm();break
 case 'addToSuite':edit.scripts.push({file:edit.wait.name,hash:edit.wait.hash,category:'功能'});suiteForm();break
 case 'removeScript':case 'removeManual':case 'addManual':
  updateEdit()
  if(a==='addManual')edit.manual.push({category:'界面',text:''})
  else edit[a==='removeScript'?'scripts':'manual'].splice(Number(k),1)
  suiteForm();$('.modalBody').scrollTop=$('.modalBody').scrollHeight;break
 case 'saveSuite':updateEdit();await api('regressionSet',{confirmed:true,manual:edit.manual,scripts:edit.scripts});close();await refresh();toast('已保存项目回归计划');break
 case 'suitePreview':run=await api('regressionPreview');renderSuite();break
 case 'runSuite':{
  const answers=run.manual.map((x,i)=>({id:x.id,ok:({pass:true,fail:false})[val('result'+i)]??null,info:val('proof'+i)}))
  const r=await api('regressionRun',{confirmed:true,stamp:run.stamp,answers})
  await refresh(true);reportPanel(r);break
 }
 case 'newBaseline':await collect();break
 case 'saveBaseline':{
  const metric=val('metric')?{name:val('metric'),value:val('measured')?Number(val('measured')):null,unit:val('unit')}:null
  await api('baseline',{title:val('resultTitle'),summary:val('resultSummary'),image:val('resultImage'),report:val('resultReport'),metric})
  close();await refresh();toast('已保存当前成果');break
 }
 case 'compareNow':compareKeys={before:val('before'),after:val('after')};await comparePanel();break
 case 'compareBack':await comparePanel();break
 case 'compareFile':show('文件差异 · '+k,diffHTML(await api('compareFile',{...compareKeys,name:k})),btn('compareBack','返回对比'),true);break
 case 'lineage':await gitGraph();break
 case 'newBranch':case 'stable':{
  const v=await api('version')
  if(!v.head||v.changes.length)throw Error('请先保存一个干净的本地版本')
  gitStart={branch:v.branch,base:v.head}
  const branch=a==='newBranch'
  show(branch?'新建本地分支':'标记稳定版本','<p>'+esc(v.branch)+'　'+v.head.slice(0,10)+'</p><p>'+(branch?'从这里建立并切换到一个新的本地分支。不会发布到 GitHub。':'请先核对当前提交。记录会保存在天工项目里，原有历史不变。')+'</p>'+
    field(branch?'分支名':'这版稳定在哪里',input('gitLabel','',branch?'feature/export':'例如，导出与重开测试通过',80)),
   cancel()+btn(branch?'createBranch':'setStable',branch?'创建并切换':'确认标记','check','primary'));break
 }
 case 'createBranch':case 'setStable':await api(a==='createBranch'?'branch':'stable',{...gitStart,confirmed:true,title:val('gitLabel'),name:val('gitLabel')});close();await refresh(true);break
 case 'prepareDelivery':
  show('准备本机交付包',field('交付用途','<select name="profile">'+opts({personal:'本机自用',trial:'给别人试用',source:'开源准备'},'personal')+'</select>')+field('功能变化与问题修复',area('releaseNotes',s.p.flows.find(x=>x.merged&&!x.undone&&!x.imported)?.approved||'',4,'概括可以验证的变化',2600))+
  field('可选成品路径',input('product','','例如，dist/我的应用.zip',230))+'<small>可附带项目 dist、out、artifacts 或 release 内已构建好的成品。这里只复制文件，不运行构建命令。请先检查敏感资料和分发授权。</small>',cancel()+btn('shipView','预览范围','file','primary'));break
 case 'shipView':await shipment();break
 case 'shipNotes':case 'ship':{
  const r=await api('deliver',{...delivery,verified:checked('verifiedShipping'),confirmed:true,stamp:k,full:a==='ship'})
  await refresh()
  show(r.name,'<pre>'+esc(r.folder)+'</pre><h3>已保存的文件</h3>'+r.entries.map(x=>'<p>'+esc(x.name)+'<br><small>'+esc(x.sha256)+'</small></p>').join(''),btn('artifact','打开位置','folder','',r.id)+btn('close','完成','','primary'));break
 }
 default:return false
 }
 return true
}
