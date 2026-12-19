import {requireScope,signals} from './policy.mjs'
import {auditTree} from './publish-checks.mjs'
import path from 'node:path'
import fs from 'node:fs'
import {check,clean,exists,sha,inside,samePath,InputError} from './core.mjs'
import {git,version,repo,head} from './git.mjs'

const staged=c=>c.code!=='??'&&c.code[0]!==' '
function fileStamp(p,c){
 requireScope(p,c.file,true)
 const segments=c.file.split('/')
 check(c.file.length<=250&&segments.every(x=>x&&x!=='.'&&x!=='..'&&!/[:\\\x00-\x1f]/.test(x)),'不支持特殊文件名，请在 GitHub Desktop 中处理')
 check(!/(^|\/)(\.env(?:\.|$)|\.aws(?:\/|$)|\.ssh(?:\/|$)|\.npmrc$|\.pypirc$|.*(?:access[-_]?token|credential|secret|local\.json|password|api[-_]?key|id_rsa|\.key$|\.pfx$|\.pem$|\.sqlite|\.db$))/i.test(c.file),'可能包含本地配置或密钥，未纳入提交')
 const full=path.join(p.folder,c.file)
 check(inside(p.folder,full),'不支持项目外的文件')
 if(!exists(full)){check(c.code.includes('D'),'文件已移动');return 'deleted'}
 const st=fs.lstatSync(full)
 check(st.isFile()&&st.size<8000000&&!st.isSymbolicLink()&&samePath(fs.realpathSync.native(full),full),'目录、链接或超过 8 MB 的文件请在 GitHub Desktop 中处理')
 const bytes=fs.readFileSync(full)
 if(!bytes.includes(0))check(!signals(bytes.toString('utf8')).some(x=>x.block||p.access?.blockPersonal),'发现疑似敏感内容，请在 GitHub Desktop 核对')
 return sha(bytes)
}
export async function prepareCommit(p){
 repo(p)
 const v=await version(p)
 check(v.ready,'无法读取项目版本')
 check(!v.changes.some(c=>c.code.includes('U')||['AA','DD'].includes(c.code)),'发生冲突，请先在 GitHub Desktop 中解决')
 const gitFolder=(await git(p.folder,['rev-parse','--absolute-git-dir'])).trim()
 check(!['MERGE_HEAD','CHERRY_PICK_HEAD','REVERT_HEAD','rebase-merge','rebase-apply','sequencer'].some(n=>exists(path.join(gitFolder,n))),'请先完成正在进行的 Git 操作')
 const onlyStaged=v.changes.some(staged)
 const items=[]
 const candidates=onlyStaged?v.changes.filter(staged):v.changes
 check(candidates.length<=500,'改动较多，请在 GitHub Desktop 中选择文件')
 for(const c of candidates){
  try{
   const digest=fileStamp(p,c)
   items.push({...c,digest})
  }catch(e){items.push({...c,blocked:e instanceof InputError?e.message:'文件暂不可读取'})}
 }
 if(onlyStaged){
  const audit=await auditTree(p,'',new Set(candidates.map(c=>c.file)))
  for(const item of items)if(audit.blocked.includes(item.file)||audit.findings.some(f=>(f.name===item.file||f.name==='版本检查')&&(f.block||p.access?.blockPersonal)))item.blocked='暂存版本存在敏感或无法核对的内容'
 }
 const index=onlyStaged?sha(await git(p.folder,['diff','--cached','--no-ext-diff','--no-textconv','--raw','--no-abbrev','-z'],{binary:true})):''
 return {head:v.head,branch:v.branch,onlyStaged,items,stamp:sha(JSON.stringify([v.head,v.branch,items,index]))}
}
export async function saveVersion(p,b){
 const title=clean(b.description,140,'保存说明')
 check(!/[\r\n]/.test(title),'请填写一行说明')
 const v=await prepareCommit(p)
 check(v.stamp===b.stamp,'改动在确认期间发生变化，未提交。请刷新并重新核对')
 const selected=b.files
 check(Array.isArray(selected)&&selected.length&&new Set(selected).size===selected.length&&selected.every(x=>v.items.some(c=>!c.blocked&&c.file===x)),'请勾选要保存的文件')
 check(!v.onlyStaged||selected.length===v.items.length,'请先在 GitHub Desktop 中处理已有的暂存改动')
 check(selected.join('').length<22000,'所选路径过多，建议分次提交')
 if(!v.onlyStaged)await git(p.folder,['--literal-pathspecs','add','-A','--',...selected])
 const actual=(await git(p.folder,['diff','--cached','--no-renames','--name-only','-z'])).split('\0').filter(Boolean)
 check(actual.length===selected.length&&actual.every(x=>selected.includes(x)),'暂存内容发生变化，未提交。请核对 GitHub Desktop 中的文件')
 check(await head(p)===v.head,'版本已更新，未提交。请检查暂存文件')
 try{await git(p.folder,['commit','-m',title],{timeout:60000})}
 catch{throw new InputError('提交未成功，暂存区已保留。请检查 Git 用户设置、仓库权限或提交检查结果。')}
 const hash=await head(p)
 check(hash&&hash!==v.head,'提交结果待核对，请刷新版本历史')
 return hash
}
