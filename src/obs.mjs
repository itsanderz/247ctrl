import {createHash} from 'node:crypto'

const sha=value=>createHash('sha256').update(value).digest('base64')
export async function configureOBS(target,password,Socket=WebSocket){
 if(typeof target!=='string'||!/^rtmps?:\/\/[^\s/@?#]+\/[^\s?#]+\/[^\s/?#]+$/.test(target)||!new URL(target).hostname)
  throw Error('Enter the full RTMP publish URL including the stream key.')
 if(typeof password!=='string'||!password)throw Error('Enter your OBS WebSocket password.')
 const split=target.lastIndexOf('/')
 return new Promise((resolve,reject)=>{
  const ws=new Socket('ws://127.0.0.1:4455')
  let step=0
  const timer=setTimeout(()=>end('OBS did not respond. Check WebSocket port 4455.'),8000)
  function end(message){
   clearTimeout(timer)
   ws.onclose=ws.onerror=ws.onmessage=null
   ws.close()
   if(message)reject(Error(message))
   else resolve()
  }
  const send=(op,d)=>ws.send(JSON.stringify({op,d}))
  const request=(requestType,requestData)=>send(6,{requestId:String(step),requestType,requestData})
  ws.onerror=ws.onclose=()=>end('Check OBS WebSocket settings and password.')
  ws.onmessage=event=>{
   try{
    const {op,d}=JSON.parse(event.data)
    if(step===0&&op===0){
     const a=d.authentication
     if(!a?.salt||!a.challenge)return end('Enable password authentication in OBS first.')
     step++
     return send(1,{rpcVersion:1,eventSubscriptions:0,authentication:sha(sha(password+a.salt)+a.challenge)})
    }
    if(step===1&&op===2){step++;return request('GetStreamStatus')}
    if(op!==7||d.requestId!==String(step)||!d.requestStatus.result)return end('OBS rejected the request.')
    if(step===2&&d.requestType==='GetStreamStatus'){
     if(d.responseData.outputActive!==false)return end('Stop streaming in OBS first.')
     step++
     return request('SetStreamServiceSettings',{streamServiceType:'rtmp_custom',
      streamServiceSettings:{server:target.slice(0,split),key:target.slice(split+1),use_auth:false}})
    }
    if(step===3&&d.requestType==='SetStreamServiceSettings')return end()
    end('Unexpected response from OBS.')
   }catch{end('Unable to configure OBS.')}
  }
 })
}
