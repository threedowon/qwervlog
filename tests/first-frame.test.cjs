const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const js=fs.readFileSync('first-frame.js','utf8');
function harness(delay){
 let alpha=0,tries=0;
 const log=[];
 const ctx={clearRect(){alpha=0;},drawImage(){if(++tries>delay)alpha=255;},getImageData(){return {data:[0,0,0,alpha]};}};
 const surface={getContext:()=>ctx};
 const video={videoWidth:1080,videoHeight:1920,readyState:2};
 const media={frame:async()=>video,start:async pos=>log.push(['play',pos])};
 const c=vm.createContext({document:{createElement(){tries=0;return surface;}},canvas:{width:1080,height:1920},cancelled:false,setTimeout:fn=>fn(),seekDecodedFrame:async(v,t)=>log.push(['seek',t]),drawSequenceFrame(s,photos,seg,i,bounds){assert.equal(s,surface);assert.equal(alpha,255);assert.equal(bounds[2],1080);log.push(['draw',seg.id]);}});
 vm.runInContext(js,c);return {c,log,media,surface};
}
test('eight one-second cuts wait through transparent frames and keep black video',async()=>{
 const {c,log,media,surface}=harness(3);
 for(let i=0;i<8;i++)await c.primeSegment(media,{id:i,seconds:1},0,0);
 assert.equal(log.length,16);assert.equal(surface.width,0);
 for(let i=0;i<8;i++)assert.deepEqual(log.slice(i*2,i*2+2),[['play',0],['draw',i]]);
});
test('late sample does not change playback start',async()=>{
 const {c,media,log}=harness(7);await c.primeSegment(media,{id:1},0,0);
 assert.deepEqual(log,[['seek',1/30],['play',0],['draw',1]]);
});
test('never publish transparent or cancelled first frames',async()=>{
 const {c,media,log,surface}=harness(99);await assert.rejects(c.primeSegment(media,{},0,0),/첫 화면/);
 assert.equal(surface.width,0);c.cancelled=true;await assert.rejects(c.primeSegment(media,{},0,0),/중단/);
 assert.ok(log.every(([op])=>op==='seek'));
});
test('preview validates offscreen without playing, then presents cached frame on transition',async()=>{
 const {c,log,media,surface}=harness(2);
 await c.stagePreviewFrame(media,{id:2},()=>false);
 assert.deepEqual(log,[]);assert.equal(media.staged,surface);
 await c.primeSegment(media,{id:2},0,0);
 assert.deepEqual(log,[['draw',2],['play',0]]);
 assert.equal(surface.width,0);
});
