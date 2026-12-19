import fs from 'node:fs'
import path from 'node:path'
import {randomUUID,createHash} from 'node:crypto'
import {execFile,spawn} from 'node:child_process'
import {promisify} from 'node:util'

export const root=path.dirname(import.meta.dirname)
export const id=()=>randomUUID()
export const sha=buf=>createHash('sha256').update(buf).digest('hex')
export class InputError extends Error{}
export function check(ok,message){if(!ok)throw new InputError(message)}
export function clean(value,max=80000,label='内容',empty=false){
  check(typeof value==='string' && (empty||value.trim()) && !value.includes('\0') && value.length<=max, `${label}不能为空或超过 ${max} 个字符`)
  return value.trim()
}
export function safeError(e){
  if(e instanceof InputError)return e.message
  const errors={EPERM:'没有访问权限',EACCES:'无法访问此文件或目录',ENOENT:'文件或程序不存在',ENOTDIR:'请填写文件夹路径',ENOSPC:'磁盘空间不足',EEXIST:'目标已存在',EBUSY:'文件被占用',ETIMEDOUT:'等待超时',ERR_CHILD_PROCESS_STDIO_MAXBUFFER:'输出过大，请在原软件中查看'}
  return errors[e.code]||'操作未完成，请检查文件路径、程序安装及本机权限'
}
export const exec=promisify(execFile)
export const exists=f=>!!f&&fs.existsSync(f)
export const mkdir=f=>{fs.mkdirSync(f,{recursive:true});return f}
export const readJson=(f,defaultValue)=>exists(f)?JSON.parse(fs.readFileSync(f,'utf8').replace(/^\ufeff/,'')):defaultValue
export function samePath(a,b){return path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase()}
export function inside(dir,file){
  const rel=path.relative(dir,file)
  return rel===''||(!path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep))
}
export function uniqueFolder(base,name){
  let folder=path.join(base,name)
  if(exists(folder))folder+='-'+id().slice(0,8)
  fs.mkdirSync(folder)
  return folder
}
export function localPath(input){
  const f=clean(input,420,'项目目录').replace(/^"(.+)"$/,'$1')
  if(process.platform==='win32')check(/^[a-z]:[\\/]/i.test(f)&&!/[<>:"|?*\x00-\x1f]/.test(f.slice(2)),'请使用本机文件夹的完整路径，例如 D:\\项目\\示例')
  check(path.isAbsolute(f)&&path.resolve(f)!==path.parse(path.resolve(f)).root,'不能使用整个磁盘作为项目')
  return path.resolve(f)
}
export function verifyDir(folder){
  check(exists(folder)&&fs.statSync(folder).isDirectory(),'找不到项目文件夹，请检查原路径')
  check(samePath(folder,fs.realpathSync.native(folder)),'目录指向已改变，请使用实际路径重新添加')
}
export function versionFolder(folder,prefix='',suffix=''){
  if(!exists(folder))return ''
  const result=fs.readdirSync(folder).filter(n=>n.startsWith(prefix))
    .sort((x,y)=>y.localeCompare(x,'en',{numeric:true}))
    .map(n=>path.join(folder,n,suffix)).find(exists)
  return result||''
}
export function openLocal(program,args){
  return new Promise((resolve,reject)=>{
    const child=spawn(program,args,{windowsHide:true,stdio:'ignore',detached:true})
    child.once('error',reject)
    child.once('spawn',()=>{child.unref();resolve(true)})
  })
}
export function writeAtomic(file,bytes){
  const tmp=path.join(path.dirname(file),'.tg-'+id()+'.tmp')
  fs.writeFileSync(tmp,bytes,{flag:'wx'})
  try{fs.renameSync(tmp,file)}finally{if(exists(tmp))fs.unlinkSync(tmp)}
}
export const cnTime=ms=>new Date(ms).toLocaleString('sv-SE',{timeZone:'Asia/Shanghai'})
export const stamp=()=>cnTime(Date.now()).replace(/[- :]/g,'')
export const today=()=>stamp().slice(0,8)
export function elapsed(ms){
  return Math.max(0,Math.round((Date.now()-ms)/1000))
}
export function reveal(folder){
  check(exists(folder)&&fs.statSync(folder).isDirectory(),'目录不存在')
  return openLocal(path.join(process.env.SystemRoot||'C:\\Windows','explorer.exe'),[folder])
}
