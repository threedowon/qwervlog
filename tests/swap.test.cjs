const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
test('healthy and flagged clips share the same picker, including after cancel',()=>{
 const picker={click(){this.opened=true}},el=()=>({setAttribute(){},append(first,button){this.firstChild=first;this.button=button;}});
 const c=vm.createContext({busy:false,document:{createElement:el,addEventListener(){}},$:()=>picker});
 vm.runInContext(fs.readFileSync('repair.js','utf8'),c);
 const calls=[];c.replaceVideo=(clip,file)=>calls.push([clip.id,file]);
 const item={classList:{toggle(){}},querySelector(){return this.row},insertBefore(b){this.swap=b},append(row){this.row=row}};
 const clip={id:'abc',caption:'테스트'};c.addRepairRow(item,clip,0);
 assert.equal(item.row.hidden,true);assert.equal(item.swap.className,'replaceClip');
 item.swap.onclick();assert.ok(picker.opened);picker.files=[];picker.onchange();assert.equal(calls.length,0);
 item.swap.onclick();picker.files=['movie'];picker.onchange();assert.deepEqual(calls,[['abc','movie']]);
 c.clip=clip;vm.runInContext("mediaChecks.set(clip,'오류')",c);c.showIssue(item,clip);
 assert.equal(item.row.hidden,false);assert.equal(item.swap.onclick,item.row.button.onclick);
});
