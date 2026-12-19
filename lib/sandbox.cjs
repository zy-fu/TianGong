'use strict'
// Only this worker receives the draft. Never load it as a Node module.
const {newQuickJSWASMModuleFromVariant,shouldInterruptAfterDeadline}=require('./vendor/quickjs/core.cjs')
const variant=require('./vendor/quickjs/variant.cjs').default
let input=''
process.stdin.setEncoding('utf8')
process.stdin.on('data',s=>{input+=s;if(input.length>160000)process.exit(2)})
process.stdin.on('end',async()=>{
 const {source,fn,cases}=JSON.parse(input)
 if(!/^[a-zA-Z_$][\w$]{0,79}$/.test(fn))process.exit(2)
 const body=source.replace(/^\uFEFF/,'').replace(/(^|[\n;])(\s*)export\s+(?:default\s+)?(?=(?:function|class|const|let|var)\s)/g,'$1$2')
 const engine=await newQuickJSWASMModuleFromVariant(variant)
 const items=[]
 for(const sample of cases){
  const script='"use strict";\n'+body+'\n;((v)=>{if(typeof v==="number"&&!Number.isFinite(v)||v&&typeof v.then==="function")throw Error("需要有限、同步的结果");return JSON.stringify({value:v})})('+fn+'(...'+JSON.stringify(sample.args)+'))'
  try{
   const out=engine.evalCode(script,{memoryLimitBytes:12*1024*1024,maxStackSizeBytes:256*1024,shouldInterrupt:shouldInterruptAfterDeadline(Date.now()+220)})
   if(typeof out!=='string'||out.length>4800)throw new Error('输出非普通数据或过长')
   const obj=JSON.parse(out)
   if(!Object.hasOwn(obj,'value'))throw new Error('函数没有返回可比对的数据')
   items.push({value:obj.value})
  }catch(e){items.push({error:String(e?.message||'无法运行这个函数').slice(0,180)})}
 }
 process.stdout.write(JSON.stringify(items))
})
