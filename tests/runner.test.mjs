import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fixture} from './helpers.mjs'
test('在文件副本中执行受限 Node 测试，不写原项目，不传入账户环境',async t=>{
 const {p,api}=await fixture(t)
 const file='calc.test.mjs'
 fs.writeFileSync(path.join(p.folder,'calc.mjs'),'export const a=3')
 fs.writeFileSync(path.join(p.folder,file),[
  'import test from "node:test";import assert from "node:assert/strict";import fs from "node:fs";import {a} from "./calc.mjs"',
  'test("fixture",()=>{assert.equal(a,3);assert.equal(process.env.GITHUB_TOKEN,undefined);fs.writeFileSync("output.txt","pass")})'
 ].join('\n'))
 const names=await api('testFiles')
 assert.deepEqual(names,[file])
 const {hash}=await api('testSource',{file})
 await assert.rejects(api('runTest',{file,hash}),/还没有确认/)
 const r=await api('runTest',{file,hash,confirmed:true})
 assert.equal(r.pass,1,r.items[0].info)
 assert.ok(!fs.existsSync(path.join(p.folder,'output.txt')))
 fs.writeFileSync(path.join(p.folder,file),'throw Error("no")')
 await assert.rejects(api('runTest',{file,hash,confirmed:true}),/变化/)
 const next=await api('testSource',{file})
 const r2=await api('runTest',{file,hash:next.hash,confirmed:true})
 assert.equal(r2.fail,1)
 await assert.rejects(api('testSource',{file:'calc.mjs'}))
 await assert.rejects(api('testSource',{file:'../calc.test.mjs'}))
})
test('语法检查支持 Python，检查不执行脚本',async t=>{
 const {p,api}=await fixture(t)
 fs.writeFileSync(path.join(p.folder,'correct.py'),'raise RuntimeError("do not execute")')
 fs.writeFileSync(path.join(p.folder,'bad.py'),'if True print(1)')
 const r=await api('check')
 if(process.env.TIANGONG_PYTHON){
  assert.equal(r.pass,1)
  assert.equal(r.fail,1)
 }else{
  assert.equal(r.pending,2)
  assert.equal(r.pass+r.fail,0)
 }
 assert.ok(!fs.existsSync(path.join(p.folder,'__pycache__')))
})
