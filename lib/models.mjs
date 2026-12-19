import fs from 'node:fs'
import path from 'node:path'
import {check,InputError,root,readJson,sha,samePath} from './core.mjs'

export function modelRelation(a,b){
 if(!a||!b)return 'unconfirmed'
 if(a.key===b.key)return 'same'
 if(a.modelPolicy==='flash'&&b.modelPolicy==='flash')return 'same'
 if(a.modelId&&b.modelId)return a.modelId.toLowerCase()===b.modelId.toLowerCase()?'same':'different'
 return 'unconfirmed'
}
const mapping=Object.freeze({qoder:'DeepSeek-Flash',codebuddy:'deepseek-v4.1-flash',workbuddy:'deepseek-v4.1-flash'})
export const modelFor=key=>Object.hasOwn(mapping,key)?mapping[key]:''
export function selectModel(member,pref={}){
 const id=modelFor(member?.key)
 if(!id||member.method==='manual')return null
 const policy=pref.modelPolicy==='native'?'native':'flash'
 return {modelPolicy:policy,modelId:policy==='flash'?id:'',modelLabel:policy==='flash'?'DeepSeek Flash':'软件默认'}
}
export function qoderCLI(bridge){
 const dir=process.env.TIANGONG_QODER_DIR||path.join(path.dirname(bridge),'node_modules/@qodercn-ai/qoderclicn')
 if(!path.isAbsolute(dir)||dir.startsWith('\\\\'))return null
 try{
  const pkg=readJson(path.join(dir,'package.json'))
  const program=path.join(dir,'bundle/qoderclicn.js')
  check(pkg.name==='@qodercn-ai/qoderclicn'&&samePath(program,fs.realpathSync.native(program)),'无法核对 Qoder 组件')
  return {key:'qoder',method:'qoder-cli',program,version:pkg.version,fingerprint:sha(fs.readFileSync(program))}
 }catch{return null}
}
export function modelCheck(m){
 if(!m?.fingerprint||!modelFor(m.key))return null
 try{
  const proof=readJson(path.join(root,'artifacts','models.json'),{})[m.key]
  if(proof?.method!==m.method||proof.version!==m.version||proof.model!==modelFor(m.key)||proof.fingerprint!==m.fingerprint||!Number.isFinite(Date.parse(proof.ended.replace(' ','T')+'+08:00')))return null
  if(proof.ok&&proof.result==='TG_FLASH_OK'&&proof.selected===proof.model)return proof
  if(!proof.ok&&proof.result==='未获桌面通道授权')return proof
 }catch{}
 return null
}
function failed(m,raw){
 const name=m.key==='qoder'?'Qoder':m.key==='workbuddy'?'WorkBuddy 桌面版':'WorkBuddy Code'
 const value=String(raw||'')
 if(/unauthori[sz]ed|\b40[13]\b|login required|sign in|authentication (?:failed|required)|please (?:use|run) .login|未登录|未授权|登录已失效|无权访问/i.test(value))return new InputError(name+' 未获得调用授权，请检查对应软件的登录与权限。')
 if(/quota|rate.limit|\b429\b|限流|额度|余额不足|配额|insufficient/i.test(value)){
  const e=new InputError(name+' 额度不足或限流。')
  e.limit=true
  const n=Number(value.match(/retry[-_ ]after(?:[_ ]seconds)?["']?\s*[:=]\s*["']?(\d{1,6})\b/i)?.[1])
  if(n>0&&n<=86400)e.retryAt=Date.now()+Math.max(30,n)*1000
  return e
 }
 if(/invalid model|unsupported model|model.{0,35}(?:not found|not available|not supported)|模型.{0,12}(?:不存在|不可用|不支持)/i.test(value))return new InputError(name+' 当前无法使用指定的模型。请先检查可用模型或手动改回软件默认。')
 if(/network|ECONN|ETIMEDOUT|ENOTFOUND|fetch failed|网络|超时/i.test(value))return new InputError(name+' 连接失败，请检查网络。')
 return new InputError(name+' 没有返回可核对的最终答复，未自动重发。')
}
const safeModel=x=>typeof x==='string'&&/^[a-zA-Z0-9._/:+-]{1,70}$/.test(x)?x:''
export function parseModelResult(m,out,err,code,onModel=()=>{}){
 let selected='',reported='',end=null,error=false,used=[]
 const lines=out.replace(/^\ufeff/,'').split(/\r?\n/)
 for(const line of lines){
  let item
  try{item=JSON.parse(line)}catch{continue}
  if(item?.type==='system'&&item.model)selected=safeModel(item.model)
  if(item?.type==='assistant'&&item.message?.model)reported=safeModel(item.message.model)
  if(item?.type==='error')error=true
  if(item?.type==='result'){
   if(end)error=true
   end=item
   used=Object.keys(item.modelUsage||item.model_usage||{}).map(safeModel)
  }
 }
 if(code!==0||error||!end||end.is_error||end.subtype==='error'||typeof end.result!=='string'||!end.result.trim())throw failed(m,err+'\n'+out.slice(-8000))
 const expected=m.modelPolicy==='native'?'':modelFor(m.key)
 const same=x=>x.toLowerCase()===expected.toLowerCase()
 const accept=x=>same(x)||m.key==='qoder'&&x==='dfmodel'
 if(expected){
  check(same(selected)&&!!(reported||used.length)&&[reported,...used].filter(Boolean).every(accept)&&!used.includes(''),'程序未确认指定的 DeepSeek Flash 或回报了不同模型，已停止后续派发。请核对本机设置。')
 }
 // 只保留通道实际返回的计数，不存整段厂商回执。
 const u=end.usage||{}
 const metric=x=>Number.isSafeInteger(x)&&x>=0
 const count=metric(u.total_tokens)&&u.total_tokens>0?{tokens:u.total_tokens}:
   metric(u.input_tokens)&&metric(u.output_tokens)&&u.input_tokens+u.output_tokens>0?{input:u.input_tokens,output:u.output_tokens,tokens:u.input_tokens+u.output_tokens}:{}
 onModel({...count,method:m.method,requested:expected,selected,reported:reported||used[0]||'',usage:used.slice(0,4),policy:expected?'flash':'native'})
 return end.result.trim()
}
export function modelArgs(m,args){
 if(m.modelPolicy!=='native'){
  const id=modelFor(m.key)
  check(id&&(!m.modelId||m.modelId===id),'模型选择已变化，请重新核对。')
  args.push('--model',id)
 }
 return args
}
export function qoderCommand(m,cwd,text,bridge,onModel){
 const target=qoderCLI(bridge)
 check(m.key==='qoder'&&target&&m.fingerprint===target.fingerprint,'Qoder 本机程序已变化，请重启再核对。')
 const args=[target.program,'--print','--tools=','--permission-mode=dont_ask','--strict-mcp-config','--mcp-config={"mcpServers":{}}','--setting-sources=user','--no-session-persistence','--max-turns=1','--output-format=stream-json','--max-model-request-retries=0']
 return {program:process.execPath,args:modelArgs(m,args),stdin:text,env:{TMP:cwd,TEMP:cwd},parser:(...parts)=>parseModelResult(m,...parts,onModel)}
}
