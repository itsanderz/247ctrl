// Zero-dependency QR Code (Byte mode, ECC Level L, Versions 1-8)
import {readFileSync} from 'node:fs'

let encoder
function loadEncoder(){
 const module=new WebAssembly.Module(readFileSync(new URL('../bin/qr-encode.wasm',import.meta.url)))
 const {memory,input,capacity,output,encode,svgPath,draw}=new WebAssembly.Instance(module).exports
 return {encode,draw,bytes:Buffer.from(memory.buffer,input(),capacity()),
  cells:new Int8Array(memory.buffer,output()),path:Buffer.from(memory.buffer,svgPath())}
}

function fill(text){
 const value=String(text||'')
 const {encode,bytes}=encoder??=loadEncoder()
 if(Buffer.byteLength(value)>bytes.length)throw Error('QR payload too long (max 192 bytes).')
 return encode(bytes.write(value))
}

export function qrMatrix(text){
 const size=fill(text),{cells}=encoder
 // Copy each public row so later calls cannot change a returned matrix.
 const grid=[]
 for(let offset=0;offset<size*size;offset+=size)grid.push(cells.slice(offset,offset+size))
 return {size,grid,version:(size-17)/4}
}

export function qrSvg(text,{fg='#100e1b',bg='#ffffff',quiet=3,pixel=6}={}){
 let size,d=''
 if(Number.isInteger(quiet)&&quiet>=0&&quiet<=51){
  size=fill(text)
  d=encoder.path.toString('latin1',0,encoder.draw(size,quiet))
 }else{
  // Preserve arbitrary JS offsets outside the compact two-digit writer.
  const matrix=qrMatrix(text)
  size=matrix.size
  for(let r=0;r<size;r++)for(let c=0;c<size;c++){
   if(matrix.grid[r][c])d+=`M${c+quiet},${r+quiet}h1v1h-1z`
  }
 }
 const total=size+quiet*2
 const px=total*pixel
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${px}" height="${px}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="${total}" height="${total}" fill="${bg}"/><path fill="${fg}" d="${d}"/></svg>`
}

// Scannable Unicode half-block terminal QR code (for `247 pair` CLI, inspired by `t3 pair`).
export function qrTerminal(text,quiet=2){
 const {size,grid}=qrMatrix(text)
 const total=size+quiet*2
 const at=(r,c)=>{
  const gr=r-quiet,gc=c-quiet
  return gr>=0&&gc>=0&&gr<size&&gc<size?grid[gr][gc]===1:false
 }
 const lines=[]
 for(let r=0;r<total;r+=2){
  let row=''
  for(let c=0;c<total;c++){
   const top=at(r,c),bot=r+1<total?at(r+1,c):false
   row+=top&&bot?'█':top?'▀':bot?'▄':' '
  }
  lines.push(row)
 }
 return lines.join('\n')
}
