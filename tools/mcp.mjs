// Local, single-project, read-only MCP server. Never accept an action name from a client.
import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {root} from '../lib/core.mjs'
const versions=['2025-06-18','2025-03-26','2024-11-05']
const tools=[['tiangong_status','汇总该项目的待办、执行、验收与本地调用上限'],['tiangong_tests','汇总最近测试和待核对数']].map(([name,description])=>({
 name,description,inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false}
}))
export function protocol(read){
 let ready=false,initialized=false
 return async msg=>{
  const id=msg?.id??null
  const failure=(code,message)=>({jsonrpc:'2.0',id,error:{code,message}})
  const ok=result=>({jsonrpc:'2.0',id,result})
  if(msg?.jsonrpc!=='2.0'||typeof msg.method!=='string'||(id!==null&&typeof id!=='string'&&!Number.isSafeInteger(id)))return failure(-32600,'Invalid Request')
  if(!Object.hasOwn(msg,'id')){
   if(msg.method==='notifications/initialized'&&initialized)ready=true
   return null
  }
  if(msg.method==='initialize'){
   initialized=true;ready=false
   const ask=msg.params?.protocolVersion
   return ok({protocolVersion:versions.includes(ask)?ask:versions[0],capabilities:{tools:{listChanged:false}},serverInfo:{name:'tiangong-local',version:'4.0.0'}})
  }
  if(msg.method==='ping')return ok({})
  if(!ready)return failure(-32002,'Initialize first')
  if(msg.method==='tools/list')return ok({tools})
  if(msg.method!=='tools/call')return failure(-32601,'Method not found')
  const {name,arguments:args={}}=msg.params||{}
  if(!tools.some(t=>t.name===name)||!args||Array.isArray(args)||typeof args!=='object'||Object.keys(args).length)return failure(-32602,'Invalid params')
  try{
   const data=await read(name==='tiangong_tests'?'tests':'status')
   return ok({content:[{type:'text',text:JSON.stringify(data)}]})
  }catch{return ok({isError:true,content:[{type:'text',text:'项目未授权或天工当前不可用'}]})}
 }
}
async function query(which){
 const project=process.argv[2]
 if(!/^[\da-f-]{36}$/i.test(project))throw Error()
 const {origin,key}=JSON.parse(fs.readFileSync(path.join(root,'data','session.local.json'),'utf8'))
 if(!/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(origin))throw Error()
 const res=await fetch(origin+'/api',{method:'POST',redirect:'error',headers:{Origin:origin,'X-Tiangong':key,'Content-Type':'application/json'},
  body:JSON.stringify({a:'mcpRead',p:project,which}),signal:AbortSignal.timeout(6000)})
 if(!res.ok)throw Error()
 return res.json()
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const call=protocol(query)
 let buffer='',discard=false
 process.stdin.setEncoding('utf8')
 for await(const chunk of process.stdin){
  buffer+=chunk
  let end
  while((end=buffer.indexOf('\n'))>=0){
   const line=buffer.slice(0,end).trim()
   buffer=buffer.slice(end+1)
   if(discard){discard=false;continue}
   if(!line)continue
   let result
   try{if(line.length>64000)throw Error();result=await call(JSON.parse(line))}
   catch{result={jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}}}
   if(result)process.stdout.write(JSON.stringify(result)+'\n')
  }
  if(buffer.length>64000){discard=true;buffer=''}
 }
}
