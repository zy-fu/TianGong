import {icon} from './icons.js'
export const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s))
export const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
export const fmt=(s,full=false)=>s?new Date(s).toLocaleString('sv-SE',{timeZone:'Asia/Shanghai'}).slice(full?0:5,16):''
export const shortTime=s=>fmt(s).slice(-5)
export const duration=ms=>{if(ms>0&&ms<1000)return '不到 1 秒';const s=Math.max(0,Math.floor(ms/1000));return (s>=60?Math.floor(s/60)+' 分 ':'')+(s%60)+' 秒'}
export const elapsed=t=>t.started?duration((t.ended||Date.now())-t.started):''
export const btn=(a,text,ic='',cls='',key='',attrs='')=>`<button type="button" class="${cls}" data-act="${a}" data-id="${esc(key)}" ${attrs}>${ic?icon(ic):''}${esc(text)}</button>`
export const link=(a,text,key='')=>btn(a,text,'','link',key)
export const field=(label,inner)=>`<label class="field">${esc(label)}${inner}</label>`
export const area=(name,value='',rows=4,placeholder='',max=80000)=>`<textarea name="${name}" rows="${rows}" maxlength="${max}" placeholder="${esc(placeholder)}">${esc(value)}</textarea>`
export const input=(name,value='',placeholder='',max=90)=>`<input name="${name}" value="${esc(value)}" maxlength="${max}" placeholder="${esc(placeholder)}" autocomplete="off">`
export const check=(name,label,checked=false,extra='')=>`<label class="checkbox"><input type="checkbox" name="${name}" ${checked?'checked':''} ${extra}>${esc(label)}</label>`
export const opts=(arr,selected)=>Object.entries(arr).map(([key,text])=>`<option value="${esc(key)}" ${key===selected?'selected':''}>${esc(text)}</option>`).join('')
export const val=name=>$('[name="'+name+'"]')?.value?.trim()||''
export const checked=name=>!!$('[name="'+name+'"]')?.checked
export const picked=name=>$$('[name="'+name+'"]:checked').map(el=>el.value)
export const busy=t=>t&&['执行中','排队中','检查中'].includes(t.status)
export const canSend=t=>['待派发','失败','已停止','已中断','待返工'].includes(t.status)
export const mood=s=>['执行中','通过','已验收','已验证','已交付','已审查','已确认合并','已完成','修复','保持通过'].includes(s)?'live':['失败','已中断','待返工','协作中止','仍失败','退步','需要处理','最近异常'].includes(s)?'bad':['排队中','待验收','待派发','待核对'].includes(s)?'wait':''
export const pill=s=>`<span class="pill ${mood(s)}">${esc(s)}</span>`
export const logoFor=(m,mini=false)=>m?.icon?`<img src="/icons/${m.icon}.png" alt="" class="appIcon ${m.key} ${mini?'mini':''}">`:''
export const head=(title,description,actions='')=>`<div class="between pageHead wrap"><div><h1>${esc(title)}</h1><p>${esc(description)}</p></div><div class="actions">${actions}</div></div>`
export const empty=(title,tip,actions='')=>`<div class="empty"><h3>${esc(title)}</h3><p>${esc(tip)}</p>${actions?'<div class="actions">'+actions+'</div>':''}</div>`
export const diffHTML=text=>`<pre class="diff">${text.split(/\r?\n/).map(l=>`<span class="${l.startsWith('+')?'ins':l.startsWith('-')?'del':''}">${esc(l)||' '}</span>`).join('')}</pre>`
export const state={p:{id:''},team:{},projects:[],rev:0,version:{changes:[],history:[]},page:'home',other:false,selected:null,filter:'',search:'',sort:'all'}
const auth=location.hash.slice(1)||sessionStorage.getItem('key')
if(location.hash){
 sessionStorage.setItem('key',auth)
 history.replaceState(null,'','/')
}
export async function api(a,options={}){
 const resp=await fetch('/api',{method:'POST',headers:{'X-Tiangong':auth,'Content-Type':'application/json'},body:JSON.stringify({a,p:state.p.id,...options})})
 const r=await resp.json()
 if(!resp.ok)throw Error(r)
 return r
}
export async function localPdf(file,page){
 const resp=await fetch('/local-pdf',{method:'POST',headers:{'X-Tiangong':auth,'Content-Type':'application/pdf','X-Page':String(page),'X-Project':state.p.id},body:file})
 const data=await resp.json()
 if(!resp.ok)throw Error(data)
 return data
}
export const modal=$('#modal')
let timer
export function toast(msg,error=false){
 const el=$('#toast')
 if(modal.open)modal.append(el);else document.body.append(el)
 el.textContent=msg;el.className='visible'+(error?' error':'')
 clearTimeout(timer);timer=setTimeout(()=>el.className='',error?6500:3500)
}
export function close(){
 if($('#toast'))document.body.append($('#toast'))
 if(modal.open)modal.close()
 modal.innerHTML=''
 state.selected=null
}
export function show(title,content,actions='',large=false,selected=null){
 if($('#toast'))document.body.append($('#toast'))
 state.selected=selected
 modal.dataset.editing=''
 modal.className=large?'large':''
 modal.innerHTML=`<div class="modalTop between"><h2 id="modalTitle">${esc(title)}</h2>${btn('close','','close','icon','','aria-label="关闭"')}</div>
 <div class="modalBody stack">${content}</div>${actions?'<div class="modalActions actions">'+actions+'</div>':''}`
 if(!modal.open)modal.showModal()
 $('.modalBody').scrollTop=0
}
modal.addEventListener('cancel',e=>{e.preventDefault();close()})
modal.addEventListener('input',()=>{modal.dataset.editing='true'})
modal.addEventListener('click',e=>{if(e.target===modal&&!modal.dataset.editing){
 const r=modal.getBoundingClientRect()
 if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()
}})
export function confirmBox(title,content,label,action,key='',back='close',backKey='',large=false){
 show(title,content,btn(back,'返回','','',backKey)+btn(action,label,'','primary',key),large)
}
export async function copyText(text){
 try{await navigator.clipboard.writeText(text);toast('已复制')}
 catch{const tmp=document.createElement('textarea');tmp.value=text;(modal.open?modal:document.body).append(tmp);tmp.select();const ok=document.execCommand('copy');tmp.remove();if(ok)toast('已复制');else show('请选中后复制',area('copy',text,12))}
}
export const who=k=>k==='self'?'本人':state.team[k]?.name||k||'天工'
export function taskRow(t){
 return `<button class="item" data-act="task" data-id="${t.id}">${logoFor(state.team[t.who],true)}<div class="grow"><b>${esc(t.title)}</b><p>${esc(who(t.who))}　${fmt(t.updated)}${t.code?'　代码草稿':''}${t.applied?' · 已写入':''}${busy(t)?'　'+esc(t.progress||'等待空位'):''}</p></div>${pill(t.status)}${icon('next',16)}</button>`
}
