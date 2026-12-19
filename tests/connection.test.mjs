import test from 'node:test'
import assert from 'node:assert/strict'
import {setTimeout as wait} from 'node:timers/promises'
import {DesktopConnection} from '../lib/connection.mjs'
import {desktopMember} from '../lib/providers.mjs'
import {fixture,until} from './helpers.mjs'
import {InputError} from '../lib/core.mjs'

const detect=()=>({key:'workbuddy',method:'buddy-desktop',version:'mock',fingerprint:'mock-desktop-one'})
const marker='TG_WORKBUDDY_OK'
const enabled={confirmed:true}

test('WorkBuddy 只接受本机桌面程序的确认回复，拒绝借用独立通道或其他版本的记录',()=>{
 const proof={channel:'workbuddy',method:'buddy-desktop',result:marker,ok:true,version:'mock',fingerprint:'mock-desktop-one',ended:'2026-12-15 06:12:00'}
 assert.ok(desktopMember(detect(),proof)?.primary)
 for(const mod of [{method:'buddy-code'},{fingerprint:'mock-desktop-two'},{version:'other'},{ok:false},{result:'ok'},{channel:'codebuddy'},{ended:null}]){
  assert.equal(desktopMember(detect(),{...proof,...mod}),null)
 }
 assert.equal(desktopMember({...detect(),key:'codebuddy'},proof),null)
})

test('复测只有在确认后发出一条固定文字，成功后增补主力，重启按本机版本恢复',async t=>{
 const received=[]
 const {api,p,queue,store}=await fixture(t,{detect,worker:async(_d,m,text)=>{
  received.push({method:m.method,text})
  return marker
 }})
 await api('notes',{text:'绝不应发送的本机资料'})
 await assert.rejects(api('buddyCheck',{}),/核对/)
 assert.equal(received.length,0)
 assert.ok((await api('state')).connection.available)
 await api('buddyCheck',enabled)
 await until(()=>!queue.connection.active)
 assert.deepEqual(received,[{method:'buddy-desktop',text:'请只回复这一行，不添加任何其他内容：TG_WORKBUDDY_OK'}])
 assert.equal(p.usage.length,1)
 assert.equal((await api('state')).team.workbuddy.primary,true)
 assert.ok(!(await api('state')).connection.available)
 await assert.rejects(api('buddyCheck',enabled),/已经接入/)
 const reload={store,all:{}}
 new DesktopConnection(reload,detect)
 assert.ok(reload.all.workbuddy.primary)
 const upgraded={store,all:{}}
 new DesktopConnection(upgraded,()=>({...detect(),fingerprint:'new'}))
 assert.equal(upgraded.all.workbuddy,undefined)
})

test('未授权、错误回复和停止时不加入主力，复测受用户上限和暂停控制',async t=>{
 let n=0
 const {api,p,q,queue,make}=await fixture(t,{detect,worker:async(d,m,text,{signal})=>{
  n++
  if(n===1)throw new InputError('未授权')
  if(n===2)return '无关文字'
  return await wait(5000,marker,{signal})
 }})
 await api('pause',{pause:true})
 await assert.rejects(api('buddyCheck',enabled),/恢复派工/)
 await api('pause',{pause:false})
 await api('settings',{mode:'标准',cap:3})
 for(const reason of [/未授权/,/预期/]){
  await api('buddyCheck',enabled)
  await until(()=>!queue.connection.active)
  const s=await api('state')
  assert.equal(s.team.workbuddy,undefined)
  assert.match(s.connection.message,reason)
 }
 const task=await make()
 await api('buddyCheck',enabled)
 await assert.rejects(api('send',{ids:[task.id]}),/正在检查/)
 await assert.rejects(api('buddyCheck',enabled),/等当前任务/)
 await api('cancelCheck',{p:q.id})
 assert.equal((await api('ping')).busy,1)
 await api('cancelCheck')
 await until(()=>!queue.connection.active)
 assert.equal((await api('state')).team.workbuddy,undefined)
 await assert.rejects(api('buddyCheck',enabled),/上限/)
 assert.equal(p.usage.length,3)
 assert.equal(q.usage.length,0)
 assert.equal(n,3)
})
