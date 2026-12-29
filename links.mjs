// Only allow caller-mode SRT. Never bind a listening socket from a dashboard URL.
export function caller(value){
 if(typeof value!=='string'||!/^srt:\/\/([a-zA-Z0-9.-]+|\[[a-fA-F0-9:]+\]):\d{1,5}(\?[^\s#]*)?$/.test(value))return false
 try{
  const u=new URL(value),params=u.searchParams
  if(!Number(u.port))return false
  for(const [key,v] of params){
   if(params.getAll(key).length!==1||!v||/[\x00-\x1f]/.test(v))return false
   switch(key){
    case 'mode':if(v!=='caller')return false;break
    case 'latency':if(!/^\d+$/.test(v)||+v<20000||+v>5000000)return false;break
    case 'passphrase':if(Buffer.byteLength(v)<10||Buffer.byteLength(v)>79)return false;break
    case 'streamid':if(Buffer.byteLength(v)>512)return false;break
    default:return false
   }
  }
  return true
 }catch{return false}
}
