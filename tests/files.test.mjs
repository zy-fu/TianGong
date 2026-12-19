import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fixture,answer} from './helpers.mjs'
import {git,head} from '../lib/git.mjs'
import {readSource,validateName} from '../lib/files.mjs'
const createDraft=async({api,p,make},name='sum.js',text='export const sum=(a,b)=>Number(a)+Number(b)\n')=>{
 const t=await make({kind:'code',files:[name]})
 await api('reply',{t:t.id,text:answer(name,text)})
 return t
}
test('草稿需要检查与验收，写前备份并校验；工作区修改不自动提交',async test=>{
 const ctx=await fixture(test,{repo:true}),{api,p}=ctx
 const t=await createDraft(ctx)
 const apply=()=>api('apply',{t:t.id,key:t.draft.key})
 const before=readSource(p,'sum.js')
 const d=await api('draft',{t:t.id})
 assert.match(d.files[0].diff,/\+export const sum/)
 await assert.rejects(apply(),/验收/)
 await api('review',{t:t.id,ok:true,reason:'检查差异符合要求'})
 await assert.rejects(apply(),/检查/)
 const r=await api('check',{t:t.id})
 assert.equal(r.fail,0)
 const backup=await apply()
 assert.equal(fs.readFileSync(path.join(backup,'files/sum.js'),'utf8'),before.text)
 assert.ok(readSource(p,'sum.js').text.includes('Number'))
 assert.ok(t.draft.applied)
 await assert.rejects(apply())
 const v=await api('version')
 assert.equal(v.changes.length,1)
 assert.equal(v.history.length,1)
 assert.match(await api('diff',{file:'sum.js'}),/Number/)
})
test('检查通过后如果原文件被人改动，不写入任何文件',async test=>{
 const ctx=await fixture(test,{repo:true}),{api,p,make}=ctx
 const t=await make({kind:'code',files:['second.md','sum.js']})
 await api('reply',{t:t.id,text:JSON.stringify({files:[{name:'second.md',text:'新增'},{name:'sum.js',text:'export const v=3'}]})})
 await api('review',{t:t.id,ok:true,reason:'核对通过'})
 await api('check',{t:t.id})
 fs.writeFileSync(path.join(p.folder,'sum.js'),'//用户新改动\n')
 await assert.rejects(api('apply',{t:t.id,key:t.draft.key}),/原文件已有变化/)
 assert.equal(readSource(p,'sum.js').text,'//用户新改动\n')
 assert.equal(readSource(p,'second.md').hash,null)
})
test('拒绝路径逃逸、设备名、敏感文件和软链接',async t=>{
 const {p,api,q}=await fixture(t)
 for(const x of ['../../a.js','file/../b.txt','.git/config.json','a:b.js','aux.js','node_modules/a.json','token/.env','a\\b.txt','credentials.json','secrets.txt','app.local.json','D:/tmp/a.js'])assert.throws(()=>validateName(x))
 fs.symlinkSync(q.folder,path.join(p.folder,'linked'),'junction')
 await assert.rejects(api('sources',{files:['linked/x.js']}),/链接/)
})
test('只允许修改选中范围，非法返回、重复和冲突的内容不会生成可应用草稿',async t=>{
 const {api,make,p}=await fixture(t)
 const task=await make({kind:'code',files:['a.js']})
 for(const bad of ['草稿',answer('b.js','A'),answer('../b.js','B'),answer('a.js',''),JSON.stringify({files:[{name:'a.js',text:'1'},{name:'a.js',text:'2'}]})]){
  await api('reply',{t:task.id,text:bad});assert.equal(task.draft,null)
 }
 assert.equal(fs.readdirSync(p.folder).length,0)
})
test('不执行用户脚本，JS 语法错误拦截，未知类型标为待复核',async test=>{
 const ctx=await fixture(test),{api,p}=ctx
 fs.writeFileSync(path.join(p.folder,'script.js'),'throw Error("must not execute")')
 fs.writeFileSync(path.join(p.folder,'bad.json'),'{bad')
 const report=await api('check')
 assert.equal(report.pass,1);assert.equal(report.fail,1)
 const broken=await createDraft(ctx,'new.js','const invalid = ;')
 const r=await api('check',{t:broken.id})
 assert.equal(r.fail,1)
 await api('review',{t:broken.id,ok:true,reason:'试验'})
 await assert.rejects(api('apply',{t:broken.id,key:broken.draft.key}))
 const md=await createDraft(ctx,'doc.md','内容')
 assert.equal((await api('check',{t:md.id})).pending,1)
})
test('验收通过的新增文件保持 UTF-8，支持 JSON 代码块及换行格式',async t=>{
 const {p,api,make}=await fixture(t)
 const file=path.join(p.folder,'a.md')
 fs.writeFileSync(file,'\ufeff旧\r\n')
 const job=await make({kind:'code',files:['a.md','文档/说明.md']})
 await api('reply',{t:job.id,text:'```json\n'+JSON.stringify({files:[{name:'a.md',text:'新\n'},{name:'文档/说明.md',text:'新文件'}]})+'\n```'})
 await api('check',{t:job.id});await api('review',{t:job.id,ok:true,reason:'已核对'})
 await api('apply',{t:job.id,key:job.draft.key})
 assert.equal(fs.readFileSync(file,'utf8'),'\ufeff新\r\n')
 assert.equal(readSource(p,'文档/说明.md').text,'新文件')
})
test('Git 仅保存暂存内容，副本与恢复预览保留用户未提交的修改',async t=>{
 const {api,p}=await fixture(t,{repo:true})
 const base=await head(p)
 const file=path.join(p.folder,'sum.js')
 fs.writeFileSync(file,'export const sum=()=>3\n')
 await assert.rejects(api('commit',{head:base,description:'不应提交'}))
 await git(p.folder,['add','sum.js'])
 fs.writeFileSync(file,'// 用户额外修改\n')
 const preview=await api('commitPreview')
 const hash=await api('commit',{stamp:preview.stamp,files:['sum.js'],description:'独立测试'})
 assert.notEqual(hash,base)
 assert.match(await api('historyDiff',{hash}),/sum.js/)
 const backup=await api('clone',{hash:base})
 assert.equal(await head({folder:backup}),base)
 assert.match(fs.readFileSync(path.join(backup,'sum.js'),'utf8'),/a\+b/)
 assert.equal(fs.readFileSync(file,'utf8'),'// 用户额外修改\n')
 assert.equal((await git(backup,['remote'])).trim(),'')
 await assert.rejects(api('clone',{hash:'--version'}))
})
test('导出交接、报告和任务记录不混入其他项目',async t=>{
 const {api,make,q}=await fixture(t)
 await api('notes',{p:q.id,text:'无关项目材料'})
 const task=await make();await api('reply',{t:task.id,text:'已交付内容'})
 await api('record',{name:'打开应用',result:'pass',text:'可显示首页'})
 const out=await api('export')
 const files=fs.readdirSync(out)
 assert.deepEqual(files.sort(),['工作记录.json','项目交接.md','项目记忆.md','测试报告.md'].sort())
 for(const name of files)assert.ok(!fs.readFileSync(path.join(out,name),'utf8').includes('无关项目材料'))
 assert.equal(JSON.parse(fs.readFileSync(path.join(out,'工作记录.json'))).tasks.length,1)
 const handover=await api('handoff');assert.ok(handover.includes('已交付内容')&&!handover.includes('无关项目材料'))
})
