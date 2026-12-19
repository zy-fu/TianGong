import test from 'node:test'
import assert from 'node:assert/strict'
import {copilotReply,taskCommand} from '../lib/providers.mjs'
import {formatCases} from '../lib/build.mjs'
import {casesSummary} from '../lib/tasks.mjs'
import {runStats} from '../lib/context.mjs'

const prompt='只读测试'
test('Copilot 读取结构化终稿，忽略中间事件并保留中文与转义换行',()=>{
 const cmd=taskCommand({method:'copilot'},'.',prompt)
 assert.equal(cmd.args[cmd.args.indexOf('--output-format')+1],'json')
 const reply=JSON.stringify({cases:[{name:'中文长行'.repeat(12),args:['a\nb'],expect:0}]})
 const out=[{type:'session.start',data:{id:'omit'}},{type:'assistant.message',data:{content:'旧'}},{type:'assistant.message',data:{content:reply}},{type:'result',subtype:'success'}].map(e=>JSON.stringify(e)).join('\n')
 assert.equal(cmd.parser(out,'',0),reply)
 assert.throws(()=>copilotReply(out,'quota',1),/额度/)
 assert.throws(()=>copilotReply(out+'\n{"type":"session.error","data":{"message":"429"}}','',0),/额度/)
 assert.throws(()=>copilotReply('{"type":"user.message","data":{"content":"input"}}','',0),/答复/)
})
test('旧版中文名称硬换行只修复测试名称，保留原始回执',()=>{
 const reply='{"cases":[{"name":"最大合法安\r\n排","args":\n[12,90,30],"expect":1410}]}'
 const spec={cases:[]}
 assert.throws(()=>formatCases(reply,spec))
 assert.deepEqual(formatCases(reply,spec,true),[{name:'最大合法安排',args:[12,90,30],expect:1410}])
 assert.equal(casesSummary({reply,who:'copilot',step:'cases',status:'已交付'}),'交付了 1 组独立测试样例。')
 assert.throws(()=>formatCases(reply,{cases:[{args:[12,90,30],expect:999}]},true),/冲突/)
 assert.match(reply,/\r\n/)
})
test('不修补换行的参数、嵌套字段和期望值，不接受数值溢出',()=>{
 for(const row of ['"args":["a\nb"],"expect":1','"args":[{"name":"a\nb"}],"expect":1','"args":[],"expect":{"name":"a\nb"}','"args":[],"expect":1e900']){
  assert.throws(()=>formatCases('{"cases":[{"name":"样\n例",'+row+'}]}',{cases:[]},true))
 }
})
test('经历一次返工的成功轮次只计一次，人工复核进入待处理',()=>{
 const tasks=['已分工','已退回','已审查','已验收','已汇总'].map(status=>({group:'a',status}))
 assert.equal(runStats({tasks}).done,1)
 tasks.push({group:'b',status:'需人工核对'})
 assert.deepEqual(runStats({tasks}),{done:1,total:2,pending:1,active:0})
})
