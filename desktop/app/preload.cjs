const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('desktop',{
 run:()=>ipcRenderer.send('run'),
 help:()=>ipcRenderer.send('help'),
 update:(action,value)=>ipcRenderer.send('update',action,value),
 listen:callback=>{
  ipcRenderer.on('state',(_,data)=>callback(data))
  ipcRenderer.send('loaded')
 }
})
