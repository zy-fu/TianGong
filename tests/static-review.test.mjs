import test from 'node:test'
import assert from 'node:assert/strict'
import {readReview,candidateKey} from '../lib/static-review.mjs'
import {reviewOptions} from '../lib/decisions.mjs'
import {reviewTurn} from '../lib/review-evidence.mjs'
import {sha} from '../lib/core.mjs'

const files=[{name:'sum.js',hash:'v1'},{name:'filter.js',hash:'v2'}]
const decision=(data,field='ok')=>readReview(JSON.stringify({summary:'复核说明',...data}),field,files)

test('旧格式可读取，否决、矛盾或格式错误均不能变成通过',()=>{
 assert.equal(decision({ok:true}).ok,true)
 assert.equal(decision({pass:true,issues:[]},'pass').pass,true)
 for(const bad of [{ok:true,issues:['有缺陷']},{ok:true,pass:false},{ok:true,pending:'未验证'},{ok:true,pending:[{}]},{ok:'false'},{summary:'',ok:true}]){
  assert.throws(()=>decision(bad))
 }
 assert.throws(()=>readReview('无结论','ok',files))
 assert.throws(()=>decision({pass:true},'pass'))
 for(const issues of [[],['还没合并'],[{file:'其他.js',trigger:'保存',impact:'报错'}],[{file:'sum.js',impact:'报错'}]]){
  const result=decision({ok:false,issues})
  assert.equal(result.ok,false)
  assert.equal(result.kind,'unresolved')
 }
})

test('只比较同一份交付的结论，保留同版真实分歧',()=>{
 const task=(id,revision,pass)=>({id,round:'r',revision,verdict:{pass}})
 const old=task('a',0,false),fixed=task('b',1,true)
 assert.deepEqual(reviewOptions({tasks:[fixed,old]}),[])
 assert.deepEqual(reviewOptions({tasks:[fixed,{...old,revision:1,verdict:{pass:false,kind:'unresolved'}}]}),[])
 const split=reviewOptions({tasks:[fixed,task('c',1,false),old]})
 assert.deepEqual(split[0].views.map(x=>x.task),['b','c'])
 const lane=(id,forwarded,ok)=>({id,round:'x',flowId:'x',forwarded,review:{ok}})
 assert.deepEqual(reviewOptions({tasks:[lane('a',files,true),lane('b',files.slice(1),false)]}),[])
 const reversed=files.slice().reverse()
 assert.equal(candidateKey(files),candidateKey(reversed))
 assert.equal(reviewOptions({tasks:[lane('a',files,true),lane('b',reversed,false)]}).length,1)
})

test('历史否决计入同版次数，按轮次和任务隔离，失败未得到回复不计审查',()=>{
 const file={name:'sum.js',text:'x',hash:sha('x')}
 const code={id:'code',goal:'开发',code:true,draft:{checked:'1',key:'1',files:[file]}}
 const f={id:'flow',nodes:[{id:'N1',kind:'code',task:'code',commit:'c'}]}
 const n={id:'N2',needs:['N1'],proof:{hash:'new'}}
 const old={flowId:f.id,lane:'N2',attempts:1,superseded:true,reply:'旧回复',review:{ok:false},forwarded:[file]}
 const p={tasks:[code,old,{...old,flowId:'else'},{...old,lane:'N3'},{...old,reply:''}]}
 assert.equal(reviewTurn(p,f,n).followUp,true)
 assert.throws(()=>reviewTurn(p,f,{...n,proof:null}),/补充新的本机报告/)
 p.tasks.push({...old})
 assert.throws(()=>reviewTurn(p,f,n),/已审查两次/)
})
