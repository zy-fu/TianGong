import path from 'node:path'
import fs from 'node:fs'
import {newProject,Store} from '../lib/store.mjs'
import {Queue} from '../lib/tasks.mjs'
import {DesktopConnection} from '../lib/connection.mjs'
import {actions} from '../lib/actions.mjs'
import {mkdir,root,InputError} from '../lib/core.mjs'
import {git} from '../lib/git.mjs'
import {setTimeout as wait} from 'node:timers/promises'
export const all={
 codex:{key:'codex',name:'Codex',role:'统筹与验收',method:'codex',primary:true},
 qoder:{key:'qoder',name:'Qoder',role:'开发',method:'bridge',primary:true},
 deepseek:{key:'deepseek',name:'DeepSeek Harness',role:'设计',method:'bridge',primary:true},
 gemini:{key:'gemini',name:'Gemini',role:'体验',method:'manual',primary:false}
}
export function folder(label='spec-'){return fs.mkdtempSync(path.join(mkdir(path.join(root,'trial')),label))}
export function externalExample(){
 const parent=path.dirname(root)
 const external=fs.mkdtempSync(path.join(parent,'TG-sample-'))
 const dispose=()=>{
  const checked=fs.realpathSync.native(external)
  if(checked===external&&path.dirname(checked)===parent&&/^TG-sample-[a-z0-9]{6}$/i.test(path.basename(checked)))fs.rmSync(checked,{recursive:true,force:false,maxRetries:2})
 }
 return {external,dispose}
}
export async function repository(dir){
 fs.writeFileSync(path.join(dir,'sum.js'),'export const sum=(a,b)=>a+b\n')
 await git(dir,['init','-b','main'])
 await git(dir,['config','user.name','Test'])
 await git(dir,['config','user.email','test@localhost'])
 await git(dir,['config','core.autocrlf','false'])
 await git(dir,['add','sum.js'])
 await git(dir,['commit','-m','基准'])
}
export async function until(test,ms=2500){
 const deadline=Date.now()+ms
 while(!test()){if(Date.now()>deadline)throw Error('等待结果超时');await wait(15)}
}
export async function fixture(test,{repo=false,detect=null,worker=async()=>{throw new InputError('本地模拟失败')}}={}){
 const base=folder(),dir=path.join(base,'data')
 const p=newProject('第一个项目',mkdir(path.join(base,'示例一')))
 const q=newProject('第二个项目',mkdir(path.join(base,'示例二')))
 if(repo)await repository(p.folder)
 const store=new Store(dir,[p,q])
 const roster={...all}
 const queue=new Queue(store,roster,worker)
 if(detect)queue.connection=new DesktopConnection(queue,detect)
 const ops=actions(store,roster,queue)
 const api=(a,options={})=>ops.action({a,p:p.id,...options})
 const make=async(opts={})=>{
  const group=await api('create',{members:['qoder'],title:'任务',goal:'请返回答案',...opts})
  return p.tasks.find(t=>t.group===group)
 }
 test.after(async()=>{queue.shutdown();await until(()=>!ops.busy());store.close()})
 return {base,dir,p,q,api,store,queue,make}
}
export const answer=(name,text)=>JSON.stringify({summary:'草稿',files:[{name,text}]})

// Only verify command construction. These inert fixtures are never executed.
export function localCLI(t){
 const dir=folder('cli-')
 const write=(file,body)=>{
  const out=path.join(dir,file)
  fs.mkdirSync(path.dirname(out),{recursive:true})
  fs.writeFileSync(out,body)
 }
 write('codebuddy-code/product.json','{"productName":"CodeBuddy"}')
 write('codebuddy-code/package.json','{"version":"0.0.1"}')
 write('codebuddy-code/bin/codebuddy','// fixture')
 write('codebuddy-code/dist/codebuddy-headless.js','// fixture')
 write('qoder/package.json','{"name":"@qodercn-ai/qoderclicn","version":"0.0.1"}')
 write('qoder/bundle/qoderclicn.js','// fixture')
 for(const [k,v] of Object.entries({TIANGONG_QODER_DIR:path.join(dir,'qoder'),TIANGONG_CODEBUDDY_DIR:path.join(dir,'codebuddy-code'),TIANGONG_DEMO_ONLY:'0'})){
  const old=process.env[k]
  process.env[k]=v
  t.after(()=>{if(old===undefined)delete process.env[k];else process.env[k]=old})
 }
}
