import {createRequire} from 'node:module'
import fs from 'node:fs'
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright')
const mark=fs.readFileSync('public/mark.svg','utf8')
const executablePath=[process.env.TIANGONG_BROWSER,'C:/Program Files/Microsoft/Edge/Application/msedge.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Google/Chrome/Application/chrome.exe'].find(x=>x&&fs.existsSync(x))
const browser=await chromium.launch({headless:true,executablePath,args:['--disable-background-networking']})
try{
 const frames=[]
 for(const size of [16,24,32,48,64,128,256]){
   const page=await browser.newPage({viewport:{width:size,height:size}})
   await page.setContent('<body style="margin:0">'+mark+'</body>')
   frames.push({size,png:await page.screenshot({omitBackground:true})})
   await page.close()
 }
 const header=Buffer.alloc(6+16*frames.length)
 header.writeUInt16LE(1,2);header.writeUInt16LE(frames.length,4)
 let offset=header.length
 for(const [i,{size,png}] of frames.entries()){
   const at=6+i*16
   header[at]=header[at+1]=size%256
   header.writeUInt16LE(1,at+4);header.writeUInt16LE(32,at+6)
   header.writeUInt32LE(png.length,at+8);header.writeUInt32LE(offset,at+12)
   offset+=png.length
 }
 fs.writeFileSync('天工.ico',Buffer.concat([header,...frames.map(f=>f.png)]))
}finally{await browser.close()}
