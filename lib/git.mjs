import {requireScope,permitted} from './policy.mjs'
import fs from 'node:fs'
import path from 'node:path'
import {check,clean,exec,exists,openLocal,versionFolder,verifyDir,mkdir,stamp,uniqueFolder,InputError,samePath} from './core.mjs'

const desktopBase=path.join(process.env.LOCALAPPDATA||'','GitHubDesktop')
export const desktop=path.join(desktopBase,'GitHubDesktop.exe')
export const gitExe=versionFolder(desktopBase,'app-','resources/app/git/cmd/git.exe')||'git'
const config=['--no-optional-locks','-c','core.quotepath=false','-c','core.fsmonitor=false','-c','diff.external=','-c','color.ui=false','-c','submodule.recurse=false']
export async function git(dir,args,{timeout=30000,maxBuffer=6000000,env={},binary=false}={}){
  return (await exec(gitExe,[...config,...args],{cwd:dir,windowsHide:true,timeout,maxBuffer,
   env:{...process.env,GIT_TERMINAL_PROMPT:'0',GIT_NO_LAZY_FETCH:'1',GIT_LFS_SKIP_SMUDGE:'1',GIT_ALLOW_PROTOCOL:'file',...env},
   encoding:binary?'buffer':'utf8'})).stdout
}
export const isRepo=p=>exists(path.join(p.folder,'.git'))
export function repo(p){verifyDir(p.folder);check(isRepo(p),'该项目还未建立 Git 版本记录')}
export async function head(p){
 try{return (await git(p.folder,['rev-parse','--verify','HEAD'])).trim()}
 catch{return ''}
}
export async function version(p,full=false){
 const v={branch:'暂无版本记录',head:'',changes:[],history:[],ready:false,desktop:exists(desktop)}
 try{
  verifyDir(p.folder)
  if(!isRepo(p))return v
  const s=await git(p.folder,['status','--porcelain=v1','-z','--no-renames','--ignore-submodules=all','-uall'])
  v.changes=s.split('\0').filter(Boolean).map(line=>({code:line.slice(0,2),file:line.slice(3)}))
  v.head=await head(p)
  v.branch=await git(p.folder,['symbolic-ref','--short','HEAD']).then(r=>r.trim()).catch(()=> '独立版本')
  if(full&&v.head){
   const log=await git(p.folder,['log','--no-show-signature','-40','--format=%H%x00%ad%x00%s','--date=short'])
   v.history=log.trim().split(/\r?\n/).filter(Boolean).map(r=>{const [hash,date,title]=r.split('\0');return {hash,date,title}})
  }
  v.ready=true
 }catch(e){v.issue=e instanceof InputError?e.message:'Git 无法读取此项目，请在 GitHub Desktop 中核对'}
 return v
}
export async function diff(p,file){
 repo(p)
 const v=await version(p)
 const item=v.changes.find(x=>x.file===file)
 check(item,'当前改动已经发生变化，请刷新')
 requireScope(p,file)
 if(item.code==='??')return '这是尚未加入版本管理的新文件，请先确认其中没有私人资料。'
 const args=['--literal-pathspecs','diff','--no-ext-diff','--no-textconv','--no-color','--no-renames']
 const text=v.head?await git(p.folder,[...args,'HEAD','--',file]):(await git(p.folder,[...args,'--cached','--',file]))+(await git(p.folder,[...args,'--',file]))
 return text.length>180000?text.slice(0,180000)+'\n… 其余请在 GitHub Desktop 查看':text||'仅有状态或文件属性变化'
}
export async function historyDiff(p,hash){repo(p);await allowed(p,hash)
 if(p.access?.read.length||p.access?.deny.length){
  const names=(await git(p.folder,['show','--no-renames','-m','--format=','--name-only','-z',hash])).split('\0').filter(Boolean)
  check(names.every(x=>permitted(p,x)),'此提交涉及禁读文件，未展示历史差异')
 }
 return (await git(p.folder,['show','--no-ext-diff','--no-textconv','--format=%h %s','--stat','--patch',hash])).slice(0,50000)}
export async function allowed(p,hash){
 check(typeof hash==='string'&&/^[\da-f]{40,64}$/.test(hash),'版本编号无效')
 const v=await version(p,true)
 if(v.history.some(x=>x.hash===hash))return
 const recent=await git(p.folder,['log','--branches','HEAD','--topo-order','--no-show-signature','--max-count=80','--format=%H'])
 check(recent.trim().split(/\r?\n/).includes(hash),'请从当前项目的历史记录中选择版本')
}
export async function copyVersion(p,hash,base){
 repo(p);await allowed(p,hash)
 const folder=uniqueFolder(mkdir(base),stamp()+'-'+hash.slice(0,8))
 check(!samePath(p.folder,folder),'不能覆盖原项目')
 await git(folder,['-c','core.hooksPath=NUL','clone','--quiet','--no-local','--no-checkout','--',p.folder,'.'],{timeout:180000})
 await git(folder,['remote','remove','origin'])
 await git(folder,['-c','core.hooksPath=NUL','checkout','--quiet','--detach',hash],{timeout:120000})
 check((await head({folder}))===hash,'版本副本未通过核对')
 return folder
}
export async function initialize(p){
 verifyDir(p.folder);check(!isRepo(p),'项目已经有版本记录')
 await git(p.folder,['init','--initial-branch=main'])
}
export function openDesktop(p){
 repo(p);check(exists(desktop),'请检查 GitHub Desktop 的安装位置')
 return openLocal(desktop,['--cli-open='+p.folder])
}
