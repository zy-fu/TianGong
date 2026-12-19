import path from 'node:path'
import {check,exists,clean,id} from './core.mjs'
import {git,version,head,repo} from './git.mjs'
import {note} from './store.mjs'

export async function cleanBase(p,expected){
 repo(p)
 const v=await version(p)
 check(v.ready&&v.head,'请先保存一个 Git 版本')
 check(!v.changes.length,'工作目录有未提交的内容。请先保存变更再继续。')
 const folder=(await git(p.folder,['rev-parse','--absolute-git-dir'])).trim()
 check(!['MERGE_HEAD','CHERRY_PICK_HEAD','REVERT_HEAD','rebase-merge','rebase-apply','sequencer','index.lock'].some(n=>exists(path.join(folder,n))),'请先在 GitHub Desktop 完成未结束的版本操作')
 if(expected)check(v.head===expected.base&&v.branch===expected.branch,'基准版本或分支已变化，请重新核对')
 return v
}
export async function lineage(p){
 repo(p)
 const v=await version(p)
 if(!v.head)return {branches:[],history:[],conflicts:[]}
 const branches=(await git(p.folder,['for-each-ref','--sort=-committerdate','--count=81','--format=%(refname:short)%00%(objectname)','refs/heads/']))
  .trim().split(/\r?\n/).filter(Boolean).map(x=>{const [name,hash]=x.split('\0');return {name,hash}})
 const truncated=branches.length>80
 if(truncated)branches.pop()
 const lines=(await git(p.folder,['log','--branches','HEAD','--topo-order','--no-show-signature','--max-count=81','--format=%H%x00%P%x00%ad%x00%s','--date=short'])).trim().split(/\r?\n/)
 const history=lines.slice(0,80).map(r=>{
  const [hash,parents,date,title]=r.split('\0')
  return {hash,parents:parents.split(' ').filter(Boolean),date,title:title||'无标题',refs:branches.filter(b=>b.hash===hash).map(b=>b.name)}
 })
 const conflicts=v.changes.filter(x=>/U|AA|DD/.test(x.code))
 return {head:v.head,branch:v.branch,branches,history,truncated,more:lines.length>80,conflicts,stable:p.stable||null}
}
export async function branch(p,b){
 check(b.confirmed===true&&b.base&&b.branch,'请核对新分支的起点')
 const name=clean(b.name,80,'分支名')
 check(/^[\p{L}\p{N}][\p{L}\p{N}._/-]*$/u.test(name)&&!name.includes('..')&&!name.includes('//')&&!name.endsWith('/')&&!/^HEAD$/i.test(name),'请用文字、数字、点、斜杠或横线命名')
 await cleanBase(p,b)
 try{await git(p.folder,['check-ref-format','--branch',name])}catch{check(false,'Git 不接受这个分支名，请换一个')}
 try{await git(p.folder,['-c','core.hooksPath=NUL','switch','--no-track','-c',name,b.base])}
 catch{check(false,'未能创建分支，名称可能已经存在。请检查 GitHub Desktop。')}
 const now=await version(p)
 check(now.head===b.base&&now.branch===name,'分支状态已变化，请打开 GitHub Desktop')
 note(p,'创建本地分支 '+name+' · 从 '+b.base.slice(0,8))
 return name
}
export async function markStable(p,b){
 check(b.confirmed===true&&b.base&&b.branch,'请先核对稳定版本')
 const title=clean(b.title,80,'版本说明')
 const v=await cleanBase(p,b)
 const value={hash:v.head,title,branch:v.branch,time:Date.now(),id:id()}
 ;(p.releases??=[]).unshift(value)
 p.stable=value;note(p,'已标记稳定版本 '+v.head.slice(0,8)+' · '+title)
 return value
}
export async function isolate(p,folder,label){
 const name='tg/'+label
 await git(folder,['-c','core.hooksPath=NUL','switch','-c',name,'--no-track','HEAD'])
 check(await head({folder})===p.base,'副本与基线不一致')
 return name
}
export async function recordLane(folder,files,title){
 const extra=['-c','core.hooksPath=NUL','-c','commit.gpgSign=false','-c','user.name=天工 · 独立副本','-c','user.email=tiangong@localhost','--literal-pathspecs']
 await git(folder,[...extra,'add','--',...files])
 const staged=(await git(folder,['diff','--name-only','--cached','-z','--no-ext-diff','--no-textconv','--'])).split('\0').filter(Boolean)
 check(staged.length&&staged.every(x=>files.includes(x)),'副本中没有有效改动或存在额外改动')
 await git(folder,[...extra,'commit','-q','-m',title])
 return head({folder})
}
