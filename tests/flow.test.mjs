import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture,until,localCLI} from './helpers.mjs'
import {setTimeout as wait} from 'node:timers/promises'
import {discover,taskCommand} from '../lib/providers.mjs'
import {parseBuddy} from '../lib/buddy.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

const plan=names=>JSON.stringify({tasks:names.map(who=>({who,prompt:'任务 '+who}))})
const makeChain=make=>make({kind:'chain',members:['qoder','deepseek']})
test('一键协作必须另行确认，按指定名单派发并汇总，原文件不被改写',async t=>{
 const sent=[]
 const {api,make,queue,p}=await fixture(t,{worker:async(d,m,text)=>{
  sent.push({k:m.key,text})
  if(sent.length===1)return plan(['deepseek','qoder'])
  return '交付 '+m.key
 }})
 const filename=join(p.folder,'demo.md')
 writeFileSync(filename,'核对过的资料')
 const start=await make({kind:'chain',members:['deepseek','qoder'],files:['demo.md']})
 writeFileSync(filename,'用户后来编辑的资料')
 await assert.rejects(api('send',{ids:[start.id]}),/确认/)
 assert.equal(sent.length,0)
 await api('send',{ids:[start.id],confirmedChain:true})
 await until(()=>!queue.jobs.size)
 assert.deepEqual(sent.map(x=>x.k),['codex','deepseek','qoder','codex'])
 assert.equal(p.tasks.length,4)
 assert.ok(sent[1].text.includes('核对过的资料')&&!sent[1].text.includes('后来编辑'))
 assert.ok(sent[3].text.includes('交付 deepseek')&&sent[3].text.includes('交付 qoder'))
 assert.ok(p.tasks[0].status==='待验收'&&p.tasks[0].chain==='summary')
 assert.equal(readFileSync(filename,'utf8'),'用户后来编辑的资料')
 await assert.rejects(api('send',{ids:[start.id],confirmedChain:true}))
})
test('规划多选、漏选或不是合法 JSON 时不派发，手动通道不可加入',async t=>{
 const responses=[plan(['deepseek','qoder','codex']),plan(['qoder']),'不是 JSON']
 const {api,make,queue,p}=await fixture(t,{worker:async()=>responses.shift()})
 await assert.rejects(make({kind:'chain',members:['gemini']}))
 for(let i=0;i<3;i++){
  const first=await makeChain(make)
  await api('send',{ids:[first.id],confirmedChain:true})
  await until(()=>!queue.jobs.size)
  assert.equal(first.status,'协作中止')
 }
 assert.equal(p.usage.length,3)
})
test('调用额度不够时不开始协作，执行期间暂停则保留后续队列，整组可停止',async t=>{
 const {api,make,p,queue}=await fixture(t,{worker:async(d,m,text,{signal})=>{await wait(100,'',{signal});return plan(['qoder','deepseek'])}})
 const start=await makeChain(make)
 await api('settings',{cap:3,mode:'标准'})
 await assert.rejects(api('send',{ids:[start.id],confirmedChain:true}),/上限/)
 assert.equal(p.usage.length,0)
 await api('settings',{cap:4,mode:'标准'})
 await api('send',{ids:[start.id],confirmedChain:true})
 await api('pause',{pause:true})
 await until(()=>!queue.jobs.size)
 assert.equal(queue.wait.length,2)
 await api('stop',{t:p.tasks[0].id})
 assert.equal(queue.wait.length,0)
 assert.equal(p.usage.length,1)
})
test('协作成员出错后不产生自动汇总，保留原因',async t=>{
 const {api,make,p,queue}=await fixture(t,{worker:async(d,m,text,{signal})=>{
  if(m.key==='codex')return plan(['qoder','deepseek'])
  if(m.key==='qoder')throw Error('模拟失败')
  await wait(100,'',{signal});return '回复'
 }})
 const first=await makeChain(make)
 await api('send',{ids:[first.id],confirmedChain:true})
 await until(()=>!queue.jobs.size)
 assert.equal(first.status,'协作中止')
 assert.ok(!p.tasks.some(t=>t.chain==='summary'))
})
test('WorkBuddy Code 使用独立腾讯程序及 Flash，桌面授权保持独立',t=>{
 localCLI(t)
 const all=discover(),m=all.codebuddy
 assert.equal(m.name,'WorkBuddy Code')
 assert.ok(m.primary&&m.method==='buddy-code'&&!m.lastProbe)
 const cmd=taskCommand(m,'.','静态检查')
 assert.equal(cmd.args.at(-1),'deepseek-v4.1-flash')
 assert.ok(!cmd.args.includes('workbuddy'))
 assert.ok(cmd.args[0].includes('codebuddy-code'))
 assert.equal(cmd.cleanEnv.CODEBUDDY_FORCE_LITE_WB_BUNDLE,undefined)
 assert.throws(()=>taskCommand({...m,key:'workbuddy'},'.','静态检查'),/变化/)
 if(all.workbuddy)assert.equal(all.workbuddy.method,'buddy-desktop')
 assert.throws(()=>parseBuddy('{"type":"result","is_error":true,"result":"401"}','',1),/授权/)
 assert.equal(parseBuddy('{"type":"result","result":"OK"}','',0),'OK')
})
