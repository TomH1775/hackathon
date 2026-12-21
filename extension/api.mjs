export async function api(path,CANVAS_URL){
  let url=new URL('/api/v1/'+path,CANVAS_URL),rows=[]
  while(url){
    if(url.protocol!=='https:'||url.origin!==new URL(CANVAS_URL).origin)throw Error()
    const r=await fetch(url,{credentials:'include',redirect:'error',signal:AbortSignal.timeout(20000)})
    if(!r.ok)throw Error()
    const data=JSON.parse((await r.text()).replace(/^\s*while\s*\(1\);\s*/, ''))
    if(!Array.isArray(data))throw Error()
    rows.push(...data)
    const next=r.headers.get('link')?.match(/<([^>]+)>; rel="next"/)?.[1]
    url=next?new URL(next):null
  }
  return rows
}
