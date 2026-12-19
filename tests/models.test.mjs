import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture,until,localCLI} from './helpers.mjs'
import {modelFor,parseModelResult,selectModel,modelArgs} from '../lib/models.mjs'
import {discover,taskCommand} from '../lib/providers.mjs'
import {InputError} from '../lib/core.mjs'
const stream=(selected,reported=selected,opts={})=>[
 {type:'system',subtype:'init',model:selected},
 {type:'assistant',message:{model:reported,content:[{text:'中间信息'}]}},
 {type:'result',is_error:false,result:'最终答复',modelUsage:{[reported]:{}},...opts}
].map(x=>JSON.stringify(x)).join('\n')
test('Qoder 和独立腾讯通道分开指定 Flash，仅采纳明确的最终回复',()=>{
 for(const [key,model,reported] of [['qoder','DeepSeek-Flash','dfmodel'],['codebuddy','deepseek-v4.1-flash','deepseek-v4.1-flash']]){
  let trace
  const m={key}
  assert.equal(modelFor(key),model)
  assert.deepEqual(modelArgs(m,[]),['--model',model])
  assert.equal(parseModelResult(m,stream(model,reported),'',0,v=>{trace=v}),'最终答复')
  assert.equal(trace.selected,model)
  assert.equal(trace.reported,reported)
  assert.equal(trace.policy,'flash')
  assert.throws(()=>parseModelResult(m,stream('another-model'),'',0),/指定的/)
  assert.throws(()=>parseModelResult(m,stream(model,'another-model'),'',0),/指定的/)
  assert.throws(()=>parseModelResult(m,stream(model,reported,{modelUsage:{another:{}}}),'',0),/指定的/)
  assert.throws(()=>parseModelResult(m,stream(model,reported,{is_error:true,errors:['401 unauthorized']}),'',0),/授权/)
 }
})
test('同一任务不会接收两份终稿，不将登录失败或限流当成成功',()=>{
 const t=stream('DeepSeek-Flash')
 const m={key:'qoder'}
 assert.throws(()=>parseModelResult(m,t+'\n'+t,'',0),/最终答复/)
 assert.throws(()=>parseModelResult(m,'','429 retry-after: 120',1),e=>e.limit&&e.retryAt>Date.now())
 assert.throws(()=>parseModelResult({key:'workbuddy'},'','unauthorized',1),/桌面版/)
 assert.throws(()=>parseModelResult({key:'codebuddy'},'','unauthorized',1),/WorkBuddy Code/)
 assert.throws(()=>parseModelResult(m,'{"type":"result","result":"OK"}','',0),/指定的/)
 assert.equal(selectModel({key:'gemini',method:'manual'}),null)
 assert.equal(modelFor('codex'),'')
})
test('本机命令核对组件指纹并关闭工具，选择默认时不指定模型',t=>{
 localCLI(t)
 const all=discover()
 for(const key of ['qoder','codebuddy']){
  const m=all[key]
  assert.ok(m.fingerprint&&!m.modelVerifiedAt)
  const cmd=taskCommand(m,'.','本地检查')
  assert.equal(cmd.args[cmd.args.indexOf('--model')+1],modelFor(key))
  assert.ok(cmd.args.includes('--tools=')&&cmd.args.includes('--strict-mcp-config')&&cmd.args.includes('--no-session-persistence'))
  assert.ok(!cmd.args.includes('--fallback-model'))
  assert.ok(!taskCommand({...m,modelPolicy:'native'},'.','本地检查').args.includes('--model'))
  assert.throws(()=>taskCommand({...m,fingerprint:'changed'},'.','本地检查'),/变化/)
 }
})
test('选择软件默认只影响本项目，前一次任务保留原始模型回报',async t=>{
 const {api,p,q,queue,make}=await fixture(t,{worker:async(d,m,text,{onModel})=>{
  onModel({selected:m.modelId||'native-model',policy:m.modelPolicy})
  return '答复'
 }})
 const info={who:'qoder',role:'开发',enabled:true,primary:true,manual:false}
 assert.equal((await api('state')).team.qoder.modelId,'DeepSeek-Flash')
 const first=await make()
 await api('send',{ids:[first.id]})
 await until(()=>!queue.jobs.size)
 assert.equal(first.modelInfo.selected,'DeepSeek-Flash')
 await api('member',{...info,modelPolicy:'native'})
 assert.equal((await api('state')).team.qoder.modelId,'')
 assert.equal((await api('state',{p:q.id})).team.qoder.modelId,'DeepSeek-Flash')
 assert.equal(first.modelInfo.selected,'DeepSeek-Flash')
 const next=await make()
 await api('send',{ids:[next.id]})
 await until(()=>!queue.jobs.size)
 assert.equal(next.model,'软件默认')
 assert.equal(next.modelInfo.selected,'native-model')
 await assert.rejects(api('member',{...info,modelPolicy:'unlisted'}),/模型/)
 assert.equal(p.usage.length,2)
})
test('正在等待额度时不能替换模型或绕过原通道校验',async t=>{
 const {api,p,queue,make}=await fixture(t,{worker:async()=>{throw new InputError('额度不足')}})
 const task=await make()
 await api('send',{ids:[task.id]});await until(()=>!queue.jobs.size)
 await assert.rejects(api('member',{who:'qoder',role:'开发',enabled:true,primary:true,modelPolicy:'native'}),/续办/)
 p.preferences.qoder.modelPolicy='native'
 await assert.rejects(api('resume',{t:task.id,confirmed:true}),/变化/)
 assert.equal(p.usage.length,1)
})
test('链式任务确认后锁定后续成员的模型，禁止临时更换',async t=>{
 let release
 const gate=new Promise(resolve=>{release=resolve})
 const {api,p,queue,make}=await fixture(t,{worker:async()=>{await gate;return '{"tasks":[{"who":"qoder","prompt":"复核"}]}'}})
 const lead=await make({kind:'chain',members:['qoder']})
 await api('send',{ids:[lead.id],confirmedChain:true})
 try{
  await assert.rejects(api('member',{who:'qoder',role:'开发',enabled:true,primary:true,modelPolicy:'native'}),/已确认模型/)
  p.preferences.qoder={modelPolicy:'native'}
 }finally{release()}
 await until(()=>!queue.jobs.size)
 assert.equal(lead.status,'协作中止')
 assert.equal(p.usage.length,1)
})
