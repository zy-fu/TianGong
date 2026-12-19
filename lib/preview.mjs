import {permitted as inScope} from './policy.mjs'
import fs from 'node:fs'
import path from 'node:path'
import {check,exec,exists,inside,mkdir,verifyDir,samePath,root,InputError} from './core.mjs'
let poppler=''
const media=/\.(?:png|jpe?g|webp|pdf)$/i
const permitted=n=>!/^\.|[<>:"|?*\u0000-\u001f\\]|[ .]$|^(node_modules|private|credentials|secrets?|__pycache__|vendor|backup|runtime)$/i.test(n)&&!!n
function allowed(p,name){
 return typeof name==='string'&&name.length<=240&&inScope(p,name)&&media.test(name)&&name.split('/').every(permitted)&&
   !(samePath(p.folder,root)&&/^(?:data|trial|artifacts|public\/icons)(\/|$)/i.test(name))
}
export function gallery(p){
 verifyDir(p.folder)
 const rows=[]
 let count=0
 function scan(dir,rel,depth){
  if(depth>8||count>=5000)return
  let entries
  try{entries=fs.readdirSync(dir,{withFileTypes:true})}catch{return}
  for(const item of entries){
   if(++count>5000)return
   if(!permitted(item.name)||item.isSymbolicLink())continue
   const name=rel+item.name
   if(samePath(p.folder,root)&&/^(data|trial|artifacts|public\/icons)(\/|$)/i.test(name))continue
   const f=path.join(dir,item.name)
   if(item.isDirectory()){scan(f,name+'/',depth+1);continue}
   if(!item.isFile()||!allowed(p,name))continue
   try{
    const st=fs.lstatSync(f)
    if(st.nlink===1)rows.push({name,size:st.size,time:st.mtimeMs,pdf:/\.pdf$/i.test(name)})
   }catch{}
  }
 }
 scan(p.folder,'',0)
 return {items:rows.sort((a,b)=>b.time-a.time).slice(0,300),partial:rows.length>300||count>5000}
}
async function engine(){
 if(poppler&&exists(path.join(poppler,'pdftoppm.exe')))return poppler
 const found=process.env.TIANGONG_POPPLER||''
 check(/^[a-z]:[\\/]/i.test(found)&&exists(path.join(found,'pdftoppm.exe'))&&exists(path.join(found,'pdfinfo.exe')),'未配置 PDF 预览。请将 TIANGONG_POPPLER 指向可信的 Poppler 可执行程序目录，重启后再试。')
 poppler=found
 return found
}
export async function renderPdf(dir,bytes,page=1){
 check(Buffer.isBuffer(bytes)&&bytes.length<=24*1024*1024&&bytes.subarray(0,5).toString()==='%PDF-','需要 24 MB 以内的有效 PDF')
 check(Number.isInteger(page)&&page>=1&&page<=5000,'页码无效')
 const bin=await engine()
 const cwd=fs.mkdtempSync(path.join(mkdir(path.join(dir,'previews')),'page-'))
 const file=path.join(cwd,'document.pdf')
 const env={SystemRoot:process.env.SystemRoot,WINDIR:process.env.WINDIR,TEMP:cwd,TMP:cwd,LANG:'C',PATH:bin}
 const options={cwd,timeout:18000,windowsHide:true,maxBuffer:12*1024*1024,env}
 try{
  fs.writeFileSync(file,bytes,{flag:'wx'})
  const info=await exec(path.join(bin,'pdfinfo.exe'),['document.pdf'],options)
  const pages=Number(info.stdout.match(/^Pages:\s+(\d+)/m)?.[1])
  check(pages&&page<=pages,'页码超出范围')
  const arg=['-png','-scale-to','1550','-singlefile','-f',String(page),'-l',String(page),'document.pdf']
  const output=(await exec(path.join(bin,'pdftoppm.exe'),arg,{...options,encoding:'buffer'})).stdout
  check(output.subarray(1,4).toString()==='PNG','无法显示本页')
  return {src:'data:image/png;base64,'+output.toString('base64'),page,pages}
 }catch(e){
  if(e instanceof InputError)throw e
  throw new InputError('无法预览，请检查 PDF 是否加密、损坏或过大')
 }finally{
  if(exists(file))fs.unlinkSync(file)
  try{fs.rmdirSync(cwd)}catch{}
 }
}
export async function preview(dir,p,name,page=1){
 verifyDir(p.folder)
 check(allowed(p,name),'请从当前项目选择可预览的图片或 PDF')
 const f=path.resolve(p.folder,name)
 check(inside(p.folder,f),'文件不在项目内')
 const st=fs.lstatSync(f)
 check(st.isFile()&&st.nlink===1&&!st.isSymbolicLink()&&samePath(f,fs.realpathSync.native(f)),'不预览链接或特殊文件')
 check(st.size<=24*1024*1024,'预览文件上限为 24 MB')
 const bytes=fs.readFileSync(f)
 if(/\.pdf$/i.test(name))return renderPdf(dir,bytes,page)
 const mime=bytes[0]===0xff&&bytes[1]===0xd8?'jpeg':bytes.subarray(1,4).toString()==='PNG'?'png':bytes.subarray(8,12).toString()==='WEBP'?'webp':''
 check(mime,'图片格式与文件内容不匹配')
 return {src:'data:image/'+mime+';base64,'+bytes.toString('base64'),page:1,pages:1}
}
