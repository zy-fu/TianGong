// Run a preselected Node test on a separate copy. Never accept a shell command.
import path from 'node:path'
import fs from 'node:fs'
import {mkdir,check,exec,stamp,uniqueFolder,sha} from './core.mjs'
import {listFiles,target,readSource} from './files.mjs'
import {head,isRepo} from './git.mjs'
import {report} from './reports.mjs'

const pattern=/(^|\/)(?:[^/]+\.(?:test|spec)\.[mc]?js|(?:tests?|__tests__)\/[^/]+\.[mc]?js)$/i
export async function testFiles(p){
 const available=await listFiles(p)
 return available.filter(n=>pattern.test(n))
}
export async function previewTest(p,file){
 check((await testFiles(p)).includes(file),'请选择本项目的测试脚本')
 const s=readSource(p,file)
 check(s.hash,'测试文件不存在')
 return s
}
function copySources(p,list,folder){
 let bytes=0,count=0
 check(list.length<1000,'项目文件过多，请在项目中手动验证')
 for(const name of list){
  const original=target(p,name)
  if(!fs.existsSync(original))continue
  const size=fs.statSync(original).size
  bytes+=size
  check(bytes<=24000000&&size<=5000000,'源码副本超过限制，请在项目中手动验证')
  const dest=path.join(folder,name)
  mkdir(path.dirname(dest));fs.copyFileSync(original,dest,fs.constants.COPYFILE_EXCL);count++
 }
 return count
}
export async function runProjectTest(dir,p,b){
 const preview=await previewTest(p,b.file)
 check(b.confirmed===true&&preview.hash===b.hash,'脚本有变化或还没有确认，请重新查看')
 const hash=isRepo(p)?await head(p):''
 const files=await listFiles(p)
 const work=uniqueFolder(mkdir(path.join(dir,'runs',p.id)),stamp())
 const copied=copySources(p,files,work)
 check(sha(fs.readFileSync(path.join(work,b.file)))===b.hash,'复制期间脚本已变化，未执行')
 const args=['--permission','--allow-fs-read='+work,'--allow-fs-write='+work,'--no-addons','--test-isolation=none','--test-timeout=20000','--test-reporter=tap','--test','./'+b.file]
 const env={TEMP:work,TMP:work,HOME:work,USERPROFILE:work,NODE_ENV:'test',NO_COLOR:'1',SystemRoot:process.env.SystemRoot||'C:\\Windows'}
 const started=Date.now()
 let ok=false,log=''
 try{
  const res=await exec(process.execPath,args,{cwd:work,windowsHide:true,timeout:45000,maxBuffer:1500000,env})
  log=res.stdout+'\n'+res.stderr
  ok=/# pass [1-9]/.test(log)&&/# fail 0\b/.test(log)?true:null
 }catch(e){
  log=(e.killed?'已超时停止。\n':'')+String(e.stdout||'')+'\n'+String(e.stderr||e.message||'')
 }
 const human=ok===true?'测试进程正常结束。':ok===false?'脚本执行失败或不适用于此副本，请核对日志。':'没有可确认通过的测试用例。'
 const line='node --test ./'+b.file+'　·　独立副本 '+copied+' 个文件　·　耗时 '+(Date.now()-started)+' 毫秒'
 const info=line+'\n'+human+'\n'+log.trim().slice(0,20000)
 const result=report(p,'副本测试 · '+b.file,[{name:b.file,ok,info}],hash)
 result.durationMs=Date.now()-started;result.scriptHash=b.hash
 return result
}
