(()=>{
 if(globalThis.sprigDismiss){globalThis.sprigDismiss();return}
 if(window!==top||!location.hostname.endsWith('.instructure.com'))return
 const host=document.createElement('div')
 host.style.cssText='all:initial!important;position:fixed!important;inset:12px 12px 12px auto!important;width:min(440px,calc(100vw - 24px))!important;z-index:2147483647!important;display:block!important'
 const root=host.attachShadow({mode:'closed'})
 const frame=document.createElement('iframe')
 frame.title='Sprig study companion'
 frame.src=chrome.runtime.getURL('index.html')
 frame.style.cssText='display:block;width:100%;height:100%;border:0;border-radius:20px;box-shadow:0 10px 52px #112d2955;background:#f6f5ed'
 const previous=document.activeElement
 function dismiss(){
  window.removeEventListener('message',receive)
  document.removeEventListener('keydown',key)
  host.remove()
  delete globalThis.sprigDismiss
  previous?.focus?.({preventScroll:true})
 }
 function receive(e){
  if(e.source===frame.contentWindow&&e.origin===new URL(frame.src).origin&&e.data==='sprig-close')dismiss()
 }
 function key(e){if(e.key==='Escape')dismiss()}
 globalThis.sprigDismiss=dismiss
 window.addEventListener('message',receive)
 document.addEventListener('keydown',key)
 frame.addEventListener('load',async()=>{
  const match=location.pathname.match(/^\/courses\/(\d+)\/assignments\/(\d+)\/?$/)
  if(!match)return
  const [,course,id]=match
  const send=data=>frame.contentWindow?.postMessage({type:'sprig-assignment',course,...data},new URL(frame.src).origin)
  const title=document.querySelector('#assignment_show h1, h1.title, #content h1')?.innerText||document.title
  const description=document.querySelector('#assignment_show .description, .assignment.description, #assignment_description, [data-testid="assignment-description"]')?.innerHTML
  if(description)return send({title,html:description.slice(0,100000)})
  send({title,loading:true})
  try{
   const r=await fetch('/api/v1/courses/'+course+'/assignments/'+id,{credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(8000)})
   if(!r.ok)throw Error()
   const item=JSON.parse((await r.text()).replace(/^\s*while\s*\(1\);\s*/,''))
   if(String(item.id)!==id)throw Error()
   send({title:item.name||title,html:(item.description||'').slice(0,100000)})
  }catch{send({title,text:''})}
 })
 root.append(frame)
 document.documentElement.append(host)
 frame.focus()
})()
