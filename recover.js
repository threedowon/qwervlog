'use strict';
// Reindex complete, single-track fragmented camera MP4s. Never write back to
// IndexedDB. Only read metadata into JS memory and reuse slices of encoded data.
async function flattenRecording(file){
 if(!file?.type?.includes('mp4')||file.size>128*1024*1024)return null;
 const check=ok=>{if(!ok)throw Error('Unsupported recording layout');};
 const read=async(p,n)=>new Uint8Array(await file.slice(p,p+n).arrayBuffer());
 const u=(b,p)=>new DataView(b.buffer,b.byteOffset,b.length).getUint32(p);
 const tag=(b,p)=>String.fromCharCode(...b.subarray(p+4,p+8));
 const ints=(...values)=>{const b=new Uint8Array(4*values.length),v=new DataView(b.buffer);values.forEach((x,i)=>v.setUint32(i*4,x));return b;};
 const box=(name,...parts)=>new Blob([ints(8+parts.reduce((s,b)=>s+(b.size??b.length),0)),new TextEncoder().encode(name),...parts]);
 function children(b){
  const list=[];
  for(let p=8;p<b.length;){const n=u(b,p);check(n>=8&&p+n<=b.length);list.push(b.subarray(p,p+n));p+=n;}
  return list;
 }
 function one(b,name){const list=children(b).filter(a=>tag(a,0)===name);check(list.length===1);return list[0];}
 const replace=(b,name,value)=>box(tag(b,0),...children(b).filter(a=>tag(a,0)!=='mvex').map(a=>tag(a,0)===name?value:a));
 const atoms=[];
 for(let p=0;p<file.size;){
  const h=await read(p,8),n=u(h,0),type=tag(h,0);
  check(n>=8&&p+n<=file.size&&atoms.length<512);
  atoms.push({p,n,type});p+=n;
 }
 if(!atoms.some(a=>a.type==='moof'))return null;
 const metadata=a=>{check(a&&a.n<1024*1024);return read(a.p,a.n);};
 const moov=await metadata(atoms.find(a=>a.type==='moov')),trak=one(moov,'trak'),mdia=one(trak,'mdia'),minf=one(mdia,'minf'),stbl=one(minf,'stbl');
 const trex=one(one(moov,'mvex'),'trex'),mv=one(moov,'mvhd'),tk=one(trak,'tkhd'),md=one(mdia,'mdhd');
 check(u(one(mdia,'hdlr'),16)===0x76696465&&u(one(stbl,'stsz'),16)===0&&!children(trak).some(a=>tag(a,0)==='edts'));
 const sizes=[],times=[],keys=[],offsets=[],payload=[];
 let ticks=0,bytes=0,signed=false;
 for(const [i,a] of atoms.entries()){
  if(a.type!=='moof')continue;
  const data=atoms[i+1];check(data?.type==='mdat');
  const traf=one(await metadata(a),'traf'),tf=one(traf,'tfhd'),run=one(traf,'trun'),dt=one(traf,'tfdt');
  const flags=u(tf,8)&0xffffff,f=u(run,8)&0xffffff,count=u(run,12);
  check(!(flags&1)&&u(tf,12)===u(trex,12)&&count>0&&count+sizes.length<=5000);
  check((dt[8]===0||u(dt,12)===0)&&Math.abs(u(dt,dt[8]?16:12)-ticks)<=1);
  let p=16;
  const next=()=>{p+=4;return u(tf,p-4);};
  if(flags&2)check(next()===1);
  const duration=flags&8?next():u(trex,20),size=flags&16?next():u(trex,24),def=flags&32?next():u(trex,28);
  p=16;
  const take=()=>{p+=4;return u(run,p-4);};
  const start=f&1?a.p+take():data.p+8,first=f&4?take():def;
  check(start===data.p+8);
  let length=0;
  for(let j=0;j<count;j++){
   const d=f&256?take():duration,n=f&512?take():size,s=f&1024?take():j?def:first;
   check(d&&n);times.push(d);sizes.push(n);ticks+=d;length+=n;
   if(!(s&65536))keys.push(sizes.length);
   offsets.push(f&2048?take():0);if(run[8]===1)signed=true;
  }
  check(length===data.n-8);bytes+=length;payload.push(file.slice(start,start+length));
 }
 const scale=b=>u(b,b[8]?28:20),movieTicks=Math.round(ticks*scale(mv)/scale(md));
 check(keys[0]===1&&movieTicks>0&&movieTicks<2**32&&ticks<2**32);
 function setDuration(b,at,t){const v=new DataView(b.buffer,b.byteOffset,b.length);if(b[8])v.setBigUint64(at+8,BigInt(t));else v.setUint32(at,t);}
 setDuration(md,24,ticks);setDuration(mv,24,movieTicks);setDuration(tk,28,movieTicks);
 const ftyp=await metadata(atoms.find(a=>a.type==='ftyp'));
 const table=(name,values,version=0)=>box(name,ints(version<<24,values.length,...values.flat()));
 const tables=[one(stbl,'stsd'),table('stts',times.map(t=>[1,t])),table('stss',keys),
  box('stsc',ints(0,1,1,sizes.length,1)),box('stsz',ints(0,0,sizes.length,...sizes)),table('stco',[ftyp.length+8])];
 if(offsets.some(Boolean))tables.push(table('ctts',offsets.map(t=>[1,t]),signed?1:0));
 const index=replace(moov,'trak',replace(trak,'mdia',replace(mdia,'minf',replace(minf,'stbl',box('stbl',...tables)))));
 return new Blob([ftyp,ints(bytes+8),new TextEncoder().encode('mdat'),...payload,index],{type:'video/mp4'});
}

// Only use a replacement after the browser has decoded it and verified its length.
async function openRecording(blob,seconds,abort=()=>cancelled,passive=false){
 const original=await loadVideoFile(blob,abort,passive);
 if(original.video.duration>=seconds-.15||!blob.type?.includes('mp4'))return original;
 let retry;
 try{
  const flat=await flattenRecording(blob);
  if(flat&&!abort()){
   retry=await loadVideoFile(flat,abort,passive);
   if(retry.video.duration>original.video.duration+.05&&retry.video.duration<=seconds+.15){
    original.dispose();return retry;
   }
  }
 }catch(e){if(abort()){original.dispose();throw e;}}
 retry?.dispose();return original;
}
