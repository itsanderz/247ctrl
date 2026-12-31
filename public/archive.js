;(()=>{
 const root=document.getElementById('archive')
 if(!root)return
 const el=(tag,text,cls)=>{
  const node=document.createElement(tag)
  if(text!=null)node.textContent=text
  if(cls)node.className=cls
  return node
 }
 const box=(...nodes)=>{const row=el('div',null,'arRow');row.append(...nodes);return row}
 const sub=text=>el('p',text,'arSub')
 const field=(text,node)=>{const label=el('label',text);label.append(node);return label}
 const input=(value='',type='text')=>Object.assign(el('input'),{type,value})
 const check=(text,checked=false)=>{const x=input('','checkbox');x.checked=checked;const label=el('label',null,'arCheck');label.append(x,text);return label}
 const checked=node=>node.querySelector('input').checked
 const button=(name,fn,cls)=>{const btn=el('button',name,cls);btn.type='button';btn.onclick=()=>run(fn);return btn}
 const size=n=>n>=1e9?(n/1e9).toFixed(1)+' GB':Math.ceil(n/1e6)+' MB'
 const duration=n=>Math.floor(n/60)+'m '+Math.floor(n%60)+'s'
 const media=id=>'/api/archive/media/'+encodeURIComponent(id)
 const icon=name=>window.Ico.el(name,18)
 const panel=(title,...nodes)=>{const s=el('section',null,'arPanel');s.append(el('h2',title),...nodes);return s}
 const link=(text,href)=>Object.assign(el('a',text,'arLink'),{href})
 const pauseMedia=()=>root.querySelectorAll('video').forEach(v=>v.pause())
 const drafts=new Map()
 let busy=false,tab='Review',selected,showHidden=false,record,program
 const menu=el('div',null,'arTabs'),status=el('p',null,'arStatus'),content=el('div')
 menu.setAttribute('role','group');menu.setAttribute('aria-label','Archive views')
 status.setAttribute('role','status')
 root.append(menu,status,content)
 for(const [name,glyph] of [['Review','archive'],['Playlists','playlist'],['Delivery','signal'],['Chat','message']]){
  const btn=button(name,()=>openTab(name))
  btn.dataset.tab=name;btn.prepend(icon(glyph))
  menu.append(btn)
 }
 async function openTab(name){
  if(name===tab&&content.childElementCount)return
  pauseMedia();clearTimeout(chatTimer)
  tab=name
  content.replaceChildren()
  tell('Loading '+name.toLowerCase()+'…')
  try{await refresh();tell('')}
  catch(error){content.append(button('Try again',()=>{content.replaceChildren();return openTab(name)}));throw error}
 }
 async function api(path,body){
  const res=await fetch('/api/'+path,body?{method:'POST',headers:{'X-247':'1'},body:JSON.stringify(body)}:{})
  const data=await res.json()
  if(!res.ok)throw Error(data.error||'Request failed. Reload the dashboard.')
  return data
 }
 const tell=msg=>{status.textContent=msg}
 async function run(fn){
  if(busy)return
  busy=true;root.setAttribute('aria-busy','true');tell('')
  try{await fn()}catch(e){tell(e.message);status.scrollIntoView({block:'nearest'})}
  finally{busy=false;root.removeAttribute('aria-busy')}
 }
 async function refresh(){
  for(const btn of menu.children)btn.setAttribute('aria-pressed',String(btn.dataset.tab===tab))
  if(tab==='Review'){record=await api('archive');review()}
  if(tab==='Playlists'){program=await api('program');playlists()}
  if(tab==='Delivery')await delivery()
  if(tab==='Chat')await chat()
 }
 async function action(action,data={},message='Saved.'){
  tell('Working… You can leave this view open while playback continues.')
  const result=await api('archive',{action,...data})
  await refresh()
  tell(message)
  return result
 }
 function review(){
  const ids=new Set(record.inbox.map(v=>v.id))
  for(const id of drafts.keys())if(!ids.has(id))drafts.delete(id)
  pauseMedia()
  const files=input('','file')
  files.accept='video/*';files.multiple=true;files.hidden=true
  files.onchange=()=>run(async()=>{
   const batch=[...files.files]
   if(!batch.length)return
   const abort=new AbortController()
   const cancel=el('button','Pause upload','arCancel')
   cancel.onclick=()=>abort.abort()
   uploads.append(cancel)
   try{
    for(const [i,file] of batch.entries()){
     await sendVideo(file,'review',msg=>tell((i+1)+' / '+batch.length+' · '+msg),abort.signal)
    }
    selected=null
    await refresh()
    tell('Saved for private review. Nothing has been added to playback.')
   }catch(error){
    await refresh()
    throw error
   }finally{cancel.remove();files.value=''}
  })
  const add=button('Add recordings',()=>files.click(),'primary')
  add.prepend(icon('plus'))
  const uploads=box(add,files,button('Refresh',refresh))
  const sources=panel('Private inbox',sub('Check recordings and remove breaks while your show plays. Only approved versions enter the playlist.'),uploads)
  const folders=el('details'),folder=el('select'),choices=el('div')
  record.roots.forEach((name,i)=>folder.add(new Option(name,i)))
  folders.append(el('summary','Copy from a server folder'),field('Folder',folder),button('Scan folder',()=>scanPage(0)),choices)
  async function scanPage(offset){
   const index=folder.value
   const {files,next}=await api('library?root='+index+'&offset='+offset)
   if(index!==folder.value)return
   const rows=files.filter(f=>!f.unreadable).map(f=>check(f.name+' · '+size(f.size)))
   const valid=files.filter(f=>!f.unreadable)
   const count=sub(''),list=el('div',null,'arScroll')
   const copy=button('Copy selected',async()=>{
    const result=await action('batch',{root:Number(index),files:valid.filter((_,i)=>checked(rows[i])).map(f=>f.relPath)})
    const failed=result.results.filter(x=>x.error)
    tell((result.results.length-failed.length)+' copied. '+failed.map(x=>x.name+' · '+x.error).join(' '))
   })
   const update=()=>{
    const bytes=valid.reduce((s,f,i)=>s+(checked(rows[i])?f.size:0),0)
    count.textContent=size(bytes)+' to copy · '+size(record.available)+' available after reserve'
    copy.disabled=!bytes||bytes>record.available
   }
   list.append(...rows);list.onchange=update
   choices.replaceChildren(button('Select all',()=>{rows.forEach(r=>r.firstChild.checked=true);update()}),list,count,copy)
   if(offset)choices.append(button('Previous page',()=>scanPage(Math.max(0,offset-120))))
   if(next)choices.append(button('Next page',()=>scanPage(next)))
   update()
  }
  folder.onchange=()=>choices.replaceChildren()
  if(record.roots.length)sources.append(folders)
  const twitch=el('details'),login=input(record.watch?.login||'')
  twitch.append(el('summary','Twitch archives'+(record.watch?' · Watching '+record.watch.login:'')))
  twitch.append(sub('Fetch recent public archives. Watching checks every 15 minutes and imports new discoveries for private break detection. Earlier shows require manual selection.'))
  if(!record.twitch)twitch.append(sub('Automatic import needs Twitch app credentials and yt-dlp on this host.'))
  const account=()=>login.value.trim().replace(/^@/,'').toLowerCase()
  twitch.append(field('Channel login',login),box(button('Check now',()=>action('discover',{login:account()},'Latest archive list refreshed.')),
   button(record.watch?'Stop watching':'Watch for new shows',()=>{
    if(record.watch)return action('watch',{login:''},'Automatic inbox imports stopped.')
    if(confirm('I have permission to copy future public recordings from '+account()+' for review. Check every 15 minutes and import up to 100 GB per recording on this host?'))return action('watch',{authorized:true,login:account()})
   })))
  const records=el('div',null,'arScroll')
  for(const v of record.discovered){
   const row=box(el('span',v.title+' · '+v.status+(v.present?'':' · Outside latest results')))
   if(v.status!=='Saved')row.append(button('Import',()=>{
    if(confirm('I have permission to import this recording for private review.'))return action('pull',{id:v.id,authorized:true},'Import finished. Refresh to review the result.')
   }))
   records.append(row)
  }
  twitch.append(records)
  twitch.open=record.discovered.length>0&&!record.inbox.length
  sources.append(twitch)
  const items=record.inbox.filter(v=>!!v.hidden===showHidden)
  const pending=items.filter(v=>!v.approved&&!v.edit&&!v.hidden).slice(0,120)
  if(pending.length>1)sources.append(button('Prepare '+pending.length+' recordings',async()=>{
   if(!confirm('Scan these recordings for breaks and prepare full previews when no breaks are found? Each still needs your approval.'))return
   const {results}=await action('prepareBatch',{ids:pending.map(v=>v.id)})
   tell(results.filter(x=>!x.error&&!x.review).length+' previews ready · '+results.filter(x=>x.review).length+' need break review · '+results.filter(x=>x.error).length+' failed')
  }))
  const list=el('div',null,'arList')
  const v=items.find(x=>x.id===selected)||items.find(x=>!x.approved)||items[0]
  for(const item of items){
   const b=button('',()=>{
    if(item!==v){selected=item.id;review()}
    const heading=content.querySelector('.arPanel:last-child h2')
    heading.tabIndex=-1;heading.focus({preventScroll:true})
    if(heading.getBoundingClientRect().top>innerHeight/2)heading.scrollIntoView({block:'start'})
   })
   b.append(el('strong',item.name),el('span',[item.source,duration(item.duration),size(item.size),item.approved?'Approved':item.edit?'Prepared':'Needs review'].join(' · ')))
   b.setAttribute('aria-pressed',String(item===v));list.append(b)
  }
  sources.append(box(el('h3',showHidden?'Set aside':'Recordings · '+items.length),button(showHidden?'Back to inbox':'Set aside ('+record.inbox.filter(x=>x.hidden).length+')',()=>{showHidden=!showHidden;review()})),list)
  const layout=el('div',null,'arLayout')
  const detail=v?editor(v):panel(showHidden?'Nothing set aside':'Review a recording',sub(showHidden?'Recordings you set aside will appear here. Return to the inbox to review new arrivals.':'Add a recording to trim breaks and preview the replay. Your original stays on this host. You choose when to add the replay to your playlist.'))
  if(!v){detail.classList.add('arEmpty');detail.prepend(icon('archive'))}
  layout.append(sources,detail)
  content.replaceChildren(layout)
 }
 function editor(v){
  const player=el('video')
  player.controls=true;player.playsInline=true;player.preload='metadata';player.src=media(v.id)
  const aside=button(v.hidden?'Restore to inbox':'Set aside',()=>action('hide',{id:v.id}))
  const view=panel(v.name,player,box(el('span','Original · '+duration(v.duration)),aside))
  if(v.approved){view.append(sub('Approved version saved. The original remains here.'));return view}
  // Keep unfinished edits in this tab only, and never overlay a new prepared version.
  if(drafts.get(v.id)?.token!==v.edit?.token)drafts.delete(v.id)
  const draft=drafts.get(v.id),initial=draft||v.edit
  const name=input(initial?.name??v.name),date=input(initial?.airDate??v.airDate??'','date')
  const game=input(initial?.game),gameId=input(initial?.gameId)
  view.append(box(field('Replay title',name),field('Recorded on',date)),box(field('Game or series',game),field('Twitch game ID (optional)',gameId)))
  const timeline=el('div'),output=el('div')
  let ranges=initial?.keeps.map(x=>({...x}))||[{start:0,end:v.duration}]
  const normalize=check('Re-encode the full recording with the standard replay settings',draft?.normalize)
  const values=()=>({name:name.value,airDate:date.value,game:game.value,gameId:gameId.value,keeps:ranges,normalize:checked(normalize)})
  const invalidate=()=>{
   output.querySelector('video')?.pause()
   output.replaceChildren()
   drafts.set(v.id,{...values(),token:v.edit?.token})
   validate()
  }
  function validate(){
   const valid=ranges.length>0&&ranges.length<=64&&ranges.every(({start,end},i)=>start>=(ranges[i-1]?.end??0)&&end-start>=0.1&&end<=v.duration)
   prepare.disabled=!valid
   add.disabled=!valid||ranges.length===64||v.duration-ranges.at(-1).end<0.1
   hint.textContent=!valid?'Keep 1–64 sections in order, at least 0.1 seconds each, without overlaps.':ranges.length===64?'You have reached the limit of 64 sections.':add.disabled?'Shorten the last section to add another.':'Add the remaining time as another section, then adjust its start.'
  }
  function playSection(range){
   if(!(range.start>=0&&range.end>range.start&&range.end<=v.duration))throw Error('Check the start and end of this section.')
   output.querySelector('video')?.pause()
   player.currentTime=range.start
   player.ontimeupdate=()=>{if(player.currentTime>=range.end){player.ontimeupdate=null;player.pause()}}
   player.onpause=()=>{player.ontimeupdate=null}
   return player.play()
  }
  function sections(){
   timeline.replaceChildren()
   for(const [i,k] of ranges.entries()){
    const start=input(k.start,'number'),end=input(k.end,'number')
    for(const n of [start,end]){n.min=0;n.max=v.duration;n.step='any'}
    start.oninput=()=>k.start=start.valueAsNumber
    end.oninput=()=>k.end=end.valueAsNumber
    const seek=button('Play',()=>playSection(k))
    const remove=button('Remove',()=>{ranges.splice(i,1);invalidate();sections()})
    remove.disabled=ranges.length===1
    timeline.append(box(field('From (s)',start),field('To (s)',end),seek,remove))
   }
  }
  const scan=button('Scan for breaks',async()=>{
   tell('Checking for silence and still frames…')
   await api('archive',{action:'scan',id:v.id,seconds:15})
   const item=(await api('archive')).inbox.find(x=>x.id===v.id)
   suggestions(item)
   tell('Review each suggestion before removing it.')
  })
  const markers=el('div')
  function suggestions(item){
   markers.replaceChildren()
   if(!item.suggestions)return
   if(!item.suggestions.length)markers.append(sub('No breaks of 15 seconds or longer found.'))
   for(const gap of item.suggestions){
    const skip=button('Exclude',()=>{
     const next=ranges.flatMap(({start,end})=>[{start,end:Math.min(end,gap.start)},{start:Math.max(start,gap.end),end}].filter(r=>r.end-r.start>=0.1))
     if(!next.length||next.length>64)throw Error('Excluding this break would leave an invalid number of sections. Keep 1–64 sections.')
     ranges=next
     invalidate();sections()
    })
    markers.append(box(el('span',gap.reasons.join(' / ')+' · '+gap.start+'–'+gap.end+'s'),button('Inspect',()=>playSection(gap)),skip))
   }
   if(item.more)markers.append(sub('Only the first 200 suggestions are shown.'))
  }
  sections();suggestions(v)
  view.oninput=invalidate
  const hint=sub('')
  const add=button('Add section',()=>{
   ranges.push({start:ranges.at(-1).end,end:v.duration});invalidate();sections()
   timeline.lastElementChild.querySelector('input').focus()
  })
  const prepare=button('Prepare replay',async()=>{
   tell('Preparing a private preview. The original stays intact.')
   await action('prepare',{id:v.id,...values()},'Preview ready. Check picture and sound before approval.')
   root.querySelector('.arPreview')?.scrollIntoView({block:'center'})
  },'primary')
  validate()
  view.append(box(el('h3','Sections to keep'),scan),markers,timeline,hint,box(add,button('Keep entire recording',()=>{ranges=[{start:0,end:v.duration}];invalidate();sections()})),normalize,prepare,output)
  if(v.edit&&!draft){
   const preview=el('video',null,'arPreview')
   preview.controls=true;preview.playsInline=true;preview.preload='metadata';preview.src=media(v.edit.id)
   preview.onplay=()=>player.pause()
   player.onplay=()=>preview.pause()
   const permission=check('I reviewed this version and have permission to replay it.')
   permission.oninput=e=>e.stopPropagation()
   const approve=button('Approve and add to playlist',async()=>{
    if(!checked(permission))throw Error('Confirm permission and review the prepared version.')
    if(!confirm('Add this version to the saved playlist? Armed workflows may use it on their next start.'))return
    const {id,warning}=await action('approve',{id:v.id,token:v.edit.token,authorized:true},'Approved. A playing queue stays unchanged until a handoff or restart.')
    if(warning)return tell(warning)
    const p=await api('program')
    if(p.offer===id&&!p.policy)status.append(button('Vote against the scheduled next show',async()=>{
     const result=await api('program',{action:'offer',id,review:p.review})
     tell(result.message)
    }))
   },'primary')
   if(v.edit.encoderMismatch)output.append(sub('Encoder settings differ from the first saved recording. Live switching may fail. Re-encode both with the same settings or use a stopped playlist.'))
   output.append(el('h3','Prepared replay · '+duration(v.edit.duration)),preview,permission,approve)
  }
  return view
 }
 function playlists(){
  const p=program
  if(!p.clips.length&&!p.programs.length&&!p.policy){
   const empty=panel('Build your first playlist',sub('Add a video to your channel or approve a replay in Review. Then save a play order or schedule a recurring block.'),box(link('Add a video','#playlist'),button('Review recordings',()=>openTab('Review'))))
   empty.classList.add('arEmpty');empty.prepend(icon('playlist'))
   content.replaceChildren(empty)
   return
  }
  const cmd=async(action,data={})=>{
   const result=await api('program',{action,review:p.review,...data})
   await refresh()
   if(result.message)tell(result.message)
   else window.dashboardNotice?.(action==='save'?'Playlist saved':action==='load'?'Playlist loaded':action==='remove'?'Saved playlist deleted':'Settings saved')
  }
  const saved=panel('Saved playlists',sub('Reuse approved recordings without duplicating media. Loading a list replaces the saved order. During playback it waits for the current clip to finish.'))
  if(p.offer&&!p.policy)saved.append(button('Vote on the new approval',()=>cmd('offer',{id:p.offer})))
  const edit=panel('New playlist')
  function compose(item,focus=false){
   const name=input(item?.name),time=input(item?.time,'time')
   name.maxLength=80
   const order=(item?.ids||p.order).slice()
   const byId=new Map(p.clips.map(v=>[v.id,v]))
   const days=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((day,i)=>check(day,item?.days.includes(i)))
   const queue=el('div',null,'arScroll'),picker=el('select')
   const add=button('Add',()=>{if(picker.value)order.push(picker.value);update()})
   const clear=button('Clear selection',()=>{order.length=0;update()})
   const save=button('Save playlist',()=>cmd('save',{id:item?.id,name:name.value,ids:order,time:time.value,days:days.flatMap((d,i)=>checked(d)?[i]:[])}),'primary')
   function update(){
    queue.replaceChildren()
    const picked=new Set(order)
    picker.replaceChildren(...p.clips.filter(x=>!picked.has(x.id)).map(v=>new Option(v.name,v.id)))
    picker.disabled=add.disabled=!picker.options.length
    if(picker.disabled)picker.add(new Option('All recordings added',''))
    clear.disabled=!order.length
    save.disabled=!order.length||!!p.policy
    for(const [i,id] of order.entries()){
     const up=button('Up',()=>{[order[i-1],order[i]]=[id,order[i-1]];update()});up.disabled=!i
     queue.append(box(el('span',(i+1)+'. '+(byId.get(id)?.name||'Unavailable')),up,button('Remove',()=>{order.splice(i,1);update()})))
    }
   }
   update()
   edit.replaceChildren(el('h2',item?'Edit playlist':'New playlist'),field('Name',name),box(field('Start block at UTC (optional)',time)),box(...days),queue,
    box(field('Approved recording',picker),add),box(clear,save))
   if(p.policy)edit.append(sub('Turn off session automation to save changes.'))
   if(focus)name.focus()
  }
  for(const item of p.programs)saved.append(box(el('span',item.name+' · '+item.ids.length+' clips'+(item.time?' · '+item.time+' UTC':'')),
   button('Edit',()=>compose(item,true)),button('Load',()=>{if(confirm('Replace this playlist with '+item.name+'?'))return cmd('load',{id:item.id})}),
   button('Delete list',()=>{if(confirm('Delete just this saved list?'))return cmd('remove',{id:item.id})})))
  saved.append(button('New playlist',()=>compose(null,true)))
  compose()
  const blocks=check('Switch at scheduled blocks',p.policy?.blocks),vote=check('Run a viewer vote each clip',p.policy?.vote),games=check('Vote by game or series',p.policy?.games)
  const seconds=input(p.policy?.seconds||60,'number'),cooldown=input(p.policy?.cooldown||0,'number')
  if(p.closes)saved.append(sub('Vote closes at '+new Date(p.closes).toLocaleTimeString()+'. Close or apply early in Channel tools.'))
  const enable=button(p.policy?'Turn off automation':'Enable for this session',()=>cmd('automation',p.policy?{}:{blocks:checked(blocks),vote:checked(vote),games:checked(games),seconds:seconds.valueAsNumber,cooldown:cooldown.valueAsNumber}))
  const updateAutomation=()=>{
   enable.disabled=!p.policy&&!checked(blocks)&&!checked(vote)
   for(const node of [blocks.firstChild,vote.firstChild,seconds,cooldown])node.disabled=!!p.policy
   games.firstChild.disabled=!!p.policy||!checked(vote)
  }
  blocks.onchange=vote.onchange=updateAutomation
  updateAutomation()
  saved.append(el('h3','Session automation'),sub('Use a running, editable playlist. Blocks start at the next clip boundary. Ties and empty votes keep the schedule. Stop or restart clears automation.'),blocks,vote,games,
   box(field('Vote length (seconds)',seconds),field('Replay cooldown (hours)',cooldown)),
   enable)
  const layout=el('div',null,'arLayout')
  layout.append(saved,edit);content.replaceChildren(layout)
 }
 function eventEditor(o,review){
  const {event:e,pending,problem,connected}=o.youtube
  const section=el('details')
  section.open=!!e
  section.append(el('summary','YouTube event'+(e?' · '+e.status:'')))
  if(!connected)section.append(sub('Add YouTube OAuth credentials on the server to manage events.'))
  if(pending)section.append(sub('A YouTube request is in progress. Refresh Delivery for the result.'))
  if(problem)section.append(sub(problem))
  const act=async(action,question,data={})=>{
   if(question&&!confirm(question))return
   try{
    await api('youtube',{action,id:o.id,review,revision:e?.revision,confirm:!!question,...data})
    await delivery()
    tell('YouTube event status updated.')
   }catch(error){await delivery();throw error}
  }
  if(e){
   section.append(el('strong',e.title),sub(new Date(e.start).toLocaleString()+' – '+new Date(e.end).toLocaleString()+' · '+e.privacy+' · '+(e.bound?'Stream bound':'Unbound')+(e.repeat?' · Repeats every '+e.repeat+' days':'')))
   if(e.paused)section.append(sub('Automation paused after settings changed in Studio. Review the event before resuming.'))
   if(!e.video)section.append(sub('Creation unconfirmed. Check Studio before detaching or creating another event.'))
   if(e.video){
    const link=el('a','Open on YouTube')
    link.href='https://www.youtube.com/watch?v='+encodeURIComponent(e.video);link.target='_blank';link.rel='noopener noreferrer'
    section.append(link)
   }
   const actions=box(button('Detach',()=>act('detach','Stop managing this event and future repeats? The YouTube event will remain on the platform.')))
   if(connected&&e.video){
    actions.append(button('Check status',()=>act('refresh')))
    if(e.status==='live')actions.append(button('End event',()=>act('end','End this live YouTube event and stop repeats? The local publisher will continue.')))
    if(['ready','created'].includes(e.status)){
     if(!e.bound)actions.append(button('Retry binding',()=>act('bind','Connect this event to the matching YouTube stream?')))
     actions.append(button('Cancel event',()=>act('cancel','Delete this upcoming YouTube event and cancel future repeats?')))
    }
   }
   if(!pending)section.append(actions)
  }
  if(!connected||pending||e&&!['created','ready'].includes(e.status))return section
  const title=input(e?.title||o.preview.slice(0,100)),description=el('textarea')
  title.maxLength=100;description.maxLength=2000;description.value=e?.description||''
  const local=ms=>new Date(ms-new Date(ms).getTimezoneOffset()*60000).toISOString().slice(0,16)
  const start=input(local(e?.start||Date.now()+3600000),'datetime-local')
  const end=input(local(e?.end||Date.now()+7200000),'datetime-local')
  const privacy=el('select'),repeat=el('select'),kids=el('select')
  for(const v of ['private','unlisted','public'])privacy.add(new Option(v,v))
  for(const [label,value] of [['Once',0],['Daily',1],['Weekly',7]])repeat.add(new Option(label,value))
  for(const [label,value] of [['Select audience',''],['Made for kids','yes'],['Not made for kids','no']])kids.add(new Option(label,value))
  if(e){privacy.value=e.privacy;repeat.value=String(e.repeat);kids.value=e.kids?'yes':'no';kids.disabled=true}
  const submit=button(e?'Update event':'Schedule event',()=>{
   if(!kids.value||!start.value||!end.value)throw Error('Choose an audience and both times.')
   const data={title:title.value,description:description.value,start:new Date(start.value).toISOString(),end:new Date(end.value).toISOString(),privacy:privacy.value,repeat:Number(repeat.value),kids:kids.value==='yes'}
   return act(e?'update':'schedule',(e?'Update':'Create')+' a '+privacy.value+' YouTube event for '+o.name+'? '+title.value+' · '+new Date(data.start).toLocaleString()+' to '+new Date(data.end).toLocaleString()+'. '+repeat.selectedOptions[0].text+'. This authorizes automatic visibility during the window when sending, and completion at the end.',data)
  },'primary')
  section.append(sub('Use a dedicated reusable YouTube stream. Scheduling never starts the encoder. Start sending separately or use Autopilot. Times below are local. Repeats keep the same UTC time.'),
   field('Event title',title),field('Description',description),field('Starts',start),field('Ends',end),box(field('Visibility',privacy),field('Repeat',repeat)),field('Audience',kids),submit)
  return section
 }
 async function delivery(){
  const d=await api('desk')
  const send=async(action,data)=>{
   const result=await api('desk',{action,review:d.review,...data})
   await delivery()
   tell(action==='prepare'?result.created+' prepared · '+result.reused+' reused':'Destination saved.')
  }
  const settings=panel('Destination settings',sub('Preview for '+(d.preview||'your next recording')+'. Event names are private reminders. Apply platform labels and any manual fields in the destination dashboard.'),button('Refresh',refresh))
  if(!d.outputs.length)settings.append(sub('Connect a destination to choose video quality and configure delivery.'),link('Connect a destination','#destinations'))
  if(d.watching)settings.append(sub('Encore watches '+d.watching+'. Use a separate replay destination.'))
  const connected=Object.entries(d.channels).filter(([,id])=>id).map(([platform,id])=>platform+' · '+id)
  if(connected.length)settings.append(sub('Chat readers · '+connected.join(' / ')))
  if(d.locked)settings.append(sub('Stop playback and pause Autopilot to edit destination settings.'))
  for(const o of d.outputs){
   const prefix=input(o.prefix),event=input(o.event),rate=el('select')
   for(const [value,name] of [[0,'Original'],[2500,'Up to 720p · 2.5 Mbps'],[4500,'Up to 1080p · 4.5 Mbps']])rate.add(new Option(name,value))
   rate.value=String(o.rate)
   const compare=check('Compare receiver pictures with the playing recording',o.compare)
   const sync=check('Update my Twitch replay title and game ID automatically',o.sync)
   const title=el('strong',o.preview)
   const save=button('Save destination',()=>{
    if(checked(sync)&&!confirm('Update the Twitch account configured on this server whenever a replay airs? Check that it belongs to this destination.'))return
    return send('output',{id:o.id,rate:Number(rate.value),compare:checked(compare),prefix:prefix.value,event:event.value,sync:checked(sync)})
   })
   for(const n of [prefix,event,rate,save,sync.firstChild,compare.firstChild])n.disabled=d.locked
   settings.append(el('h3',o.slot+' · '+o.name),title,sub([o.category||'No category',o.gameId?'Game ID '+o.gameId:'Category unchanged',o.monitor?'Receiver configured':'No receiver check',o.metadata].join(' · ')),
    box(field('Title prefix',prefix),field('Event reminder',event)),field('Video quality',rate))
   if(o.monitor)settings.append(compare,sub('Uses extra CPU during receiver checks. Long delays, overlays and other edits can look like a different show.'))
   if(o.twitch)settings.append(o.ready||o.sync?sync:sub('Set Twitch user credentials on this host to enable title updates.'))
   settings.append(box(save,button('Copy saved title',async()=>{await navigator.clipboard.writeText(o.preview);tell('Copied.') })))
   if(o.youtube)settings.append(eventEditor(o,d.review))
  }
  const report=panel('Delivery history',sub('External heartbeat · '+d.pulse),sub('Times are local. Sender recovery and receiver samples are separate. Gaps between samples are unobserved. A sample alone cannot identify an episode.'))
  if(!d.saved)report.append(sub('History could not be saved. Check storage.'))
  if(!d.history.length)report.append(sub('History starts with your first broadcast. Local tests stay private.'))
  if(d.overnight.outputs.length){
   report.append(el('h3','Last 12 hours'))
   if(d.overnight.restarted||d.overnight.truncated)report.append(sub('Partial history. A restart or the history limit interrupted coverage.'))
   for(const item of d.overnight.outputs)report.append(sub('Output '+item.slot+' · '+item.interruptions+' interruptions · '+item.recoveries+' recoveries · '+duration(item.recoveredMs/1000)+' in recovered outages · '+item.warnings+' warnings · '+(item.lastSample?'last clean sample '+new Date(item.lastSample).toLocaleTimeString():'no clean receiver sample')))
  }
  const log=el('div',null,'arScroll')
  for(const row of d.history){
   const detail=row.outageMs!=null?' · interrupted for '+duration(row.outageMs/1000):row.afterMs!=null?' · '+duration(row.afterMs/1000)+' after sender start':''
   log.append(sub(new Date(row.at).toLocaleString()+(row.slot?' · Output '+row.slot:'')+' · '+row.status+detail))
  }
  report.append(log,button('Download history',()=>{
   const link=el('a')
   link.href=URL.createObjectURL(new Blob([JSON.stringify({overnight:d.overnight,history:d.history},null,2)],{type:'application/json'}))
   link.download='delivery-history.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)
  }),el('h3','Prepared versions'),sub('Each quality is encoded once for the approved catalog and shared across destinations. Allow roughly 160 kbps extra per output for audio. Prepare versions before switching. Edits and votes switch every quality together. Live input, standby and position resume are unavailable.'))
  for(const v of d.variants){
   const prepare=button('Prepare '+v.rate+' kbps',async()=>{
    tell('Preparing and checking versions. This can take a while.')
    await send('prepare',{rate:v.rate})
   })
   prepare.disabled=!d.canPrepare||!v.total
   report.append(sub(v.prepared+' of '+v.total+' ready · '+size(v.bytes)+' stored · about '+size(v.estimate)+' for the full playlist'),prepare)
  }
  const layout=el('div',null,'arLayout')
  layout.append(settings,report);content.replaceChildren(layout)
 }
 let chatTimer
 async function chat(){
  const d=await api('chat')
  const act=async(action,data={})=>{await api('desk',{action,...data});await chat()}
  const controls=panel('Combined chat',sub('Connect Twitch, Kick or YouTube in Channel tools. Start reading to connect TikTok. Replies require a configured destination. Only the latest 150 messages are kept in memory. Hiding someone here leaves public chat and voting unchanged.'),link('Open Channel tools','#channelTools'),
   box(button(d.reading?'Stop and clear':'Start reading',()=>act('listen',{enabled:!d.reading})),button('Clear messages',()=>act('clear'))))
  const readers=sub(''),list=el('div',null,'arScroll')
  const composer=el('div')
  if(d.reading)controls.append(box(button(d.tiktok?'Disconnect TikTok':'Connect TikTok',async()=>{
   await api('chat',{action:'tiktok',enabled:!d.tiktok})
   await chat()
  })),sub('TikTok uses TikFinity Desktop on the server. Connect or disconnect to reset the local chat list. Replies use a configured Streamer.bot action.'))
  controls.append(readers,composer,list)
  function compose(m,data){
   const targets=[m,...data.messages.filter(x=>x.platform!==m.platform)].filter(x=>x.reply)
   const rooms=new Map()
   for(const target of targets)if(!rooms.has(target.platform))rooms.set(target.platform,target)
   const picker=el('select'),draft=el('textarea'),hint=sub('')
   for(const [platform] of rooms)picker.add(new Option(platform+(platform===m.platform?' · reply':' · new message'),platform))
   function explain(){
    hint.textContent=picker.value===m.platform?'Reply in the original chat. A mention is used when a thread is unavailable.':'Only your text will be posted in the selected room. The original message stays here.'
   }
   picker.onchange=explain;explain()
   const send=button('Send',async()=>{
    const target=rooms.get(picker.value),text=draft.value.trim()
    if(!text)throw Error('Write a message first.')
    if(!confirm('Post to '+target.platform+(target===m?' in reply to '+m.user:'')+'?\n\n'+text))return
    const result=await api('chat',{action:'reply',session:data.session,requestId:crypto.randomUUID(),confirm:true,id:m.id,target:target.id,platform:target.platform,text})
    composer.replaceChildren()
    tell(target.platform+' · '+result.status)
   },'primary')
   composer.replaceChildren(el('strong',m.platform+' · '+m.user),sub(m.text),field('Send to',picker),hint,field('Your message',draft),box(send,button('Cancel',()=>composer.replaceChildren())))
   draft.focus()
  }
  content.replaceChildren(controls)
  let previous=''
  function paint(data){
   readers.textContent=Object.entries(data.chat).map(([k,v])=>k+' · '+(v||'off')).join('  /  ')+' · '+data.muted+' hidden'
   const key=data.messages.length+'-'+data.messages[0]?.id
   if(previous===key)return
   previous=key
   const canReply=data.messages.some(m=>m.reply)
   list.replaceChildren(...data.messages.map(m=>{
    const line=box(el('span',new Date(m.at).toLocaleTimeString()+' · '+m.platform+' · '+m.user+' — '+m.text))
    if(canReply)line.append(button(m.reply?'Reply':'Write in another chat',()=>compose(m,data)))
    line.append(button('Hide locally',()=>act('mute',{id:m.id})))
    return line
   }))
   if(!data.messages.length)list.append(sub(data.reading?'Waiting for messages.':'Reading is off.'))
  }
  paint(d)
  async function poll(){
   if(!controls.isConnected||location.hash!=='#archive'||tab!=='Chat')return
   try{
    const data=await api('chat')
    if(!controls.isConnected)return
    if(data.reading!==d.reading||data.tiktok!==d.tiktok||data.session!==d.session){
     if(busy){chatTimer=setTimeout(poll,3000);return}
     return run(chat)
    }
    paint(data)
   }catch{readers.textContent='Chat unavailable. Retrying…'}
   chatTimer=setTimeout(poll,3000)
  }
  clearTimeout(chatTimer)
  chatTimer=setTimeout(poll,3000)
 }
 function route(){
  if(location.hash==='#archive')run(refresh)
  else{pauseMedia();clearTimeout(chatTimer)}
 }
 window.addEventListener('hashchange',route)
 window.addEventListener('workspacechange',()=>{if(location.hash!=='#archive'){pauseMedia();clearTimeout(chatTimer)}})
 route()
})()
