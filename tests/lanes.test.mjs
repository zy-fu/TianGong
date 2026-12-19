import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
import {fixture,until,answer,externalExample} from './helpers.mjs'
import {git,version} from '../lib/git.mjs'
import {setTimeout as wait} from 'node:timers/promises'
import {Store} from '../lib/store.mjs'
const code=(who,file,more={})=>({who,kind:'code',title:file,files:[file],goal:'完成 '+file,needs:[],...more})
const audit=(...needs)=>({who:'codex',kind:'review',title:'独立检查',goal:'请复核',files:[],needs})
const pair=()=>[code('qoder','sum.js',{important:true}),code('deepseek','extra.js'),audit('N1','N2')]
const create=(api,nodes=pair())=>api('flowPlan',{title:'两个功能',nodes})
const launch=(api,f)=>api('flowStart',{id:f.id,stamp:f.stamp,confirmed:true})
const state=async api=>(await api('state')).p.flows[0]
const finish=async(api,queue)=>{await until(()=>!queue.jobs.size&&!queue.wait.length,20000);return state(api)}
const update=async(api,mode,node,extra={})=>{
 const f=await state(api)
 return api('flowAdjust',{id:f.id,stamp:f.stamp,node,mode,confirmed:true,...extra})
}
const response=(m)=>m.key==='codex'?'{"ok":true,"summary":"已核对，仍需实测。"}':m.key==='qoder'?answer('sum.js','export const sum=(a,b)=>Number(a)+Number(b)\n'):answer('extra.js','export const extra=true\n')
test('真实 Git 分支副本并发、后置复核、确认合并及还原。单任务入口无法越过大厅',async t=>{
 let running=0,peak=0
 const sent=[]
 const {p,queue,api}=await fixture(t,{repo:true,worker:async(d,m,prompt)=>{
  peak=Math.max(peak,++running)
  await wait(80);running--;sent.push({who:m.key,prompt})
  return response(m)
 }})
 const f=await create(api)
 await assert.rejects(api('send',{ids:[f.nodes[0].task]}),/协作大厅/)
 await assert.rejects(api('flowStart',{id:f.id,confirmed:true,stamp:'stale'}),/变化/)
 assert.equal(sent.length,0)
 await launch(api,f)
 const result=await finish(api,queue)
 assert.equal(peak,2);assert.equal(sent.length,3,JSON.stringify(result.nodes.map(n=>[n.status,n.result])))
 assert.equal(sent.at(-1).who,'codex')
 assert.match(sent.at(-1).prompt,/Number\(a\)/)
 assert.equal(result.progress.percent,100)
 const lanes=result.nodes.filter(x=>x.kind==='code')
 assert.notEqual(lanes[0].folder,lanes[1].folder)
 for(const n of lanes){
  assert.equal((await git(n.folder,['remote'])).trim(),'')
  assert.notEqual(n.commit,f.base);assert.ok(fs.existsSync(path.join(n.folder,'.git')))
 }
 assert.equal((await version(p)).changes.length,0)
 await assert.rejects(api('apply',{t:f.nodes[0].task}),/大厅/)
 const diff=await api('flowDiff',{id:f.id})
 assert.equal(diff.files.length,2)
 const b={id:f.id,stamp:diff.stamp,confirmed:true,reason:'已核对'}
 await assert.rejects(api('flowMerge',b),/核对/)
 await assert.rejects(api('flowMerge',{...b,verified:true,stamp:'stale'}))
 const r=await api('flowMerge',{...b,verified:true})
 assert.equal(r.count,2);assert.equal((await version(p)).changes.length,2)
 await assert.rejects(api('flowMerge',{...b,verified:true}))
 const plan=await api('restorePreview',{point:r.point})
 const undo=await api('restore',{point:r.point,confirmed:true,digest:plan.digest})
 assert.equal((await version(p)).changes.length,0)
 assert.ok((await state(api)).undone)
 assert.ok(p.tasks.filter(t=>t.code).every(t=>t.draft.reverted&&!t.draft.applied))
 const redo=await api('restorePreview',{point:undo.point})
 await api('restore',{point:undo.point,digest:redo.digest,confirmed:true})
 assert.ok(!(await state(api)).undone)
 assert.ok(p.tasks.filter(t=>t.code).every(t=>!t.draft.reverted&&t.draft.applied))
})
test('提交前修改原文件或独立副本都会挡住整批写入',async t=>{
 const {p,queue,api}=await fixture(t,{repo:true,worker:async(d,m)=>response(m)})
 const f=await create(api,pair().map(x=>({...x,important:false})).slice(0,2))
 await launch(api,f);const r=await finish(api,queue)
 const plan=await api('flowDiff',{id:f.id})
 const args={id:f.id,confirmed:true,stamp:plan.stamp,reason:'核对'}
 const sum=path.join(p.folder,'sum.js'),original=fs.readFileSync(sum)
 fs.writeFileSync(sum,'//用户的修改')
 await assert.rejects(api('flowMerge',args),/未提交/)
 assert.equal(fs.readFileSync(sum,'utf8'),'//用户的修改')
 assert.ok(!fs.existsSync(path.join(p.folder,'extra.js')))
 fs.writeFileSync(sum,original)
 fs.writeFileSync(path.join(r.nodes[1].folder,'extra.js'),'//副本修改')
 await assert.rejects(api('flowMerge',args),/副本/)
 assert.equal((await version(p)).changes.length,0)
})
test('不能同文件派两人、取消关键审查、同模型互审或让循环依赖进入派工',async t=>{
 const {api,p,queue}=await fixture(t,{repo:true})
 queue.all.codebuddy={method:'buddy-code',key:'codebuddy',role:'协助',name:'WorkBuddy Code'}
 await assert.rejects(create(api,[code('qoder','x.js'),code('deepseek','X.js')]),/一位写入/)
 await assert.rejects(create(api,pair().slice(0,2)),/独立审查/)
 await assert.rejects(create(api,[pair()[0],{...audit('N1'),who:'codebuddy'}]),/相同模型/)
 await assert.rejects(create(api,[code('qoder','a.js',{needs:['N2']}),code('deepseek','b.js',{needs:['N1']})]),/环/)
 assert.equal(p.tasks.length,0)
})
test('暂停后续派发、可选跳过、审查退回后需人工确认返工',async t=>{
 let ok=false;let count=0;let release;let latestReview=''
 const gate=new Promise(r=>release=r)
 const {p,api,queue}=await fixture(t,{repo:true,worker:async(d,m,prompt)=>{
  if(m.key==='codex')latestReview=prompt
  count++;await gate
  if(m.key==='codex'&&!ok)return '{"ok":false,"summary":"需补说明"}'
  return response(m)
 }})
 const f=await create(api,[pair()[0],audit('N1'),{kind:'note',title:'记录',who:'deepseek',files:[],goal:'总结',needs:['N2'],optional:true}])
 await update(api,'skip','N3')
 await launch(api,await state(api));await api('pause',{pause:true});release()
 await until(()=>!queue.jobs.size,10000)
 assert.equal(count,1)
 await api('pause',{pause:false});let r=await finish(api,queue)
 assert.equal(r.nodes[1].status,'需人工核对')
 assert.equal(r.nodes[1].reviewKind,'unresolved')
 await assert.rejects(api('flowDiff',{id:f.id}))
 ok=true
 await update(api,'rework','N1',{reason:'补充说明'})
 r=await state(api)
 assert.equal(count,2);assert.equal(r.authorized,false)
 assert.equal(r.nodes[2].status,'已跳过')
 await launch(api,await state(api));r=await finish(api,queue)
 assert.equal(r.progress.percent,100);assert.equal(count,4)
 assert.match(latestReview,/修改要求：补充说明/)
 assert.ok(p.tasks.some(t=>t.superseded))
})
test('未发任务可改派，停止保留证据，重启不重发',async t=>{
 const {p,dir,api,queue}=await fixture(t,{repo:true,worker:async(d,m,prompt,{signal})=>new Promise(r=>signal.addEventListener('abort',()=>r('停止'),{once:true}))})
 const f=await create(api,[code('qoder','sum.js')])
 await update(api,'edit','N1',{goal:'改派新目标',who:'deepseek',reason:'改派验证'})
 const next=await state(api)
 assert.equal(next.nodes[0].who,'deepseek')
 await assert.rejects(launch(api,f))
 await launch(api,next)
 await api('stop',{t:next.nodes[0].task});await finish(api,queue)
 assert.equal((await state(api)).nodes[0].status,'已停止')
 await update(api,'close')
 assert.ok((await state(api)).closed)
 assert.equal(p.usage.length,1)
 const local=new Store(dir,[])
 assert.equal(local.get(p.id).usage.length,1);local.close()
})
test('本地分支、版本图和稳定标记，拒绝重名分支和脏工作目录',async t=>{
 const {p,api}=await fixture(t,{repo:true})
 const v=await api('version')
 const cfg={base:v.head,branch:v.branch,name:'开发/模块A',confirmed:true}
 await assert.rejects(api('branch',{...cfg,confirmed:false}))
 await api('branch',cfg)
 assert.equal((await api('lineage')).branches.length,2)
 const mark={...cfg,branch:cfg.name,title:'里程碑'}
 await assert.rejects(api('branch',mark))
 await api('stable',mark)
 assert.equal((await api('state')).p.stable.hash,v.head)
 fs.writeFileSync(path.join(p.folder,'other.js'),'')
 await assert.rejects(api('stable',mark),/未提交/)
 assert.equal((await git(p.folder,['remote'])).trim(),'')
})
test('合并后数据库登记失败自动回滚，重启后半批写入需人工核对',async t=>{
 const {p,api,queue,store}=await fixture(t,{repo:true,worker:async(d,m)=>response(m)})
 const f=await create(api,[code('qoder','sum.js'),code('deepseek','extra.js')])
 await launch(api,f);await finish(api,queue)
 const diff=await api('flowDiff',{id:f.id})
 const b={id:f.id,confirmed:true,stamp:diff.stamp,verified:true,reason:'注入一次登记异常'}
 const save=store.save.bind(store)
 let pending
 store.save=q=>{
  if(q.pendingMerge)pending=structuredClone(q.pendingMerge)
  if(q.flows?.[0]?.merged)throw Error('模拟落库失败')
  save(q)
 }
 await assert.rejects(api('flowMerge',b),/落库/)
 store.save=save
 assert.equal(p.flows[0].merged,undefined)
 assert.equal(p.pendingMerge,undefined)
 assert.equal((await version(p)).changes.length,0)
 assert.ok(!p.tasks.some(t=>t.draft?.applied))
 p.pendingMerge=pending
 fs.writeFileSync(path.join(p.folder,'sum.js'),p.tasks.find(t=>t.who==='qoder').draft.files[0].text)
 await assert.rejects(api('flowMerge',b),/中断/)
 const r=await api('recoveryPreview')
 assert.equal(r.changes.length,1)
 await api('recovery',{digest:r.digest,confirmed:true})
 assert.equal((await version(p)).changes.length,0)
 await api('flowMerge',b)
 assert.equal((await version(p)).changes.length,2)
})
test('独立任务仍在进行时不允许整轮调整，新指令不能夹在旧授权里',async t=>{
 let go
 const blocking=new Promise(r=>go=r)
 const {api,queue}=await fixture(t,{repo:true,worker:async(d,m)=>{await blocking;return response(m)}})
 const f=await create(api,[pair()[0],audit('N1')])
 await launch(api,f)
 try{await assert.rejects(update(api,'edit','N2',{reason:'另换目标'}),/本轮正在运行/)}
 finally{go()}
 await finish(api,queue)
})
test('已拟定的开发范围不能从普通派工重叠发送，结束后释放',async t=>{
 const {api,p,queue}=await fixture(t,{repo:true,worker:async(d,m)=>response(m)})
 await create(api,[code('deepseek','sum.js')])
 const group=await api('create',{kind:'code',title:'另一轮',goal:'修改同一份代码',members:['qoder'],files:['sum.js']})
 const ids=p.tasks.filter(x=>x.group===group).map(x=>x.id)
 await assert.rejects(api('send',{ids}),/协作大厅.*同一文件/)
 assert.equal(p.usage.length,0)
 await update(api,'close')
 await api('send',{ids});await finish(api,queue)
 assert.equal(p.usage.length,1)
})
test('省额度模式中途失败，尚未发出的独立任务退回待派发，不能自动消耗下一次额度',async t=>{
 const {api,p,queue}=await fixture(t,{repo:true,worker:async()=>{throw Error('模拟超时')}})
 p.mode='省额度'
 const f=await create(api)
 await launch(api,f)
 const r=await finish(api,queue)
 assert.deepEqual(r.nodes.map(n=>n.status),['失败','待派发','待派发'])
 assert.equal(r.authorized,false)
 assert.equal(p.usage.length,1)
 await api('pause',{pause:false})
 assert.equal(p.usage.length,1)
})
test('加密迁移带走分工图和证据，清除授权和副本位置，历史工单不可重发或合并',async t=>{
 const {api,p,queue,store}=await fixture(t,{repo:true,worker:async(d,m)=>response(m)})
 const f=await create(api,[pair()[0],audit('N1')])
 await launch(api,f)
 const done=await finish(api,queue)
 const {external,dispose}=externalExample();t.after(dispose)
 fs.copyFileSync(path.join(p.folder,'sum.js'),path.join(external,'sum.js'))
 const pass='本地测试用的临时加密口令'
 const {file}=await api('pack',{confirmed:true,pass})
 const b={file,pass,folder:external}
 const preview=await api('unpackPreview',b)
 assert.equal(preview.flows,1)
 const key=await api('unpack',{...b,confirmed:true,stamp:preview.stamp,acknowledge:true})
 const restored=store.get(key)
 assert.ok(restored.pause&&restored.flows[0].closed)
 assert.equal(restored.flows[0].authorized,false)
 const summary=(await api('state',{p:key})).p
 const r=summary.flows[0]
 assert.equal(r.nodes[0].commit,done.nodes[0].commit)
 assert.deepEqual(r.nodes[1].needs,['N1'])
 assert.equal(r.nodes[0].folder,undefined)
 assert.ok(r.imported)
 assert.deepEqual(r.warnings,done.warnings)
 assert.equal(r.progress.percent,100)
 assert.equal(summary.reports.length,p.reports.length)
 await api('pause',{p:key,pause:false})
 await assert.rejects(api('flowStart',{p:key,id:r.id,stamp:r.stamp,confirmed:true}))
 await assert.rejects(api('flowMerge',{p:key,id:r.id,stamp:r.stamp,confirmed:true}))
 await assert.rejects(api('send',{p:key,ids:[r.nodes[0].task]}))
 assert.equal(restored.usage.length,2)
})
test('切换模型偏好不会改变已交付代码的来源，也不能让同一 Flash 审查关键改动',async t=>{
 const {api,queue}=await fixture(t,{repo:true,worker:async(d,m)=>response(m)})
 queue.all.codebuddy={method:'buddy-code',key:'codebuddy',role:'协助',name:'WorkBuddy Code'}
 const f=await create(api,[pair()[0],audit('N1')])
 await launch(api,f)
 await finish(api,queue)
 await api('member',{who:'qoder',role:'开发',enabled:true,modelPolicy:'native'})
 await assert.rejects(update(api,'rework','N2',{who:'codebuddy',reason:'换一个通道再看'}),/相同模型/)
 const after=await state(api)
 assert.equal(after.nodes[0].model,'DeepSeek Flash')
 assert.equal(after.nodes[1].who,'codex')
})

test('4.0 · 审查回执分清主项目与开发分支，复审按需附证据并随上游重做失效',async t=>{
 const prompts=[]
 const {p,api,queue}=await fixture(t,{repo:true,worker:async(d,m,prompt)=>{
  if(m.key!=='codex')return response(m)
  prompts.push(prompt)
  return JSON.stringify({ok:prompts.length>1,summary:'完整性复核'})
 }})
 const f=await create(api)
 await launch(api,f)
 let r=await finish(api,queue)
 assert.equal(r.nodes[2].status,'需人工核对')
 assert.match(prompts[0],/node --check/)
 assert.match(prompts[0],/不代表已运行项目测试/)
 assert.match(prompts[0],/未亲自跑测试/)
 assert.match(prompts[0],/"pending":\[\]/)
 assert.match(prompts[0],/已保存到开发分支/)
 assert.match(prompts[0],/"sha256":"[a-f0-9]{64}"/)
 assert.doesNotMatch(prompts[0],/改动未落盘/)
 const detail=await api('record',{name:'本机验算',text:'三组样例验证通过，核对关键边界。',result:'pass'})
 const suspect=await api('record',{name:'不应转发',text:'password = "'+'x'.repeat(21)+'"',result:'pass'})
 const opts={id:f.id,node:'N3'}
 await assert.rejects(api('reviewEvidence',{...opts,report:suspect.id}),/凭据/)
 const view=await api('reviewEvidence',{...opts,report:detail.id})
 await update(api,'rework','N3',{reason:'复核实际代码',report:detail.id})
 r=await state(api)
 assert.equal(r.nodes[2].proof.hash,view.hash)
 assert.equal(prompts.length,1)
 await launch(api,r)
 r=await finish(api,queue)
 assert.equal(prompts.length,2)
 assert.ok(prompts[1].includes(view.text))
 assert.equal(p.usage.at(-1).files.length,2)
 assert.equal(p.usage.at(-1).proof,view.hash)
 assert.ok(!prompts[1].includes('不应转发'))
 await update(api,'rework','N1',{reason:'更改上游约定'})
 assert.equal((await state(api)).nodes[2].proof,undefined)
})

test('同一版本只允许带新依据补审一次，改派不重置次数，实际修复后可重新审查',async t=>{
 const prompts=[]
 let fixed=false
 const {api,p,queue}=await fixture(t,{repo:true,worker:async(d,m,prompt)=>{
  if(m.key==='qoder')return answer('sum.js',fixed?'export function sum(a,b){return a+b}\n':'export function sum(a,b){return (a||1)+b}\n')
  prompts.push(prompt)
  if(fixed)return JSON.stringify({ok:true,summary:'已修复。合并后再跑项目回归。',issues:[],pending:['验收前核对零值']})
  return JSON.stringify({ok:false,summary:'零值计算错误',issues:[{file:'sum.js',trigger:'a 为 0 时',impact:'错误地把零替换为一'}]})
 }})
 const f=await create(api,[pair()[0],audit('N1')])
 await launch(api,f)
 let r=await finish(api,queue)
 assert.equal(r.nodes[1].status,'待返工')
 assert.equal(r.nodes[1].reviewKind,'defect')
 const opt={reason:'更改说明',who:'deepseek'}
 await assert.rejects(update(api,'rework','N2',opt),/补充新的本机报告/)
 assert.equal((await state(api)).nodes[1].task,r.nodes[1].task)
 assert.equal(p.usage.length,2)
 const report=await api('record',{name:'本机记录',text:'手动核对第一版数据',result:'pass'})
 await update(api,'rework','N2',{...opt,report:report.id})
 await launch(api,await state(api))
 r=await finish(api,queue)
 assert.match(prompts[1],/唯一一次补充复核/)
 assert.equal(r.nodes[1].reviewLocked,true)
 assert.equal(r.nodes[1].status,'待返工')
 const another=await api('record',{name:'不同记录',text:'再次核对',result:'pass'})
 await assert.rejects(update(api,'rework','N2',{reason:'再问一次',report:another.id}),/已审查两次/)
 await assert.rejects(api('flowDiff',{id:f.id}))
 assert.equal(p.usage.length,3)
 fixed=true
 await update(api,'rework','N1',{reason:'修复零值'})
 await launch(api,await state(api))
 r=await finish(api,queue)
 assert.equal(prompts.length,3)
 assert.equal(r.nodes[1].reviewLocked,false)
 assert.equal(r.nodes[1].status,'已审查')
 const diff=await api('flowDiff',{id:f.id})
 assert.ok(diff.pending.some(x=>x.includes('验收前核对零值')))
 await assert.rejects(api('flowMerge',{id:f.id,stamp:diff.stamp,reason:'没有确认实测',confirmed:true}),/核对/)
 assert.equal((await version(p)).changes.length,0)
})
