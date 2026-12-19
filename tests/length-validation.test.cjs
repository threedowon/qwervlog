const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const c=vm.createContext({$:()=>({}),cancelled:false});
for(const file of ['imported.js','recover.js'])vm.runInContext(fs.readFileSync(file,'utf8'),c);
test('8 short sources keep the 30 second story, captions and order',()=>{
 const clips=[3,4,4,4,4,4,4,3].map((seconds,id)=>({seconds,id,caption:'작업'+id}));
 const before=JSON.stringify(clips);
 const plan=clips.map(clip=>({clip,seconds:clip.seconds}));
 for(const s of plan){assert.equal(c.fitStorySegment(s,2),true);assert.equal(s.seconds*s.playbackRate,2);}
 assert.equal(plan.reduce((n,s)=>n+s.seconds,0),30);assert.equal(JSON.stringify(clips),before);
});
test('rounding, full clips and opening stay at native speed',()=>{
 for(const s of [{seconds:2},{seconds:1},{seconds:.7,intro:true}]){assert.equal(c.fitStorySegment(s,1.99),false);assert.equal(s.playbackRate,undefined);}
 assert.throws(()=>c.fitStorySegment({seconds:2},NaN));
});
test('reindex only when short and prefer verified complete data',async()=>{
 const file={type:'video/mp4'},flat={},closed=[];
 c.loadVideoFile=async b=>({video:{duration:b===file?2:4},dispose:()=>closed.push(b)});
 c.flattenRecording=async()=>flat;
 assert.equal((await c.openRecording(file,4)).video.duration,4);assert.deepEqual(closed,[file]);
 c.flattenRecording=async()=>{throw Error('unsupported')};
 assert.equal((await c.openRecording(file,4)).video.duration,2);
});
