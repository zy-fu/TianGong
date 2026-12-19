import path from 'node:path'
import fs from 'node:fs'
import {root,readJson} from '../lib/core.mjs'
const session=readJson(path.join(root,'data/session.local.json'))
const [verb='list',p,t,file]=process.argv.slice(2)
if(!session||!/^http:\/\/127\.0\.0\.1:\d+$/.test(session.origin)){
 console.error('请先启动天工.exe');process.exit(1)
}
async function api(a,values={}){
 const headers=new Headers({Origin:session.origin,'content-type':'application/json'})
 headers.set('X-Tiangong',session.key)
 const r=await fetch(session.origin+'/api',{method:'POST',redirect:'error',headers,body:JSON.stringify({...values,a,p})})
 const value=await r.json()
 if(!r.ok)throw Error(value)
 return value
}
let result
if(verb==='list')result=(await api('state')).projects
else if(verb==='status'&&p){
 const {p:project,team}=await api('state')
 const {id,name,folder,pause,used,dailyCap,stats,flows,stable}=project
 result={id,name,folder,pause,used,dailyCap,stats,stable,
  team:Object.values(team).filter(t=>t.enabled).map(t=>({who:t.key,auto:t.auto,role:t.role,model:t.modelId,verified:t.verified,blocked:t.limit?.blocked})),
  rounds:flows.map(f=>({id:f.id,title:f.title,base:f.base,progress:f.progress.percent,issue:f.issue,merged:!!f.merged,closed:!!f.closed})).slice(0,10)}
}
else if(verb==='hall'&&p){
 const f=(await api('state')).p.flows.find(x=>!t||x.id===t)
 result=f?{id:f.id,title:f.title,base:f.base,progress:f.progress,issue:f.issue,warnings:f.warnings,stamp:f.stamp,
  nodes:f.nodes.map(({id,task,who,title,status,needs,report,commit,filesChanged})=>({id,task,who,title,status,needs,report,commit,filesChanged}))}:null
}
else if(verb==='flow-plan'&&p&&t)result=await api('flowPlan',readJson(t))
else if(verb==='flow-start'&&p&&t&&file&&process.argv[6]==='--confirmed')result=await api('flowStart',{id:t,stamp:file,confirmed:true})
else if(verb==='flow-diff'&&p&&t)result=await api('flowDiff',{id:t})
else if(verb==='report'&&p&&t){
 const r=await api('report',{id:t})
 result={id:r.id,name:r.name,pass:r.pass,fail:r.fail,pending:r.pending,hash:r.hash,items:r.items.filter(x=>x.ok!==true).slice(0,10).map(x=>({name:x.name,ok:x.ok,info:x.info.slice(0,400)}))}
}
else if(verb==='metrics'&&p)result=(await api('state')).p.insights
else if(verb==='tasks')result=(await api('state')).p.tasks
else if(['task','round','receipt','duplicates'].includes(verb))result=await api(verb,{t})
else if(verb==='handoff')result=await api('handoff')
else if(verb==='draft'&&p&&t)result=await api('create',JSON.parse(fs.readFileSync(t,'utf8').replace(/^\ufeff/,'')))
else if(verb==='reply'&&p&&t&&file)result=await api('reply',{t,text:fs.readFileSync(file,'utf8')})
else if(verb==='send'&&p&&t){
 const prior=await api('duplicates',{t})
 if(prior.length&&file!=='--repeat')result={sent:false,warning:'同样的目标和材料已有任务，先查看回执。确需再次发出时加 --repeat。',prior}
 else result=await api('send',{ids:[t]})
}
else if(verb==='stop'&&p&&t)result=await api('stop',{t})
else throw Error('使用 list / status 项目ID / hall 项目ID / flow-plan 项目ID 文件 / receipt 项目ID 任务ID / tasks 项目ID / task 或 round 项目ID 任务ID / handoff 项目ID / draft 项目ID 任务JSON文件 / reply 项目ID 任务ID 回复文件 / send 或 stop 项目ID 任务ID')
console.log(typeof result==='string'?result:JSON.stringify(result,null,2))
