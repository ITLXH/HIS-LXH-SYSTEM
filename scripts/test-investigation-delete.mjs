import assert from 'node:assert/strict';
import {insertBox,deleteBox} from '../src/investigationBoxes.js';
import {defaultInvestigationTemplates,validateInvestigationTemplates} from '../src/investigationTemplates.js';
const active=t=>t.items.filter(i=>i.enabled!==false);
function check(t){
  validateInvestigationTemplates([t]);
  const rows=active(t).sort((a,b)=>a.page-b.page||a.column-b.column||a.y-b.y);
  assert.deepEqual(rows.map(r=>r.number),rows.map((_,i)=>i+1));
  t.pages.forEach((p,j)=>{
    const blocks=[...rows.filter(i=>i.page===j+1),...(p.flowTitles||[])];
    for(const a of blocks){
      assert.ok(a.y+a.height<=p.pickerBottom+.01,JSON.stringify(a));
      assert.ok(!blocks.some(b=>b!==a && Math.abs(b.x-a.x)<8 && b.y>=a.y && b.y<a.y+a.height-.01),JSON.stringify(a));
    }
  });
}
const lab=defaultInvestigationTemplates()[0];
const first=lab.items[0],second=lab.items[1],next=lab.items[45];
const pos=first.y;
assert.equal(deleteBox(lab,first.id),second);
assert.equal(second.y,pos);
assert.equal(next.column,1);
check(lab);
for(const t of defaultInvestigationTemplates()){
  let n=0;
  while(t.pages.length<3 && n<200){
    const r={id:'extra'+n,page:1,height:10,number:1000+n,name:'Extra',type:'lab',enabled:true};
    t.items.push(r);
    assert.ok(insertBox(t.items,r,t.items[0],false,true,t.pages[0],t.pages));
    n++;
  }
  assert.equal(t.pages.length,3);
  const copy=structuredClone(t);
  while(copy.pages.length===3){
    const r=active(copy).find(i=>i.page===3);
    deleteBox(copy,r.id);
    check(copy);
  }
  assert.equal(copy.pages.length,2);
  const keep=structuredClone(t);
  keep.fields.push({...keep.fields[0],id:'keep',page:3});
  for(const r of active(keep).filter(i=>i.page===3))deleteBox(keep,r.id);
  assert.equal(keep.pages.length,3);
  deleteBox(keep,'keep');
  assert.equal(keep.pages.length,2);
  for(let i=0;i<n;i++){
    deleteBox(t,active(t)[0].id);
    check(t);
  }
  assert.equal(t.pages.length,2);
  console.log(t.id,n,'deletions passed');
}
