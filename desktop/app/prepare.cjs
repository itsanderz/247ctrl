const fs=require('node:fs'),path=require('node:path')
const root=path.resolve(__dirname,'../..')
const dest=path.join(__dirname,'runtime')
fs.rmSync(dest,{recursive:true,force:true})
for(const file of require('../../docs/source.json')){
 if(file.startsWith('desktop/app/'))continue
 const target=path.join(dest,file)
 fs.mkdirSync(path.dirname(target),{recursive:true})
 fs.copyFileSync(path.join(root,file),target)
}
