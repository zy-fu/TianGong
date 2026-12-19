import path from 'node:path'
import fs from 'node:fs'
import {check,sha,clean,id,cnTime,stamp,mkdir,uniqueFolder,inside,samePath} from './core.mjs'
import {git,version} from './git.mjs'
import {note} from './store.mjs'
import {inventory} from './regression.mjs'

import {privateName as suspicious,auditTree,publication} from './publish-checks.mjs'
import {requireScope,signals} from './policy.mjs'
function bundle(p,value){
 if(!value)return null
 const name=clean(value,230,'成品包相对路径')
 check(/^(?:dist|release|artifacts|out)\/[^<>:"|?*\\/\x00-\x1f]+\.(?:zip|exe|msi|vsix|xpi|jar)$/i.test(name)&&!suspicious.test(name),'请指定 dist、release、artifacts 或 out 下的正规成品文件')
 requireScope(p,name)
 const file=path.join(p.folder,name)
 const st=fs.lstatSync(file,{throwIfNoEntry:false})
 check(inside(p.folder,file)&&st?.isFile()&&st.nlink===1&&st.size>0&&st.size<=200*1024*1024&&samePath(file,fs.realpathSync.native(file)),'成品不存在、超过 200 MB 或不可读取')
 return {name,bytes:st.size,hash:sha(fs.readFileSync(file))}
}
export async function shippingPlan(p,b,team){
 const v=await version(p),current=await inventory(p)
 const files=await auditTree(p,v.head)
 const audit=publication(b.profile,files)
 const tests=p.reports.find(r=>r.regression&&r.inventory===current.key&&r.regression===p.regression?.id)
 const open=p.tasks.filter(t=>!t.superseded&&!t.imported&&!t.probe&&!p.flows?.some(f=>f.id===t.flowId&&f.closed)&&['待派发','执行中','检查中','排队中','待验收','待返工','待续办','等待额度','已中断','协作中止','需人工核对','失败'].includes(t.status))
 const reasons=[]
 if(audit.blocked.length)reasons.push('版本中存在疑似凭据或内容未能核查，请先处理')
 if(audit.missing.length)reasons.push('缺少 '+audit.missing.join('、'))
 if(audit.notices.length&&p.access?.blockPersonal)reasons.push('存在待确认的敏感或无法识别内容')
 if(p.disputes?.some(d=>!d.resolved))reasons.push('仍有待裁决的分歧')
 if(!v.ready||!v.head||v.changes.length)reasons.push('请先保存一个干净的本地版本')
 if(files.blocked.length)reasons.push('包含敏感路径、链接或子模块，先排除再打包')
 if(!tests||p.regression?.reviewRequired)reasons.push('没有当前版本通过确认的回归记录')
 else if(tests.fail||tests.pending)reasons.push('回归仍有失败或待核对项')
 if(open.length||p.flows?.some(f=>!f.closed&&!f.merged))reasons.push('仍有未处理的任务或未合并的分工')
 const product=b.product?bundle(p,b.product):null
 const members=[...new Set(p.tasks.filter(t=>!t.probe&&!t.imported&&t.reply).map(t=>t.who))].map(k=>team[k]?.name||k)
 const summary=clean(b.summary||'',2600,'功能与修正',true)
 if(signals(summary).some(x=>x.block))reasons.push('说明中可能存在凭据')
 const release={audit,base:v.head,branch:v.branch,summary,product,members,reasons,...files,
   tasks:open.slice(0,50).map(t=>t.title+' · '+t.status),
   report:tests?{id:tests.id,name:tests.name,pass:tests.pass,fail:tests.fail,pending:tests.pending}:null,
   changes:v.history.slice(0,8).map(x=>x.hash.slice(0,8)+' '+x.title),stable:p.stable?.hash||''}
 return {...release,stamp:sha(JSON.stringify([p.id,current.key,release]))}
}
export async function deliver(dir,p,b,team){
 const r=await shippingPlan(p,b,team)
 const full=b.full===true
 check(b.confirmed===true&&r.stamp===b.stamp,'版本、资料或测试已变化，请重新核对交付清单')
 check(!full||r.reasons.length===0,'交付条件未满足，请先整理核对记录')
 check(!full||!(r.audit.manual.length+r.audit.notices.length)||b.verified===true,'请核对敏感资料和人工检查项')
 check(!full||r.summary,'请填写本次新增与修正')
 const title=full?'本地交付':'待核对清单'
 const folder=uniqueFolder(mkdir(path.join(dir,'deliveries',p.id)),title+'-'+stamp())
 const entries=[]
 const add=name=>{
  const f=path.join(folder,name)
  const data=fs.readFileSync(f)
  entries.push({name,bytes:data.length,sha256:sha(data)})
 }
 if(full){
  const zip=path.join(folder,'源码.zip')
  await git(p.folder,['archive','--format=zip','--output='+zip,r.base],{timeout:120000})
  add('源码.zip')
  if(r.product){
   const filename='成品'+path.extname(r.product.name)
   fs.copyFileSync(path.join(p.folder,r.product.name),path.join(folder,filename),fs.constants.COPYFILE_EXCL)
   add(filename)
   check(entries.at(-1).sha256===r.product.hash,'成品发生变化，未完成交付')
  }
 }
 const report=r.report&&p.reports.find(x=>x.id===r.report.id)
 const lines=['# '+p.name+' · '+title,'交付用途 '+r.audit.label,'',cnTime(Date.now()),'分支 '+r.branch+'　提交 '+(r.base||'未保存'),
  '稳定标记 '+(r.stable||'无'),'','## 新增与修正',r.summary||'请补充本次变化','','## 项目协作成员',r.members.join('、')||'没有程序交付记录','',
  '## 最近提交',...r.changes.map(x=>'- '+x),'','## 当前版本检查',
  ...(report?report.items.map(i=>'- '+(i.ok===true?'通过':i.ok===false?'失败':'待核对')+' · '+i.name):['缺少当前版本的回归记录']),
  '','## 依赖与许可',...r.audit.dependencies.map(x=>'- '+x),'','## 人工核对',...r.audit.manual.map(x=>'- '+x),...r.audit.notices.map(x=>'- '+x.name+' · '+x.issues.join('、')),'','## 尚待处理',...r.reasons,...r.tasks,...(!r.reasons.length?['本次清单未发现阻塞项。请由使用者核实产品体验。']:[]),
  '',full?(r.product?'另附手选成品文件。请自行确认成品对应本次提交。':'仅含 Git 源码，按项目说明构建。'):'本次仅导出清单，不附源码或成品。']
 fs.writeFileSync(path.join(folder,'交付说明.md'),lines.join('\n'),{flag:'wx'})
 add('交付说明.md')
 check(!full||(await shippingPlan(p,b,team)).stamp===r.stamp,'导出期间版本已变化，请重新核对')
 const manifest={base:r.base,at:Date.now(),entries,full}
 fs.writeFileSync(path.join(folder,'校验清单.json'),JSON.stringify(manifest,null,2),{flag:'wx'})
 const record={folder,name:title+' · '+(r.base.slice(0,8)||'工作目录'),time:manifest.at,id:id()}
 p.artifacts.unshift(record)
 note(p,'已生成'+title+' · 保存在本机')
 return {...record,entries}
}
