import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fixture} from './helpers.mjs'
import {head,git,desktop,gitExe} from '../lib/git.mjs'
import {readSource} from '../lib/files.mjs'

async function applied(t){
 const {p,api,make}=await fixture(t,{repo:true})
 const task=await make({kind:'code',files:['sum.js','docs/测试.md']})
 await api('reply',{t:task.id,text:JSON.stringify({files:[{name:'sum.js',text:'export const sum=()=>9'},{name:'docs/测试.md',text:'人工样例'}]})})
 const options={t:task.id,key:task.draft.key}
 await api('check',options)
 await api('review',{t:task.id,ok:true,reason:'通过'})
 await api('apply',options)
 return {api,p,options}
}
test('撤回前另做备份，还原旧文件、新增文件保留在备份目录，不改提交历史',async t=>{
 const {api,p,options}=await applied(t)
 const base=await head(p)
 await assert.rejects(api('undo',options),/先确认/)
 const backup=await api('undo',{...options,confirmed:true})
 assert.equal(readSource(p,'sum.js').text,'export const sum=(a,b)=>a+b\n')
 assert.equal(readSource(p,'docs/测试.md').hash,null)
 assert.equal(fs.readFileSync(path.join(backup,'files/docs/测试.md'),'utf8'),'人工样例')
 assert.equal(fs.readFileSync(path.join(backup,'files/sum.js'),'utf8'),'export const sum=()=>9')
 assert.equal(await head(p),base)
 assert.equal((await git(p.folder,['status','--short'])).trim(),'')
 await assert.rejects(api('apply',options))
 await assert.rejects(api('undo',{...options,confirmed:true}))
})
test('应用后又被人改动时阻止整批撤回',async t=>{
 const {api,p,options}=await applied(t)
 fs.writeFileSync(path.join(p.folder,'docs/测试.md'),'新改动')
 await assert.rejects(api('undo',{...options,confirmed:true}),/变化/)
 assert.equal(readSource(p,'sum.js').text,'export const sum=()=>9')
 assert.equal(readSource(p,'docs/测试.md').text,'新改动')
})
test('本机 GitHub Desktop 的命令行和界面入口均支持 cli-open 参数',()=>{
 assert.ok(fs.existsSync(desktop))
 const base=path.resolve(path.dirname(gitExe),'../..')
 assert.match(fs.readFileSync(path.join(base,'cli.js'),'utf8'),/--cli-open=/)
 assert.match(fs.readFileSync(path.join(base,'main.js'),'utf8'),/cli-open/)
})
