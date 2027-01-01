// A local .247demo file is a four-byte header length, UTF-8 JSON, then the original
// recordings in order. Only the header needs to fit in memory. No paths or keys.
const maxHeader=1024*1024
const invalid='Choose a complete .247demo project saved from the 247ctrl website.'
export function headerSize(bytes){
 const length=new DataView(bytes.buffer,bytes.byteOffset,4).getUint32(0)
 if(!length||length>maxHeader)throw Error(invalid)
 return length
}
export function readHeader(bytes,total){
 const fail=()=>{throw Error(invalid)}
 let raw
 try{raw=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}catch{fail()}
 if(raw?.format!=='247ctrl.demo.v1'||!Array.isArray(raw.clips)||!raw.clips.length||
    !Number.isInteger(raw.index)||raw.index<0||raw.index>=raw.clips.length||
    !Number.isFinite(raw.seconds)||raw.seconds<0||typeof raw.loop!=='boolean'||
    !Array.isArray(raw.destinations)||raw.destinations.length>2||
    raw.destinations.some(x=>!['Twitch','YouTube'].includes(x)))fail()
 let remaining=total-4-bytes.length
 const clips=raw.clips.map(clip=>{
  if(typeof clip?.name!=='string'||!clip.name.trim()||/[\\/\x00-\x1f]/.test(clip.name)||
     !Number.isSafeInteger(clip.size)||clip.size<1||clip.size>remaining)fail()
  remaining-=clip.size
  return {name:clip.name.slice(0,140),size:clip.size}
 })
 if(remaining!==0)fail()
 return {clips,index:raw.index,seconds:raw.seconds,loop:raw.loop,destinations:[...new Set(raw.destinations)]}
}
export function packDemo(files,{index,seconds,loop,destinations}){
 const clips=files.map(({name,size})=>({name,size}))
 const header=new TextEncoder().encode(JSON.stringify({format:'247ctrl.demo.v1',clips,index,seconds,loop,destinations}))
 if(header.length>maxHeader)throw Error('This playlist is too long for one project.')
 const prefix=new DataView(new ArrayBuffer(4))
 prefix.setUint32(0,header.length)
 const project=new Blob([prefix,header,...files],{type:'application/octet-stream'})
 readHeader(header,project.size)
 return project
}
export async function inspectDemo(project){
 if(project.size<5)throw Error(invalid)
 const size=headerSize(new Uint8Array(await project.slice(0,4).arrayBuffer()))
 return readHeader(new Uint8Array(await project.slice(4,4+size).arrayBuffer()),project.size)
}
