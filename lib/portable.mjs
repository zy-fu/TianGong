import fs from 'node:fs'
import path from 'node:path'
import {randomBytes,scryptSync,createCipheriv,createDecipheriv} from 'node:crypto'
import {check,clean,id,sha,localPath,inside,verifyDir,samePath,mkdir,stamp,uniqueFolder} from './core.mjs'
import {newProject,note} from './store.mjs'
import {requireScope} from './policy.mjs'
import {validateName,prepareDraft,readSource,listFiles} from './files.mjs'
import {graph} from './graph.mjs'
import {addPoint} from './points.mjs'

const header=Buffer.from('TIANGONG-PROJECT-1\n'),limit=64*1024*1024
const hashRE=/^[0-9a-f]{64}$/
const safeID=/^[a-zA-Z0-9_-]{1,90}$/
function passwordKey(secret,salt){
 check(typeof secret==='string'&&secret.length>=10&&secret.length<=256&&secret.trim().length>=10,'迁移口令需为 10 到 256 个字符')
 return scryptSync(secret,salt,32,{N:32768,maxmem:64*1024*1024})
}
function seal(value,pass){
 const raw=Buffer.from(JSON.stringify(value))
 check(raw.length<=limit,'记录与还原点合计超过 64 MB，请先用本机任务库备份')
 const salt=randomBytes(16),iv=randomBytes(12)
 const cipher=createCipheriv('aes-256-gcm',passwordKey(pass,salt),iv)
 const payload=Buffer.concat([cipher.update(raw),cipher.final()])
 return Buffer.concat([header,salt,iv,cipher.getAuthTag(),payload])
}
function unseal(file,pass){
 const f=localPath(file)
 const stat=fs.lstatSync(f,{throwIfNoEntry:false})
 check(f.endsWith('.tgpack')&&stat?.isFile()&&stat.nlink===1&&stat.size<limit+100&&samePath(f,fs.realpathSync.native(f)),'请选择本机普通 .tgpack 迁移包')
 const bytes=fs.readFileSync(f),n=header.length
 check(bytes.subarray(0,n).equals(header)&&bytes.length>n+44,'无法识别这份迁移包')
 const key=passwordKey(pass,bytes.subarray(n,n+16))
 try{
  const decipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(n+16,n+28))
  decipher.setAuthTag(bytes.subarray(n+28,n+44))
  const value=JSON.parse(Buffer.concat([decipher.update(bytes.subarray(n+44)),decipher.final()]).toString('utf8'))
  return {value,digest:sha(bytes)}
 }catch{check(false,'口令错误或迁移包已损坏，未导入')}
}
function getPoints(dir,p){
 let size=0
 return (p.points||[]).map(point=>{
  check(inside(path.join(dir,'backups',p.id),point.folder),'还原点不属于这个项目')
  verifyDir(point.folder)
  const read=name=>{
   const f=path.join(point.folder,name)
   const st=fs.lstatSync(f)
   check(st.isFile()&&st.nlink===1&&st.size<=2000000&&samePath(f,fs.realpathSync.native(f)),'还原点文件异常')
   size+=st.size;check(size<=limit,'还原点总量超过 64 MB')
   return fs.readFileSync(f)
  }
  const raw=read('manifest.json')
  check(sha(raw)===point.digest,'还原清单已改变')
  const data=JSON.parse(raw)
  check(samePath(data.folder,p.folder)&&data.changes.length===point.count,'还原点与项目不匹配')
  const changes=data.changes.map(({name,before,after})=>{
   validateName(name)
   requireScope(p,name)
   const bytes=before?read('files/'+name):null
   check(bytes?sha(bytes)===before:before===null,'备份内容已变化')
   return {name,before,after,text:bytes?.toString('utf8')??''}
  })
  return {title:point.title,locked:!!point.locked,time:point.time,task:point.task,kind:point.kind,skipped:point.skipped,changes}
 })
}
const pick=(x,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(x,k)).map(k=>[k,x[k]]))
const meta=['name','notes','mode','dailyCap','usage','memory','disputes','decisions','events','reports','stable','releases','regression']
const prefs=['role','enabled','manual','primary','cost','cap','modelPolicy']
const prefMap=value=>Object.fromEntries(Object.entries(value||{}).filter(([k])=>/^[a-z]{2,20}$/.test(k)&&!Object.hasOwn(Object.prototype,k)).map(([k,v])=>[k,pick(v,prefs)]))
const fields=['id','title','who','goal','status','history','base','prompt','kind','code','group','round','sources','created','updated','started','ended','attempts','reply','model','modelInfo','role','channel','failures','probe','step','chain','stage','report','delivery','originalStatus','reworkOf','superseded','review','flowId','lane']
// Only the dependency diagram and review history travel. Do not import a
// checkout location, a permission to dispatch, or a writable merge session.
function diagrams(flows,tasks,archiveTime){
 check(Array.isArray(flows),'协作图记录异常')
 const byId=new Map(tasks.map(t=>[t.id,t])),ids=new Set()
 check(byId.size===tasks.length,'迁入任务编号重复')
 return flows.map(x=>{
  check(x&&typeof x.id==='string'&&safeID.test(x.id)&&!ids.has(x.id)&&typeof x.base==='string'&&/^[a-f0-9]{40,64}$/.test(x.base)&&
   typeof x.title==='string'&&typeof x.branch==='string'&&Number.isFinite(x.created)&&Array.isArray(x.nodes)&&x.nodes.length<=12,'协作图基线或节点无效')
  ids.add(x.id)
  const nodes=x.nodes.map((n,i)=>{
   const t=byId.get(n.task)
   check(n.id==='N'+(i+1)&&t&&t.flowId===x.id&&t.lane===n.id&&t.base===x.base&&
    ['code','review','note'].includes(n.kind)&&Array.isArray(n.needs)&&n.needs.every(k=>typeof k==='string'&&/^N\d{1,2}$/.test(k))&&
    (!n.commit||typeof n.commit==='string'&&/^[a-f0-9]{40,64}$/.test(n.commit)),'分工与迁入任务不匹配')
   return {...pick(n,['id','task','kind','needs','commit']),title:t.title,who:t.who,goal:t.goal,
    important:!!n.important,optional:!!n.optional,files:t.sources.map(s=>s.name)}
  })
  try{graph(nodes.map(n=>({...n,status:byId.get(n.task).status})))}catch{check(false,'协作图前置关系无效')}
  const f={...pick(x,['id','base','branch','title','created']),nodes,imported:true,closed:archiveTime,authorized:false}
  for(const key of ['started','closed','merged','undone'])if(Number.isFinite(x[key])&&x[key]>0)f[key]=x[key]
  if(typeof x.approved==='string')f.approved=x.approved.slice(0,1800)
  if(Array.isArray(x.reviewWarnings))f.reviewWarnings=x.reviewWarnings.filter(s=>typeof s==='string').slice(0,60)
  return f
 })
}
async function fingerprint(p){
 const list=await listFiles(p)
 const records=[]
 let partial=list.length>600
 for(const f of list.slice(0,600)){
  try{records.push([f,readSource(p,f).hash])}catch{partial=true}
 }
 return {digest:sha(JSON.stringify(records)),size:records.length,partial}
}
export async function pack(dir,p,b){
 check(b.confirmed===true&&!p.tasks.some(t=>['执行中','排队中','检查中'].includes(t.status)),'请先结束任务并确认备份范围')
 const tasks=p.tasks.map(t=>({...pick(t,fields),draft:t.draft?pick(t.draft,['key','files','applied','reverted']):null}))
 const data={schema:1,source:await fingerprint(p),time:Date.now(),project:pick(p,meta),tasks,preferences:prefMap(p.preferences),points:getPoints(dir,p)}
 data.diagrams=diagrams(p.flows||[],tasks,data.time)
 const bytes=seal(data,b.pass)
 const folder=uniqueFolder(mkdir(path.join(dir,'transfers',p.id)),stamp())
 const file=path.join(folder,'项目.tgpack')
 fs.writeFileSync(file,bytes,{flag:'wx'})
 const {digest}=unseal(file,b.pass)
 check(digest===sha(bytes),'迁移包写入校验失败')
 const entry={id:id(),name:'加密项目迁移包',folder,time:data.time}
 p.artifacts.unshift(entry);note(p,'已导出并核对加密迁移包')
 return {file,digest,folder,id:entry.id,size:bytes.length}
}
function validateRows(d){
 check(d?.schema===1&&d.project&&Array.isArray(d.tasks)&&Array.isArray(d.points),'迁移包版本不兼容')
 for(const x of ['memory','reports','events','usage','disputes'])check(Array.isArray(d.project[x]||[]),'迁移包记录异常')
 for(const x of [...d.tasks,...d.project.reports,...(d.project.memory||[]),...(d.project.disputes||[]),...d.project.events]){
  check(typeof x.id==='string'&&safeID.test(x.id),'迁移包编号无效')
  for(const k of ['task','group','round','who','report','draftKey','base'])if(x[k])check(typeof x[k]==='string'&&safeID.test(x[k]),'关联编号无效')
 }
 for(const dispute of d.project.disputes||[]){
  check(Array.isArray(dispute.tasks)&&dispute.tasks.length<=8&&dispute.tasks.every(id=>typeof id==='string'&&safeID.test(id))&&typeof dispute.title==='string'&&typeof dispute.left==='string'&&typeof dispute.right==='string','迁入分歧记录无效')
 }
 for(const t of d.tasks){
  check(Array.isArray(t.sources)&&t.sources.length<=8&&Array.isArray(t.history)&&typeof t.prompt==='string'&&typeof t.title==='string'&&typeof t.goal==='string'&&typeof t.reply==='string','任务记录异常')
  for(const f of [...t.sources,...(t.draft?.files||[])]){
   validateName(f.name)
   check(typeof f.text==='string'&&Buffer.byteLength(f.text)<=96000&&(f.hash===null?f.text==='':sha(Buffer.from(f.text))===f.hash),'草稿内容无法核对')
  }
 }
 for(const point of d.points){
  check(Array.isArray(point.changes)&&point.changes.length<=1600,'还原清单无效')
  for(const c of point.changes){
   validateName(c.name)
   check((c.after===null||hashRE.test(c.after))&&typeof c.text==='string'&&Buffer.byteLength(c.text)<=96000&&
    (c.before===null?c.text==='':sha(Buffer.from(c.text))===c.before),'还原点内容无法核对')
  }
 }
}
export async function unpack(store,b,commit=false){
 const {value:d,digest}=unseal(b.file,b.pass)
 validateRows(d)
 const flows=diagrams(d.diagrams??[],d.tasks,Number.isFinite(d.time)&&d.time>0?d.time:Date.now())
 const name=clean(d.project.name,36,'项目名')
 const folder=localPath(b.folder)
 verifyDir(folder)
 check(!inside(store.dir,folder)&&!inside(folder,store.dir)&&!store.projects.some(p=>inside(p.folder,folder)||inside(folder,p.folder)),'请选择另一个独立项目目录，不会替换已有项目')
 const actual=await fingerprint({folder})
 const locked=actual.partial||!actual.size||d.source?.partial||d.source?.digest!==actual.digest
 const stamp=sha(JSON.stringify([digest,folder,actual]))
 const pending=d.tasks.filter(t=>!t.superseded&&['执行中','待续办','等待额度','检查中','排队中','待派发','待返工','待验收'].includes(t.originalStatus||t.status)).length
 if(!commit)return {name,digest,stamp,locked,pending,time:d.time,tasks:d.tasks.length,flows:flows.length,points:d.points.length,reports:d.project.reports.length,memories:d.project.memory?.length||0}
 check(b.confirmed===true&&b.stamp===stamp&&(!locked||b.acknowledge===true),'请重新核对迁移包和目标目录')
 const p=Object.assign(newProject(name,folder),pick(d.project,meta),{name,preferences:prefMap(d.preferences),pause:true,flows})
 p.tasks=d.tasks.map(x=>{
  const t={...pick(x,fields),imported:true,resumeAt:0}
  t.originalStatus=x.originalStatus||x.status
  if(['执行中','待续办','等待额度','检查中','排队中','待派发','待返工','待验收'].includes(t.status))t.status='迁入记录'
  if(x.draft){
   const fresh=prepareDraft(store.dir,p,t)
   check(fresh&&JSON.stringify(fresh.files)===JSON.stringify(x.draft.files),'无法重新核对迁入的草稿')
   t.draft={...fresh,applied:!!x.draft.applied,reverted:!!x.draft.reverted,archived:true}
   for(const r of p.reports)if(r.task===t.id&&r.draftKey===x.draft.key)r.draftKey=fresh.key
  }
  return t
 })
 for(const point of d.points.slice().reverse()){
  const dest=uniqueFolder(mkdir(path.join(store.dir,'backups',p.id)),id())
  for(const c of point.changes)if(c.before){
   const fp=path.join(dest,'files',c.name)
   mkdir(path.dirname(fp));fs.writeFileSync(fp,c.text,{flag:'wx'})
  }
  const changes=point.changes.map(({name,before,after})=>({name,before,after}))
  fs.writeFileSync(path.join(dest,'manifest.json'),JSON.stringify({folder,changes},null,2),{flag:'wx'})
  const entry=addPoint(p,dest,clean(point.title,140),point.task,point.kind)
  entry.imported=true;entry.locked=locked||point.locked===true;entry.time=point.time;entry.skipped=point.skipped||0
 }
 if(p.regression){p.regression.reviewRequired=true;p.regression.updated=Date.now()}
 if(p.stable)p.stable={...p.stable,imported:true}
 note(p,'迁入为独立项目。派工已暂停，历史任务不会重新发出。')
 store.add(p)
 return p.id
}
