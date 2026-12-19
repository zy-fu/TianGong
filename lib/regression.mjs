import {check,clean,sha,id,safeError} from './core.mjs'
import {version} from './git.mjs'
import {note} from './store.mjs'
import {previewTest,runProjectTest} from './test-runner.mjs'
import {report} from './reports.mjs'
import {listFiles,readSource} from './files.mjs'

export const categories=['功能','界面','输入输出','异常','性能','兼容性']
export async function inventory(p){
 const names=await listFiles(p),files=[],skipped=[]
 for(const name of names.slice(0,900)){
  try{
   const f=readSource(p,name)
   if(f.hash)files.push({name,hash:f.hash})
  }catch{skipped.push(name)}
 }
 const v=await version(p)
 const partial=skipped.length>0||names.length>900
 return {base:v.head,branch:v.branch,files,skipped,partial,
  key:sha(JSON.stringify([v.head,v.changes,files,skipped,names.length]))}
}
export async function setRegression(p,b){
 check(b.confirmed===true,'请先核对测试计划')
 check(Array.isArray(b.scripts)&&b.scripts.length<=10&&Array.isArray(b.manual)&&b.manual.length<=24,'请安排最多十个脚本与二十四项人工检查')
 const scripts=[],manual=[]
 const valid=k=>{check(categories.includes(k),'检查类型无效');return k}
 for(const item of b.scripts){
  const current=await previewTest(p,item.file)
  check(item.hash===current.hash,'脚本已变化，请重新查看')
  check(!scripts.some(x=>x.file===current.name),'同一个测试不必重复运行')
  scripts.push({file:current.name,hash:current.hash,category:valid(item.category)})
 }
 for(const item of b.manual){
  const text=clean(item.text,240,'检查要求')
  check(!manual.some(i=>i.text===text),'请移除重复的人工检查要求')
  manual.push({id:id(),text,category:valid(item.category)})
 }
 check(scripts.length+manual.length,'请至少选择一项检查')
 p.regression={id:id(),updated:Date.now(),scripts,manual}
 note(p,'已保存回归计划 · '+scripts.length+' 个脚本，'+manual.length+' 项人工检查')
 return p.regression
}
export async function regressionPreview(p){
 const plan=p.regression
 check(plan&&!plan.reviewRequired,'请先核对并保存本机回归计划')
 const scripts=[]
 for(const x of plan.scripts){
  const s=await previewTest(p,x.file)
  check(x.hash===s.hash,'脚本 '+x.file+' 已更新，请查看并重新保存计划')
  scripts.push({...x,text:s.text})
 }
 const current=await inventory(p)
 return {plan:plan.id,scripts,manual:plan.manual,base:current.base,partial:current.partial,
  stamp:sha(JSON.stringify([plan,current.key]))}
}
export async function runRegression(store,p,b){
 const view=await regressionPreview(p)
 check(b.confirmed===true&&view.stamp===b.stamp,'计划或工作目录已变化，请再次核对')
 const plan=p.regression
 check(!b.answers||Array.isArray(b.answers),'请完整填写人工检查结果')
 for(const row of b.answers||[])if(typeof row.ok==='boolean')clean(row.info,1200,'实测依据')
 const initial=await inventory(p)
 check(sha(JSON.stringify([plan,initial.key]))===view.stamp,'副本准备期间文件变化')
 const items=[],metrics=[],links=[]
 const start=Date.now()
 for(const x of plan.scripts){
  check((await inventory(p)).key===initial.key,'运行期间代码已变化，已停止剩余脚本')
  const name=x.category+' · '+x.file
  try{
   const r=await runProjectTest(store.dir,p,{confirmed:true,file:x.file,hash:x.hash})
   links.push(r.id)
   items.push({name,ok:r.items[0].ok,info:r.items[0].info.slice(0,1400),report:r.id})
   metrics.push({name:x.file+' · 测试用时',unit:'ms',value:r.durationMs})
   store.save(p)
  }catch(e){items.push({name,ok:false,info:safeError(e)})}
 }
 for(const x of plan.manual){
  const row=b.answers?.find?.(v=>v.id===x.id)
  const ok=typeof row?.ok==='boolean'?row.ok:null
  const info=ok===null?'等待人工核对':clean(row.info,1200,'实测依据')
  items.push({name:x.category+' · '+x.text,ok,info,manual:true})
 }
 const final=await inventory(p)
 const valid=final.key===initial.key
 if(!valid)items.push({name:'版本一致性',ok:false,info:'测试期间文件变更，不能作为验收依据'})
 if(initial.partial)items.push({name:'范围限制',ok:null,info:'部分文件超过文本扫描范围，请补充验证'})
 const result=report(p,'项目回归 · 第 '+(p.reports.filter(r=>r.regression).length+1)+' 次',items,initial.base)
 result.regression=plan.id;result.durationMs=Date.now()-start
 result.links=links;result.metrics=metrics;result.inventory=valid?final.key:''
 return result
}
