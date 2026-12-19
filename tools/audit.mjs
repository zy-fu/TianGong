// Offline positive list. Print a filename and category, never the matched source line.
import fs from 'node:fs'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {pathToFileURL} from 'node:url'
import {root,sha,check,samePath} from '../lib/core.mjs'
import {signals} from '../lib/policy.mjs'
const manifest=JSON.parse(fs.readFileSync(path.join(root,'tools/release-files.json'),'utf8'))
const executable='天工.exe'
const fixed=new Map(Object.entries(manifest.fixed))
const source=new Set(manifest.source)
const blocked=/(^|\/)(?:\.git|\.env(?:\..*)?|\.ssh|\.aws|\.npmrc|AppData|data|trial|artifacts|node_modules|backups?|credentials?|private|secrets?|sessions?|jobs|logs|WebView2|User Data|Local State|Login Data|.*\.local\..*|.*\.(?:db|sqlite|sqlite3|pem|pfx|kdbx|key|log|tmp|tgpack|zip|bak)(?:-.*)?)(?:$|\/)/i
const privateText=[
 ['user path',/(?:[a-z]:[\\/]+(?:Users|Documents and Settings)[\\/]+|\/(?:Users|home)\/)[^/\\\s]+[\\/]/i],
 ['account',/\b(?:wxid_[a-z0-9]{5,}|1[3-9]\d{9})\b/i],
 ['private key',/-----BEGIN [A-Z0-9 ]{0,28}PRIVATE KEY-----/i],
 ['credential',/\b(?:glpat-[\w-]{15,}|gh[pousr]_\w{15,}|github_pat_\w{20,}|AKIA[A-Z0-9]{16}|sk-(?:proj-)?[\w-]{15,}|AIza[\w-]{30,}|xox[baprs]-[\w-]{12,})/i],
 ['embedded credential',/https?:\/\/[^/\s@]+:[^/\s@]+@|(?:[?&](?:access_token|api_key|password|sig)=)[\w.-]{8,}/i],
 ['signed token',/\beyJ[\w-]{12,}\.[\w-]{12,}\.[\w-]{8,}/],
 ['live local link',/https?:\/\/(?:127\.0\.0\.1|localhost):\d+\/#[a-z0-9]{24,}/i]
]
export function safeName(name){
 return !!name&&!blocked.test(name)&&!/[\\:\u0000-\u001f]/.test(name)&&name.split('/').every(x=>x&&x!=='.'&&x!=='..'&&!/[. ]$/.test(x))
}
export function scan(name,bytes){
 check(safeName(name),'Private or unsafe entry: '+name)
 if(fixed.has(name))check(sha(bytes)===fixed.get(name),'Unreviewed asset or runtime: '+name)
 if(name===executable){
  check(bytes.toString('ascii',0,2)==='MZ'&&bytes.length<1024*1024,'Unexpected Windows launcher')
  for(const view of [bytes.toString('latin1'),bytes.toString('utf16le'),bytes.subarray(1).toString('utf16le')]){
   check(!/(?:[a-z]:[\\/](?![\\/])|\.pdb\b)/i.test(view),'Embedded build location in launcher')
  }
  return
 }
 if(fixed.has(name))return
 const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)
 check(!text.includes('\0'),'Unexpected binary: '+name)
 for(const [reason,re] of privateText)check(!re.test(text),reason+': '+name)
 for(const x of signals(text))if(x.block)throw Error(x.label+': '+name)
}
export function verifyList(names,expected=source){
 const found=new Set()
 for(const n of names){
  const key=n.toLowerCase()
  check(safeName(n)&&expected.has(n)&&!found.has(key),'Unexpected or duplicate file: '+n)
  found.add(key)
 }
 check(expected.size===found.size,'Missing files: '+[...expected].filter(n=>!found.has(n.toLowerCase())).join(', '))
}
function checkedFile(directory,name){
 check(safeName(name),'Unexpected path')
 let current=directory
 for(const segment of ['',...name.split('/').slice(0,-1)]){
  current=path.resolve(current,segment)
  const stat=fs.lstatSync(current)
  check(stat.isDirectory()&&!stat.isSymbolicLink()&&samePath(fs.realpathSync.native(current),current),'Linked directory: '+name)
 }
 const file=path.resolve(directory,name),s=fs.lstatSync(file)
 check(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1&&samePath(fs.realpathSync.native(file),file),'Unsupported file: '+name)
 const bytes=fs.readFileSync(file)
 scan(name,bytes)
 return bytes
}
export function auditSource(){
 verifyList(manifest.source)
 for(const file of source)checkedFile(root,file)
 console.log('Reviewed source list:',source.size)
}
function git(...args){
 return execFileSync('git',['--no-optional-locks','-c','core.quotepath=false',...args],{cwd:root,windowsHide:true,maxBuffer:32000000,
  env:{...process.env,GIT_NO_LAZY_FETCH:'1',GIT_NO_REPLACE_OBJECTS:'1',GIT_ALLOW_PROTOCOL:'file',GIT_TERMINAL_PROMPT:'0'}})
}
export function checkIndex(){
 const rows=git('ls-files','--stage','-z').toString().split('\0').filter(Boolean).map(row=>{
  const [,mode,id,stage,name]=row.match(/^(\d+) ([a-f0-9]+) (\d)\t(.+)$/)||[]
  check(mode==='100644'&&stage==='0'&&safeName(name),'Unexpected mode, path or unresolved merge')
  return {name,id}
 })
 verifyList(rows.map(r=>r.name))
 for(const {name,id} of rows)scan(name,git('cat-file','blob',id))
 check(!git('diff','--no-ext-diff','--no-textconv','--name-only','-z').length,'Unstaged changes')
 console.log('Staged blobs checked:',rows.length)
}
const ship=new Set([...manifest.portable,executable,...[...fixed.keys()].filter(n=>n.startsWith('runtime/')||n.endsWith('.dll'))])
function walk(dir,prefix=''){
 return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{
  check(!e.isSymbolicLink(),'Unexpected link: '+e.name)
  return e.isDirectory()?walk(path.join(dir,e.name),prefix+e.name+'/'):[prefix+e.name]
 })
}
export function auditPackage(dest){
 verifyList(walk(dest),ship)
 for(const name of ship){
  const ref=checkedFile(root,name),copy=checkedFile(dest,name)
  check(sha(copy)===sha(ref),'Copy changed: '+name)
 }
 console.log('Verified portable files:',ship.size)
}
function stage(dest){
 checkIndex()
 check(!git('diff','--cached','--no-ext-diff','--no-textconv','--name-only','-z','HEAD').length,'Commit the reviewed snapshot before packaging')
 check(samePath(path.dirname(path.dirname(dest)),path.join(root,'trial'))&&/^bundle-[a-f0-9]{32}$/.test(path.basename(path.dirname(dest)))&&path.basename(dest)==='TianGong','Use the isolated package builder')
 check(!fs.existsSync(dest),'Output already exists')
 const entries=[]
 for(const n of ship){
  check(safeName(n)&&(source.has(n)||fixed.has(n)||n===executable),'Unlisted input: '+n)
  const bytes=checkedFile(root,n),to=path.join(dest,n)
  fs.mkdirSync(path.dirname(to),{recursive:true})
  fs.writeFileSync(to,bytes,{flag:'wx'})
  entries.push({path:n,bytes:bytes.length,hash:sha(bytes)})
 }
 auditPackage(dest)
 fs.writeFileSync(path.join(path.dirname(dest),'verified.json'),JSON.stringify(entries,null,2),{flag:'wx'})
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [mode,dir]=process.argv.slice(2)
 auditSource()
 if(mode==='--stage')stage(path.resolve(dir))
 else if(mode==='--verify')auditPackage(path.resolve(dir))
 else if(mode==='--index')checkIndex()
 else check(!mode,'Unknown option')
}
