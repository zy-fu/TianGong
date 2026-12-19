import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {randomBytes} from 'node:crypto'
import {root,mkdir,check,safeError,InputError,exists,writeAtomic} from './lib/core.mjs'
import {Store} from './lib/store.mjs'
import {extensions} from './lib/extensions.mjs'
import {discover} from './lib/providers.mjs'
import {Queue} from './lib/tasks.mjs'
import {DesktopConnection} from './lib/connection.mjs'
import {actions} from './lib/actions.mjs'

const mime={'.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.png':'image/png'}
function files(){
 const map=new Map()
 for(const sub of ['','icons/']){
  const folder=path.join(root,'public',sub)
  if(sub&&!exists(folder))continue
  for(const entry of fs.readdirSync(folder,{withFileTypes:true})){
   if(!entry.isFile())continue
   const file=entry.name
   if(!mime[path.extname(file)]||sub&&!/^[a-z0-9_-]+\.png$/.test(file))continue
   map.set('/'+sub+file,path.join(root,'public',sub,file))
  }
 }
 map.set('/',path.join(root,'public/index.html'))
 return map
}
export async function start({dir=path.join(root,'data'),initial,team,worker,port=0,writeSession=false}={}){
 const host='127.0.0.1',key=randomBytes(32).toString('hex')
 const assets=files()
 let origin,store,ops,queue,closed=false
 const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
  try{
   if(!ops||closed||req.headers.host!==origin.slice(7)){res.writeHead(403).end();return}
   if(req.method==='GET'&&assets.has(req.url)){
    const file=assets.get(req.url)
    if(!exists(file)){res.writeHead(404).end();return}
    res.setHeader('Content-Type',mime[path.extname(file)])
    return res.end(fs.readFileSync(file))
   }
   res.setHeader('Content-Type','application/json; charset=utf-8')
   if(req.method!=='POST'||!['/api','/local-pdf'].includes(req.url)||req.headers.origin!==origin||req.headers['x-tiangong']!==key){
     res.writeHead(403).end(JSON.stringify('请从天工桌面程序重新打开'));return
   }
   if(req.url==='/local-pdf'){
    const size=Number(req.headers['content-length'])
    check(req.headers['content-type']==='application/pdf'&&size>0&&size<=24*1024*1024,'PDF 文件须在 24 MB 以内')
    let n=0;const parts=[]
    for await(const chunk of req){n+=chunk.length;check(n<=size,'文件长度错误');parts.push(chunk)}
    const result=await ops.action({a:'localPdf',p:req.headers['x-project'],bytes:Buffer.concat(parts),page:Number(req.headers['x-page'])})
    res.end(JSON.stringify(result));return
   }
   let raw='';req.setEncoding('utf8')
   for await(const chunk of req){raw+=chunk;check(raw.length<=1000000,'输入过长')}
   let b
   try{b=JSON.parse(raw)}catch{check(false,'无法识别请求')}
   const result=await ops.action(b)
   res.end(JSON.stringify(result))
  }catch(e){
   if(!(e instanceof InputError))console.error(new Date().toISOString(),e.code||e.name,e.stack?.split('\n').find(line=>line.includes('file:'))?.split('file:').pop()?.split('/').pop()||'')
   res.statusCode=400;res.end(JSON.stringify(safeError(e)))
  }
 })
 server.requestTimeout=30000
 await new Promise((r,j)=>{server.once('error',j);server.listen(port,host,r)})
 origin='http://'+host+':'+server.address().port
 const session=path.join(dir,'session.local.json')
 try{
  mkdir(dir)
  if(writeSession&&exists(session)){
   let old
   try{old=JSON.parse(fs.readFileSync(session,'utf8'))}catch{}
   if(old?.pid&&old.pid!==process.pid){
    let alive=true
    try{process.kill(old.pid,0)}catch(e){if(e.code==='ESRCH')alive=false}
    check(!alive,'天工已经在运行，请回到原窗口。')
   }
  }
  const demoOnly=process.env.TIANGONG_DEMO_ONLY==='1'
  const custom=team||demoOnly?{all:{},issues:[]}:extensions(dir)
  const all=team||{...discover(),...custom.all}
  store=new Store(dir,initial)
  queue=new Queue(store,all,worker)
  queue.extensions=custom.issues
  if(!team&&!demoOnly)queue.connection=new DesktopConnection(queue)
  queue.startResumeClock()
  ops=actions(store,all,queue)
  if(writeSession)writeAtomic(session,JSON.stringify({pid:process.pid,origin,key}))
 }catch(e){server.close();store?.close();throw e}
 const closeStatus=()=>ops.busy()||(store.projects.some(p=>!p.hidden&&!p.pause&&p.tasks.some(t=>t.status==='等待额度'&&t.resumeAt))?'scheduled':0)
 const close=async()=>{
  if(closed)return
  closed=true
  server.close();queue.shutdown()
  while(ops.busy())await new Promise(r=>setTimeout(r,40))
  store.close()
  if(writeSession&&exists(session))fs.unlinkSync(session)
 }
 return {origin,key,store,queue,close,closeStatus,busy:ops.busy,action:ops.action}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const trial=process.argv.includes('--test-mode')
 const options={dir:path.join(root,trial?'trial/desktop':'data'),writeSession:true}
 if(trial){const {newProject}=await import('./lib/store.mjs');options.initial=[newProject('界面验收',root)]}
 try{
  const svc=await start(options)
  process.stdout.write(svc.origin+'/#'+svc.key+'\n')
  let exiting=false
  const stop=async()=>{if(exiting)return;exiting=true;await svc.close();process.exit(0)}
  process.on('SIGINT',stop);process.on('SIGTERM',stop)
  if(process.argv.includes('--desktop')){
   process.stdin.on('end',stop)
   process.stdin.on('data',chunk=>{
     if(String(chunk).includes('quit'))stop()
     else if(String(chunk).includes('status'))process.stdout.write(String(svc.closeStatus())+'\n')
   })
  }
 }catch(e){console.error(safeError(e));process.exitCode=1}
}
