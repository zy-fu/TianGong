import {check,sha} from './core.mjs'

// 两条协作路径共用审查标准。静态结论和需要人确认的验收项分开记录。
export function reviewPrompt(field){
 return [
  '独立静态审查。只依据已确认的要求、交付内容和已有检查，一次列齐问题，不执行命令或工具。',
  '只返回 JSON {"'+field+'":true,"summary":"结论和依据","issues":[],"pending":[]}。两份列表各最多 8 项。',
  '发现功能错误、数据损坏、安全或回归风险等具体缺陷，'+field+' 为 false，issues 每项写 {"file":"改动文件原名","trigger":"位置和触发条件","impact":"实际后果或违反的要求"}。材料不足以判断代码时也返回 false 并在摘要说明，勿编造缺陷。',
  '静态核对无缺陷时 '+field+' 为 true，issues 为空。明确要求在验收前完成但尚无充分证据的实测，逐项写入 pending 字符串数组，交给人核实。未验不能声称通过，已知失败不能按待验证处理。',
  '主项目尚未写入、你未亲自跑测试、未要求的环境或日志细节均不能单独判错。建议、风格偏好和仅合并后可做的检查写入摘要，勿增设验收门槛。'
 ].join('\n')
}

const text=x=>typeof x==='string'&&!!x.trim()&&!x.includes('\0')
const unique=items=>[...new Set(items)]
export function readReview(reply,field,files){
 let obj
 try{obj=JSON.parse(reply.trim().replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\s*\x60{3}$/,''))}catch{}
 check(typeof obj?.[field]==='boolean'&&text(obj.summary),'审查答复格式无法核实，未判定通过')
 const pass=obj[field],other=field==='ok'?'pass':'ok'
 const issues=field==='ok'&&obj.issues===undefined?[]:obj.issues
 const pending=obj.pending===undefined?[]:obj.pending
 check(Array.isArray(issues)&&issues.length<=8&&Array.isArray(pending)&&pending.length<=8&&pending.every(x=>text(x)&&x.length<=800),'审查清单格式无法核实，未判定通过')
 check((!(other in obj)||obj[other]===pass)&&(!pass||issues.length===0),'审查结论和问题列表不一致，已停止')
 // 旧版字符串意见仍可查阅，但不能凭一句模糊意见自动扣费返工。
 const actionable=issues.length>0&&issues.every(x=>files.some(f=>f.name===x?.file)&&text(x.trigger)&&text(x.impact)&&x.trigger.length+x.impact.length<=800)
 const problems=actionable?unique(issues.map(x=>x.file+' · '+x.trigger.trim()+' → '+x.impact.trim())):[]
 return {[field]:pass,summary:obj.summary.trim().slice(0,field==='ok'?2400:1300),issues:problems,
  pending:unique(pending.map(x=>x.trim())),kind:pass?'clear':actionable?'defect':'unresolved'}
}

export function candidateKey(files){
 return sha(JSON.stringify(files.map(x=>[x.name,x.hash]).sort(([a],[b])=>a<b?-1:a>b?1:0)))
}
