import {$,$$,btn,link,show,api,localPdf,toast,esc,fmt,empty,state as s} from './base.js'
import {icon} from './icons.js'
let views=[],list=[],side=0,busy=false,project=''
export function previewCard(){
 return `<div class="panel between wrap previewBanner"><div class="grow"><h2>图片和 PDF 预览</h2><p>直接翻页，或把两版成果并排核对。也可以选择本机文件。</p></div>${btn('media','打开预览','picture','primary')}</div>`
}
function selector(){
 const items=list.items.map((x,i)=>`<button class="item" data-act="chooseMedia" data-id="${i}">${icon(x.pdf?'file':'picture',22)}<div class="grow"><b>${esc(x.name)}</b><p>${fmt(x.time,true)}　${(x.size/1024).toFixed(0)} KB</p></div>${icon('next')}</button>`).join('')
 show(side?'选择另一份成果':'预览成果',`<label class="pickMedia">${icon('folder',22)}<span>选择本机图片或 PDF</span><input type="file" name="localPreview" accept="image/png,image/jpeg,image/webp,application/pdf"></label>
  <small>图片支持 PNG、JPEG 和 WebP。单个文件最大 24 MB，仅在本机预览，不会随任务发送。</small>
  <div class="between"><h3>项目内的成果</h3><small>${list.items.length} 份</small></div><div class="list">${items||'<p>当前项目还没有可预览的文件，可以从本机选择。</p>'}</div>
  ${list.partial?'<small>仅展示最近一部分文件，其他文件请从本机选择。</small>':''}`,
  (views.length?btn('viewer','返回预览'):btn('close','取消')),true)
}
function localImage(file){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader()
  reader.onerror=()=>reject(Error('无法读取本机图片'))
  reader.onload=()=>resolve({src:reader.result,pages:1,page:1})
  reader.readAsDataURL(file)
 })
}
async function load(entry,page){
 if(busy)return
 busy=true;const opened=$('.modalBody')
 try{
  if(entry.file&&entry.file.size>24*1024*1024)throw Error('请选择 24 MB 以内的文件')
  const file=entry.file
  if(file&&!['image/png','image/jpeg','image/webp','application/pdf'].includes(file.type))throw Error('仅支持图片或 PDF')
  const result=file?(file.type==='application/pdf'?await localPdf(file,page):await localImage(file)):await api('preview',{file:entry.name,page})
  if(!opened?.isConnected||s.p.id!==project)return
  views[side]={...entry,...result}
  viewer()
 }finally{busy=false}
}
function viewer(){
 if(!views.length||s.p.id!==project)return
 const rows=views.map((v,i)=>`<section class="imagePanel"><div class="between wrap"><b class="clamp" title="${esc(v.name)}">${esc(v.name)}</b>
  <div class="row">${v.pages>1?btn('previousPage','','back','small',i,'aria-label="上一页" '+(v.page<=1?'disabled':''))+`<small>${v.page} / ${v.pages}</small>`+btn('nextPage','','next','small',i,'aria-label="下一页" '+(v.page>=v.pages?'disabled':'')):''}</div></div>
  <div class="figure"><img src="${esc(v.src)}" alt="${esc(v.name)}" class="viewImage" tabindex="0" title="点击切换实际大小"></div>
 </section>`).join('')
 show(views.length>1?'并排对比':'成果预览','<div class="viewPair">'+rows+'</div><small>点图片可放大查看。预览不改动原文件，不调用 AI。</small>',
 btn('media','重新选择','folder')+(views.length>1?btn('singleView','只看左侧'):btn('compare','添加对照','picture'))+btn('close','关闭','','primary'),true)
 $('#modal').classList.add('viewer')
}
export async function viewerAction(a,k){
 switch(a){
  case 'media':project=s.p.id;side=0;views=[];list=await api('media');selector();break
  case 'chooseMedia':await load({name:list.items[Number(k)].name},1);break
  case 'compare':side=1;selector();break
  case 'viewer':viewer();break
  case 'singleView':side=0;views=views.slice(0,1);viewer();break
  case 'previousPage':case 'nextPage':{
   side=Number(k);const entry=views[side];await load(entry,entry.page+(a==='previousPage'?-1:1));break
  }
  default:return false
 }
 return true
}
document.addEventListener('change',async e=>{
 if(e.target.name!=='localPreview'||!e.target.files?.length)return
 const file=e.target.files[0]
 try{await load({name:file.name,file},1)}catch(err){toast(err.message,true)}
})
document.addEventListener('click',e=>{if(e.target.matches('.viewImage'))e.target.classList.toggle('zoom')})
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('.viewImage'))e.target.classList.toggle('zoom')})
$('#modal').addEventListener('close',()=>{views=[];list=[];project=''})
