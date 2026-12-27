const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const c={};vm.createContext(c);vm.runInContext(fs.readFileSync('opening.js','utf8'),c);
test('four selections produce 2.8s opening in list order without mutating originals',()=>{const clips=[1,2,3,4].map(id=>({id:String(id),seconds:2,frames:['first','last']})),before=JSON.stringify(clips);const plan=c.sequencePlan(clips,{ids:['4','2','1','3'],seconds:.7});assert.equal(plan.length,8);assert.equal(plan.slice(0,4).reduce((n,c)=>n+c.seconds,0),2.8);assert.deepEqual(Array.from(plan,c=>c.clip.id),['1','2','3','4','1','2','3','4']);assert.equal(JSON.stringify(clips),before);assert.equal(plan[4].seconds,2);});
test('short sources clamp, removed IDs ignored, empty selection gives original story',()=>{const clips=[{id:'a',seconds:.4},{id:'b',seconds:3}];assert.equal(c.sequencePlan(clips,{ids:['gone','a'],seconds:.7},true)[0].seconds,.4);assert.equal(c.sequencePlan(clips,{ids:[],seconds:.7},true).length,0);assert.equal(c.sequencePlan(clips,{ids:[],seconds:.7}).length,2);});
test('stored settings restore and invalid duration is bounded',()=>{assert.equal(c.normalizeOpening(undefined).seconds,.4);assert.equal(c.normalizeOpening({seconds:99}).seconds,1.5);assert.equal(c.normalizeOpening({seconds:-3}).seconds,.3);assert.equal(c.normalizeOpening({ids:['a','a',7],seconds:.5}).ids.length,1);});
test('title presets restore and get copied only onto opening segments',()=>{assert.equal(c.normalizeOpening({title:'life'}).title,'life');assert.equal(c.normalizeOpening({title:'none'}).title,'custom');assert.equal(c.normalizeOpening({}).title,'making');const plan=c.sequencePlan([{id:'a',seconds:2}],{ids:['a'],seconds:.7,title:'life'});assert.equal(plan[0].title,'life');assert.equal(plan[1].title,undefined);});
test('opening title replaces captions only in intro, leaving original clip and main story intact',()=>{
 const drawn=[],text=[];c.draw=(...args)=>drawn.push(args);c.clipLayout=()=>[];c.canvas={width:1080,height:1920};c.ctx={save(){},restore(){},scale(){},fillText:(...args)=>text.push(args)};
 const clip={caption:'작업 중',time:'13:00',collage:true},segment={clip,intro:true,title:'making'};
 c.drawSequenceFrame({},[],segment);assert.equal(drawn[0][2],'');assert.equal(drawn[0][3],'');assert.deepEqual(text.map(a=>a[0]),['things','I’m','making']);assert.deepEqual(text.map(a=>a[1]),[270,270,270]);assert.equal(clip.caption,'작업 중');
 c.drawSequenceFrame({},[],{clip,intro:false});assert.equal(drawn[1][2],'작업 중');assert.equal(drawn[1][3],'13:00');assert.equal(text.length,3);
 c.drawSequenceFrame({},[],{clip,intro:true,title:'none'});assert.equal(drawn[2][2],'작업 중');assert.equal(text.length,3);
});

test('custom title preserves line breaks and empty input means no title',()=>{const value=c.normalizeOpening({title:'custom',customText:'오늘도\n만드는\n중'});assert.equal(value.customText,'오늘도\n만드는\n중');assert.deepEqual(Array.from(c.openingTitleLines(value.title,value.customText)),['오늘도','만드는','중']);assert.equal(c.openingTitleLines('custom','  \n ').length,0);const plan=c.sequencePlan([{id:'a',seconds:2}],{...value,ids:['a']});assert.equal(plan[0].customText,value.customText);assert.equal(plan[1].customText,undefined);});
test('long custom title scales uniformly to fit canvas',()=>{const text=[];c.ctx={save(){},restore(){},scale(){},measureText:()=>({width:880}),fillText:(...v)=>text.push(v)};c.drawOpeningTitle('custom','one\ntwo');assert.match(c.ctx.font,/34px/);assert.deepEqual(text.map(v=>v[2]),[462,498]);});

test('imported finished videos and saved range picks never enter opening but remain in story',()=>{const clips=[{id:'a',seconds:2,playbackBlob:{}},{id:'b',seconds:30,sourceBlob:{}}];const plan=c.sequencePlan(clips,{ids:['a','b'],seconds:.7,ranges:[{clipId:'a',start:1},{clipId:'b',start:12}]});assert.deepEqual(Array.from(plan,s=>s.clip.id),['a','a','b']);assert.equal(plan[0].start,0);assert.equal(plan[2].seconds,30);});
test('custom color restores safely and reaches intro drawing only',()=>{const settings=c.normalizeOpening({title:'custom',customColor:'#123456',ids:['a'],seconds:.7});const plan=c.sequencePlan([{id:'a',seconds:2}],settings);assert.equal(plan[0].customColor,'#123456');assert.equal(plan[1].customColor,undefined);assert.equal(c.normalizeOpening({customColor:'bad'}).customColor,'#fff8cd');c.drawOpeningTitle('custom','hello',plan[0].customColor);assert.equal(c.ctx.fillStyle,'#123456');c.drawOpeningTitle('making');assert.equal(c.ctx.fillStyle,'#fff8cd');});

test('timelapse intro keeps original speed and output duration',()=>{const plan=c.sequencePlan([{id:'a',mode:'timelapse',seconds:6}],{ids:['a'],seconds:.7});assert.equal(plan[0].playbackRate,undefined);assert.equal(plan[0].seconds,.7);assert.equal(plan[1].seconds,6);assert.equal(plan[1].playbackRate,undefined);});

test('half-resolution opening uses buffer bounds instead of original full-HD bounds',()=>{let args;c.draw=(...v)=>args=v;c.clipLayout=()=>[];const clip={caption:'',time:'',collage:false,sourceBounds:[[0,0,1080,1920]]};c.drawSequenceFrame({width:540,height:960},[],{clip,intro:false},0,[0,0,540,960]);assert.deepEqual(Array.from(args[6]),[0,0,540,960]);c.drawSequenceFrame({},[],{clip,intro:false});assert.deepEqual(Array.from(args[6]),[0,0,1080,1920]);});

test('optional subtitle stays centered in opening only, across preview and export sizes',()=>{
 const clip={id:'x',seconds:2,time:'18:00',caption:'일상'};
 for(const width of [540,1080])for(const title of ['making','life','custom']){
  const calls=[],body=[];
  c.canvas={width,height:width*16/9};c.ctx={save(){},restore(){},scale(){},fillText(t,x,y){calls.push({t,x,y,color:this.fillStyle});}};
  c.draw=(...v)=>body.push(v);c.clipLayout=()=>[];
  const plan=c.sequencePlan([clip],c.normalizeOpening({ids:['x'],title,customText:'my trip',subtitle:' Tokyo · Day 01 '}));
  for(const segment of plan)c.drawSequenceFrame({},[],segment);
  assert.equal(calls.at(-1).t,'Tokyo · Day 01');assert.equal(calls.at(-1).color,'#fff');
  assert.equal(calls.at(-1).x,270);assert.ok(calls.at(-1).y>calls.at(-2).y);
  assert.equal(calls.filter(v=>v.t==='Tokyo · Day 01').length,1);
  assert.deepEqual(body.map(v=>v.slice(2,4)),[['',''],['일상','18:00']]);
 }
});
test('legacy settings remain subtitle free and edits persist after reload',async()=>{
 assert.equal(c.normalizeOpening({}).subtitle,'');
 const saved={};c.$=()=>({});c.storageReady=Promise.resolve();
 c.clipStore={write:fn=>fn({put:(v,k)=>saved[k]=v})};
 vm.runInContext("opening.subtitle='Tokyo · Day 02'",c);
 await c.saveOpening();assert.equal(c.normalizeOpening(saved.opening).subtitle,'Tokyo · Day 02');
 vm.runInContext("opening.subtitle='  '",c);await c.saveOpening();assert.equal(saved.opening.subtitle,'');
});
test('old default migrates to 0.4, five cuts give two seconds, explicit new choices survive',()=>{
 const ids=['1','2','3','4','5'],clips=ids.map(id=>({id,seconds:1}));
 const value=c.normalizeOpening({ids,seconds:.7,subtitle:'Tokyo · Day 01'});
 const plan=c.sequencePlan(clips,value);
 assert.equal(plan.slice(0,5).reduce((n,s)=>n+s.seconds,0),2);
 assert.ok(plan.slice(0,5).every(s=>s.subtitle===value.subtitle&&s.seconds===.4));
 assert.ok(plan.slice(5).every(s=>s.seconds===1));
 assert.equal(c.normalizeOpening({...value,seconds:'0.7'}).seconds,.7);
 assert.equal(c.normalizeOpening({seconds:.5}).seconds,.5);
});
