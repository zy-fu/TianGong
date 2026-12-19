import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fixture,answer} from './helpers.mjs'
import {git,head} from '../lib/git.mjs'

test('创建本地还原点，内容变化时要求重查，还原后可撤销且不改动额外文件',async t=>{
 const {api,p,q}=await fixture(t)
 const f=path.join(p.folder,'hello.txt')
 fs.writeFileSync(f,'旧文件')
 const x=await api('snapshot',{title:'试改前'})
 fs.writeFileSync(f,'中间版本')
 fs.writeFileSync(path.join(p.folder,'新文件.txt'),'新建')
 const preview=await api('restorePreview',{point:x.id})
 await assert.rejects(api('restorePreview',{p:q.id,point:x.id}))
 await assert.rejects(api('restore',{point:x.id,digest:preview.digest}))
 fs.writeFileSync(f,'新版本')
 await assert.rejects(api('restore',{point:x.id,digest:preview.digest,confirmed:true}),/变化/)
 const restore=async point=>{
  const {digest}=await api('restorePreview',{point})
  return api('restore',{point,digest,confirmed:true})
 }
 const res=await restore(x.id)
 assert.equal(fs.readFileSync(f,'utf8'),'旧文件')
 await restore(res.point)
 assert.equal(fs.readFileSync(f,'utf8'),'新版本')
 assert.equal(fs.readFileSync(path.join(p.folder,'新文件.txt'),'utf8'),'新建')
})
test('写入前创建还原点，禁止覆盖后来的修改或被人改过的备份',async t=>{
 const {api,p,make}=await fixture(t)
 const file=path.join(p.folder,'a.json')
 fs.writeFileSync(file,'{}')
 const item=await make({kind:'code',files:['a.json']})
 await api('reply',{t:item.id,text:answer('a.json','[1]')})
 await api('check',{t:item.id});await api('review',{t:item.id,ok:true,reason:'通过'})
 const dir=await api('apply',{t:item.id,key:item.draft.key})
 const point=p.points[0].id
 fs.writeFileSync(file,'[2]')
 await assert.rejects(api('restorePreview',{point}),/之后有人/)
 fs.writeFileSync(file,'[1]')
 fs.writeFileSync(path.join(dir,'files','a.json'),'紊乱')
 await assert.rejects(api('restorePreview',{point}),/校验/)
 assert.equal(fs.readFileSync(file,'utf8'),'[1]')
})
test('恢复 Git 历史文件只改工作目录，新增文件移入备份，保留提交和索引，还原前拒绝脏仓库',async t=>{
 const {api,p}=await fixture(t,{repo:true})
 const old=await head(p)
 fs.writeFileSync(path.join(p.folder,'sum.js'),'export const sum=()=>1\n')
 fs.writeFileSync(path.join(p.folder,'later.md'),'新增文件\n')
 await git(p.folder,['add','--','sum.js','later.md'])
 await git(p.folder,['commit','-m','第二版'])
 const newer=await head(p)
 const plan=await api('restorePreview',{hash:old})
 assert.equal(plan.changes.length,2)
 const extra=path.join(p.folder,'new.txt')
 fs.writeFileSync(extra,'已经修改')
 await assert.rejects(api('restore',{hash:old,digest:plan.digest,confirmed:true}),/保留或提交/)
 fs.unlinkSync(extra)
 const res=await api('restore',{hash:old,digest:plan.digest,confirmed:true})
 assert.equal(await head(p),newer)
 assert.equal((await git(p.folder,['diff','--cached','--name-only'])).trim(),'')
 assert.equal(fs.existsSync(path.join(p.folder,'later.md')),false)
 assert.match(fs.readFileSync(path.join(p.folder,'sum.js'),'utf8'),/a\+b/)
 const before=await api('restorePreview',{point:res.point})
 await api('restore',{point:res.point,digest:before.digest,confirmed:true})
 assert.equal((await git(p.folder,['status','--short'])).trim(),'')
})
