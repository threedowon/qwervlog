'use strict';
// A resolved play() or seek can precede the first drawable video frame on iOS.
// Check alpha, never brightness: an intentionally black scene is valid.
async function paintFirstFrame(video,surface,position=0,abort=()=>cancelled||document.hidden){
 const c=surface.getContext('2d'),w=surface.width,h=surface.height;
 for(let attempt=0;attempt<30;attempt++){
  if(abort())throw Error('영상 준비를 중단했어요.');
  if(video.error)break;
  if(attempt===6||attempt===15){
   // Some recordings start between frame timestamps. Probe the next sample
   // on the paused decoder; playback itself will still start at position.
   await seekDecodedFrame(video,position+(attempt===6?1/30:.1),abort);
  }
  if(!video.seeking&&video.readyState>=2&&video.videoWidth&&video.videoHeight){
   c.clearRect(0,0,w,h);
   try{
    const scale=Math.max(w/video.videoWidth,h/video.videoHeight);
    const sw=w/scale,sh=h/scale;
    c.drawImage(video,(video.videoWidth-sw)/2,(video.videoHeight-sh)/2,sw,sh,0,0,w,h);
    if(c.getImageData(w>>1,h>>1,1,1).data[3]===255)return;
   }catch(e){if(e.name!=='InvalidStateError')throw e;}
  }
  await new Promise(resolve=>setTimeout(resolve,16));
 }
 throw Error('첫 화면을 읽지 못했어요. 해당 컷의 원본을 확인해 주세요.');
}
async function primeSegment(media,segment,index,position){
 if(media.staged){
  const surface=media.staged;
  drawSequenceFrame(surface,media.photos,segment,index,[0,0,surface.width,surface.height]);
  media.staged=null;surface.width=surface.height=0;
  await media.start(position,segment.playbackRate||1);
  return;
 }
 const source=await media.frame(index);
 if(!source||!('videoWidth' in source)){
  await media.start?.(position,segment.playbackRate||1);
  drawSequenceFrame(source,media.photos,segment,index,media.bounds);
  return;
 }
 const surface=document.createElement('canvas');
 surface.width=canvas.width;surface.height=canvas.height;
 try{
  if(position)await seekDecodedFrame(source,position,()=>cancelled);
  await paintFirstFrame(source,surface,position);
  await media.start(position,segment.playbackRate||1);
  if(cancelled||document.hidden)throw Error('영상 준비를 중단했어요.');
  drawSequenceFrame(surface,media.photos,segment,index,[0,0,surface.width,surface.height]);
 }finally{surface.width=surface.height=0;}
}

// Preview only: keep one paused decoder and its verified frame until the cut.
// A failed speculative read falls back to normal loading at the boundary.
async function stagePreviewFrame(media,segment,abort){
 const source=await media.frame(0);
 if(!source||!('videoWidth' in source)||abort())return;
 const surface=document.createElement('canvas');
 surface.width=canvas.width;surface.height=canvas.height;
 const dispose=media.dispose?.bind(media);
 media.dispose=()=>{surface.width=surface.height=0;dispose?.();};
 const position=segment.start||0;
 if(position)await seekDecodedFrame(source,position,abort);
 await paintFirstFrame(source,surface,position,abort);
 if(abort())throw Error('미리보기를 중단했어요.');
 if(Math.abs(source.currentTime-position)>.002)await seekDecodedFrame(source,position,abort);
 media.staged=surface;
}
