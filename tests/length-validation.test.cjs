const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const c=vm.createContext({$:()=>({}),cancelled:false,document:{addEventListener(){}}});
for(const file of ['imported.js','recover.js','repair.js'])vm.runInContext(fs.readFileSync(file,'utf8'),c);
test('all eight bad recordings are flagged without changing their edits',async()=>{
 c.clips=[3,4,4,4,4,4,4,3].map((seconds,id)=>({seconds,id,caption:'작업'+id,playbackBlob:{}}));
 const before=JSON.stringify(c.clips);c.busy=false;c.$=()=>({hidden:false,children:[]});
 c.loadVideoFile=async()=>({video:{duration:2},dispose(){}});
 await c.scanGallery();
 assert.throws(()=>c.requireCompleteStory(),/1, 2, 3, 4, 5, 6, 7, 8번/);
 assert.equal(JSON.stringify(c.clips),before);
});
test('encoder rounding is fine, missing or short media flagged',()=>{
 assert.equal(c.durationIssue({seconds:2},1.99),'');
 assert.match(c.durationIssue({seconds:4},2),/설정 4초 .*파일 2초/);
 assert.match(c.durationIssue({seconds:2},NaN),/오류/);
});
test('replacement keeps edits, rejects a second short file, samples long timelapse',async()=>{
 const old={id:'x',seconds:4,mode:'timelapse',caption:'테스트',time:'11:32',layout:[[1]],collage:true,playbackBlob:'old',frames:['original']};
 c.snapshotCanvas=null;c.snapshot=()=>1;c.seekDecodedFrame=async()=>{};
 c.VIDEO_FPS=30;c.VIDEO_WIDTH=1080;c.VIDEO_HEIGHT=1920;c.photoIndicesFor=()=>[0,60,119];c.status=()=>{};
 c.loadVideoFile=async f=>({video:{duration:f.d,videoWidth:1080,videoHeight:1920},dispose(){}});
 await assert.rejects(c.replacementMedia(old,{d:2}),/더 긴 원본/);
 const next=await c.replacementMedia(old,{d:4});
 for(const k of ['id','caption','time','layout','collage','seconds'])assert.equal(next[k],old[k]);
 assert.equal(next.playbackBlob.d,4);assert.equal(old.playbackBlob,'old');
 c.makeCleanBackup=async()=>{throw Error('encode')};
 const long=await c.replacementMedia(old,{d:60});
 assert.equal(long.frames.length,120);assert.equal(long.playbackBlob,undefined);
});
test('reindex only when short and prefer verified complete data',async()=>{
 const file={type:'video/mp4'},flat={},closed=[];
 c.loadVideoFile=async b=>({video:{duration:b===file?2:4},dispose:()=>closed.push(b)});
 c.flattenRecording=async()=>flat;
 assert.equal((await c.openRecording(file,4)).video.duration,4);assert.deepEqual(closed,[file]);
 c.flattenRecording=async()=>{throw Error('unsupported')};
 assert.equal((await c.openRecording(file,4)).video.duration,2);
});
