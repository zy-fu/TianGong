// Generate documentation from the actual UI. Only synthetic projects and in-process replies.
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'
import {root,mkdir,exists} from '../lib/core.mjs'
import {start} from '../server.mjs'
import {git} from '../lib/git.mjs'
import {newProject} from '../lib/store.mjs'
import {readingStats} from '../example/reading.mjs'
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright')
const executablePath=[process.env.TIANGONG_BROWSER,'C:/Program Files/Microsoft/Edge/Application/msedge.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Google/Chrome/Application/chrome.exe'].find(x=>x&&exists(x))
const base=fs.mkdtempSync(path.join(mkdir(path.join(root,'trial')),'showcase-'))
const gallery=mkdir(path.join(root,'artifacts','gallery'))
process.env.TIANGONG_DEMO_ONLY='1'
const browser=await chromium.launch({headless:true,executablePath,args:['--disable-background-networking','--no-first-run']})
const viewport={width:1440,height:940}
async function session(options,visit){
 const app=await start(options)
 const page=await browser.newPage({viewport,locale:'zh-CN',timezoneId:'Asia/Shanghai'})
 const errors=[],blocked=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+new URL(r.url()).pathname)})
 await page.route('**/*',r=>{
  if(r.request().url().startsWith(app.origin+'/'))return r.continue()
  blocked.push('external');return r.abort()
 })
 const click=async(a,k='')=>{
  await page.locator('button[data-act="'+a+'"]'+(k?'[data-id="'+k+'"]':'')).first().click()
  await page.waitForSelector('body:not([aria-busy])')
 }
 const layout=async width=>{
  await page.setViewportSize({...viewport,width})
  await page.waitForTimeout(130)
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow at '+width)
 }
 const shot=async name=>{
  for(const w of [390,680,930,1120,1440])await layout(w)
  await page.evaluate(()=>document.fonts.ready)
  await page.setViewportSize({...viewport,height:await page.evaluate(()=>Math.max(900,document.documentElement.scrollHeight))})
  await page.waitForTimeout(180)
  assert.doesNotMatch(await page.locator('body').innerText(),/(?:[a-z]:[\\/]|@|https?:\/\/|无法连接本地工作台)/i)
  await page.screenshot({path:path.join(gallery,name+'.png'),animations:'disabled',fullPage:true})
 }
 try{
  await page.goto(app.origin+'/#'+app.key,{waitUntil:'networkidle'})
  await page.waitForSelector('.hero',{timeout:10000})
  await visit({page,click,shot,app})
  assert.deepEqual(errors,[]);assert.deepEqual(blocked,[])
 }finally{await page.close();await app.close()}
}
try{
 await session({dir:path.join(base,'offline'),worker:async()=>{throw Error('unexpected dispatch')}},async({page,click,shot,app})=>{
  await shot('welcome')
  await click('tourRole','1')
  await click('tourStep','1')
  await shot('reading')
  for(let i=0;i<8;i++){
   const mask=i^(i>>1)
   for(let j=0;j<3;j++){
    const row=page.locator('[data-act=tourBook]').nth(j)
    if((await row.getAttribute('aria-pressed')==='true')!==!!(mask&(1<<j)))await row.click()
   }
   const books=[20,35,15].map((minutes,j)=>({title:String(j),minutes,done:!!(mask&(1<<j))}))
   assert.equal(await page.locator('.tourStats b').innerText(),String(readingStats(books).minutes))
  }
  await click('tourStep','2');await click('tourFinish')
  assert.match(await page.locator('#page').innerText(),/模拟验收完成/)
  await click('tourReset');await click('tourHide');await click('tourOpen')
  await click('nav','members')
  assert.match(await page.locator('#page').innerText(),/手动交接/)
  await click('nav','home')
  await click('add');await page.waitForSelector('dialog[open]');await click('close')
  const p=app.store.projects[0]
  assert.equal(p.tasks.length+p.usage.length+p.reports.length,0)
  console.log('Offline walkthrough OK. Eight combinations. No external requests, tasks or calls.')
 })
 const folder=mkdir(path.join(base,'paper'))
 fs.writeFileSync(path.join(folder,'README.md'),'# 纸舟阅读清单\n')
 await git(folder,['init','-b','main'])
 await git(folder,['add','README.md'])
 await git(folder,['-c','user.name=Demo','-c','user.email=demo@example.invalid','-c','commit.gpgsign=false','commit','-m','建立示例项目'])
 const first=newProject('纸舟阅读清单 · 模拟协作',folder)
 const team=Object.fromEntries([['qoder','Qoder','功能开发','qoder-cli'],['codebuddy','WorkBuddy Code','测试设计','buddy-code'],['copilot','GitHub Copilot','独立审查','copilot']].map(([key,name,role,method])=>[key,{key,name,role,method,primary:true}]))
 const worker=async(_,m)=>{
  if(m.key==='copilot')return JSON.stringify({ok:true,summary:'已核对统计规则和边界用例，等待人工验收。',issues:[],pending:[]})
  const name=m.key==='qoder'?'reading.mjs':'reading.test.mjs'
  return JSON.stringify({summary:'提交模拟示例',files:[{name,text:fs.readFileSync(path.join(root,'example',name),'utf8')}]})
 }
 await session({dir:path.join(base,'mock'),initial:[first],team,worker},async({page,app,click,shot})=>{
  const api=(a,b={})=>app.action({a,p:first.id,...b})
  const flow=await api('flowPlan',{title:'统计清单的剩余阅读时间',nodes:[
   {kind:'code',title:'实现阅读统计',goal:'统计有效条目和未读分钟数',who:'qoder',files:['reading.mjs'],important:true,needs:[]},
   {kind:'code',title:'覆盖七组边界用例',goal:'覆盖空值、重复条目和无效时长',who:'codebuddy',files:['reading.test.mjs'],needs:[]},
   {kind:'review',title:'复核统计与测试',goal:'检查边界处理和输入保护',who:'copilot',files:[],needs:['N1','N2']}
  ]})
  await api('flowStart',{id:flow.id,confirmed:true,stamp:flow.stamp})
  const until=Date.now()+40000
  while(app.busy()&&Date.now()<until)await wait(100)
  const current=(await api('state')).p.flows[0]
  assert.equal(current.progress.percent,100,current.issue)
  await page.reload({waitUntil:'networkidle'})
  await shot('workbench')
  await click('nav','monitor')
  await page.waitForSelector('[data-act=mergePreview]')
  await shot('hall')
  assert.equal(fs.existsSync(path.join(folder,'reading.mjs')),false)
  console.log('Simulated review OK. Three receipts, project unchanged, no external requests.')
 })
}finally{await browser.close()}
