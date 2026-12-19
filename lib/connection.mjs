import {classify} from './dispatch-guide.mjs'
import {check,cnTime,id,safeError,today} from './core.mjs'
import {note} from './store.mjs'
import {modelCheck} from './models.mjs'
import {desktopBuddy} from './buddy.mjs'
import {desktopMember} from './providers.mjs'

// Only the WorkBuddy component shipped with the desktop app may satisfy this check.
// Retain the result and version locally, never the service reply or sign-in material.
export class DesktopConnection{
 constructor(queue,detect=desktopBuddy){
  this.queue=queue
  this.detect=detect
  this.active=null
  const receipt=queue.store.pref('workbuddy-receipt',null)
  const target=detect()
  this.available=!!target
  const verified=desktopMember(target,receipt)
  if(verified)queue.all.workbuddy=verified
  const proof=modelCheck(target)
  this.last=target&&target.fingerprint===receipt?.fingerprint?receipt:null
  if(!proof?.ok&&proof?.ended&&(!this.last||this.last.ended<proof.ended))this.last=proof
 }
 state(p){
  return {available:this.available&&!this.queue.all.workbuddy,busy:!!this.active,
   own:!!this.active&&this.active.p===p,message:this.last?.result||'',at:this.last?.ended||''}
 }
 start(p,confirmed){
  check(confirmed===true,'请先核对这次连接测试')
  const queue=this.queue
  check(!this.active&&!queue.jobs.size&&!queue.wait.length&&!queue.stopping,'请先等当前任务结束')
  check(!queue.all.workbuddy,'WorkBuddy 已经接入')
  check(!p.pause,'请先恢复派工')
  const usage=p.usage.filter(x=>x.day===today())
  check(usage.length<p.dailyCap,'已到项目今日调用上限，未发送')
  const target=this.detect()
  check(target?.key==='workbuddy'&&target.method==='buddy-desktop','未发现 WorkBuddy 桌面组件')
  const ctrl=new AbortController()
  const call={day:today(),who:'workbuddy',id:id(),kind:'probe',time:Date.now(),method:target.method}
  const job={p,ctrl,target,call}
  this.active=job
  p.usage.push(call)
  note(p,'开始验证 WorkBuddy 桌面通道')
  queue.store.save(p)
  job.promise=this.run(job)
 }
 async run({p,ctrl,target,call}){
  const q=this.queue
  const receipt={channel:'workbuddy',method:target.method,started:cnTime(Date.now()),version:target.version,
   fingerprint:target.fingerprint,ok:false,result:''}
  try{
   const result=await q.worker(q.store.dir,target,'请只回复这一行，不添加任何其他内容：TG_WORKBUDDY_OK',{timeout:110000,signal:ctrl.signal,onModel:m=>{call.model=m.selected||'';call.actual=m.reported||'';if(Number.isSafeInteger(m.tokens))call.tokens=m.tokens}})
   check(!ctrl.signal.aborted,'本次测试已停止')
   check(result.trim()==='TG_WORKBUDDY_OK','没有收到预期的确认文字')
   receipt.ended=cnTime(Date.now());receipt.result='TG_WORKBUDDY_OK';receipt.ok=true
   const verified=desktopMember(this.detect(),receipt)
   check(verified,'组件已变化，请重新核对')
   q.all.workbuddy=verified
  }catch(e){
   receipt.ended=cnTime(Date.now());receipt.ok=false
   receipt.result=ctrl.signal.aborted?'本次测试已停止':safeError(e)
  }finally{
   call.ms=Date.now()-call.time;call.result=receipt.ok?'已验证':ctrl.signal.aborted?'已停止':'失败'
   if(!receipt.ok)call.fault=classify(receipt.result).label
   this.active=null;this.last=receipt
   note(p,receipt.ok?'WorkBuddy 桌面通道验证通过，已加入主力':'未启用 WorkBuddy · '+receipt.result)
   q.store.set('workbuddy-receipt',receipt)
   q.store.save(p)
  }
 }
 stop(p){
  if(this.active&&(!p||this.active.p===p))this.active.ctrl.abort()
 }
}
