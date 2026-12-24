const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const code=fs.readFileSync('app.js','utf8');
async function run(stalled=false,intro=false,only=false,ranges=[],buffered=false,short=false,preview=false,failWarm=false){
 let now=0,active=null,message='',recorder;const events=[],nodes={};
 const $=id=>nodes[id]??={hidden:true,open:false,removeAttribute(){},load(){}};
 class Recorder{static isTypeSupported(){return true}constructor(){recorder=this;this.state='inactive';this.mimeType='video/mp4';}start(){this.state='recording';events.push('record');}pause(){this.state='paused';events.push('pause');}resume(){this.state='recording';events.push('resume');}stop(){this.state='inactive';this.ondataavailable({data:new Blob(['video'])});queueMicrotask(()=>this.onstop?.());}}
 const c={prepareOpeningMedia:async()=>new Map(),$,ctx:{save(){},restore(){},scale(){},fillText(){}},clips:[{id:1,seconds:2,mode:'timelapse',frames:['a','b'],playbackBlob:{}},{id:2,seconds:2,frames:['c','d'],playbackBlob:{}}],busy:false,cancelled:false,lock(){},releaseCamera(){},resultURL:null,resultBlob:null,window:{MediaRecorder:Recorder},MediaRecorder:Recorder,Blob,URL:{createObjectURL:()=> 'blob:result',revokeObjectURL(){}},canvas:{captureStream:()=>({getTracks:()=>[{stop(){events.push('stop-track')}}]})},document:{hidden:false,addEventListener(){}},performance:{now:()=>now},requestAnimationFrame(fn){queueMicrotask(()=>{now+=250;if(active&&!stalled)active.time+=.25*active.rate;fn(now);});},status:s=>message=s,clipLayout:()=>[],draw(){events.push('draw');},prepareClip:async (clip,warm)=>{if(warm){assert.ok(preview);events.push('warm'+clip.id);if(failWarm)throw Error('preload unavailable');}else assert.equal(active,null,'must dispose previous video before warming next');events.push('prepare'+clip.id);let item={time:0};return {duration:short?.5:clip.seconds,photos:[],start:async(position=0,rate=1)=>{assert.equal(active,null);events.push('rate'+rate);item.rate=rate;item.time=position;events.push('seek'+position);active=item;events.push('play'+clip.id)},position:()=>item.time,frame:async()=>({}),dispose:()=>{active=null;events.push('dispose'+clip.id)}}}};
 vm.createContext(c);vm.runInContext(fs.readFileSync('first-frame.js','utf8'),c);vm.runInContext(fs.readFileSync('repair.js','utf8'),c);vm.runInContext(fs.readFileSync('imported.js','utf8'),c);vm.runInContext(fs.readFileSync('opening.js','utf8'),c);if(intro)vm.runInContext('opening.ids=[1,2]',c);c.ranges=ranges;vm.runInContext('opening.ranges=ranges',c);if(buffered)c.prepareOpeningMedia=async plan=>{events.push('buffer');return new Map(plan.filter(s=>s.intro).map(s=>[s,{photos:[],frame:async()=>({}),frameAt:async()=>({}),dispose(){events.push('dispose-buffer')}}]));};c.openSequencePreview=()=>{};vm.runInContext(code.slice(code.indexOf('async function sequence('),code.indexOf("$('cameraStart').disabled")),c);if(preview)c.clips.forEach(clip=>clip.seconds=1);await c.sequence(!only&&!preview,only);return {c,events,message};
}
test('mixed clips export sequentially, pause only between clips and start recording after source playback',async()=>{const {c,events}=await run();assert.ok(c.resultBlob);assert.ok(events.indexOf('dispose1')<events.indexOf('prepare2'));assert.ok(events.indexOf('play1')<events.indexOf('record'));assert.ok(events.indexOf('pause')<events.indexOf('prepare2'));assert.ok(events.indexOf('play2')<events.indexOf('resume'));assert.ok(events.includes('stop-track'));});
test('stalled source aborts export instead of publishing a frozen video',async()=>{const {c,message,events}=await run(true);assert.equal(c.resultBlob,null);assert.match(message,/본편 · 목록 1번 컷 재생이 멈췄/);assert.ok(events.includes('dispose1'));assert.ok(events.includes('stop-track'));});

test('intro is prepended while full clips remain in export',async()=>{const {events,message}=await run(false,true);assert.deepEqual(events.filter(e=>e.startsWith('prepare')),['prepare1','prepare2','prepare1','prepare2']);assert.match(message,/5.4초/);});
test('opening-only preview does not play the main story',async()=>{const {events,c}=await run(false,true,true);assert.deepEqual(events.filter(e=>e.startsWith('prepare')),['prepare1','prepare2']);assert.equal(c.resultBlob,null);});


test('timelapse uses original speed in opening and body in export and preview',async()=>{for(const only of [false,true]){const {events}=await run(false,true,only);assert.deepEqual(events.filter(e=>e.startsWith('rate')),only?['rate1','rate1']:['rate1','rate1','rate1','rate1']);}});

test('buffered opening needs no decoder startup at its cut boundaries',async()=>{for(const only of [false,true]){const {events,c}=await run(false,true,only,[],true);assert.equal(events[0],'buffer');assert.deepEqual(events.filter(e=>e.startsWith('prepare')),only?[]:['prepare1','prepare2']);assert.equal(events.filter(e=>e==='dispose-buffer').length,2);if(!only){assert.ok(c.resultBlob);assert.ok(events.indexOf('prepare1')>events.lastIndexOf('dispose-buffer'),'body decoder must be opened only after all opening buffers are released');assert.ok(events.indexOf('pause')<events.indexOf('prepare1'));assert.ok(events.indexOf('play1')<events.indexOf('resume'));}}});

test('short sources block export without stretching or publishing partial video',async()=>{
 const {events,message,c}=await run(false,false,false,[],false,true);
 assert.equal(c.resultBlob,null);assert.match(message,/다시 가져오기/);
 assert.ok(!events.includes('record'));assert.ok(!events.includes('rate0.25'));
});
test('one-second preview prepares next clip during playback, starts it only after disposal',async()=>{
 const {events,message}=await run(false,false,false,[],false,false,true);
 assert.match(message,/모든 컷/);
 assert.ok(events.indexOf('play1')<events.indexOf('warm2'));
 assert.ok(events.indexOf('prepare2')<events.indexOf('dispose1'));
 assert.ok(events.indexOf('dispose1')<events.indexOf('play2'));
 assert.equal(events.filter(e=>e==='prepare2').length,1);
});
test('failed passive preload retries after the playing clip has been released',async()=>{
 const {events,message}=await run(false,false,false,[],false,false,true,true);
 assert.match(message,/모든 컷/);
 assert.ok(events.indexOf('warm2')<events.indexOf('dispose1'));
 assert.ok(events.indexOf('dispose1')<events.indexOf('prepare2'));
});
