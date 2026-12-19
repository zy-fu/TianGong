import {$,esc,fmt,elapsed,btn,link,logoFor,pill,state as s,busy,who,show,api} from './base.js'

export async function roundPanel(key,keep=false){
 const selected='round:'+key
 const data=await api('round',{t:key})
 if(keep&&s.selected!==selected)return
 const offset=keep?$('.modalBody')?.scrollTop:0
 const count=new Set(data.rows.map(r=>r.who)).size
 const calls=data.rows.reduce((n,r)=>n+r.attempts,0)
 const applied=data.rows.filter(r=>r.write==='已写入').reduce((n,r)=>n+r.files.length,0)
 const items=data.rows.map(r=>{
  const result=r.excerpt?'<p class="excerpt">'+esc((r.previous?'上次答复　':'')+r.excerpt)+'</p>':''
  const check=r.check?link('report','草稿检查　'+r.check.pass+' 通过 · '+r.check.fail+' 失败 · '+r.check.pending+' 待核对',r.check.id):''
  const writing=r.files.length?'<div class="roundFiles">'+pill(r.write)+'<span>'+esc(r.files.join('、'))+'</span></div>':''
  const meta=[fmt(r.updated,true),r.channel,r.started&&elapsed(r),r.attempts?'调用 '+r.attempts+' 次':''].filter(Boolean).join('　')
  return '<article class="panel stack tight contribution"><div class="between wrap"><div class="row wrap">'+logoFor(s.team[r.who],true)+'<strong>'+esc(who(r.who))+'</strong><small>'+esc(r.role?.startsWith(who(r.who)+' / ')?r.role.slice(who(r.who).length+3):r.role)+'</small></div>'+pill(r.status)+'</div>'+
   (busy(r)?'<p>'+esc(r.progress||'正在排队')+'</p>':'')+result+writing+(r.reason?'<p>'+esc(r.status==='已验收'?'验收意见　'+r.reason:r.reason)+'</p>':'')+
   '<div class="between wrap"><small>'+esc(meta)+'</small><div class="actions">'+check+link('task','查看原文',r.id)+'</div></div></article>'
 }).join('')
 show('本轮分工 · '+data.title,'<div class="stack tight">'+(data.goal===data.title?'':'<p>'+esc(data.goal)+'</p>')+'<div class="roundStats">'+
  '<b>'+count+' 位成员</b><span>'+data.rows.length+' 项分工</span><span>'+calls+' 次程序调用</span><span>'+(applied?'已写入 '+applied+' 项文件':'当前写入 0 项')+'</span></div></div>'+
  '<div class="list">'+items+'</div><small>答复为原文摘录。写入只统计天工在本轮执行且尚未撤回的操作。文件现状可在「代码版本」查看。</small>',btn('close','关闭'),true,selected)
 if(offset)$('.modalBody').scrollTop=offset
}
