async function sendVideo(file,preset,progress,signal){
 async function post(path,body,headers={}){
  const r=await fetch('/api/'+path,{method:'POST',headers:{'X-247':'1',...headers},body,signal})
  const data=await r.json()
  if(!r.ok)throw Error(data.error||'Upload interrupted.')
  return data
 }
 const transfer=data=>post('transfer',JSON.stringify(data))
 let id
 for(let retry=0;;retry++){
  try{
   const {id:session,hashes,block}=await transfer({action:'begin',name:file.name,size:file.size,preset})
   id=session
   for(let pos=0;pos<file.size;pos+=block){
    const bytes=await file.slice(pos,pos+block).arrayBuffer()
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('')
    const saved=hashes[pos/block]
    if(saved&&saved!==hash)throw Error('This file differs from the paused video. Choose the original or discard the upload.')
    progress((saved?'Checking saved video':'Uploading')+' · '+Math.floor(100*pos/file.size)+'%')
    if(!saved)await post('chunk',bytes,{'X-Id':id,'X-Offset':pos,'X-Hash':hash})
   }
   break
  }catch(e){
   if(signal.aborted||!(e instanceof TypeError)||retry>=2)throw e
   progress('Connection interrupted. Retrying…')
   await new Promise(r=>setTimeout(r,1000*(retry+1)))
  }
 }
 progress('Verifying video…')
 await transfer({action:'finish',id})
}
