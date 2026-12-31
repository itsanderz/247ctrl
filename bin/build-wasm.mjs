// Maintainer build only. End users run the precompiled one-page modules.
import {execFileSync} from 'node:child_process'
import {existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'

export function buildWasm(name,symbols,flags=[]){
 const llvm='C:/Program Files/LLVM/bin/clang++.exe'
 const compiler=process.env.CXX||(process.platform==='win32'&&existsSync(llvm)?llvm:'clang++')
 execFileSync(compiler,[
  '--target=wasm32','-std=c++17','-O3',...flags,'-nostdlib','-Wall','-Wextra',
  '-Wl,--no-entry,--strip-all',...symbols.map(symbol=>'-Wl,--export='+symbol),
  '-Wl,-z,stack-size=4096,--initial-memory=65536,--max-memory=65536',
  name+'.cpp','-o',name+'.wasm'
 ],{cwd:fileURLToPath(new URL('.',import.meta.url)),stdio:'inherit'})
}
