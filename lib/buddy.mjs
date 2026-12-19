import {pathSettings} from './extensions.mjs'
import {root} from './core.mjs'
import path from 'node:path'
import fs from 'node:fs'
import {modelArgs,parseModelResult} from './models.mjs'
import {check,versionFolder,exists,sha,samePath,InputError} from './core.mjs'

// Match the locally installed desktop distribution, without moving account data.
export function desktopBuddy(){
 const base=versionFolder(pathSettings(path.join(root,'data')).workbuddy,'','resources/app.asar.unpacked/cli')
 if(!base)return null
 try{
  const version=JSON.parse(fs.readFileSync(path.join(base,'package.json'),'utf8')).version
  check(JSON.parse(fs.readFileSync(path.join(base,'product.json'),'utf8')).productName==='WorkBuddy','本机组件不属于 WorkBuddy')
  const parts=['bin/codebuddy','dist/codebuddy-lite-wb.mjs','product.json'].map(part=>{
    const file=path.join(base,part)
    check(samePath(file,fs.realpathSync.native(file)),'组件路径已改变')
    return sha(fs.readFileSync(file))
  })
  return {key:'workbuddy',method:'buddy-desktop',program:path.join(base,'bin/codebuddy'),version,fingerprint:sha(parts.join('/'))}
 }catch{return null}
}
export function codeBuddy(bridge){
 const dir=process.env.TIANGONG_CODEBUDDY_DIR||path.join(path.dirname(bridge),'node_modules/@tencent-ai/codebuddy-code')
 if(!path.isAbsolute(dir)||dir.startsWith('\\\\'))return null
 try{
   const version=JSON.parse(fs.readFileSync(path.join(dir,'package.json'),'utf8')).version
   check(JSON.parse(fs.readFileSync(path.join(dir,'product.json'),'utf8')).productName==='CodeBuddy','本机组件不属于 CodeBuddy')
   const parts=['product.json','bin/codebuddy','dist/codebuddy-headless.js'].map(name=>{
    const file=path.join(dir,name)
    check(samePath(file,fs.realpathSync.native(file)),'组件路径已改变')
    return sha(fs.readFileSync(file))
   })
   return {key:'codebuddy',method:'buddy-code',program:path.join(dir,'bin/codebuddy'),version,fingerprint:sha(parts.join('/'))}
 }catch{return null}
}
export function buddyCommand(m,cwd,text,bridge,onModel){
 const desktop=m.key==='workbuddy'&&m.method==='buddy-desktop'
 const actual=desktop?desktopBuddy():m.key==='codebuddy'&&m.method==='buddy-code'&&bridge?codeBuddy(bridge):null
 check(actual&&m.fingerprint===actual.fingerprint,'腾讯程序或通道已变化，请重新验证。')
 const env={CODEBUDDY_SKIP_GIT_BASH_CHECK:'1',NO_COLOR:'1',DISABLE_AUTOUPDATER:'1',DISABLE_TELEMETRY:'1',CODEBUDDY_DISABLE_PLUGIN_INSTALLS:'1',CODEBUDDY_SKIP_BUILTIN_MARKETPLACE:'1',CODEBUDDY_DISABLE_REMOTE_CONTROL:'1',CODEBUDDY_DISABLE_CUSTOM_MODELS_FILE:'1',TEMP:cwd,TMP:cwd}
 if(desktop)env.CODEBUDDY_FORCE_LITE_WB_BUNDLE='1'
 for(const key of ['PATH','SystemRoot','WINDIR','PATHEXT','ComSpec','USERPROFILE','HOME','HOMEPATH','HOMEDRIVE','LOCALAPPDATA','APPDATA','ProgramData','LANG']){
  if(process.env[key])env[key]=process.env[key]
 }
 const args=[actual.program,'--print','--output-format','stream-json','--verbose','--input-format','text','--permission-mode','dontAsk','--tools=','--agent','cli','--max-turns','1','--no-session-persistence','--strict-mcp-config','--mcp-config','{"mcpServers":{}}','--setting-sources','project','--settings',JSON.stringify({autoUpdates:false,disableAllHooks:true,promptSuggestionEnabled:false})]
 return {program:process.execPath,args:modelArgs(m,args),stdin:text,cleanEnv:env,parser:(...parts)=>parseModelResult(m,...parts,onModel)}
}
export function parseBuddy(out,err,code){
 let result
 try{
  const data=JSON.parse(out)
  result=(Array.isArray(data)?data:[data]).findLast(x=>x.type==='result')
 }catch{}
 if(code===0&&result&&!result.is_error&&typeof result.result==='string'&&result.result.trim())return result.result.trim()
 const status=err+'\n'+out
 if(/unauthorized|login|sign in|authentication|401\b|授权|未登录/i.test(status))throw new InputError('WorkBuddy 桌面账号未获得本次调用授权')
 if(/429\b|quota|余额|配额|限流/i.test(status))throw new InputError('WorkBuddy 额度不足或限流')
 if(/network|econn|ETIMEDOUT|fetch failed|网络/i.test(status))throw new InputError('WorkBuddy 未能连通服务')
 if(/unknown option|invalid option|invalid argument/i.test(status))throw new InputError('本机 WorkBuddy 的参数与预期不符')
 throw new InputError('WorkBuddy 没有交付有效结果')
}
