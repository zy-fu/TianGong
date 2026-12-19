import {btn,link,state as s} from './base.js'
import {icon} from './icons.js'

// 纯前端演示，不导入项目中的可执行代码。与示例模块的所有勾选组合由离线测试核对。
const roles=[
 ['01','branch','功能开发','Qoder','reading.mjs','计算剩余阅读时间','过滤无效书目，只合计未读完的条目。'],
 ['02','test','边界测试','WorkBuddy Code','reading.test.mjs','用 7 个例子验证统计','覆盖空清单、重复标题、异常时长和原数据保护。'],
 ['03','shield','最终验收','你','本地预览','确认交付是否符合预期','勾选一本书，核对剩余时间，再决定是否验收。']
]
const books=[['沿岸灯塔',20],['山谷来信',35],['午后观测手册',15]]
const labels=['看分工','试功能','做决定']
let stage=0,selected=0,mask=1,accepted=false
export function tourAction(a,k){
 if(a==='tourHide'){s.tourVisible=false;return}
 if(a==='tourReset'||a==='tourOpen'){stage=selected=0;mask=1;accepted=false;s.tourVisible=true;return}
 if(a==='tourRole'&&roles[k])selected=Number(k)
 if(a==='tourStep'&&labels[k]){stage=Number(k);selected=stage}
 if(a==='tourBook'&&books[k]){mask^=1<<Number(k);accepted=false}
 if(a==='tourFinish'&&stage===2)accepted=true
}
function assignment(){
 const item=roles[selected]
 return `<section class="tourDeck" aria-label="纸舟分工">${roles.map(([num,ic,title,member,file],i)=>
  `<button class="tourRole" data-act="tourRole" data-id="${i}" aria-pressed="${i===selected}">
   <span class="between"><span class="tourIcon">${icon(ic,21)}</span><small>${num} / 03</small></span>
   <strong>${title}</strong><span>${member}</span><code>${file}</code></button>`).join('')}</section>
  <div class="tourBottom panel between wrap"><div><small>交付要求　/　${item[2]}</small><h3>${item[5]}</h3><p>${item[6]}</p></div>
   ${btn('tourStep','试用阅读清单','next','primary','1')}</div>`
}
function tryIt(){
 const remaining=books.filter((_,i)=>!(mask&(1<<i)))
 const total=remaining.reduce((n,b)=>n+b[1],0)
 return `<div class="tourSplit"><section class="panel stack tight"><div class="between"><h3>阅读清单</h3><small>点击切换已读</small></div>${books.map(([title,time],i)=>{
  const done=!!(mask&(1<<i))
  return `<button data-act="tourBook" data-id="${i}" aria-pressed="${done}" class="tourBook"><span class="markDone">${done?icon('check',15):''}</span><span class="grow">${title}</span><small>${done?'已读完':time+' 分钟'}</small></button>`
 }).join('')}</section>
 <section class="panel tourStats"><small>预计还需阅读</small><div aria-live="polite"><b>${total}</b> 分钟</div><progress value="${books.length-remaining.length}" max="3"></progress><p>已读完 ${books.length-remaining.length} 本　·　还剩 ${remaining.length} 本</p></section></div>
 <div class="tourBottom between wrap"><p>读完一本书后，它的时长应从总数中扣除。</p>${btn('tourStep','查看测试结果','test','primary','2')}</div>`
}
function review(){
 return `<section class="panel stack">
 <div class="between wrap"><h3>${accepted?'模拟验收完成':'纸舟 · 验收单'}</h3><span class="pill live">示例测试　7 / 7 通过</span></div>
 <p>随附测试包含空输入、完成状态、无效条目、异常时长、重复标题和原数据保护。这里展示随版本提供的结果，未在你的电脑上执行脚本。</p>
 <div class="tip">${accepted?'已完成演示。实际项目还需确认文件差异和写入范围，之后再自行决定是否提交。':'如果书目已读完，统计结果应该是 0 分钟。你可以返回试用，再决定是否通过。'}</div>
 <div class="between wrap"><small>演示操作不会写入项目，不会提交到 Git。</small><div class="actions">${accepted?link('tourReset','再看一次')+btn('add','添加我的项目','plus','primary'):link('tourStep','返回试用','1')+btn('tourFinish','模拟验收通过','check','primary')}</div></div></section>`
}
export function tour(){
 return `<div class="stack tour"><section class="hero tourHero"><div class="heroBody"><div class="eyebrow">天工 4.0　/　离线体验</div>
 <h1>纸舟阅读清单</h1><p>两位 AI 分工协作，由你核对结果。</p>
 <div class="actions">${btn('add','添加我的项目','plus','primary')}${btn('tourHide','进入工作台','home','small')}</div></div></section>
 <div class="between wrap tourHead"><h2>一轮协作怎么完成</h2><nav class="tourSteps" aria-label="演示步骤">${labels.map((name,i)=>btn('tourStep',String(i+1)+'　'+name,'','',String(i),'aria-pressed="'+(i===stage)+'"')).join('')}</nav></div>
 ${[assignment,tryIt,review][stage]()}
 <div class="between wrap"><small class="row">${icon('shield',16)} 演示分工与本机成员分开显示，体验过程不调用 AI。</small>${link('nav','查看本机成员','members')}</div></div>`
}
