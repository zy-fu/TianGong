// Bigrams preserve short Chinese phrases. Topic/polarity warnings are suggestions only.
const normalize=s=>String(s||'').normalize('NFKC').toLowerCase().slice(0,4000)
function terms(text){
 const set=new Set()
 for(const [word] of normalize(text).matchAll(/[\u3400-\u9fff]+|[a-z0-9_]+/g)){
  if(word.length<2)continue
  if(/^[a-z0-9_]/.test(word))set.add(word)
  else for(let i=1;i<word.length;i++)set.add(word.slice(i-1,i+1))
 }
 return set
}
const negative=/禁止|严禁|取消|停用|关闭|不得|不要|不能|不可|不再|不允许|不应|无需|不使用|不启用|不支持|不可以|不采用|不上传|不保存|不导出|\b(?:avoid|never|no|not|disable)\b/i
const markers=/禁止|严禁|取消|停用|关闭|不得|不要|不能|不可|不再|不允许|不应|不|无需|必须|确保|应当|允许|可以|启用|支持|使用|采用|开启|要求|\b(?:avoid|never|no|not|disable|enable|use|must|do|allow)\b|[^\p{L}\p{N}]+/gu
export function matchMemory(entries,goal,now=Date.now()){
 const query=terms(goal),scored=[],expired=[],conflicts=[],index=new Map()
 for(const item of entries){
  if(!item||item.archived)continue
  if(item.expires>0&&item.expires<=now){expired.push(item.id);continue}
  const topic=normalize(item.topic).trim()
  const text=normalize(item.text)
  if(topic&&conflicts.length<20){
   const body=text.replace(markers,'')
   const polarity=negative.test(text)
   if(body.length>=2){
    const key=topic+'\0'+body,prior=index.get(key)
    if(prior&&polarity!==prior.polarity)conflicts.push([prior.id,item.id])
    else if(!prior)index.set(key,{id:item.id,polarity})
   }
  }
  if(!query.size)continue
  const tokens=terms(topic+' '+text)
  let hit=0
  for(const word of tokens)if(query.has(word))hit++
  if(hit)scored.push({id:item.id,score:hit/Math.sqrt(tokens.size*query.size)+(item.star ? .035 : 0),updated:item.updated||0})
 }
 scored.sort((a,b)=>b.score-a.score||b.updated-a.updated)
 return {expired,conflicts,matches:scored.slice(0,5).map(x=>x.id)}
}
