import {$,$$,area,btn,check,checked,confirmBox,esc,field,input,opts,picked,state as s,val,who,api,toast} from './base.js'

export function attachmentChoices(d){
 const list=(s.p.memory||[]).filter(x=>!x.archived&&(!x.expires||x.expires>Date.now()))
 if(!list.length)return ''
 return `<details class="memoryChoice" ${d.memory?.length?'open':''}><summary>选择项目记忆 · ${list.length} 条</summary><p>仅附上本次勾选的内容。</p><div class="list">${list.map(x=>`<label class="checkbox"><input type="checkbox" name="memory" value="${x.id}" ${d.memory?.includes(x.id)?'checked':''}><span>${esc((x.star?'★ ':'')+x.type+'　'+x.text)}</span></label>`).join('')}</div></details>`
}
export function buildSettings(d){
 const team=Object.values(s.team).filter(m=>m.enabled&&m.auto&&m.key!=='codex'&&!m.limit?.blocked)
 const b=d.build||{}
 const chosen=b.developer||team.find(m=>m.key==='qoder')?.key||team[0]?.key
 const review=b.reviewers||[team.find(m=>m.key==='grok'&&m.key!==chosen)?.key||team.find(m=>m.key!==chosen&&!(m.modelPolicy==='flash'&&s.team[chosen]?.modelPolicy==='flash'))?.key||team.find(m=>m.key!==chosen)?.key]
 const roles=Object.fromEntries(team.map(m=>[m.key,m.name]))
 const pick=(k,v,optional=false)=>`<select name="${k}">${opts(optional?{'':'不安排',...roles}:roles,v)}</select>`
 const js=d.files.filter(n=>/\.[mc]?js$/i.test(n))
 const test=b.test||{}
 return `<div id="buildSettings" class="stack">
 <div class="tip"><b>Codex 规划 → 一人开发 → 天工检查 → 独立审查 → Codex 汇总</b><p>只生成草稿，等你验收。请选定允许修改的文件，或在下方新增路径。</p></div>
 <div class="grid2">${field('开发成员',pick('developer',chosen))}${field('设计建议 · 可选',pick('designer',b.designer||'',true))}</div>
 <div class="stack tight"><b>独立审查 · 选 1 至 3 位</b><div class="row wrap">${team.map(m=>`<label class="checkbox"><input name="reviewer" type="checkbox" value="${m.key}" ${review.includes(m.key)?'checked':''}>${esc(m.name)}</label>`).join('')}</div></div>
 <details class="buildTest" ${test.fn||b.tester?'open':''}><summary>自动验算 JavaScript 函数 · 可选</summary>
 <div class="stack"><p>适用于单文件、无外部依赖的同步函数。填写函数名后，安排一位测试成员出题，或自己填写样例。只在单独的 JS 引擎中执行该文件。</p>
 <div class="grid2">${field('函数所在文件',`<select name="testFile">${opts(js.length?Object.fromEntries(js.map(n=>[n,n])):{'':'请先选择 JS 文件'},test.name)}</select>`)}${field('函数名',input('testFn',test.fn||'','例如 totalMinutes',80))}</div>
 ${field('设计测试用例',pick('tester',b.tester||'',true))}
 ${field('自定样例 · JSON 数组',area('examples',d.rawExamples??(test.cases?.length?JSON.stringify(test.cases):''),3,'[{"args":[2,3],"expect":5}]',9000))}
 <small>例如上面的样例会用 2 和 3 调用函数，预期返回 5。没有配置时，使用基础检查和审查。</small></div></details>
 <div class="between wrap">${check('repair','失败时允许一次返工和复审',b.repair!==false)}<b class="ink" id="estimate"></b></div>
 <p id="buildWarning" class="warn"></p></div>`
}
export function budgetUpdate(){
 if(!$('#buildSettings'))return
 const developer=val('developer'),designer=val('designer'),tester=val('tester')
 const rev=picked('reviewer')
 const keys=[developer,designer,tester,...rev].filter(Boolean)
 const count=2+keys.length+(checked('repair')?rev.length+1:0)
 $('#estimate').textContent='最多 '+count+' 次调用'
 const error=!developer||!rev.length||rev.length>3?'请安排开发者和 1 至 3 位审查人。':new Set(keys).size<keys.length?'开发者、设计、测试、审查需各自独立。':count+s.p.used>s.p.dailyCap?'本项目今日上限不足，请减少调用或调整设置。':''
 $('#buildWarning').textContent=error
 $('#buildWarning').hidden=!error
}
export function readBuild(d,submit){
 d.memory=picked('memory')
 if(d.kind!=='build'){delete d.build;return}
 const fn=val('testFn'),name=val('testFile')
 d.rawExamples=val('examples')
 let cases=[]
 if(d.rawExamples)try{cases=JSON.parse(d.rawExamples)}catch{if(submit)throw Error('请检查测试样例的 JSON 格式')}
 if(submit&&(d.rawExamples||val('tester'))&&!fn)throw Error('请填写需要验算的函数名')
 if(submit&&(!Array.isArray(cases)||fn&&!name))throw Error('请先选择测试用的 JS 文件，并用数组填写样例')
 d.build={developer:val('developer'),designer:val('designer'),tester:val('tester'),reviewers:picked('reviewer'),repair:checked('repair'),test:{fn,name,cases}}
}
export function retryChoice(){
 return field('若服务明确提示限额',`<select name="retryMinutes">${opts({'0':'保存进度，等我确认','15':'至少 15 分钟后仅续办一次','60':'至少 1 小时后仅续办一次','300':'至少 5 小时后仅续办一次'},'0')}</select>`)+'<small>启用后本轮最多再调用一次，以较晚的服务提示为准。保持天工运行，暂停期间不会发出。</small>'
}
export function buildNote(t){
 const g=t.guide
 if(!g)return ''
 return `<div class="tip"><strong>自动开发 · 最多 ${g.max} 次调用</strong><p>${g.roles.map(r=>esc(r.label+'　'+r.name+(!t.started&&s.team[r.who]?.modelLabel?'（'+s.team[r.who].modelLabel+'）':'')+' × '+r.count)).join('　·　')}</p><p>${g.repair?'允许一次返工与复审。':'发现问题立即停止。'}${g.test?'将在独立引擎验算 '+esc(g.test.fn)+'。':'本轮进行基础检查与代码审查。'}</p>${(g.warnings||[]).map(x=>'<p class="warn">'+esc(x)+'</p>').join('')}</div>`
}
export function confirmBuild(t){
 const text=buildNote(t)+'<p>以下目标、文件和勾选的项目记忆会交给本轮列出的成员。成员的计划、答复、代码草稿和本机检查结果会在本轮按分工传递。天工不会替你写入项目、提交或发布。</p>'+
 retryChoice()+'<details open><summary>发出的首条指令和选中资料</summary><pre>'+esc(t.full)+'</pre></details>'
 confirmBox('确认自动开发',text,'确认并开始','doSend',t.id,'task',t.id,true)
}
export async function recommend(){
 const query=val('goal'),kind=val('kind')
 const r=await api('suggest',{goal:query,kind,files:picked('file')})
 if(query!==val('goal')||kind!==val('kind')||!$('#advice'))return
 if(!r.key){toast(r.why,true);return}
 for(const el of $$('[name="members"]'))el.checked=el.value===r.key
 const matches=$$('[name="memory"]').filter(el=>r.memory.includes(el.value))
 for(const el of $$('[name="memory"]'))el.closest('label').classList.toggle('matched',matches.includes(el))
 if(matches.length)$('.memoryChoice').open=true
 const previous=r.reuse.map(id=>s.p.tasks.find(t=>t.id===id)?.title).filter(Boolean)
 $('#advice').textContent=who(r.key)+' · '+r.complexity+' · '+r.why+(matches.length?' 高亮了 '+matches.length+' 条相关记忆，只有你勾选才会带入。':'')+(previous.length?' 可能可复用的交付　'+previous.join('、'):'')
}
