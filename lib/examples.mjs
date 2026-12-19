import {spawn} from 'node:child_process'
import {isDeepStrictEqual} from 'node:util'
import path from 'node:path'
import {check,root,InputError,clean} from './core.mjs'

export function examples(items){
 check(Array.isArray(items)&&items.length>=1&&items.length<=20,'请提供 1 至 20 组样例')
 const normalized=items.map((x,i)=>{
  check(x&&Array.isArray(x.args)&&x.args.length<=12&&Object.hasOwn(x,'expect')&&x.expect!==undefined,'每组样例需要 args 数组和 expect 预期值')
  const name=typeof x.name==='string'&&x.name.trim()?x.name.trim().slice(0,55):'样例 '+(i+1)
  return {name,args:x.args,expect:x.expect}
 })
 check(JSON.stringify(normalized,(_,v)=>{
  check(typeof v!=='number'||Number.isFinite(v),'样例只能包含有限数字')
  return v
 }).length<=9000,'样例过长，请控制在 9000 字以内')
 return normalized
}
export function specFor(b,files){
 if(!b?.fn)return null
 const fn=clean(b.fn,80,'函数名')
 check(/^[a-zA-Z_$][\w$]*$/.test(fn),'请使用普通 JavaScript 函数名')
 const name=b.name||files.find(f=>/\.[cm]?js$/i.test(f.name))?.name
 check(files.some(f=>f.name===name)&&/\.[cm]?js$/i.test(name),'测试函数需要来自选中的一个 JavaScript 文件')
 const cases=b.cases?.length?examples(b.cases):[]
 return {fn,name,cases}
}
export function runExamples(text,spec,{signal}={}){
 const cases=examples(spec.cases)
 check(/^[a-zA-Z_$][\w$]{0,79}$/.test(spec.fn)&&typeof text==='string'&&text.length<=100000,'函数或文件无效')
 return new Promise((resolve,reject)=>{
  const worker=path.join(root,'lib/sandbox.cjs')
  const allow=path.join(root,'lib/vendor/quickjs')
  const args=['--permission','--allow-fs-read='+worker,'--allow-fs-read='+allow,'--no-addons','--no-warnings',worker]
  const child=spawn(process.execPath,args,{cwd:allow,windowsHide:true,env:{SystemRoot:process.env.SystemRoot||'C:\\Windows'},stdio:['pipe','pipe','ignore'],signal})
  let out='',failed=false
  const timer=setTimeout(()=>{failed=true;child.kill()},7500)
  child.stdin.on('error',()=>{})
  child.stdout.setEncoding('utf8')
  child.stdout.on('data',s=>{out+=s;if(out.length>110000){failed=true;child.kill()}})
  child.on('error',()=>{failed=true})
  child.on('close',code=>{
   clearTimeout(timer)
   try{
    if(failed||code!==0)throw Error()
    const result=JSON.parse(out)
    if(result.length!==cases.length)throw Error()
    resolve(cases.map((sample,i)=>{
     const r=result[i]
     const ok=!r.error&&Object.hasOwn(r,'value')&&isDeepStrictEqual(r.value,sample.expect)
     const info='输入 '+JSON.stringify(sample.args)+'，预期 '+JSON.stringify(sample.expect)+(r.error?'，运行失败 '+r.error:'，实际 '+JSON.stringify(r.value))
     return {ok,info,name:sample.name,example:true}
    }))
   }catch{reject(new InputError(signal?.aborted?'本次测试已停止':'函数测试超时或运行环境不可用，未判定通过'))}
  })
  child.stdin.end(JSON.stringify({source:text,fn:spec.fn,cases:cases.map(c=>({args:c.args}))}))
 })
}
