// Zero-dependency Server-Sent Events (SSE) broadcast bus for live dashboards,
// public /watch TV guides, OBS Browser Source overlays, and /remote mobile PWA.
export function createBus(maxClients=64){
 const channels=new Map() // scope -> Set<res>
 // A slow receiver reconnects with a fresh snapshot instead of keeping
 // an unbounded backlog of superseded events in the server.
 function write(set,res,frame){
  try{
   if(res.writableLength>256*1024){set.delete(res);res.destroy();return}
   res.write(frame)
  }catch{set.delete(res)}
 }
 const ping=setInterval(()=>{
  for(const set of channels.values()){
   for(const res of set){
    write(set,res,': ping\n\n')
   }
  }
 },20000)
 ping.unref()

 function subscribe(scope,req,res,initial){
  let set=channels.get(scope)
  if(!set){set=new Set();channels.set(scope,set)}
  if(set.size>=maxClients){res.writeHead(503);res.end();return false}
  res.writeHead(200,{
   'Content-Type':'text/event-stream; charset=utf-8',
   'Cache-Control':'no-store',
   'Connection':'keep-alive',
   'X-Accel-Buffering':'no'
  })
  res.write('retry: 3000\n\n')
  if(initial!==undefined){
   res.write('event: snapshot\ndata: '+JSON.stringify(initial)+'\n\n')
  }
  set.add(res)
  req.on('close',()=>{set.delete(res)})
  return true
 }

 function emit(scope,event,payload){
  const set=channels.get(scope)
  if(!set||!set.size)return
  const frame='event: '+event+'\ndata: '+JSON.stringify(payload)+'\n\n'
  for(const res of [...set]){
   write(set,res,frame)
  }
 }

 function close(){
  clearInterval(ping)
  for(const set of channels.values()){
   for(const res of set){try{res.end()}catch{}}
   set.clear()
  }
 }

 return {
  subscribe,emit,close,maxClients,
  count(scope){return scope?(channels.get(scope)?.size||0):[...channels.values()].reduce((n,s)=>n+s.size,0)}
 }
}
