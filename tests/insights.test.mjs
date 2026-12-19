import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fixture,until,answer,externalExample} from './helpers.mjs'
import {compactReceipt} from '../lib/receipt.mjs'
import {analytics} from '../lib/analytics.mjs'
import {parseModelResult} from '../lib/models.mjs'

test('同一成员多轮返工、旧记录缺计数、手动和程序交付分别处理',()=>{
 const p={tasks:[{who:'a',status:'已验收',history:[{text:'待返工清单 · 已验收'}]},{who:'a',status:'已验收',history:[{text:'a · 待返工'},{text:'a · 待返工'}]}],
   usage:[{who:'a',ms:12,tokens:0},{who:'a'},{who:'a',tokens:-5}],reports:[{pass:2,fail:1,pending:3}]}
 const r=analytics(p)
 assert.deepEqual(r.members[0],{who:'a',tasks:2,calls:3,firstPass:1,reworks:2,completed:2,accepted:2,durationMs:12,timed:1,tokens:0,metered:0})
 assert.equal(r.tests.pending,3)
})
test('回执只引用本次草稿的最新报告，不重复发送完整代码',()=>{
 const t={id:'i',draft:{key:'current',files:[{name:'x.js'}]},reply:'\x60\x60\x60json\n'+answer('x.js','TOP-SECRET')+'\n\x60\x60\x60'}
 const text=compactReceipt(t,[{task:'i',time:9,draftKey:'prev',pass:15},{task:'i',time:8,pass:3,fail:1,items:[{ok:false,name:'断言失败'}]},{task:'i',time:4,pass:8}])
 assert.match(text,/通过3/);assert.match(text,/断言失败/);assert.doesNotMatch(text,/TOP-SECRET|通过15/)
 t.reply='{"files":[{"text":"SECRET"'
 assert.doesNotMatch(compactReceipt(t),/SECRET/)
})
test('厂商只返回部分计数时留空，只有真实的输入输出数据才能合计',()=>{
 const parse=usage=>{
  let info
  parseModelResult({key:'codebuddy',modelPolicy:'native'},JSON.stringify({type:'result',result:'ok',usage}),'',0,value=>info=value)
  return info
 }
 assert.equal(parse({input_tokens:7,output_tokens:5}).tokens,12)
 assert.equal(parse({input_tokens:7}).tokens,undefined)
 assert.equal(parse({total_tokens:-1}).tokens,undefined)
 assert.doesNotMatch(JSON.stringify(parse({log:'PRIVATE'})),/PRIVATE/)
})
test('推荐和重复提醒只看当前项目，记忆要确认再附加，删除保留原始任务',async t=>{
 const {api,make,p,q,queue}=await fixture(t,{worker:async()=> '已回传'})
 assert.ok((await api('suggest',{goal:'检查语法'})).local)
 const a=await make()
 await api('send',{ids:[a.id]});await until(()=>!queue.jobs.size)
 await api('review',{t:a.id,ok:true,reason:'复核通过'})
 const c=(await api('state')).p.candidates[0]
 assert.equal(c.type,'开发进度')
 assert.equal((await api('state',{p:q.id})).p.candidates.length,0)
 await api('decide',{key:c.key,text:'保留用户确认',type:'已确认决定'})
 assert.equal(p.memory[0].task,a.id)
 const b=await make()
 assert.doesNotMatch(b.prompt,/保留用户确认/)
 assert.equal((await api('duplicates',{t:b.id}))[0].id,a.id)
 const x=p.memory[0]
 await assert.rejects(api('forget',{id:x.id,updated:x.updated}))
 await api('forget',{id:x.id,updated:x.updated,confirmed:true})
 assert.equal(p.memory.length,0);assert.equal(p.tasks.length,2)
})
test('只有用户同意的固定文字复测可验证，不能靠手动回复冒充',async t=>{
 let value='错'
 const {api,queue,p}=await fixture(t,{worker:async(d,m,prompt)=>{assert.equal(prompt,'仅返回 TG_CHANNEL_OK');return value}})
 await assert.rejects(api('probe',{who:'qoder'}))
 const k=await api('probe',{who:'qoder',confirmed:true});await until(()=>!queue.jobs.size)
 assert.equal((await api('task',{t:k})).status,'失败')
 await assert.rejects(api('reply',{t:k,text:'TG_CHANNEL_OK'}))
 value='TG_CHANNEL_OK'
 await api('probe',{who:'qoder',confirmed:true});await until(()=>!queue.jobs.size)
 assert.equal(p.tasks[0].status,'已验证')
 assert.equal(analytics(p).members[0].tasks,0)
 assert.equal(p.usage.length,2);assert.ok(p.usage.every(c=>Number.isInteger(c.ms)))
})
test('相同源码不能并发写，体检发现重复文件和空白，脚本未擅自执行',async t=>{
 const {api,p}=await fixture(t)
 const group=await api('create',{members:['qoder','deepseek'],kind:'code',files:['x.js'],title:'同一份代码',goal:'测试'})
 await assert.rejects(api('send',{ids:p.tasks.filter(x=>x.group===group).map(x=>x.id)}),/同一文件/)
 assert.equal(p.usage.length,0)
 for(const f of ['a.js','b.js','test.test.js','empty.txt'])fs.writeFileSync(path.join(p.folder,f),f==='empty.txt'?'':'throw Error("不执行")\n')
 const r=await api('diagnose')
 assert.equal(r.fail,0)
 assert.match(r.items.find(x=>x.name==='内容重复').info,/a.js = b.js/)
 assert.equal(r.items.find(x=>x.name==='可用测试脚本').ok,null)
})
test('项目迁移加密、错误密码、校验、还原点与历史只读，保留原待办和偏好',async t=>{
 const {api,make,p,store}=await fixture(t)
 const {external,dispose}=externalExample();t.after(dispose)
 fs.writeFileSync(path.join(p.folder,'old.js'),'hello')
 fs.writeFileSync(path.join(external,'old.js'),'hello')
 p.stable={hash:'abcde',title:'本机基线'}
 const mock='CREDENTIAL'
 p.preferences.qoder={role:'验收',cap:3,modelPolicy:'flash',verified:123,apiKey:mock}
 await api('snapshot',{title:'保存源码'})
 const a=await make({kind:'code',files:['old.js']})
 await api('reply',{t:a.id,text:answer('old.js','abcd')})
 await api('check',{t:a.id})
 await api('remember',{type:'个人要求',text:'非常私密的要求'})
 const pass='私有迁移专用密码abcdef'
 const {file}=await api('pack',{pass,confirmed:true})
 const raw=fs.readFileSync(file)
 assert.ok(!raw.includes('非常私密'))
 const b={file,pass,folder:external}
 await assert.rejects(api('unpackPreview',{...b,pass:pass+'bad'}),/口令/)
 await assert.rejects(api('unpackPreview',{...b,folder:p.folder}))
 const r=await api('unpackPreview',b)
 assert.equal(r.locked,false);assert.equal(r.pending,1)
 fs.writeFileSync(path.join(external,'old.js'),'changed')
 await assert.rejects(api('unpack',{...b,confirmed:true,stamp:r.stamp}))
 fs.writeFileSync(path.join(external,'old.js'),'hello')
 const key=await api('unpack',{...b,confirmed:true,stamp:r.stamp})
 const q=store.get(key)
 assert.ok(q.pause);assert.ok(q.stable.imported)
 assert.equal(q.tasks[0].originalStatus,'待验收')
 assert.equal(q.preferences.qoder.cap,3)
 assert.doesNotMatch(JSON.stringify(q),/CREDENTIAL/)
 assert.equal(q.tasks[0].draft.files[0].text,'abcd')
 assert.equal(q.reports[0].draftKey,q.tasks[0].draft.key)
 assert.equal(q.memory[0].text,'非常私密的要求')
 await assert.rejects(api('review',{p:key,t:a.id,ok:true,reason:'导入'}),/迁入记录/)
 fs.writeFileSync(path.join(external,'old.js'),'new')
 const plan=await api('restorePreview',{p:key,point:q.points[0].id})
 await api('restore',{p:key,point:q.points[0].id,confirmed:true,digest:plan.digest})
 assert.equal(fs.readFileSync(path.join(external,'old.js'),'utf8'),'hello')
 raw[raw.length-1]^=1;fs.writeFileSync(file,raw)
 const other=externalExample();t.after(other.dispose)
 await assert.rejects(api('unpackPreview',{...b,folder:other.external}),/损坏/)
})
test('异项目迁入只可查看记录，需二次确认，不能用旧还原点覆盖',async t=>{
 const {api,p,store}=await fixture(t)
 const {external,dispose}=externalExample();t.after(dispose)
 fs.writeFileSync(path.join(p.folder,'x.txt'),'y')
 fs.writeFileSync(path.join(external,'x.txt'),'z')
 await api('snapshot',{title:'备份'})
 const pass='非生产测试password'
 const {file}=await api('pack',{pass,confirmed:true})
 const b={file,pass,folder:external,confirmed:true}
 const preview=await api('unpackPreview',b)
 assert.equal(preview.locked,true)
 await assert.rejects(api('unpack',{...b,stamp:preview.stamp}))
 const key=await api('unpack',{...b,acknowledge:true,stamp:preview.stamp})
 await assert.rejects(api('restorePreview',{p:key,point:store.get(key).points[0].id}),/锁定/)
 assert.equal(fs.readFileSync(path.join(external,'x.txt'),'utf8'),'z')
})
