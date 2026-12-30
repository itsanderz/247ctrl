// Zero-dependency ISO/IEC 18004 QR Code (Byte mode, ECC Level L, Versions 1-8)
// SVG generator for instant 1-scan Mobile Remote pairing and on-screen Live Shopping QR cards.

const GF_EXP=new Uint8Array(512),GF_LOG=new Uint8Array(256)
{
 let x=1
 for(let i=0;i<255;i++){GF_EXP[i]=x;GF_LOG[x]=i;x<<=1;if(x&256)x^=0x11d}
 for(let i=255;i<512;i++)GF_EXP[i]=GF_EXP[i-255]
}
const gfMul=(a,b)=>a&&b?GF_EXP[GF_LOG[a]+GF_LOG[b]]:0

function rsPoly(ecLen){
 let p=[1]
 for(let i=0;i<ecLen;i++){
  const next=new Array(p.length+1).fill(0)
  for(let j=0;j<p.length;j++){
   next[j]^=p[j]
   next[j+1]^=gfMul(p[j],GF_EXP[i])
  }
  p=next
 }
 return p
}

function rsEncode(data,ecLen){
 const gen=rsPoly(ecLen)
 const msg=new Uint8Array(data.length+ecLen)
 msg.set(data)
 for(let i=0;i<data.length;i++){
  const factor=msg[i]
  if(factor)for(let j=0;j<gen.length;j++)msg[i+j]^=gfMul(gen[j],factor)
 }
 return msg.subarray(data.length)
}

// Versions 1-8, Level L: [size, dataCodewords, ecPerBlock, blocks, alignPositions]
const SPECS=[
 null,
 [21,19,7,1,[]],
 [25,34,10,1,[6,18]],
 [29,55,15,1,[6,22]],
 [33,80,20,1,[6,26]],
 [37,108,26,1,[6,30]],
 [41,136,18,2,[6,34]],
 [45,156,20,2,[6,22,38]],
 [49,194,24,2,[6,24,42]]
]

function pickVersion(byteLen){
 for(let v=1;v<SPECS.length;v++){
  const cap=SPECS[v][1]-2 // 4-bit mode + 8-bit length + 4-bit terminator = 2 bytes overhead
  if(byteLen<=cap)return v
 }
 throw Error('QR payload too long (max 192 bytes).')
}

function buildCodewords(bytes,ver){
 const [,dataTotal,ecPerBlock,blocks]=SPECS[ver]
 const bits=[]
 const push=(val,len)=>{for(let i=len-1;i>=0;i--)bits.push((val>>>i)&1)}
 push(0b0100,4) // Byte mode
 push(bytes.length,8)
 for(const b of bytes)push(b,8)
 const maxBits=dataTotal*8
 for(let i=0;i<4&&bits.length<maxBits;i++)bits.push(0)
 while(bits.length%8)bits.push(0)
 const data=[]
 for(let i=0;i<bits.length;i+=8){
  let v=0;for(let j=0;j<8;j++)v=(v<<1)|bits[i+j]
  data.push(v)
 }
 for(let i=0;data.length<dataTotal;i++)data.push(i%2?0x11:0xec)
 const blockSize=dataTotal/blocks
 const dBlocks=[],eBlocks=[]
 for(let b=0;b<blocks;b++){
  const slice=Uint8Array.from(data.slice(b*blockSize,(b+1)*blockSize))
  dBlocks.push(slice)
  eBlocks.push(rsEncode(slice,ecPerBlock))
 }
 const out=[]
 for(let i=0;i<blockSize;i++)for(let b=0;b<blocks;b++)out.push(dBlocks[b][i])
 for(let i=0;i<ecPerBlock;i++)for(let b=0;b<blocks;b++)out.push(eBlocks[b][i])
 return out
}

function formatBits(mask){
 // Level L = 01, 5-bit data = (0b01 << 3) | mask
 const data=(1<<3)|mask
 let rem=data<<10
 for(let i=14;i>=10;i--)if((rem>>>i)&1)rem^=0x537<<(i-10)
 return ((data<<10)|rem)^0x5412
}

function versionBits(ver){
 let rem=ver<<12
 for(let i=17;i>=12;i--)if((rem>>>i)&1)rem^=0x1f25<<(i-12)
 return (ver<<12)|rem
}

export function qrMatrix(text){
 const bytes=Buffer.from(String(text||''),'utf8')
 const ver=pickVersion(bytes.length)
 const [size,,, ,align]=SPECS[ver]
 const grid=Array.from({length:size},()=>new Int8Array(size).fill(-1))
 const locked=Array.from({length:size},()=>new Uint8Array(size))
 const set=(r,c,val,lock=true)=>{
  if(r<0||c<0||r>=size||c>=size)return
  grid[r][c]=val?1:0
  if(lock)locked[r][c]=1
 }

 // Finder patterns + separators
 for(const [fr,fc] of [[0,0],[0,size-7],[size-7,0]]){
  for(let r=-1;r<=7;r++)for(let c=-1;c<=7;c++){
   const inside=r>=0&&r<=6&&c>=0&&c<=6
   const dark=inside&&(r===0||r===6||c===0||c===6||(r>=2&&r<=4&&c>=2&&c<=4))
   set(fr+r,fc+c,dark,true)
  }
 }
 // Timing patterns
 for(let i=8;i<size-8;i++){set(6,i,i%2===0,true);set(i,6,i%2===0,true)}
 // Alignment patterns
 for(const ar of align)for(const ac of align){
  if(locked[ar][ac])continue
  for(let r=-2;r<=2;r++)for(let c=-2;c<=2;c++){
   set(ar+r,ac+c,Math.abs(r)===2||Math.abs(c)===2||(r===0&&c===0),true)
  }
 }
 // Reserve format areas + dark module
 for(let i=0;i<9;i++){
  if(!locked[8][i])set(8,i,0,true)
  if(!locked[i][8])set(i,8,0,true)
 }
 for(let i=0;i<8;i++){
  set(8,size-1-i,0,true)
  set(size-1-i,8,0,true)
 }
 set(size-8,8,1,true)
 // Version info for v>=7
 if(ver>=7){
  const vb=versionBits(ver)
  for(let i=0;i<18;i++){
   const bit=(vb>>>i)&1,r=Math.floor(i/3),c=size-11+(i%3)
   set(r,c,bit,true);set(c,r,bit,true)
  }
 }

 // Place data bits in upward/downward zigzag
 const codewords=buildCodewords(bytes,ver)
 let bitIdx=0
 for(let right=size-1;right>=1;right-=2){
  if(right===6)right=5
  const upward=((size-1-right)>>1)%2===0
  for(let step=0;step<size;step++){
   const r=upward?size-1-step:step
   for(const c of [right,right-1]){
    if(locked[r][c])continue
    const cw=codewords[bitIdx>>3]??0
    const bit=(cw>>>(7-(bitIdx&7)))&1
    bitIdx++
    // Apply mask 0: (r + c) % 2 === 0
    grid[r][c]=bit^(((r+c)%2===0)?1:0)
   }
  }
 }

 // Write format info for mask 0
 const fb=formatBits(0)
 const pos1=[[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]]
 for(let i=0;i<15;i++){
  const bit=(fb>>>(14-i))&1
  const [r1,c1]=pos1[i]
  grid[r1][c1]=bit
  if(i<7)grid[size-1-i][8]=bit
  else grid[8][size-15+i]=bit
 }
 return {size,grid,version:ver}
}

export function qrSvg(text,{fg='#100e1b',bg='#ffffff',quiet=3,pixel=6}={}){
 const {size,grid}=qrMatrix(text)
 const total=size+quiet*2
 let d=''
 for(let r=0;r<size;r++){
  for(let c=0;c<size;c++){
   if(grid[r][c])d+=`M${c+quiet},${r+quiet}h1v1h-1z`
  }
 }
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
