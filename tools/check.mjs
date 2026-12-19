import {execFileSync} from 'node:child_process'
import {readdirSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {root} from '../lib/core.mjs'
import {auditSource} from './audit.mjs'
import assert from 'node:assert/strict'
const scripts=['server.mjs']
for(const dir of ['lib','public','tests','tools','example']){
 for(const file of readdirSync(join(root,dir))){
  if(/\.[cm]?js$/.test(file))scripts.push(join(dir,file))
 }
}
for(const file of scripts)execFileSync(process.execPath,['--check',join(root,file)],{windowsHide:true,stdio:'inherit'})
console.log('Syntax OK:',scripts.length)
auditSource()
if(!process.argv.includes('--source')){
 for(const f of ['天工.exe','天工.ico','WebView2Loader.dll','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll']){
  assert.ok(existsSync(join(root,f)),f)
 }
 console.log('Desktop files found')
}
