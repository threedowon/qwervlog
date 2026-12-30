const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function setup(size=100){
 let time=0,active=0,opened=0,urls=0,peak=0,frame;
 const drawn=[],nodes={sequencePreview:{open:true},sequenceProgress:{}};
 const clips=Array.from({length:8},(_,id)=>({id,seconds:1,frames:['a']}));
 const plan=clips.map((clip,i)=>({clip,intro:i<2,seconds:1}));
 const c=vm.createContext({clips,mediaChecks:new WeakMap(),cancelled:false,$:id=>nodes[id],document:{hidden:false,createElement:()=>({getContext:()=>({drawImage(){}})})},
 canvas:{width:1080,height:1920,style:{},toBlob(fn){fn({size,frame})}},ctx:{drawImage(img){assert.equal(active,0);drawn.push(img.frame);}},
 requestAnimationFrame(cb){time+=1000/60;cb(time);},URL:{createObjectURL(blob){peak=Math.max(peak,++urls);return blob;},revokeObjectURL(){urls--;}},
 image:async blob=>({frame:blob.frame,async decode(){}}),durationIssue:()=>'',paintFirstFrame:async()=>{},seekDecodedFrame:async(v,t)=>{v.currentTime=t;},
 prepareClip:async clip=>{assert.equal(active++,0);opened++;const video={videoWidth:1080,videoHeight:1920};return {position:()=>video.currentTime,duration:1,frame:async()=>video,dispose(){active--;}};},
 drawSequenceFrame(src,photos,seg){frame=seg.clip.id;}});
 vm.runInContext(fs.readFileSync('timeline.js','utf8'),c);
 return {c,plan,drawn,stats:()=>({active,opened,urls,peak})};
}
test('eight one-second cuts share one clock, no source open during playback, replay reuses frames',async()=>{
 const {c,plan,drawn,stats}=setup();assert.ok(await c.continuousPreview(plan));
 assert.deepEqual([...new Set(drawn)],[0,1,2,3,4,5,6,7]);
 for(let i=0;i<8;i++)assert.equal(drawn.filter(n=>n===i).length,30);
 assert.ok(await c.continuousPreview(plan));assert.deepEqual(stats(),{active:0,opened:8,urls:0,peak:6});
 c.dropTimeline();await c.continuousPreview(plan);assert.equal(stats().opened,16);
});
test('budget fallback and cancellation restore 1080p canvas and free decoders',async()=>{
 const {c,plan,stats}=setup(60*1024*1024);assert.equal(await c.continuousPreview(plan),false);
 c.cancelled=true;await assert.rejects(c.continuousPreview(plan),/중단/);
 assert.equal(c.canvas.width,1080);assert.equal(c.canvas.height,1920);assert.equal(c.canvas.style.visibility,'');assert.equal(stats().active,0);
});

test('detailed frames adapt to the byte budget without dropping cuts',async()=>{
 const {c,plan,drawn}=setup();
 let quality;
 c.canvas.toBlob=(done,type,q)=>{quality=q;done({size:q*310000});};
 assert.ok(await c.continuousPreview(plan));
 assert.ok(quality<.85);
 assert.equal(drawn.length,240);
});
