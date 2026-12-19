import fs from 'node:fs'
import path from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {mkdir,id,check,root,stamp} from './core.mjs'

export function newProject(name,folder){
 return {id:id(),name,folder,created:Date.now(),notes:'',mode:'标准',pause:false,
  tasks:[],events:[],preferences:{},reports:[],artifacts:[],dailyCap:12,usage:[],hidden:false,memory:[],points:[]}
}
export function note(p,text,task=null,detail=''){
 const item={id:id(),time:Date.now(),text,task:task?.id||null,who:task?.who||''}
 p.events.unshift(item)
 if(task){
   task.updated=item.time
   task.history.unshift({time:item.time,text,detail})
 }
 return item
}
export function status(p,t,name,detail=''){
 t.status=name
 note(p,t.title+' · '+name,t,detail)
}
function defaults(){
 // 示例只使用随应用提供的文件，不会从其他工作区导入任何项目。
 const sample=newProject('纸舟 · 入门示例',path.join(root,'example'))
 sample.sample=true
 sample.access={localOnly:true,blockPersonal:true,read:[],write:[],deny:[],mcp:false}
 return [sample]
}
export class Store {
 constructor(dir,initial){
  this.dir=mkdir(dir)
  this.db=new DatabaseSync(path.join(dir,'tiangong.sqlite'))
  this.db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY, data TEXT NOT NULL);CREATE TABLE IF NOT EXISTS prefs(k TEXT PRIMARY KEY,v TEXT NOT NULL);')
  this.put=this.db.prepare('insert into projects(id,data) values(?,?) on conflict(id) do update set data=excluded.data')
  this.projects=this.db.prepare('select data from projects order by rowid').all().map(r=>JSON.parse(r.data))
  if(!this.projects.length){
   this.projects=initial||defaults()
   for(const p of this.projects)this.save(p)
  }
  this.revision=1
  for(const p of this.projects){
   let changed=false
   for(const f of p.flows||[])if(f.authorized){f.authorized=false;f.issue='服务已重新启动，等待核对后继续';changed=true}
   for(const t of p.tasks)if(['执行中','排队中','检查中'].includes(t.status)){
    status(p,t,'已中断','上次服务退出，未自动重发。请先确认是否消耗了额度。');changed=true
   }
   if(changed)this.save(p)
  }
 }
 add(p){this.save(p);this.projects.push(p)}
 get(key){const p=this.projects.find(p=>p.id===key);check(p,'项目不存在或已切换');return p}
 save(p){this.put.run(p.id,JSON.stringify(p));this.revision=(this.revision||0)+1}
 pref(name,fallback){const r=this.db.prepare('select v from prefs where k=?').get(name);return r?JSON.parse(r.v):fallback}
 set(name,val){this.db.prepare('insert or replace into prefs(k,v) values(?,?)').run(name,JSON.stringify(val));this.revision++}
 snapshot(){
   const folder=mkdir(path.join(this.dir,'backups'))
   const target=path.join(folder,stamp()+'-'+id().slice(0,6)+'.sqlite')
   this.db.prepare('vacuum into ?').run(target)
   return target
 }
 close(){this.db.close()}
}
