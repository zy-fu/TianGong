import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture,until} from './helpers.mjs'
import {Store} from '../lib/store.mjs'
import {InputError} from '../lib/core.mjs'
import fs from 'node:fs'
import path from 'node:path'

test('记忆按项目持久化，只附上勾选项，归档后不可隐式发送，旧编辑被拒绝',async t=>{
 const {api,p,q,make,dir}=await fixture(t)
 const m=await api('remember',{type:'已确认决定',star:true,text:'月历从周一开始'})
 const past=m.updated
 const other=await api('remember',{type:'个人要求',text:'不用弹窗'})
 assert.equal((await api('state',{p:q.id})).p.memory.length,0)
 assert.ok(!(await make()).prompt.includes('月历'))
 const task=await make({memory:[m.id]})
 assert.match(task.prompt,/月历/)
 assert.ok(!task.prompt.includes('不用弹窗'))
 await api('remember',{id:other.id,updated:other.updated,archive:true})
 await assert.rejects(make({memory:[other.id]}))
 await assert.rejects(api('remember',{id:m.id,updated:past-1,text:'试图覆盖',type:m.type}))
 const db=new Store(dir,[])
 assert.equal(db.get(p.id).memory.length,2)
 db.close()
 const folder=await api('export')
 assert.match(fs.readFileSync(path.join(folder,'项目记忆.md'),'utf8'),/月历从周一开始/)
 assert.ok(!(await api('context')).includes('不用弹窗'))
})
test('智能推荐考虑任务类型、价格偏好、余额未知及本机上限，不直接派工',async t=>{
 const {api,p}=await fixture(t)
 assert.equal((await api('suggest',{goal:'给出一句建议',kind:'task'})).key,'qoder')
 assert.equal((await api('suggest',{goal:'整体架构',kind:'task'})).key,'codex')
 await api('configure',{who:'deepseek',cap:1,cost:'优先省钱',until:0})
 assert.equal((await api('suggest',{goal:'短句'})).key,'deepseek')
 await api('configure',{who:'deepseek',cap:0,cost:'优先省钱',until:0})
 assert.equal((await api('suggest',{goal:'短句'})).key,'qoder')
 assert.equal(p.usage.length,0)
})
test('限额默认只留进度，指定时间前不重试，恢复失败不会无限重试，取消可见',async t=>{
 let n=0
 const {api,p,queue,make}=await fixture(t,{worker:async()=>{n++;throw new InputError('额度不足')}})
 const job=await make()
 await api('send',{ids:[job.id]});await until(()=>!queue.jobs.size)
 queue.resumeDue(Date.now()+200000)
 assert.equal(job.status,'待续办');assert.equal(n,1)
 await assert.rejects(api('schedule',{t:job.id,at:Date.now()+2000}))
 const at=Date.now()+240000
 await api('schedule',{t:job.id,at,confirmed:true})
 queue.resumeDue(at-1);assert.equal(n,1)
 queue.resumeDue(at+1);await until(()=>!queue.jobs.size)
 assert.equal(n,2)
 await assert.rejects(api('resume',{t:job.id,confirmed:true}))
 await api('stop',{t:job.id})
 assert.equal(job.status,'已停止')
 assert.equal(p.usage.length,2)
})
test('预览只接受当前项目的普通图像和 PDF，拒绝路径越界和伪装文件',async t=>{
 const {api,p}=await fixture(t)
 fs.writeFileSync(path.join(p.folder,'说明.jpg'),'plain text')
 fs.writeFileSync(path.join(p.folder,'示例.png'),Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGBgB0q5wAAAABJRU5ErkJggg==','base64'))
 fs.mkdirSync(path.join(p.folder,'private'));fs.writeFileSync(path.join(p.folder,'private','个人.png'),'private')
 const list=await api('media')
 assert.equal(list.items.length,2)
 await assert.rejects(api('preview',{file:'../personal.png'}))
 await assert.rejects(api('preview',{file:'private/个人.png'}))
 await assert.rejects(api('preview',{file:'说明.jpg'}))
 assert.ok((await api('preview',{file:'示例.png'})).src.startsWith('data:image/png'))
})
