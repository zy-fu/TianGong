import test from 'node:test'
import assert from 'node:assert/strict'
import {safeName,scan,verifyList} from '../tools/audit.mjs'
import {discover} from '../lib/providers.mjs'
import {start} from '../server.mjs'
import {folder} from './helpers.mjs'
import path from 'node:path'
import fs from 'node:fs'

test('发布清单阻止本地记录、跳出目录、缺项及重名',()=>{
 for(const n of ['data/session.local.json','lib/.env','trial/dump.png','logs/results.txt','../example','runtime/../notes','Temp/pack.tgpack','public/a.sqlite-wal','test/.ssh/config','private/screen.png']){
  assert.equal(safeName(n),false,n)
 }
 const expected=new Set(['one.js','two.js'])
 verifyList(['two.js','one.js'],expected)
 for(const bad of [['two.js'],['one.js','one.js'],['one.js','two.js','extra.js']])assert.throws(()=>verifyList(bad,expected))
 assert.throws(()=>scan('天工.ico',Buffer.from('different')))
})
test('凭据、个人目录、会话链接被阻止且不输出原文',()=>{
 const tag='test'+'x'.repeat(20)
 for(const sample of [
  'ghp'+'_'+tag,'sk-'+'proj-'+tag,JSON.stringify({password:tag}),
  ['C:','Users',tag,'file'].join('\\'),'http://127.0.0.1:2345/#'+tag,
  '-----BEGIN '+'RSA PRIVATE KEY-----'+tag
 ]){
  assert.throws(()=>scan('demo.js',Buffer.from(sample)),e=>e.message.includes('demo.js')&&!e.message.includes(tag))
 }
 scan('demo.js',Buffer.from('export const title="hello"'))
})
test('未配置 AI 时首次启动只有入门示例，默认仅限本机，不调用成员或泄露会话文件',async t=>{
 const last=process.env.TIANGONG_DEMO_ONLY
 process.env.TIANGONG_DEMO_ONLY='1'
 t.after(()=>{if(last===undefined)delete process.env.TIANGONG_DEMO_ONLY;else process.env.TIANGONG_DEMO_ONLY=last})
 assert.deepEqual(Object.keys(discover()),['manual'])
 const dir=folder('fresh-')
 let calls=0
 const app=await start({dir,writeSession:true,worker:async()=>{calls++;throw Error('no dispatch')}})
 try{
  const {team,p,projects}=await app.action({a:'state'})
  assert.equal(projects.length,1)
  assert.equal(p.sample,true)
  assert.ok(p.board.access.localOnly)
  assert.equal(team.manual.auto,false)
  assert.equal(p.tasks.length,0)
  assert.equal(p.used,0)
  assert.equal((await fetch(app.origin+'/data/session.local.json')).status,403)
  assert.equal((await fetch(app.origin+'/api',{method:'POST'})).status,403)
  await assert.rejects(app.action({a:'probe',p:p.id,who:'manual',confirmed:true}),/本地模式/)
  assert.equal(calls,0)
 }finally{await app.close()}
 assert.equal(fs.existsSync(path.join(dir,'session.local.json')),false)
})
