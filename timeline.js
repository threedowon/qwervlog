'use strict';
// One timeline for all cuts. Keep compressed frames until the dialog closes,
// but decode only a small sliding window, including across clip boundaries.
let previewTimeline=null;
function dropTimeline(){previewTimeline=null;}
function checkPreview(){
 if(cancelled||document.hidden||!$('sequencePreview').open)throw Error('미리보기를 중단했어요.');
}
async function buildTimeline(plan){
 const frames=[],ends=[],total=plan.reduce((n,s)=>n+s.seconds,0);
 const width=total<=15?540:total<=38?396:288;
 const budget=56*1024*1024,target=budget/Math.max(1,Math.ceil(total*30));
 let bytes=0,seconds=0,quality=.85;
 const scratch=document.createElement('canvas');
 scratch.width=width;scratch.height=width*16/9;
 const c=scratch.getContext('2d');
 const oldWidth=canvas.width,oldHeight=canvas.height;
 canvas.style.visibility='hidden';
 canvas.width=width;canvas.height=scratch.height;
 try{
  for(const [index,original] of plan.entries()){
   checkPreview();
   const s={...original},clip=s.clip,offset=s.start||0;
   const media=await prepareClip(clip);
   try{
    if(media.duration!=null){
     const issue=durationIssue(clip,media.duration);
     if(issue)mediaChecks.set(clip,issue);
     s.seconds=Math.min(s.seconds,media.duration-offset);
    }
    if(!(s.seconds>0))throw Error('영상 길이를 확인해 주세요.');
    const end=Math.round((seconds+s.seconds)*30),first=frames.length;
    const video=media.position?await media.frame(0):null;
    for(let i=first;i<end;i++){
     checkPreview();
     const t=offset+Math.max(0,i/30-seconds);
     const k=Math.min(clip.frames.length-1,Math.floor(t/clip.seconds*clip.frames.length));
     if(video){
      await seekDecodedFrame(video,t,()=>cancelled||document.hidden);
      if(i===first)await paintFirstFrame(video,scratch,t);
      else{
       const scale=Math.max(width/video.videoWidth,scratch.height/video.videoHeight);
       const w=width/scale,h=scratch.height/scale;
       c.drawImage(video,(video.videoWidth-w)/2,(video.videoHeight-h)/2,w,h,0,0,width,scratch.height);
      }
      drawSequenceFrame(scratch,media.photos,s,k,[0,0,width,scratch.height]);
     }else drawSequenceFrame(await media.frame(k),media.photos,s,k,media.bounds);
     if((i-first)%5===0)$('sequenceProgress').textContent='미리보기 준비 중 · '+(index+1)+' / '+plan.length+'컷 · '+Math.floor(i/(30*total)*100)+'%';
     // Lower preview JPEG quality early if this scene would exhaust the timeline.
     const encode=()=>new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
     let blob=await encode();
     if(blob&&blob.size>target&&quality>.52){
      quality=Math.max(.52,quality-.12);
      blob=await encode();
     }else if(blob&&blob.size<target*.65)quality=Math.min(.85,quality+.015);
     if(!blob||bytes+blob.size>budget)return null;
     bytes+=blob.size;frames.push(blob);
    }
    seconds+=s.seconds;
    ends.push({end,label:(s.intro?'오프닝':'본편')+' · '+(index+1)+' / '+plan.length+' 컷'});
   }finally{media.dispose?.();}
  }
  checkPreview();
  return {frames,ends};
 }finally{
  scratch.width=scratch.height=0;
  canvas.width=oldWidth;canvas.height=oldHeight;canvas.style.visibility='';
 }
}
async function playTimeline({frames,ends}){
 const windowSize=6,cache=new Map();
 function load(i){
  if(!cache.has(i)){
   const url=URL.createObjectURL(frames[i]);
   const task=image(url).then(async img=>{if(img.decode)await img.decode();return img;}).finally(()=>URL.revokeObjectURL(url));
   task.catch(()=>{});cache.set(i,task);
  }
  return cache.get(i);
 }
 function release(i){cache.get(i).then(img=>{img.src='';},()=>{});cache.delete(i);}
 const tick=()=>new Promise(resolve=>requestAnimationFrame(resolve));
 try{
  await Promise.all(frames.slice(0,windowSize).map((_,i)=>load(i)));
  let start=await tick(),now=start,last=-1,cut=0;
  while(true){
   checkPreview();
   const i=Math.floor((now-start)*.03);
   if(i>=frames.length)break;
   if(i!==last){
    for(const j of cache.keys())if(j<i)release(j);
    for(let j=i;j<Math.min(frames.length,i+windowSize);j++)load(j);
    const img=await load(i);checkPreview();
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    if(last<0||i>=ends[cut].end){
     while(i>=ends[cut].end)cut++;
     $('sequenceProgress').textContent=ends[cut].label;
    }
    last=i;
   }
   now=await tick();
  }
 }finally{for(const i of cache.keys())release(i);}
}
async function continuousPreview(plan){
 if(!previewTimeline)previewTimeline=await buildTimeline(plan);
 if(!previewTimeline)return false;
 await playTimeline(previewTimeline);
 $('sequenceProgress').textContent=clips.some(c=>mediaChecks.get(c))?'길이가 부족한 컷은 원래 속도로만 재생했어요.':'모든 컷을 재생했어요.';
 return true;
}
