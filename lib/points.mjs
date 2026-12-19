import path from 'node:path'
import fs from 'node:fs'
import {id,sha,check,stamp,inside,verifyDir,mkdir,samePath,clean,uniqueFolder} from './core.mjs'
import {git,allowed,head,version,isRepo} from './git.mjs'
import {writeBatch,readSource,listFiles,validateName} from './files.mjs'
import {note} from './store.mjs'

export function addPoint(p,folder,title,task='',kind='write'){
 const manifest=fs.readFileSync(path.join(folder,'manifest.json'))
 const changes=JSON.parse(manifest.toString('utf8')).changes
 const point={id:id(),kind,folder,time:Date.now(),title:title.slice(0,140),task,digest:sha(manifest),count:changes.length}
 ;(p.points??=[]).unshift(point)
 return point
}
function readPoint(dir,p,key){
 const item=(p.points||[]).find(x=>x.id===key)
 check(item&&inside(path.join(dir,'backups',p.id),item.folder),'找不到这个项目的还原点')
 verifyDir(item.folder)
 const raw=readBackup(item,'manifest.json')
 check(item.digest===sha(raw),'还原清单被改动，操作已停止')
 const data=JSON.parse(raw.toString('utf8'))
 check(samePath(data.folder,p.folder)&&data.changes.length===item.count,'还原点与当前项目不一致')
 return {item,changes:data.changes}
}
function readBackup(item,name){
 const file=path.join(item.folder,name)
 const st=fs.lstatSync(file,{throwIfNoEntry:false})
 check(inside(item.folder,file)&&st?.isFile()&&!st.isSymbolicLink()&&st.nlink===1&&st.size<=2000000&&samePath(file,fs.realpathSync.native(file)),'还原文件丢失或无法核实')
 return fs.readFileSync(file)
}
export async function capture(dir,p,title){
 const label=clean(title,80,'还原点名称')
 const names=await listFiles(p)
 check(names.length>0&&names.length<=1600,'没有可保存的普通源码或文件数量过多，请改用代码版本')
 const files=[]
 let size=0,skipped=0
 for(const name of names){
  let snapshot
  try{snapshot=readSource(p,name)}catch{skipped++;continue}
  if(!snapshot.hash){skipped++;continue}
  size+=Buffer.byteLength(snapshot.text)
  check(size<=32000000,'还原点超过 32 MB，请改用代码版本')
  files.push(snapshot)
 }
 check(files.length,'没有支持的文件可存入还原点')
 const folder=uniqueFolder(mkdir(path.join(dir,'backups',p.id)),stamp()+'-'+id().slice(0,6))
 for(const f of files){
  const dest=path.join(folder,'files',f.name)
  mkdir(path.dirname(dest));fs.writeFileSync(dest,f.text,{flag:'wx'})
 }
 const changes=files.map(f=>({name:f.name,before:f.hash,after:f.hash}))
 fs.writeFileSync(path.join(folder,'manifest.json'),JSON.stringify({folder:p.folder,changes},null,2),{flag:'wx'})
 const point=addPoint(p,folder,label,'','snapshot')
 point.skipped=skipped
 note(p,'已保存还原点 · '+label+' · '+files.length+' 个文件')
 return point
}
function asText(name,bytes){
 if(bytes===null)return {name,hash:null,text:''}
 const text=bytes.toString('utf8')
 check(bytes.length<=96000&&!text.includes('\0')&&!text.includes('\uFFFD')&&Buffer.from(text).equals(bytes),'版本内包含超限或非文本文件，请另存独立副本')
 return {name,text,hash:sha(bytes)}
}
async function gitBatch(p,hash){
 await allowed(p,hash)
 const v=await version(p)
 check(v.ready&&v.head,'当前版本不可读取')
 check(!v.changes.length,'请先保留或提交当前改动，再恢复历史版本。也可直接另存副本。')
 const args=['diff','--no-ext-diff','--no-textconv','--no-renames','--name-only','-z',v.head,hash,'--']
 const files=(await git(p.folder,args)).split('\0').filter(Boolean)
 check(files.length<=120,'改动超过 120 个文件，请另存历史版本副本')
 const records=[]
 for(const name of files){
  validateName(name)
  const readTree=async rev=>{
   const key=(await git(p.folder,['--literal-pathspecs','ls-tree','-z',rev,'--',name])).split('\0')[0]
   if(!key)return null
   const info=key.match(/^100(644|755) blob ([a-f0-9]{40,64})\t/)
   check(info,'版本含有链接或特殊文件，请另存副本')
   return {mode:info[1],hash:info[2]}
  }
  const from=await readTree(v.head),to=await readTree(hash)
  check(!from||!to||from.mode===to.mode,'文件属性发生变化，请另存副本')
  const prev=readSource(p,name)
  check(!!prev.hash===!!from,'目标路径已有未跟踪文件或缺少原文件')
  let raw=null
  if(to){
   const bytes=Number(await git(p.folder,['cat-file','-s',to.hash]))
   check(bytes<=96000,'单个历史文件超过 96 KB，请另存副本')
   raw=await git(p.folder,['cat-file','blob',to.hash],{binary:true,maxBuffer:96001})
  }
  const next=asText(name,raw)
  if(next.hash!==prev.hash)records.push({previous:prev,f:next})
 }
 check((await head(p))===v.head,'版本已改变，请刷新')
 return {batch:records,title:'历史版本 '+hash.slice(0,8),base:v.head,kind:'git'}
}
async function fromPoint(dir,p,b){
 const {item,changes}=readPoint(dir,p,b.point)
 check(!item.locked,'迁入时目录内容不匹配，还原点已锁定。请使用原项目副本重新导入。')
 const batch=[]
 for(const c of changes){
  validateName(c.name)
  const previous=readSource(p,c.name)
  if(item.kind==='merge'&&p.pendingMerge?.point===item.id&&previous.hash===c.before)continue
  if(item.kind!=='snapshot')check(previous.hash===c.after,'之后有人修改了 '+c.name+'，整批恢复已停止。请先核对文件。')
  const f=asText(c.name,c.before?readBackup(item,path.join('files',c.name)):null)
  check(c.before===f.hash,'还原点校验不一致，未写入文件')
  if(f.hash!==previous.hash)batch.push({f,previous})
 }
 return {batch,title:item.title,base:isRepo(p)?await head(p):'',kind:item.kind,task:item.task}
}
export async function restore(dir,p,b,execute=false){
 const source=b.hash?await gitBatch(p,b.hash):await fromPoint(dir,p,b)
 const {title,batch,base,kind,task=''}=source
 check(batch.length>0,'当前文件已与该版本一致，无需恢复')
 const changes=batch.map(({previous,f})=>({name:f.name,action:!f.hash?'移到备份':!previous.hash?'恢复文件':'替换内容',before:previous.hash,after:f.hash}))
 const digest=sha(JSON.stringify([p.id,kind,b.hash||b.point,base,changes]))
 if(!execute)return {title,kind,changes,digest,base}
 check(b.confirmed===true&&b.digest===digest,'当前文件或版本有变化，请重新核对恢复范围')
 if(b.hash){
  const v=await version(p)
  check(v.ready&&v.head===base&&!v.changes.length,'版本或暂存内容发生变化，未还原')
 }
 const backup=writeBatch(dir,p,{id:task||'restore'},id(),batch)
 const point=addPoint(p,backup,'恢复前 · '+title,task,'restore')
 const from=(p.points||[]).find(x=>x.id===b.point)
 const flow=from?.flowId&&p.flows?.find(f=>f.id===from.flowId&&f.merged)
 if(flow){
  const applied=from.restoreApplied===true
  point.flowId=flow.id;point.restoreApplied=!applied
  flow.undone=applied?null:Date.now()
  for(const n of flow.nodes){
   const t=p.tasks.find(t=>t.id===n.task)
   if(!t?.draft)continue
   t.draft.applied=applied;t.draft.reverted=!applied
   note(p,applied?'已恢复合并写入':'已撤回本轮写入',t,point.title)
  }
 }
 if(task){
  const job=p.tasks.find(t=>t.id===task)
  const d=job?.draft
  if(d){
   const after=new Map(changes.map(x=>[x.name,x.after]))
   const applied=d.files.every(f=>after.get(f.name)===f.hash)
   const reverted=d.files.every(f=>after.get(f.name)===job.sources.find(x=>x.name===f.name)?.hash)
   if(applied||reverted){d.applied=applied;d.reverted=reverted;note(p,applied?'已重新恢复本次草稿':'已通过还原点撤回本次写入',job)}
  }
 }
 p.artifacts.unshift({id:id(),name:point.title,folder:backup,time:Date.now()})
 note(p,'恢复了 '+changes.length+' 个文件 · '+title+' · 保留了恢复前备份')
 return {point:point.id,count:changes.length}
}
