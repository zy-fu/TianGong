import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture,until,answer} from './helpers.mjs'
import {runExamples} from '../lib/examples.mjs'
import {InputError} from '../lib/core.mjs'
import fs from 'node:fs'
import path from 'node:path'

const setup={kind:'build',members:[],files:['sum.js'],goal:'数字相加',build:{developer:'qoder',reviewers:['deepseek'],test:{name:'sum.js',fn:'sum',cases:[{args:[1,3],expect:4}]}}}
const defect={file:'sum.js',trigger:'当首参数为零',impact:'零值被替换，求和错误'}
const reply=ok=>JSON.stringify({pass:ok,issues:ok?[]:[defect],summary:ok?'正确':'需要修复'})
const start=(api,t)=>api('send',{ids:[t.id],confirmedBuild:true})
test('自动开发只在确认后开始，独立验算、限定返工、复核、汇总并等候人审',async t=>{
 const calls=[]
 const {api,p,make,queue}=await fixture(t,{worker:async(d,m,prompt)=>{
  calls.push(m.key)
  if(m.key==='qoder')return answer('sum.js',calls.length===2?'export function sum(a,b){return a-b}':'export function sum(a,b){return a+b}')
  if(m.key==='deepseek')return reply(true)
  return '本地模拟答复'
 }})
 const task=await make(setup)
 await assert.rejects(api('send',{ids:[task.id]}),/自动开发范围/)
 assert.equal(calls.length,0)
 await start(api,task);await until(()=>!queue.jobs.size,11000)
 assert.equal(task.halted,undefined)
 assert.deepEqual(calls,['codex','qoder','qoder','deepseek','codex'])
 const final=p.tasks.find(x=>x.status==='待验收')
 assert.ok(final.reviewed)
 assert.equal(p.reports.length,2);assert.equal(p.reports[1].fail,1);assert.equal(p.reports[0].fail,0)
 assert.equal(p.reports[0].items.find(x=>x.example).ok,true)
 assert.equal(fs.existsSync(path.join(p.folder,'sum.js')),false)
 await assert.rejects(api('apply',{t:final.id,key:final.draft.key}))
 await api('review',{t:final.id,ok:true,reason:'已核对'})
 await api('apply',{t:final.id,key:final.draft.key})
 assert.match(fs.readFileSync(path.join(p.folder,'sum.js'),'utf8'),/a\+b/)
})
test('具体缺陷只返工一次，代码未变不再复审，保留证据且不能写入',async t=>{
 let n=0,audits=0
 const {api,p,make,queue}=await fixture(t,{worker:async(d,m)=>{
  if(m.key==='qoder'){n++;return answer('sum.js','export function sum(a,b){return (a||1)+b}')}
  if(m.key==='deepseek'){audits++;return reply(false)}
  return '规划'
 }})
 const task=await make(setup)
 await start(api,task);await until(()=>!queue.jobs.size,12000)
 assert.equal(n,2);assert.equal(audits,1);assert.match(task.halted,/未通过验收.*没有变化/)
 assert.equal(p.tasks.find(t=>t.step==='fix').status,'需人工核对')
 assert.equal(p.tasks.filter(t=>t.status==='待验收').length,0)
 assert.ok(!fs.existsSync(path.join(p.folder,'sum.js')))
})
test('测试函数在独立引擎中运行，不注入 Node、请求和浏览器对象，超时受限',async()=>{
 const spec={fn:'f',cases:[{name:'环境',args:[],expect:'undefinedundefinedundefinedundefined'}]}
 const items=await runExamples('function f(){return typeof require+typeof process+typeof fetch+typeof document}',spec)
 assert.ok(items[0].ok)
 const failed=await runExamples('function f(){for(;;){}}',spec)
 assert.ok(!failed[0].ok)
})
test('额度受限只续办未完成步骤，保留计划，暂停及重复恢复不得多扣次数',async t=>{
 const sent=[]
 const {api,p,make,queue}=await fixture(t,{worker:async(d,m)=>{
  sent.push(m.key)
  if(sent.length===2)throw new InputError('额度不足')
  if(m.key==='qoder')return answer('sum.js','export function sum(a,b){return a+b}')
  if(m.key==='deepseek')return reply(true)
  return '任务计划'
 }})
 const first=await make(setup)
 await api('send',{ids:[first.id],confirmedBuild:true,retryMinutes:5})
 await until(()=>!queue.jobs.size)
 const todo=p.tasks[0]
 assert.equal(todo.status,'等待额度')
 await api('pause',{pause:true});queue.resumeDue(todo.resumeAt+1)
 assert.equal(sent.length,2)
 await api('pause',{pause:false})
 queue.resumeDue(todo.resumeAt+1);queue.resumeDue(Date.now()+600000)
 await until(()=>!queue.jobs.size,11000)
 assert.deepEqual(sent,['codex','qoder','qoder','deepseek','codex'])
 assert.ok(first.finished)
 await assert.rejects(api('resume',{t:todo.id,confirmed:true}))
})
test('岗位越界、缺少开发文件、重复角色和个人上限不足时不自动派发',async t=>{
 const {api,p,make}=await fixture(t)
 await assert.rejects(make({...setup,files:[]}))
 await assert.rejects(make({...setup,build:{developer:'qoder',reviewers:['qoder']}}))
 await assert.rejects(make({...setup,build:{developer:'gemini',reviewers:['deepseek']}}))
 await api('configure',{who:'qoder',cap:1,cost:'保留额度',until:0})
 const first=await make(setup)
 await assert.rejects(start(api,first),/不足/)
 assert.equal(p.usage.length,0)
})
test('普通开发确认单提醒同模型互审，未发出任何请求',async t=>{
 const {api,make,queue,p}=await fixture(t)
 queue.all.codebuddy={method:'buddy-code',key:'codebuddy',role:'复核',name:'WorkBuddy Code'}
 const lead=await make({...setup,build:{...setup.build,reviewers:['codebuddy']}})
 const t1=await api('task',{t:lead.id})
 assert.match(t1.guide.warnings[0],/同一模型/)
 assert.equal(p.usage.length,0)
})

test('证据疑问和无定位的旧式否决不触发自动返工，也不放行',async t=>{
 const calls=[]
 const {api,make,p,queue}=await fixture(t,{worker:async(d,m,prompt)=>{
  calls.push(m.key)
  if(m.key==='qoder')return answer('sum.js','export function sum(a,b){return a+b}')
  if(m.key==='deepseek'){
   assert.match(prompt,/未亲自跑测试/)
   return JSON.stringify({pass:false,summary:'未发现逻辑错误，但未亲自执行',issues:['缺少环境和命令输出']})
  }
  return '规划'
 }})
 const lead=await make(setup)
 await start(api,lead);await until(()=>!queue.jobs.size,12000)
 assert.deepEqual(calls,['codex','qoder','deepseek'])
 assert.equal(lead.pipeline.revision,0)
 assert.match(lead.halted,/暂停自动返工/)
 const code=p.tasks.find(x=>x.step==='code')
 assert.equal(code.status,'需人工核对')
 await assert.rejects(api('review',{t:code.id,ok:true,verified:true,reason:'不能代替审查'}))
 assert.equal(p.tasks.some(x=>x.step==='fix'||x.step==='wrap'),false)
})

test('两人指出同一缺陷只退回一条，修正后重新审查，实测项不得被汇总省略',async t=>{
 const pending='验收前在宿主内验证零值'
 const calls=[]
 const {api,p,make,queue}=await fixture(t,{worker:async(d,m,prompt)=>{
  calls.push(m.key)
  if(m.key==='qoder'){
   if(calls.filter(k=>k==='qoder').length===1)return answer('sum.js','export function sum(a,b){return (a||1)+b}')
   assert.equal(prompt.split(defect.trigger).length,2)
   return answer('sum.js','export function sum(a,b){return a+b}')
  }
  if(m.key==='codex')return '简要结论'
  if(calls.filter(k=>k==='qoder').length===1)return reply(false)
  return JSON.stringify({pass:true,summary:'代码已修复',issues:[],pending:[pending]})
 }})
 queue.all.grok={key:'grok',name:'Grok',role:'复核',method:'bridge'}
 const lead=await make({...setup,build:{...setup.build,reviewers:['deepseek','grok']}})
 await start(api,lead);await until(()=>!queue.jobs.size,12000)
 assert.ok(lead.finished,lead.halted)
 assert.equal(calls.length,8)
 const final=p.tasks.find(x=>x.status==='待验收')
 assert.deepEqual(final.reviewPending,[pending])
 const body={t:final.id,ok:true,reason:'已核实零值'}
 await assert.rejects(api('review',body),/逐项核对/)
 await api('review',{...body,verified:true})
 assert.equal(final.status,'已验收')
 assert.equal(fs.existsSync(path.join(p.folder,'sum.js')),false)
})
