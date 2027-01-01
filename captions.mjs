// Zero-dependency Closed-Caption / Transcript Sidecar Engine (.vtt & .srt).
// Converts SubRip (.srt) or WebVTT (.vtt) into sanitized WebVTT + structured cues
// for live synchronized captions on /watch, OBS overlays (/watch?overlay=1), and searchable transcripts.

const MAX_CAPTION_BYTES=2*1024*1024
// Canonical times can add hours and spaces to each short WebVTT timestamp.
// Allow that expansion on disk without increasing the upload limit.
export const MAX_VTT_BYTES=3*1024*1024

function parseTimestamp(raw){
 const m=/^(?:(\d{1,6}):)?([0-5]\d):([0-5]\d)[.,](\d{3})$/.exec(String(raw||'').trim())
 if(!m)return null
 const h=Number(m[1]||0),min=Number(m[2]),sec=Number(m[3]),ms=Number(m[4])
 return +(h*3600+min*60+sec+ms/1000).toFixed(3)
}

function formatVttTime(sec){
 const totalMs=Math.max(0,Math.round(Number(sec||0)*1000))
 const h=Math.floor(totalMs/3600000)
 const m=Math.floor((totalMs%3600000)/60000)
 const s=Math.floor((totalMs%60000)/1000)
 const ms=totalMs%1000
 return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}.${String(ms).padStart(3,'0')}`
}

function sanitizeLine(line){
 return String(line||'')
  .replace(/<[^<>]*>/g,'')
  .replace(/[<\u0000\r\n]/g,' ')
  .replaceAll('-->','→')
  .trim()
}

export function parseCaptionReport(raw,{stored=false}={}){
 const str=String(raw||'')
 if(Buffer.byteLength(str,'utf8')>(stored?MAX_VTT_BYTES:MAX_CAPTION_BYTES))throw Error(stored?'Stored captions exceed 3 MB.':'Caption file must be under 2 MB.')
 if(!str.trim())throw Error('Caption file is empty.')
 const blocks=str.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').split(/\n[ \t]*\n+/)
 const cues=[]
 let skipped=0
 for(const block of blocks){
  const lines=block.trim().split('\n').map(l=>l.trim()).filter(Boolean)
  if(!lines.length)continue
  if(/^(?:NOTE|STYLE|REGION)(?:\s|$)/i.test(lines[0]))continue
  let timeIdx=lines.findIndex(l=>l.includes('-->'))
  if(timeIdx<0){
   if(!/^WEBVTT\b/i.test(lines[0]))skipped++
   continue
  }
  while(timeIdx<lines.length){
   const parts=lines[timeIdx].split('-->')
   const startSec=parseTimestamp(parts[0])
   const endSec=parseTimestamp(parts[1].trim().split(/\s+/,1)[0])
   let next=timeIdx+1
   while(next<lines.length&&!/^(?:\d{1,6}:)?\d{2}:\d{2}[.,]\d{3}\s*-->/.test(lines[next]))next++
   const text=lines.slice(timeIdx+1,next).map(sanitizeLine).filter(Boolean).join(' ')
   if(parts.length!==2||startSec===null||endSec===null||endSec<=startSec||!text)skipped++
   else cues.push({startSec,endSec,text})
   timeIdx=next
  }
 }
 if(!cues.length)throw Error('No valid .vtt or .srt caption cues found.')
 cues.sort((a,b)=>a.startSec-b.startSec)
 const warnings=skipped?[`Skipped ${skipped} invalid or empty caption block${skipped===1?'':'s'}.`]:[]
 return {cues,skipped,warnings}
}

export function parseCaptions(raw){
 return parseCaptionReport(raw,{stored:true}).cues
}

export function toWebVtt(cues=[]){
 const out=['WEBVTT','']
 for(const c of cues){
  out.push(`${formatVttTime(c.startSec)} --> ${formatVttTime(c.endSec)}`)
  out.push(sanitizeLine(c.text))
  out.push('')
 }
 const vtt=out.join('\n')
 if(Buffer.byteLength(vtt,'utf8')>MAX_VTT_BYTES)throw Error('Stored captions exceed 3 MB.')
 return vtt
}

export function activeCaptionAt(cues=[],elapsedSec=0){
 const t=Number(elapsedSec||0)
 for(const c of cues){
  if(t>=c.startSec&&t<=c.endSec)return c
  if(c.startSec>t)break
 }
 return null
}
