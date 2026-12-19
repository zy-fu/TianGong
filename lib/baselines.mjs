import {requireScope} from './policy.mjs'
import fs from 'node:fs'
import path from 'node:path'
import {check,clean,id,sha,mkdir,samePath,verifyDir} from './core.mjs'
import {preview} from './preview.mjs'
import {inventory} from './regression.mjs'
import {readSource,validateName} from './files.mjs'
import {git} from './git.mjs'
import {note} from './store.mjs'
import {compareEvidence} from './evidence.mjs'

const pathOf=(dir,p,entry)=>path.join(dir,'evidence',p.id,entry.id)
const read=(root,name,expected)=>{
 const file=path.join(root,name)
 const st=fs.lstatSync(file)
 check(st.isFile()&&st.nlink===1&&st.size<=25000000&&samePath(file,fs.realpathSync.native(file)),'成果内容已移动或发生变化')
 const data=fs.readFileSync(file)
 check(sha(data)===expected,'成果指纹不符，无法比较')
 return data
}
function retrieve(dir,p,k){
 const entry=p.baselines?.find(x=>x.id===k)
 check(entry,'找不到这份成果记录')
 const folder=pathOf(dir,p,entry)
 verifyDir(folder)
 const data=JSON.parse(read(folder,'summary.json',entry.digest))
 const src=data.image?'data:image/'+data.image.type+';base64,'+read(folder,'screen',data.image.hash).toString('base64'):''
 return {entry,data,folder,src}
}
export async function baseline(dir,p,b){
 const title=clean(b.title,70,'对照名称')
 const summary=clean(b.summary||'',2000,'功能描述',true)
 const state=await inventory(p)
 const r=b.report?p.reports.find(x=>x.id===b.report&&x.regression):null
 if(b.report)check(r&&r.inventory===state.key,'选中的回归记录与现在的文件不一致，请重测或留空')
 const checks=(r?.items||[]).map(({name,ok})=>({name,ok}))
 const metrics=[...(r?.metrics||[])]
 if(b.metric){
  const {name,value,unit}=b.metric
  check(Number.isFinite(value),'请输入有效的实测数值')
  metrics.push({name:'手工记录 · '+clean(name,48,'指标名'),value,unit:clean(unit,12,'单位')})
 }
 const entry={id:id(),title,time:Date.now(),base:state.base,report:r?.id||'',image:!!b.image,partial:state.partial}
 const folder=mkdir(pathOf(dir,p,entry))
 let image=null
 if(b.image){
  check(/\.(png|jpe?g|webp)$/i.test(b.image),'请选择项目内的一张截图')
  const shown=await preview(dir,p,b.image)
  const [mime,payload]=shown.src.split(',')
  const bytes=Buffer.from(payload,'base64')
  check(bytes.length<=8*1024*1024,'快照图片请控制在 8 MB 内')
  image={name:b.image,type:mime.slice(11).split(';')[0],hash:sha(bytes)}
  fs.writeFileSync(path.join(folder,'screen'),bytes,{flag:'wx'})
 }
 let bytes=0
 for(const f of state.files){
  const source=readSource(p,f.name)
  check(source.hash===f.hash,'记录期间文件已变化，请重新保存')
  const file=path.join(folder,'files',f.name)
  bytes+=Buffer.byteLength(source.text)
  check(bytes<=32000000,'记录超过 32 MB，请使用 Git 版本历史查看')
  mkdir(path.dirname(file));fs.writeFileSync(file,source.text,{flag:'wx'})
 }
 check((await inventory(p)).key===state.key,'记录过程中工作目录有变化，请重新保存')
 const text=JSON.stringify({summary,files:state.files,metrics,checks,image})
 fs.writeFileSync(path.join(folder,'summary.json'),text,{flag:'wx'})
 entry.digest=sha(Buffer.from(text))
 ;(p.baselines??=[]).unshift(entry)
 note(p,'已保存成果记录 · '+title)
 return entry.id
}
export function compare(dir,p,b){
 check(b.before!==b.after,'请选择两份不同的成果记录')
 const a=retrieve(dir,p,b.before),z=retrieve(dir,p,b.after)
 const concise=x=>({...x.entry,summary:x.data.summary,src:x.src})
 return {before:concise(a),after:concise(z),...compareEvidence(a.data,z.data)}
}
export async function fileComparison(dir,p,b){
 const name=validateName(b.name)
 requireScope(p,name)
 const views=[retrieve(dir,p,b.before),retrieve(dir,p,b.after)]
 const work=mkdir(path.join(dir,'comparisons',p.id,id()))
 const hashes=[]
 for(const [i,x] of views.entries()){
  const old=x.data.files.find(s=>s.name===name)
  const bytes=old?read(x.folder,'files/'+name,old.hash):Buffer.alloc(0)
  hashes.push(old?.hash)
  fs.writeFileSync(path.join(work,i?'after':'before'),bytes,{flag:'wx'})
 }
 check(hashes[0]!==hashes[1],'请选择有差异的文件')
 try{return await git(work,['diff','--no-index','--no-ext-diff','--no-textconv','--','before','after'])}
 catch(e){if(e.code===1)return e.stdout.slice(0,180000);throw e}
}
