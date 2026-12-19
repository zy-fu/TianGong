import {check,sha,clean} from './core.mjs'
import {note} from './store.mjs'

// Paths are project-relative and name complete directory components, never globs.
function rules(values){
 check(Array.isArray(values)&&values.length<=80,'每类最多 80 个范围')
 return [...new Set(values.map(s=>{
  const name=clean(s,235,'相对路径').replaceAll('\\','/').replace(/\/$/,'')
  check(name.split('/').every(x=>x&&!/^\.\.?$|[<>:"|?*\x00-\x1f]|[ .]$/.test(x)),'请输入项目相对路径，每行一条，不含通配符')
  return name.toLowerCase()
 }))]
}
export function permissions(p){
 const a=p.access||{}
 return {read:a.read||[],write:a.write||[],deny:a.deny||[],localOnly:!!a.localOnly,blockPersonal:!!a.blockPersonal,mcp:!!a.mcp}
}
export function setAccess(p,b){
 check(b.confirmed===true,'请先核对权限')
 check(!p.tasks.some(t=>['排队中','执行中','检查中'].includes(t.status))&&!p.flows?.some(f=>f.authorized),'请先停止当前派工再修改权限')
 const a={read:rules(b.read),write:rules(b.write),deny:rules(b.deny),
  localOnly:b.localOnly===true,blockPersonal:b.blockPersonal===true,mcp:b.mcp===true}
 p.access=a
 note(p,'已更新文件范围与交接权限 · '+(a.localOnly?'本地模式':'允许经确认的派工'))
 return a
}
export function permitted(p,name,write=false){
 const a=p.access
 if(!a)return true
 const file=name.replaceAll('\\','/').toLowerCase()
 const match=base=>file===base||file.startsWith(base+'/')
 return !a.deny.some(match)&&(!a.read.length||a.read.some(match))&&(!write||!a.write.length||a.write.some(match))
}
export function requireScope(p,name,write=false){
 check(permitted(p,name,write),write?'文件不在项目可写范围内':'文件不在项目可读范围内')
}
const detectors=[
 ['密钥或令牌',true,/(?:\b(?:sk|pk)-(?:proj-)?[\w-]{16,}|\bgh[pousr]_[\w]{16,}|\bgithub_pat_[\w]{20,}|\bAKIA[A-Z0-9]{16}\b|-----BEGIN (?:\w+ )?PRIVATE KEY-----)/i],
 ['登录凭据',true,/(?:\b(?:api[-_]?key|client[-_]?secret|access[-_]?token|refresh[-_]?token|password|passwd|authorization|cookie|x-tiangong)\b|密码|口令|令牌)["']?\s*[:=：]\s*["']?(?:bearer\s+)?(?!process\.env\b|[<$*]|\.{3})[^\s"',;}{]{6,}|\bbearer\s+[a-z0-9._~+/-]{12,}/i],
 ['本机个人路径',false,/(?:[a-z]:[\\/]+(?:Users|Documents and Settings)[\\/]+[^\s\\/"]+|\/(?:Users|home)\/[^/\s]+|[a-z]:[\\/]+(?:微信下载|个人资料))/i],
 ['聊天或浏览器资料',false,/(?:xwechat_files|wxid_[a-z0-9_]+|\\User Data\\Default\\|聊天记录|私人对话|Local State|Login Data)/i],
 ['联系方式',false,/\b[\w.+-]{1,64}@[\w.-]{1,120}\.[a-z]{2,16}\b|(?:^|\D)1[3-9]\d{9}(?!\d)/i]
]
export function signals(text){
 const raw=String(text??'').replace(/\\"/g,'"')
 return detectors.filter(([, , rx])=>rx.test(raw)).map(([label,block])=>({label,block}))
}
export function materials(t){
 const files=(t.sources||[]).map(x=>({name:x.name,length:x.text.length,hash:x.hash,issues:signals(x.text)}))
 const notes=signals(t.prompt||'')
 const risks=[...new Set([...notes,...files.flatMap(f=>f.issues)].map(x=>x.label))]
 return {files,risks,notes}
}
export function checkOutbound(p,t,prompt){
 check(!p.access?.localOnly,'本地模式已禁止程序派工，请在权限与隐私中核对')
 for(const f of t.sources||[])requireScope(p,f.name,!!t.code||t.step==='lead')
 for(const f of t.forwarded||[])requireScope(p,f.name)
 const risks=signals(prompt)
 check(!risks.some(r=>r.block),'检测到可能的密钥或凭据，未发出。请去除敏感内容后重新建单')
 check(!p.access?.blockPersonal||!risks.length,'检测到个人资料，已按项目设置停下。请脱敏后重建任务')
 return risks.map(x=>x.label)
}
export function auditCall(t,prompt,member,risks){
 return {method:member.method,policy:member.modelPolicy||'',digest:sha(prompt),risks,
  proof:t.proof,files:[...(t.sources||[]).map(f=>({name:f.name,hash:f.hash,length:f.text.length})),...(t.forwarded||[])],category:t.step||t.kind}
}
