// The server orders children before parents. Carry unfinished branches forward
// so two neighbouring rows never imply a relationship that is absent in Git.
export function historyTracks(history){
 const visible=new Set(history.map(x=>x.hash)),open=[],columns=new Map(),edges=[]
 const next=()=>open.includes(null)?open.indexOf(null):open.length
 for(const {hash,parents} of history){
  const col=open.includes(hash)?open.indexOf(hash):next()
  columns.set(hash,col)
  open[col]=null
  for(const parent of parents){
   if(!visible.has(parent))continue
   if(!open.includes(parent))open[open[col]===null?col:next()]=parent
   edges.push([hash,parent])
  }
 }
 return {columns,count:open.length,edges}
}

let observer
export function drawHistory(history,head){
 observer?.disconnect()
 const rows=document.querySelector('.commits'),svg=document.querySelector('.commitGraph')
 if(!rows||!svg||!history.length)return
 const {columns,count,edges}=historyTracks(history)
 const step=Math.min(19,86/Math.max(1,count-1))
 const x=h=>9+columns.get(h)*step
 svg.setAttribute('width',18+step*(count-1))
 const add=(name,attrs)=>{
  const el=document.createElementNS('http://www.w3.org/2000/svg',name)
  for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value)
  svg.append(el)
 }
 const redraw=()=>{
  if(!rows.isConnected){observer?.disconnect();return}
  const base=rows.getBoundingClientRect()
  const centers=[...rows.children].map(row=>{
   const r=row.getBoundingClientRect()
   return Math.round(r.top-base.top+r.height/2)
  })
  const y=new Map(history.map((entry,i)=>[entry.hash,centers[i]]))
  svg.setAttribute('height',Math.ceil(base.height))
  svg.replaceChildren()
  for(const [a,b] of edges){
   const left=x(a),right=x(b),from=y.get(a),to=y.get(b)
   const mid=left<=right?from+Math.min(38,(to-from)/2):to-Math.min(38,(to-from)/2)
   const curve=left===right?'V'+to:'V'+(mid-19)+' C'+left+' '+(mid+4)+' '+right+' '+(mid-4)+' '+right+' '+(mid+19)+' V'+to
   add('path',{d:'M'+left+' '+from+curve,class:'track'+(Math.max(columns.get(a),columns.get(b))%4)})
  }
  for(const {hash} of history){
   add('circle',{cx:x(hash),cy:y.get(hash),r:hash===head?6:4.6,class:'track'+(columns.get(hash)%4)+(hash===head?' headPoint':'')})
  }
 }
 observer=new ResizeObserver(redraw)
 observer.observe(rows)
 redraw()
}
