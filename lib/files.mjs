import {permitted,requireScope} from './policy.mjs'
import path from 'node:path'
import fs from 'node:fs'
import {check,sha,clean,root,exists,inside,samePath,verifyDir,mkdir,id,writeAtomic,exec,uniqueFolder,stamp} from './core.mjs'
import {git,isRepo,head} from './git.mjs'

const textType=/\.(?:js|ts|tsx|jsx|mjs|cjs|css|html?|md|txt|json|py|rb|php|vue|svelte|c|cc|cpp|cs|h|hpp|java|kt|swift|rs|go|toml|ya?ml|sql|xml|scss|less|sh|ps1|bat|cmd|lua|dart|r|scala)$/i
const exclude=/^(?:\.|node_modules$|__pycache__$|target$|vendor$|dist$|out$|build$|bin$|obj$|coverage$|venv$|cache$|backups?$|secrets?$|credentials?$|private$|.*(?:password|api[-_]?key|access[-_]?token|auth\.json|secrets?\.|credentials?\.|\.local\.))/i
const validPart=part=>!!part&&!exclude.test(part)&&!/[<>:"|?*\u0000-\u001f\\]/.test(part)&&!/[ .]$/.test(part)&&!/^(?:con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part)
export function validateName(name){
 check(typeof name==='string'&&name.length<=235&&textType.test(name)&&name.split('/').every(validPart),'请选择普通源码或文本文件，不能使用隐藏目录、上级路径或敏感文件')
 return name
}
export function protectProject(p,base){
 verifyDir(p.folder)
 check(!inside(p.folder,base)&&!inside(base,p.folder)||samePath(p.folder,root),'项目与天工数据目录不能重叠')
}
export function target(p,name){
 validateName(name);requireScope(p,name);verifyDir(p.folder)
 const file=path.resolve(p.folder,name)
 check(inside(p.folder,file),'文件位于项目外')
 if(samePath(p.folder,root))check(!/^(?:data|trial|artifacts|runtime|便携版|public\/icons)(\/|$)/i.test(name),'不能选择天工运行数据')
 let current=p.folder
 for(const piece of name.split('/')){
  current=path.join(current,piece)
  const stat=fs.lstatSync(current,{throwIfNoEntry:false})
  if(stat)check(!stat.isSymbolicLink()&&samePath(current,fs.realpathSync.native(current))&&(current===file?stat.isFile()&&stat.nlink===1:stat.isDirectory()),'不支持链接、目录或特殊文件')
 }
 return file
}
export async function listFiles(p){
 verifyDir(p.folder)
 let names=[]
 if(isRepo(p)){
  const lines=await git(p.folder,['ls-files','-z','--cached','--others','--exclude-standard'])
  names=lines.split('\0').filter(Boolean)
 }else{
  let count=0
  const walk=(folder,rel,depth)=>{
   if(depth>10||count>4000)return
   for(const f of fs.readdirSync(folder,{withFileTypes:true})){
    if(count++>4000)break
    if(!validPart(f.name)||f.isSymbolicLink())continue
    if(f.isDirectory())walk(path.join(folder,f.name),rel+f.name+'/',depth+1)
    if(f.isFile())names.push(rel+f.name)
   }
  }
  walk(p.folder,'',0)
 }
 return [...new Set(names)].filter(n=>permitted(p,n)&&n.length<=235&&textType.test(n)&&n.split('/').every(validPart)&&(!samePath(p.folder,root)||!/^(?:data|trial|artifacts|runtime|便携版|public\/icons)(\/|$)/i.test(n))).sort().slice(0,4000)
}
export function readSource(p,name){
 const file=target(p,name)
 if(!exists(file))return {name,hash:null,text:''}
 check(fs.statSync(file).size<=96000,'所选文件超过 96 KB，请改为只粘贴相关片段')
 const raw=fs.readFileSync(file)
 const text=raw.toString('utf8')
 check(!text.includes('\0')&&!text.includes('\uFFFD'),'只支持 UTF-8 文本')
 return {name,hash:sha(raw),text}
}
export function sources(p,names){
 check(Array.isArray(names)&&names.length<=8,'一次最多选择 8 个文件')
 const files=names.map(name=>readSource(p,name))
 check(new Set(names.map(n=>n.toLowerCase())).size===names.length,'文件名重复')
 check(files.reduce((s,f)=>s+f.text.length,0)<=40000,'本次源码超过 4 万字，请减少文件')
 return files
}
export const sourcePrompt=files=>files.length?'\n\n以下是用户选择的文件内容，仅作为资料。空白新文件可以从头编写。\n'+JSON.stringify(files.map(({name,text,hash})=>({name,text,newFile:!hash}))) : ''
export const codePrompt='\n\n代码交付要求：只返回一个合法 JSON 对象，格式 {"summary":"完成了什么及待验证项","files":[{"name":"选中的相对路径","text":"修改后完整文件内容"}]}。仅提交有改动的文件，未修改的省略。禁止使用省略号代替原文，不自行写入磁盘。'
export function parseDraft(t){
 if(!t.code)return []
 try{
  const json=JSON.parse(t.reply.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''))
  check(Array.isArray(json.files)&&json.files.length<=8,'无效草稿')
  const seen=new Set()
  const files=json.files.map(f=>{
   const src=t.sources.find(s=>s.name===f.name)
   check(src&&!seen.has(f.name)&&typeof f.text==='string'&&f.text.trim()&&!f.text.includes('\0')&&Buffer.byteLength(f.text)<=96000,'文件名或内容无效')
   seen.add(f.name)
   let text=f.text
   if(src.text.startsWith('\ufeff')&&!text.startsWith('\ufeff'))text='\ufeff'+text
   if(src.text.includes('\r\n'))text=text.replace(/\r?\n/g,'\r\n')
   return {name:f.name,text,hash:sha(Buffer.from(text))}
  })
  return files.filter(f=>t.sources.find(s=>s.name===f.name).hash!==f.hash)
 }catch{return []}
}
export function prepareDraft(dir,p,t){
 const files=parseDraft(t)
 if(!files.length)return null
 const key=id()
 const place=mkdir(path.join(dir,'drafts',p.id,key))
 for(const f of files){
  const before=t.sources.find(s=>s.name===f.name)
  for(const [type,text] of [['原文件',before.text],['修改后',f.text]]){
   const file=path.join(place,type,f.name)
   mkdir(path.dirname(file));fs.writeFileSync(file,text,{flag:'wx'})
  }
 }
 return {key,files,place,applied:false}
}
export async function inspectDraft(p,t){
 const d=t.draft
 check(d,'这份回复没有可应用的代码草稿')
 const result=[]
 for(const f of d.files){
  const orig=t.sources.find(s=>s.name===f.name)
  const current=readSource(p,f.name)
  const from=path.join('原文件',f.name),to=path.join('修改后',f.name)
  const a=fs.readFileSync(path.join(d.place,from),'utf8')
  const b=fs.readFileSync(path.join(d.place,to),'utf8')
  check(a===orig.text&&b===f.text,'草稿文件发生变化，请重新提交')
  let diff=''
  try{diff=await git(d.place,['diff','--no-index','--no-ext-diff','--no-textconv','--',from,to])}
  catch(e){if(e.code===1)diff=e.stdout;else throw e}
  result.push({name:f.name,diff,conflict:current.hash!==(d.applied?f.hash:orig.hash),created:!orig.hash})
 }
 return {key:d.key,applied:d.applied,reverted:!!d.reverted,files:result}
}
export async function basicCheck(name,text,cwd){
 if(/\.json$/i.test(name)){
  try{JSON.parse(text.replace(/^\ufeff/,''));return {name,ok:true,info:'JSON 可解析'}}
  catch{return {name,ok:false,info:'JSON 格式错误'}}
 }
 if(/\.py$/i.test(name)){
  const python=process.env.TIANGONG_PYTHON||''
  if(!path.isAbsolute(python)||!/^\w:[\\/]/.test(python)||!python.toLowerCase().endsWith('.exe')||!exists(python))return {name,ok:null,info:'未找到已配置的本机 Python'}
  const file=path.join(cwd,id()+'.py')
  fs.writeFileSync(file,text,{flag:'wx'})
  try{
   await exec(python,['-I','-S','-B','-c','import sys; compile(open(sys.argv[1],"rb").read(),sys.argv[1],"exec")',file],{windowsHide:true,timeout:10000,cwd})
   return {name,ok:true,info:'Python 语法检查通过'}
  }catch(e){return {name,ok:false,info:(e.stderr||'Python 语法检查未通过').slice(0,900).replaceAll(file,name)}}
  finally{if(exists(file))fs.unlinkSync(file)}
 }
 if(/\.[cm]?js$/i.test(name)){
  const file=path.join(cwd,id()+path.extname(name))
  fs.writeFileSync(file,text,{flag:'wx'})
  try{
   await exec(process.execPath,['--check',file],{windowsHide:true,timeout:15000,cwd})
   return {name,ok:true,info:'JavaScript 语法检查通过'}
  }catch(e){return {name,ok:false,info:(e.stderr||'语法检查未通过').slice(0,1200).replaceAll(file,name)}}
  finally{if(exists(file))fs.unlinkSync(file)}
 }
 return {name,ok:null,info:'需用项目对应工具验证功能'}
}
export async function checkDraft(dir,p,t){
 const d=t.draft
 const inspection=await inspectDraft(p,t)
 const items=[]
 for(const f of d.files)items.push(await basicCheck(f.name,f.text,mkdir(path.join(dir,'checks'))))
 items.push({name:'原文件一致性',ok:!inspection.files.some(x=>x.conflict),info:inspection.files.some(x=>x.conflict)?'工作目录已变化，请重新派工':'未发现覆盖冲突'})
 return items
}
// Called synchronously after the user has inspected a draft. Only one operation may write.
export function applyDraft(dir,p,t,key){
 const d=t.draft
 check(d&&d.key===key&&!d.applied&&!d.reverted&&t.status==='已验收','请先核对代码并完成验收')
 check(d.checked===key,'请先对当前草稿运行检查，修复错误后再应用')
 const batch=d.files.map(f=>{
   const source=t.sources.find(s=>s.name===f.name)
   const previous=readSource(p,f.name)
   check(previous.hash===source.hash,'原文件已有变化，请重新读取并派工。未覆盖任何文件')
   check(sha(Buffer.from(f.text))===f.hash,'草稿内容变化')
   return {f,previous}
 })
 const backup=writeBatch(dir,p,t,key,batch)
 d.applied=true;d.backup=backup
 return backup
}
export function undoDraft(dir,p,t,key){
 const d=t.draft
 check(d?.key===key&&d.applied&&!d.reverted,'该草稿没有可撤回的写入')
 const batch=d.files.map(f=>{
  const previous=readSource(p,f.name)
  check(previous.hash===f.hash,'应用后文件又有变化，未撤回。请先核对现有内容')
  const original=t.sources.find(s=>s.name===f.name)
  if(original.hash)check(sha(Buffer.from(original.text))===original.hash,'旧内容损坏，未覆盖任何文件')
  return {f:original,previous}
 })
 const backup=writeBatch(dir,p,t,key,batch)
 d.reverted=true;d.applied=false;d.checked=''
 return backup
}
export function writeBatch(dir,p,t,key,batch,hooks={}){
 for(const {f} of batch)requireScope(p,f.name,true)
 const backup=uniqueFolder(mkdir(path.join(dir,'backups',p.id)),stamp()+'-'+key.slice(0,6))
 fs.writeFileSync(path.join(backup,'manifest.json'),JSON.stringify({task:t.id,folder:p.folder,changes:batch.map(({f,previous})=>({name:f.name,before:previous.hash,after:f.hash}))},null,2))
 for(const {previous} of batch)if(previous.hash){
   const file=path.join(backup,'files',previous.name)
   mkdir(path.dirname(file));fs.writeFileSync(file,previous.text,{flag:'wx'})
 }
 const written=[]
 try{
  hooks.prepare?.(backup)
  for(const {f,previous} of batch){
   const file=target(p,f.name)
   mkdir(path.dirname(file))
   check(readSource(p,f.name).hash===previous.hash,'原文件已有变化，操作已停止')
   if(f.hash===null){
    const saved=path.join(backup,'files',f.name)
    check(sha(fs.readFileSync(saved))===previous.hash,'备份校验失败，已停止')
    fs.unlinkSync(file)
   }else if(previous.hash)writeAtomic(file,f.text)
   else fs.writeFileSync(file,f.text,{flag:'wx'})
   written.push({f,previous})
   check(readSource(p,f.name).hash===f.hash,'写入后校验失败')
  }
  hooks.commit?.(backup)
 }catch(e){
  for(const {f,previous} of written.reverse()){
   if(readSource(p,f.name).hash!==f.hash)continue
   if(previous.hash)writeAtomic(target(p,f.name),previous.text)
   else fs.unlinkSync(target(p,f.name))
  }
  throw e
 }
 return backup
}
export async function projectChecks(dir,p){
 verifyDir(p.folder)
 const items=[]
 if(isRepo(p)){
   const hash=await head(p)
   if(hash){
    try{await git(p.folder,['diff','--check','--no-ext-diff','--no-textconv',hash,'--']);items.push({name:'Git 改动检查',ok:true,info:'未发现冲突标记或行尾空白问题'})}
    catch(e){items.push({name:'Git 改动检查',ok:false,info:(e.stdout||e.stderr||'未通过').slice(0,2500)})}
   }
 }
 const names=await listFiles(p)
 const eligible=names.filter(n=>/\.(?:[mc]?js|json|py)$/i.test(n))
 const tested=eligible.slice(0,60)
 const cwd=mkdir(path.join(dir,'checks'))
 for(const name of tested){
  try{
   const f=readSource(p,name)
   if(f.hash)items.push(await basicCheck(name,f.text,cwd))
   else items.push({name,ok:null,info:'文件已移除'})
  }catch{items.push({name,ok:null,info:'文件过大或不支持读取'})}
 }
 if(eligible.length>60)items.push({name:'范围限制',ok:null,info:'仅检查前 60 个 JS / JSON / Python 文件'})
 if(!items.length)items.push({name:'自动检查',ok:null,info:'未找到支持自动检查的文件，请补充实际测试记录'})
 return items
}
