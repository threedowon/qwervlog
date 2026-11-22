const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync('imported.js','utf8');
function setup(durations){let active=0,closed=0;const c={cancelled:false,openImportedVideo:async blob=>{assert.equal(active,0);active++;return {video:{duration:durations[blob]},dispose(){active--;closed++;}}}};vm.createContext(c);vm.runInContext(source.slice(source.indexOf('async function validateStoryDurations')),c);return {c,closed:()=>closed};}
test('duration audit lists all shortened cuts and disposes every decoder without changing clips',async()=>{
 const {c,closed}=setup([1.99,6,2]);const clips=[{seconds:4.67,playbackBlob:1},{seconds:6,playbackBlob:2},{seconds:3,sourceBlob:3}];
 // Use string blob handles, including index zero.
 clips[0].playbackBlob='0';clips[1].playbackBlob='1';clips[2].sourceBlob='2';const before=JSON.stringify(clips);
 await assert.rejects(c.validateStoryDurations(clips),e=>(/1번 컷: 설정 4.67초 \/ 파일 1.99초/.test(e.message)&&/3번 컷/.test(e.message)&&!/2번 컷/.test(e.message)));
 assert.equal(closed(),3);assert.equal(JSON.stringify(clips),before);
});
test('duration audit tolerates encoder rounding and leaves frame-backed clips alone',async()=>{
 const {c,closed}=setup({ok:1.99});await c.validateStoryDurations([{seconds:2,playbackBlob:'ok'},{seconds:6,frames:['a']}]);assert.equal(closed(),1);
});
