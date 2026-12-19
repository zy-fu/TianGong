import test from 'node:test'
import assert from 'node:assert/strict'
import {historyTracks} from '../public/history.js'
import {fixture} from './helpers.mjs'
import {git} from '../lib/git.mjs'
import path from 'node:path'
import fs from 'node:fs'
test('分叉、合并、独立历史和截断的父提交按实际关系绘图',()=>{
 const {columns,edges,count}=historyTracks([
  {hash:'merge',parents:['dev','side']},{hash:'side',parents:['common']},
  {hash:'dev',parents:['common']},{hash:'common',parents:['older']},{hash:'separate',parents:[]}
 ])
 assert.equal(count,2)
 assert.notEqual(columns.get('dev'),columns.get('side'))
 assert.deepEqual(edges,[['merge','dev'],['merge','side'],['side','common'],['dev','common']])
 assert.equal(historyTracks([]).count,0)
})
test('可以查阅旁支版本差异，合并有两条来源，不更改当前工作区',async t=>{
 const {p,api}=await fixture(t,{repo:true})
 const run=(...args)=>git(p.folder,['-c','core.hooksPath=NUL','-c','commit.gpgSign=false',...args])
 async function save(file){
  fs.writeFileSync(path.join(p.folder,file),file+'\n')
  await run('add',file)
  await run('commit','-m',file)
  return (await run('rev-parse','HEAD')).trim()
 }
 await run('switch','-c','side')
 const other=await save('side.txt')
 await run('switch','main')
 const main=await save('main.txt')
 const before=await api('lineage')
 assert.equal(before.head,main)
 assert.equal(before.history.length,3)
 assert.match(await api('historyDiff',{hash:other}),/side\.txt/)
 await assert.rejects(api('historyDiff',{hash:'f'.repeat(40)}))
 assert.equal((await api('version')).head,main)
 assert.equal((await run('status','--porcelain')).trim(),'')
 await run('merge','--no-ff','side','-m','合并旁支')
 const after=await api('lineage')
 assert.deepEqual(after.history[0].parents,[main,other])
 assert.equal(historyTracks(after.history).edges.length,4)
 assert.equal((await run('remote')).trim(),'')
})
