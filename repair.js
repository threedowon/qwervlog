'use strict';
// Results follow the clip object across sorting. No diagnostic state is persisted.
const mediaChecks=new WeakMap();
let scanning=false,scanVersion=0;
function durationIssue(clip,seconds){
 if(!Number.isFinite(seconds)||seconds<=0)return '영상 읽기 오류';
 return seconds<clip.seconds-.15?'길이 부족 · 설정 '+Number(clip.seconds.toFixed(2))+'초 / 파일 '+Number(seconds.toFixed(2))+'초':'';
}
function showIssue(item,clip){
 const issue=mediaChecks.get(clip);
 item.classList.toggle('needsRepair',!!issue);
 const row=item.querySelector('.repairRow');
 row.hidden=!issue;row.firstChild.textContent=issue||'';
}
function addRepairRow(item,clip,i){
 const row=document.createElement('div'),label=document.createElement('span'),pick=document.createElement('button');
 row.className='repairRow';pick.type='button';pick.textContent='다시 가져오기';pick.disabled=busy;
 pick.setAttribute('aria-label',(i+1)+'번 컷 원본 다시 가져오기');
 pick.onclick=()=>{
  if(busy)return;
  const input=$('repairUpload');input.value='';
  input.onchange=()=>{const file=input.files[0];input.value='';if(file)void replaceVideo(clip,file);};
  input.click();
 };
 const swap=document.createElement('button');
 swap.type='button';swap.className='replaceClip';swap.disabled=busy;
 swap.title='영상 다시 가져오기';
 swap.setAttribute('aria-label',(i+1)+'번 컷 영상 교체');
 swap.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h17m-4-4 4 4-4 4M21 16H4m4 4-4-4 4-4"/></svg>';
 swap.onclick=pick.onclick;
 item.insertBefore(swap,item.querySelector('.modifyClip'));
 row.append(label,pick);item.append(row);showIssue(item,clip);
}
function canScan(){return !busy&&!$('galleryScreen').hidden&&!document.hidden;}
function checkSummary(){
 const summary=$('checkSummary');
 const media=clips.filter(c=>c.playbackBlob||c.sourceBlob);
 const checked=media.filter(c=>mediaChecks.has(c)).length;
 const count=media.filter(c=>mediaChecks.get(c)).length;
 summary.hidden=checked===media.length&&!count;
 summary.textContent=checked<media.length?'영상 확인 중 · '+checked+' / '+media.length:
  count?'원본 확인이 필요한 컷이 '+count+'개 있어요. 문구와 순서는 유지돼요.':'';
}
async function scanGallery(){
 if(scanning||!canScan())return;
 scanning=true;checkSummary();
 try{
  while(canScan()){
   const clip=clips.find(c=>(c.playbackBlob||c.sourceBlob)&&!mediaChecks.has(c));
   if(!clip)break;
   const version=scanVersion;
   let source,issue;
   try{
    const abort=()=>version!==scanVersion||!canScan();
    source=clip.playbackBlob?await openRecording(clip.playbackBlob,clip.seconds,abort):await loadVideoFile(clip.sourceBlob,abort);
    issue=durationIssue(clip,source.video.duration);
   }catch{issue='영상 읽기 오류';}
   finally{source?.dispose();}
   if(version!==scanVersion||!canScan()||!clips.includes(clip))continue;
   mediaChecks.set(clip,issue);checkSummary();
   const item=Array.from($('clips').children).find(n=>n.dataset.id===String(clip.id));
   if(item)showIssue(item,clip);
  }
 }finally{scanning=false;}
}
function requireCompleteStory(){
 const bad=clips.flatMap((clip,i)=>mediaChecks.get(clip)?[i+1]:[]);
 if(bad.length)throw Error(bad.join(', ')+'번 컷을 확인해 주세요. 표시된 컷에서 다시 가져오기를 눌러 주세요.');
}
async function replacementMedia(clip,file){
 if(file.size>300*1024*1024)throw Error('300MB 이하의 영상을 선택해 주세요.');
 const source=await openRecording(file,clip.seconds);
 const frames=[],next={...clip,frames,photoIndices:undefined,sourceBounds:undefined};
 const v=source.video,d=v.duration;
 const sample=!clip.sourceBlob&&(clip.mode==='timelapse'&&d>clip.seconds+.15||Math.abs(v.videoWidth/v.videoHeight-9/16)>.001);
 try{
  const issue=durationIssue(clip,d);
  if(issue)throw Error(issue+' · 더 긴 원본을 선택해 주세요.');
  const count=sample?Math.round(clip.seconds*VIDEO_FPS):3;
  const span=clip.mode==='timelapse'?d:Math.min(d,clip.seconds);
  for(let i=0;i<count;i++){
   await seekDecodedFrame(v,sample?span*i/count:span*[.1,.5,.9][i],()=>cancelled);
   frames.push(snapshot(v));
   if(sample)status('교체 영상 준비 중 · '+Math.round((i+1)/count*100)+'%');
  }
  next.width=v.videoWidth;next.height=v.videoHeight;
 }finally{
  source.dispose();
  if(snapshotCanvas){snapshotCanvas.width=snapshotCanvas.height=0;snapshotCanvas=null;}
 }
 if(clip.sourceBlob){next.sourceBlob=file;next.filename=file.name;}
 else if(sample){
  delete next.playbackBlob;
  next.width=VIDEO_WIDTH;next.height=VIDEO_HEIGHT;next.fps=VIDEO_FPS;
  next.photoIndices=photoIndicesFor(next);
  // Keep the sampled frames if the device cannot encode a full-length movie.
  try{const encoded=await makeCleanBackup(next);compactRecording(next,encoded);}
  catch(e){if(cancelled||document.hidden)throw e;}
 }else next.playbackBlob=file;
 if(!sample)next.photoIndices=[0,1,2];
 return next;
}
async function replaceVideo(clip,file){
 if(busy||!clips.includes(clip))return;
 cancelled=false;lock(true);stopLive();selectionRenderToken++;
 status('원본 영상을 확인하고 있어요…');
 try{
  const next=await replacementMedia(clip,file),index=clips.indexOf(clip);
  if(cancelled||index<0)throw Error('교체를 취소했어요.');
  if(!clipStore)throw Error('브라우저 보관함을 열 수 없어요.');
  const story=clips.slice();story[index]=next;
  try{await clipStore.save(story,next.id);}
  catch(e){throw Error(e.name==='QuotaExceededError'?'저장 공간이 부족해요.':'기기에 저장할 수 없어요.');}
  clips[index]=next;selected=index;$('downloadArea').hidden=true;
  status((index+1)+'번 영상을 교체했어요. 순서와 문구는 그대로예요.');
  await select(index).catch(()=>status('교체했어요. 컷을 눌러 미리보기를 확인해 주세요.'));
 }catch(e){status(e.message+' 기존 컷은 유지했어요.');}
 finally{lock(false);}
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void scanGallery();});
