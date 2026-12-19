import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fixture} from './helpers.mjs'
import {git} from '../lib/git.mjs'
import {sha} from '../lib/core.mjs'
const file='sum.test.mjs'
const contents="import test from 'node:test'\nimport assert from 'node:assert/strict'\nimport {sum} from './sum.js'\ntest('sum',()=>assert.equal(sum(1,2),3))\n"
async function setup(t){
 const {p,api,dir}=await fixture(t,{repo:true})
 const source=path.join(p.folder,file)
 fs.writeFileSync(source,contents)
 await git(p.folder,['add',file]);await git(p.folder,['commit','-m','加入测试'])
 const test=await api('testSource',{file})
 const config={confirmed:true,scripts:[{file,hash:test.hash,category:'功能'}],manual:[{category:'界面',text:'核对界面标题'}]}
 const plan=await api('regressionSet',config)
 const run=async(answers=[])=>api('regressionRun',{confirmed:true,stamp:(await api('regressionPreview')).stamp,answers})
 const manual={id:plan.manual[0].id,ok:true,info:'用例内手动记录的示例依据'}
 return {api,dir,p,source,plan,run,manual,config}
}
test('按已确认脚本指纹执行，拒绝跨项目与过期脚本，未验证留空',async t=>{
 const {api,p,plan,source,run,manual}=await setup(t)
 const preview=await api('regressionPreview')
 assert.ok(preview.scripts[0].text.includes('sum'))
 await assert.rejects(api('regressionRun',{stamp:preview.stamp}))
 await assert.rejects(run([{...manual,info:''}]),/实测依据/)
 const r=await run()
 assert.equal(r.pass,1);assert.equal(r.pending,1);assert.equal(r.regression,plan.id)
 assert.equal(r.links.length,1)
 assert.equal(r.metrics[0].unit,'ms')
 fs.writeFileSync(source,'throw new Error("changed")')
 await assert.rejects(api('regressionPreview'),/已更新/)
 assert.equal(p.usage.length,0)
})
test('成果快照保留截图和前后文本，显示回归退步与测量差异，拒绝错版报告',async t=>{
 const {api,p,dir,run,manual}=await setup(t)
 const img=path.join(p.folder,'页面.png')
 fs.writeFileSync(img,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGBgB0q5wAAAABJRU5ErkJggg==','base64'))
 const report=await run([manual])
 const before=await api('baseline',{title:'改动前',report:report.id,image:'页面.png',metric:{name:'时间',unit:'秒',value:10}})
 fs.writeFileSync(path.join(p.folder,'sum.js'),'export const sum=(a,b)=>0\n')
 await assert.rejects(api('baseline',{title:'改动后',report:report.id}),/不一致/)
 const r=await run([manual])
 assert.equal(r.fail,1)
 const after=await api('baseline',{title:'改动后',report:r.id,metric:{name:'时间',unit:'秒',value:5}})
 const result=await api('compare',{before,after})
 assert.match(result.before.src,/^data:image\/png/)
 assert.deepEqual(result.changes,[{name:'sum.js',kind:'修改'}])
 assert.ok(result.checks.some(x=>x.label==='退步'))
 assert.ok(result.metrics.some(x=>x.unit==='秒'&&x.delta===-5))
 assert.match(await api('compareFile',{before,after,name:'sum.js'}),/\+export const sum/)
 await assert.rejects(api('compareFile',{before,after,name:'../sum.js'}))
 fs.writeFileSync(path.join(dir,'evidence',p.id,before,'screen'),'corrupt')
 await assert.rejects(api('compare',{before,after}),/指纹/)
})
test('未验收只允许导出核对清单。当前版通过后核对压缩包、成品与校验清单，保留原分支',async t=>{
 const {api,p,run,manual}=await setup(t)
 const summary='改进加法结果'
 const first=await api('shippingPlan',{summary})
 assert.ok(first.reasons.length)
 await assert.rejects(api('deliver',{summary,stamp:first.stamp,confirmed:true,full:true}))
 const notes=await api('deliver',{summary,stamp:first.stamp,confirmed:true,full:false})
 assert.ok(!fs.existsSync(path.join(notes.folder,'源码.zip')))
 fs.writeFileSync(path.join(p.folder,'.gitignore'),'dist/\n')
 fs.mkdirSync(path.join(p.folder,'dist'));fs.writeFileSync(path.join(p.folder,'dist','测试.zip'),'PK\x05\x06'+'\0'.repeat(18))
 await git(p.folder,['add','.gitignore']);await git(p.folder,['commit','-m','忽略成品目录'])
 const r=await run([manual]);assert.equal(r.fail+r.pending,0)
 const b={summary,product:'dist/测试.zip'}
 const ready=await api('shippingPlan',b)
 assert.deepEqual(ready.reasons,[])
 await assert.rejects(api('deliver',{...b,confirmed:true,full:true,stamp:first.stamp}))
 const pack=await api('deliver',{...b,confirmed:true,full:true,stamp:ready.stamp})
 for(const item of pack.entries)assert.equal(sha(fs.readFileSync(path.join(pack.folder,item.name))),item.sha256)
 assert.equal(fs.readFileSync(path.join(pack.folder,'源码.zip')).toString('ascii',0,2),'PK')
 assert.equal((await api('version')).head,ready.base)
 assert.equal((await api('version')).changes.length,0)
 await assert.rejects(api('shippingPlan',{product:'../伪装.zip'}))
 fs.writeFileSync(path.join(p.folder,'.env'),'DEMO_ONLY')
 await git(p.folder,['add','.env']);await git(p.folder,['commit','-m','演示文件'])
 assert.ok((await api('shippingPlan',{})).blocked.includes('.env'))
})
