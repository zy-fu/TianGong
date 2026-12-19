import {spawn} from 'node:child_process'
import {git,gitExe} from './git.mjs'
import {check,InputError} from './core.mjs'
import {signals,permitted} from './policy.mjs'

export const privateName=/(^|\/)(?:\.env(?:\.|$)|\.git(?:\/|$)|\.aws(?:\/|$)|\.ssh(?:\/|$)|\.npmrc$|\.pypirc$|(?:data|backups?|private|credentials?|secrets?|trial|node_modules)\/|.*(?:access[-_]?token|credential|secret|local\.json|password|api[-_]?key|id_rsa|\.key$|\.pfx$|\.pem$|\.sqlite|\.db$))/i
// Read only the exact blobs selected by Git. Do not run checkout filters, hooks or a shell.
function examine(folder,objects){
 if(!objects.length)return Promise.resolve([])
 return new Promise((resolve,reject)=>{
  const cmd=spawn(gitExe,['--no-optional-locks','cat-file','--batch'],{cwd:folder,windowsHide:true,stdio:['pipe','pipe','ignore'],
   env:{...process.env,GIT_NO_LAZY_FETCH:'1',GIT_TERMINAL_PROMPT:'0',GIT_ALLOW_PROTOCOL:'file'}})
  const findings=[]
  let cursor=0,buf=Buffer.alloc(0),size=null,total=0,done=false
  const fail=()=>{
   if(done)return
   done=true;clearTimeout(timer);cmd.kill()
   reject(new InputError('未能完整核查版本对象，请缩小范围或在本机检查'))
  }
  const timer=setTimeout(fail,20000)
  cmd.on('error',fail);cmd.stdin.on('error',fail)
  cmd.stdout.on('data',chunk=>{
   if(done)return
   total+=chunk.length
   if(total>48*1024*1024)return fail()
   buf=Buffer.concat([buf,chunk])
   while(buf.length){
    const object=objects[cursor]
    if(!object)return fail()
    if(size===null){
     const end=buf.indexOf(10)
     if(end<0){if(buf.length>128)fail();return}
     const [hash,type,bytes]=buf.toString('ascii',0,end).split(' ')
     if(hash!==object.hash||type!=='blob'||!/^\d{1,8}$/.test(bytes)||+bytes>8*1024*1024)return fail()
     size=+bytes;buf=buf.subarray(end+1)
    }
    if(buf.length<size+1)return
    if(buf[size]!==10)return fail()
    const bytes=buf.subarray(0,size),text=bytes.toString('utf8')
    if(text.includes('\0')||text.includes('\uFFFD'))findings.push({name:object.name,issues:['二进制或非 UTF-8，需人工核对'],unread:true})
    else{
     const risks=signals(text)
     if(risks.length)findings.push({name:object.name,issues:risks.map(r=>r.label),block:risks.some(r=>r.block)})
    }
    buf=buf.subarray(size+1);size=null;cursor++
   }
  })
  cmd.on('close',code=>{
   if(done)return
   if(code||cursor!==objects.length||buf.length)return fail()
   done=true;clearTimeout(timer);resolve(findings)
  })
  cmd.stdin.end(objects.map(o=>o.hash+'\n').join(''))
 })
}
export async function auditTree(p,commit,staged=null){
 if(!commit&&!staged)return {names:[],blocked:[],findings:[],scanned:0}
 check(staged||/^[a-f0-9]{40,64}$/.test(commit),'请核对 Git 版本')
 const lines=await git(p.folder,staged?['ls-files','--stage','-z']:['ls-tree','--full-tree','-r','-z',commit])
 const names=[],blocked=[],objects=[]
 for(const item of lines.split('\0').filter(Boolean)){
  const at=item.indexOf('\t'),name=item.slice(at+1)
  if(staged&&!staged.has(name))continue
  const [mode,type,oid]=item.slice(0,at).split(' ')
  const hash=staged?type:oid
  if(!/^100(?:644|755)$/.test(mode)||!(/^[a-f0-9]{40,64}$/.test(hash))||privateName.test(name)||/[\\:\r\n]/.test(name)||!permitted(p,name)){
   blocked.push(name);continue
  }
  names.push(name)
  objects.push({name,hash})
 }
 const findings=[]
 if(objects.length>3500)findings.push({name:'版本检查',issues:['超过 3500 项，请人工核查'],block:true,unread:true})
 else try{findings.push(...await examine(p.folder,objects))}catch{
  findings.push({name:'版本检查',issues:['未完整读取版本，需在本机核查'],block:true,unread:true})
 }
 return {names,blocked,findings,scanned:objects.length-findings.filter(x=>x.unread).length}
}
const profiles={
 personal:{label:'本机自用',required:[]},
 trial:{label:'给别人试用',required:['README.md','PRIVACY.md']},
 source:{label:'开源准备',required:['README.md','LICENSE','CONTRIBUTING.md','SECURITY.md','THIRD_PARTY_NOTICES.md','CHANGELOG.md','PRIVACY.md']}
}
export function publication(profile='personal',files){
 check(Object.hasOwn(profiles,profile),'交付形式无效')
 const {label,required}=profiles[profile]
 const names=files.names.map(x=>x.toLowerCase())
 const missing=required.filter(n=>!names.includes(n.toLowerCase())&&!(n==='LICENSE'&&names.some(x=>/^license\.(?:txt|md)$/.test(x))))
 const notices=files.findings.filter(x=>!x.block)
 const blocked=files.findings.filter(x=>x.block)
 const dependencies=files.names.filter(n=>/(?:^|\/)(?:package(?:-lock)?\.json|requirements\.txt|pyproject\.toml|Cargo\.toml|go\.mod|[^/]+\.csproj|source-lock\.json|[^/]*licen[cs]e[^/]*)$/i.test(n))
 const manual=profile==='personal'?[]:['核对个人目录、聊天记录和截图','核对第三方程序、字体与软件图标的分发范围','在空白环境手动试用']
 if(profile==='source')manual.push('选择授权条款，单独核对全部 Git 历史和作者信息')
 return {profile,label,missing,notices,blocked,dependencies,manual,scanned:Math.max(0,files.scanned)}
}
