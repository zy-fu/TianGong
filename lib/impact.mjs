import {check,sha} from './core.mjs'
import {readSource,listFiles,validateName} from './files.mjs'
import {requireScope} from './policy.mjs'
import {dependencyMap} from './dependency-map.mjs'
const source=/\.(?:[cm]?[jt]sx?|py)$/i
export async function scan(p,wide=false,targets=[]){
 const names=await listFiles(p)
 const queue=[...new Set([...targets,...names.filter(n=>wide||source.test(n))])]
 const list=[],skipped=[]
 let chars=0
 for(const name of queue){
  if(list.length>=700||chars>=4500000){skipped.push(name);continue}
  try{
   const item=readSource(p,name)
   if(item.hash||targets.includes(name)){list.push(item);chars+=item.text.length}
  }catch{skipped.push(name)}
 }
 return {list,skipped,total:names.length,partial:!!skipped.length||names.length>=4000}
}
function signatures(name,text){
 const map=new Map()
 const rx=/\.py$/i.test(name)?/^\s*(?:async\s+)?def\s+(\w+)\s*\(([^)]{0,500})\)/:
  /^\s*(?:export\s+(?:default\s+)?)?(?:async\s+)?(?:function\s+|(?:const|let)\s+)([\w$]+)(?:\s*=\s*(?:async\s*)?)?\s*\(([^)]{0,500})\)/
 for(const line of text.split('\n')){
  const m=rx.exec(line.slice(0,800))
  if(m)map.set(m[1],m[2].replace(/\s+/g,' ').trim())
 }
 return map
}
export function changesOf(before,after){
 const changes=[]
 for(const file of after){
  const src=before.find(f=>f.name===file.name)
  if(!src?.hash||!source.test(file.name))continue
  const next=signatures(file.name,file.text)
  for(const [name,args] of signatures(file.name,src.text)){
   if(next.get(name)!==args)changes.push({file:file.name,name,kind:next.has(name)?'参数可能变化':'可能删除或更名'})
  }
 }
 return changes
}
export async function impact(p,targets,drafts=[],groups=[]){
 check(Array.isArray(targets)&&targets.length<=48,'请减少检查范围')
 for(const n of targets){validateName(n);requireScope(p,n)}
 const files=[...new Set(targets)]
 if(!files.length)return {files,tests:[],affected:[],shared:[],warnings:[],signatures:[],edges:[],cross:[],count:0}
 const {list,partial}=await scan(p,false,files)
 const mapped=new Map(drafts.map(f=>[f.name,f]))
 const graph=dependencyMap(list.map(x=>mapped.get(x.name)||x),files)
 const original=drafts.length?dependencyMap(list,files):graph
 const owner=new Map(groups.flatMap(n=>n.files.map(x=>[x,n.id])))
 const cross=graph.edges.filter(e=>owner.has(e.from)&&owner.has(e.to)&&owner.get(e.from)!==owner.get(e.to))
 const signatures=changesOf(list,drafts)
 const shared=[...new Set([...graph.shared,...original.shared])].filter(n=>files.includes(n))
 const warnings=[]
 if(cross.length)warnings.push('不同分工存在 '+cross.length+' 处直接引用，请核对接口和先后顺序')
 if(shared.length)warnings.push('修改了公共模块 '+shared.slice(0,4).join('、')+'，请核对相关调用')
 if(signatures.length)warnings.push(signatures.length+' 处函数名或参数可能变化，请重点检查调用方')
 if(partial)warnings.push('部分源码过大或无法读取，影响范围并不完整')
 const result={files,tests:[...new Set([...graph.tests,...original.tests])],affected:[...new Set([...graph.affected,...original.affected])],
  shared,warnings,signatures:signatures.slice(0,40),edges:graph.edges.filter(x=>files.includes(x.from)||files.includes(x.to)).slice(0,120),
  cross:cross.slice(0,40),count:list.length,partial}
 return {...result,stamp:sha(JSON.stringify([result,list.map(f=>[f.name,f.hash])]))}
}
export function codeMeasures(files){
 const names=new Map(),complex=[],markers=[]
 let lines=0
 for(const {name,text,hash} of files){
  if(!source.test(name)||!hash)continue
  const rows=text.split('\n')
  lines+=rows.length
  if(text.length>100){
   if(!names.has(hash))names.set(hash,[])
   names.get(hash).push(name)
  }
  const branches=(text.match(/\b(?:if|else|while|catch|case|for|elif|except)\b|&&|\|\|/g)||[]).length
  if(rows.length>350||branches>=65)complex.push({name,lines:rows.length,branches})
  const count=rows.filter(line=>/^\s*(?:\/\/|#|\/\*|\*)\s*(TODO|FIXME|HACK)\b/.test(line)).length
  if(count)markers.push({name,count})
 }
 return {lines,complex:complex.sort((a,b)=>b.branches-a.branches).slice(0,20),markers:markers.slice(0,40),copies:[...names.values()].filter(x=>x.length>1).slice(0,20)}
}
