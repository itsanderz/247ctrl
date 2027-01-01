import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {qrMatrix,qrSvg,qrTerminal} from '../src/qr.mjs'

const digest=value=>createHash('sha256').update(value).digest('hex')
const sample=n=>Array.from({length:n},(_,i)=>String.fromCharCode(33+(i*41+n)%90)).join('')

test('QR matrices match the original encoder for every supported payload length',()=>{
 // Each fixture hashes all row bytes for one version, in ascending payload
 // length, captured with the JavaScript encoder at 4e59aa9.
 const fixtures=[
  [17,'c363ab5dde2bb35b719672fce91fd8f1ed29a2e5b2076e999833cd351ddd5d39'],
  [32,'524ec0dd6fb26c9f35d982ee62351d53b0d1477737ed7f0f46e184a333522105'],
  [53,'157b10a2f4900014d64d3add866c66beaf143a7e05ac5e8bead575054a7c9cdb'],
  [78,'2d9ca3485a4684be0a865905f2672c1bcced8049fc62a8fccf5eede43cbf912d'],
  [106,'5cc15f4714f8cb576aa28ee7cb27c3c047f9bf630677ab480fb8759c0d374fcd'],
  [134,'087a4aaf0c3a0b2d6b5265a7fc54a0f2f236fe48ba5941707205056721dc5753'],
  [154,'d4fde4cb1778b2e7303924c97bec04e0cd695cf8e50ff8ee98d9896f60e691fc'],
  [192,'aad64355c9c27dc567927d0cc282eed213acd38fd6faecdf0b56bab6a3e14f57']
 ]
 let length=0
 for(const [index,[limit,expected]] of fixtures.entries()){
  const hash=createHash('sha256')
  for(;length<=limit;length++){
   const {grid,size,version}=qrMatrix(sample(length))
   assert.equal(version,index+1)
   assert.equal(size,17+4*version)
   assert.equal(grid.length,size)
   for(const row of grid){
    assert.ok(row instanceof Int8Array)
    assert.equal(row.length,size)
    hash.update(row)
   }
  }
  assert.equal(hash.digest('hex'),expected,'Version '+(index+1))
 }
})

test('QR byte mode counts UTF-8 bytes and returns stable, independent rows',()=>{
 const first=qrMatrix('A')
 const saved=structuredClone(first)
 // Read the first 24 unmasked bits up the right-hand edge of a version 1 code.
 function header({grid}){
  let bits=0
  for(let r=20;r>=9;r--)for(const c of [20,19])
   bits=(bits<<1)|(grid[r][c]^Number((r+c)%2===0))
  return bits
 }
 assert.equal(header(first),0x401410) // mode 4, length 1, 0x41, terminator
 assert.equal(header(qrMatrix('é')),0x402c3a) // length 2, first 12 bits of C3 A9
 assert.equal(qrMatrix('é'.repeat(96)).version,8)
 assert.deepEqual(qrMatrix(null),qrMatrix(''))
 for(const render of [qrMatrix,qrSvg,qrTerminal]){
  assert.throws(()=>render('é'.repeat(96)+'x'),/QR payload too long \(max 192 bytes\)/)
 }
 assert.deepEqual(first,saved)
 first.grid[0][0]=0
 assert.deepEqual(qrMatrix('A'),saved)
})

test('SVG paths, custom offsets and terminal half-blocks remain byte-exact',()=>{
 const text='https://example.invalid/pair?t=0'
 assert.equal(digest(qrSvg(text)),'c04d83e487fe5d080ca9e998c06a94317269b9c58c9b5d5684c85b85d979b165')
 assert.equal(digest(qrSvg(text,{quiet:2,fg:'#abc',pixel:4,bg:'#def'})),'d4316bb592546aced287274fe93e629ac09703f2a73736961183a61fe72d8a07')
 assert.equal(digest(qrSvg(text,{quiet:1.5})),'4ef92603b05e83d14a885ef91b73d6b7300af38a7b323555d06fe265269497a7')
 assert.equal(digest(qrSvg(sample(192),{quiet:51})),'da6a4b99b344f3eb0ceab900b4f11eee9130ead63726642f1e28f825e20bdb95')
 assert.equal(digest(qrTerminal(text)),'d4d17e6bb0624c0adccc0b5409f0f86902546ef83b7f04aae9ccf16720493bd6')
 assert.equal(digest(qrTerminal(text,1)),'e6955a389ce3061552b00251264f0eed9df230a593b6dcceb37c5894b85fc5d5')
})

test('QR module has no imports and fits the worst-case path in one fixed page',()=>{
 const module=new WebAssembly.Module(readFileSync(new URL('../bin/qr-encode.wasm',import.meta.url)))
 assert.deepEqual(WebAssembly.Module.imports(module),[])
 const {memory,capacity,encode,output,svgPath,draw}=new WebAssembly.Instance(module).exports
 assert.equal(memory.buffer.byteLength,65536)
 assert.throws(()=>memory.grow(1),RangeError)
 assert.equal(capacity(),192)
 assert.equal(encode(193),0)
 assert.equal(encode(-1),0)
 assert.equal(draw(50,0),0)
 assert.equal(draw(49,52),0)
 new Uint8Array(memory.buffer,output(),49*49).fill(1)
 const bytes=draw(49,51)
 assert.equal(bytes,49*49*14)
 assert.ok(Buffer.from(memory.buffer,svgPath(),bytes).toString('ascii').endsWith('M99,99h1v1h-1z'))
})
