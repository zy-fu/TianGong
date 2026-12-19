import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
import {fixture} from './helpers.mjs'
import {git,head} from '../lib/git.mjs'
test('初始版本仅包含明确选择的文件，排除本地密钥，保留其他未跟踪文件',async t=>{
 const {api,p}=await fixture(t)
 await api('addGit')
 await git(p.folder,['config','user.name','Test'])
 await git(p.folder,['config','user.email','test@localhost'])
 for(const name of ['README.md','.env','未选中.txt'])fs.writeFileSync(path.join(p.folder,name),'示例')
 const v=await api('commitPreview')
 assert.equal(v.head,'')
 assert.ok(v.items.find(f=>f.file==='.env').blocked)
 await assert.rejects(api('commit',{stamp:v.stamp,files:['.env'],description:'禁止'}))
 const hash=await api('commit',{stamp:v.stamp,files:['README.md'],description:'保存第一版'})
 assert.equal(hash,await head(p))
 assert.equal((await git(p.folder,['ls-tree','--name-only','HEAD'])).trim(),'README.md')
 assert.equal((await api('version')).changes.length,2)
})
test('确认前文件内容已变时拒绝提交，Git 暂存区不变化',async t=>{
 const {api,p}=await fixture(t,{repo:true})
 const file=path.join(p.folder,'sum.js')
 fs.writeFileSync(file,'123')
 const v=await api('commitPreview')
 fs.writeFileSync(file,'456')
 await assert.rejects(api('commit',{stamp:v.stamp,files:['sum.js'],description:'过期'}),/发生变化/)
 assert.equal((await git(p.folder,['diff','--cached','--name-only'])).trim(),'')
})
test('暂存区只提交已暂存版本，即使工作区又有新内容',async t=>{
 const {api,p}=await fixture(t,{repo:true})
 const file=path.join(p.folder,'sum.js')
 fs.writeFileSync(file,'暂存内容\n')
 await git(p.folder,['add','sum.js'])
 fs.writeFileSync(file,'保留在工作区\n')
 const v=await api('commitPreview')
 assert.ok(v.onlyStaged)
 await api('commit',{stamp:v.stamp,files:['sum.js'],description:'保留现有改动'})
 assert.equal(await git(p.folder,['show','HEAD:sum.js']),'暂存内容\n')
 assert.equal(fs.readFileSync(file,'utf8'),'保留在工作区\n')
})
