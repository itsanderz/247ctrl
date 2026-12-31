// Maintainer build only. The CLI ships with the compiled module.
import {execFileSync} from 'node:child_process'
import {existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
const llvm='C:/Program Files/LLVM/bin/clang++.exe'
const compiler=process.env.CXX||(process.platform==='win32'&&existsSync(llvm)?llvm:'clang++')
execFileSync(compiler,[
 '--target=wasm32','-std=c++17','-O3','-nostdlib','-Wall','-Wextra',
 '-Wl,--no-entry,--strip-all,--export=input,--export=capacity,--export=valid',
 '-Wl,-z,stack-size=4096,--initial-memory=65536,--max-memory=65536',
 'queue-format.cpp','-o','queue-format.wasm'
],{cwd:fileURLToPath(new URL('.',import.meta.url)),stdio:'inherit'})
