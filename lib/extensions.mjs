import path from 'node:path'
import fs from 'node:fs'
import {sha,check,InputError,clean,exists,readJson,samePath,root} from './core.mjs'

const allowed=new Set(['id','name','role','type','program','sha256','args','endpoint','model','keyEnv'])
function plain(value,limit=60){
 const text=clean(value,limit,'通道说明')
 check(!/[\0-\x1f<>]/.test(text),'不能使用控制字符或标签')
 return text
}
function checkExe(value,hash){
 check(path.isAbsolute(value)&&!value.startsWith('\\\\')&&/\.exe$/i.test(value)&&samePath(value,fs.realpathSync.native(value)),'请选择本机可执行程序')
 const stat=fs.lstatSync(value)
 check(stat.isFile()&&!stat.isSymbolicLink()&&stat.size<200*1024*1024&&/^[0-9a-f]{64}$/i.test(hash)
  &&sha(fs.readFileSync(value))===hash.toLowerCase(),'扩展程序已变更或未通过校验')
}
export function adapter(config){
 check(config&&Object.keys(config).every(k=>allowed.has(k))&&/^[a-z][a-z0-9]{1,14}$/.test(config.id),'扩展标识或字段无效')
 const key='ext_'+config.id
 const value={key,name:plain(config.name,32),role:plain(config.role||'协作',36),primary:false,extension:true,icon:'',
  fingerprint:sha(JSON.stringify(config)),config,modelId:plain(config.model||'自定义',80)}
 check(/^[\p{L}\d_.:+/-]{1,80}$/u.test(value.modelId),'模型名无效')
 if(config.type==='cli'){
  checkExe(config.program,config.sha256)
  check(Array.isArray(config.args)&&config.args.length<=20&&config.args.every(s=>typeof s==='string'&&s.length<=160&&!/[\x00-\x1f]|password|token|api[-_]?key|secret/i.test(s)),'扩展参数不合规')
  return {...value,method:'custom-cli',info:'本机自定义命令 · '+path.basename(config.program)+' · 默认关闭，核对后在本项目启用'}
 }
 check(config.type==='chat'&&config.model,'请选择支持的通道格式')
 const u=new URL(config.endpoint)
 const local=['127.0.0.1','[::1]','localhost'].includes(u.hostname)
 check(!u.username&&!u.password&&!u.search&&!u.hash&&/\/chat\/completions\/?$/.test(u.pathname)&&
  (u.protocol==='https:'||local&&u.protocol==='http:'),'只支持 HTTPS 或本机回环地址')
 check((local&&!config.keyEnv)||/^TIANGONG_KEY_[A-Z0-9_]{1,48}$/.test(config.keyEnv),'只允许读取专用环境变量')
 return {...value,method:'custom-chat',info:'兼容对话接口 · '+u.origin+' · 使用你自己的额度，默认关闭'}
}
export function extensions(dir){
 const file=path.join(dir,'adapters.local.json'),all={},issues=[]
 if(exists(file))try{
  check(fs.statSync(file).size<32000&&samePath(file,fs.realpathSync.native(file)),'扩展配置无效')
  const config=readJson(file)
  check(Array.isArray(config)&&config.length<=16,'请检查通道数量')
  config.forEach((row,index)=>{
   try{
    const m=adapter(row)
    check(!all[m.key],'重复通道')
    all[m.key]=m
   }catch{issues.push('第 '+(index+1)+' 项未通过校验，未加载')}
  })
 }catch{issues.push('本机扩展文件无法使用，已忽略')}
 return {all,issues}
}
export function pathSettings(dir){
 const file=path.join(dir,'locations.local.json')
 let stored={}
 try{if(exists(file)&&fs.statSync(file).size<8192)stored=readJson(file)||{}}catch{}
 const app=process.env.LOCALAPPDATA||path.join(root,'runtime')
 const programs=process.env.ProgramFiles||app
 const result={}
 for(const [key,defaultValue] of Object.entries({bridge:path.join(root,'runtime','agent-bridge','bridge.mjs'),
  deepseek:path.join(app,'Programs','DeepSeek Harness','DeepSeek Harness.exe'),cursor:path.join(app,'Programs','cursor','Cursor.exe'),
  copilot:path.join(programs,'GitHub Copilot','github.exe'),editor:path.join(app,'Programs','CodeBuddy CN','CodeBuddy CN.exe'),workbuddy:path.join(app,'WorkBuddy','versions')})){
  const value=stored[key]
  result[key]=typeof value==='string'&&path.isAbsolute(value)&&!value.startsWith('\\\\')&&path.extname(value)===path.extname(defaultValue)?value:defaultValue
 }
 return result
}
export function customCLI(m,cwd,text){
 const cfg=m.config
 checkExe(cfg.program,cfg.sha256)
 const cleanEnv={TEMP:cwd,TMP:cwd,NO_COLOR:'1'}
 for(const key of ['PATH','SystemRoot','USERPROFILE','HOME','APPDATA','LOCALAPPDATA','ProgramFiles','LANG'])if(process.env[key])cleanEnv[key]=process.env[key]
 return {program:cfg.program,args:cfg.args,stdin:text,cleanEnv}
}
export async function compatibleChat(m,prompt,{signal,onModel=()=>{}}={}){
 const {config:c}=m
 check(adapter(c).fingerprint===m.fingerprint,'扩展配置已变化，请重新核对')
 const headers=new Headers({'Content-Type':'application/json'})
 const key=c.keyEnv?process.env[c.keyEnv]:''
 if(c.keyEnv)check(!!key,'未配置该通道的专用环境变量')
 if(key)headers.set('Authorization','Bearer '+key)
 const timeout=AbortSignal.timeout(120000)
 try{
  const result=await fetch(c.endpoint,{method:'POST',headers,redirect:'error',signal:signal?AbortSignal.any([signal,timeout]):timeout,
   body:JSON.stringify({model:c.model,messages:[{role:'user',content:prompt}],stream:false})})
  if(!result.ok){
   await result.body?.cancel()
   throw new InputError(result.status===429?'通道限流，请稍后手动核对':[401,403].includes(result.status)?'通道未授权':'接口调用失败 HTTP '+result.status)
  }
  let size=0
  const chunks=[]
  for await(const buf of result.body){
   size+=buf.length
   check(size<=1500000,'通道答复过长')
   chunks.push(buf)
  }
  let body
  try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{throw new InputError('兼容接口答复格式不符')}
  const answer=clean(body.choices?.[0]?.message?.content,250000,'答复')
  check(!body.model||body.model===c.model,'返回模型和所选模型不一致，请核对')
  const tokens=body.usage?.total_tokens
  onModel({method:m.method,requested:c.model,selected:c.model,reported:body.model||'',...(Number.isSafeInteger(tokens)&&tokens>=0?{tokens}:{})})
  return answer
 }catch(e){
  if(e instanceof InputError)throw e
  throw new InputError(timeout.aborted?'兼容接口等待超时':'兼容接口连接失败，未自动重试')
 }
}
