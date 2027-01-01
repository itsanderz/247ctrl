const fs=require('node:fs'),path=require('node:path')
const root=path.resolve(__dirname,'../..')
const dest=path.join(__dirname,'runtime')
fs.rmSync(dest,{recursive:true,force:true})
// /source checks every manifest entry, including the desktop sources. The
// manifest excludes generated runtime files and installed dependencies.
for(const file of require('../../docs/source.json')){
 const target=path.join(dest,file)
 fs.mkdirSync(path.dirname(target),{recursive:true})
 fs.copyFileSync(path.join(root,file),target)
}
