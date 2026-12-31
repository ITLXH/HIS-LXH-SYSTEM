import assert from 'node:assert/strict';
import {insertBox} from '../src/investigationBoxes.js';
import {defaultInvestigationTemplates, validateInvestigationTemplates, renderInvestigationSheet} from '../src/investigationTemplates.js';
const templates=defaultInvestigationTemplates();
const lab=templates[0], rows=lab.items;
const original=rows[1], nextSection=rows[9];
const item={...original,original:false,id:'synthetic',name:'Test',fontFamily:'Tahoma',fontSize:8,number:267};
rows.push(item);
assert.ok(insertBox(rows,item,original,false,true));
assert.equal(item.number,2);
assert.equal(original.number,3);
assert.equal(nextSection.number,11);
assert.equal(nextSection.y,352.23);
assert.ok(insertBox(rows,item,rows[4],true));
assert.equal(item.number,5);
assert.ok(insertBox(rows,item,rows[0],false));
assert.equal(item.number,1);
for(let i=1;i<10;i++) assert.ok(rows[i].y >= rows[i-1].y+rows[i-1].height-.01);
validateInvestigationTemplates(templates);
assert.match(renderInvestigationSheet(lab,1),/it-empty-box/);
item.fontSize=100;
assert.throws(()=>validateInvestigationTemplates(templates));
item.fontSize=8;
item.fontFamily='bad';
assert.throws(()=>validateInvestigationTemplates(templates));
console.log('Box insertion, movement, section boundaries and font checks passed');

for(const template of defaultInvestigationTemplates()){
  for(const [j,page] of template.pages.entries()){
    const first=template.items.find(i=>i.page===j+1);
    const previous=template.items.find(i=>i.page===j+1 && i.column===1 && i.number===45);
    const section=template.items.find(i=>i.page===j+1 && i.id==='lab-1-1-9');
    let count=0;
    for(;count<100;count++){
      const extra={id:'insert-'+j+'-'+count,page:j+1,height:10,number:1000+count,name:'New test',type:'lab',enabled:true};
      const snapshot=JSON.stringify(template);
      template.items.push(extra);
      if(!insertBox(template.items,extra,first,false,true,page)){
        template.items.pop();
        assert.equal(JSON.stringify(template),snapshot);
        break;
      }
      validateInvestigationTemplates([template]);
      if(count===0 && section){
        assert.equal(section.y,362.23);
        assert.equal(previous.column,2);
        assert.equal(page.headingBoxes[1].y,340);
      }
      const blocks=[...template.items.filter(i=>i.page===j+1),...page.headingBoxes];
      for(const title of page.headingBoxes) {
        assert.ok(title.y+title.height<=page.pickerBottom);
        assert.ok(blocks.some(r=>r.name && r.x>=title.x && r.x<title.x+title.width && r.y>=title.y+title.height-.001));
      }
      for(const row of blocks){
        assert.ok(row.y+row.height<=page.pickerBottom+.01);
        assert.ok(!blocks.some(b=>b!==row && Math.abs(b.x-row.x)<8 && b.y>=row.y && b.y<row.y+row.height-.01),JSON.stringify(row));
      }
    }
    assert.ok(count>0 && count<100);
    console.log(page.image,count,'insertions, full-column rollback passed');
  }
}

for(const t of defaultInvestigationTemplates()){
  const first=t.items[0], originalCount=t.items.length;
  let spill=0;
  for(let k=1;k<=400;k++){
    const item={id:'overflow-'+k,page:1,height:10,number:1000+k,name:'Synthetic '+k,type:'lab',enabled:true};
    t.items.push(item);
    assert.ok(insertBox(t.items,item,t.items[0],false,true,t.pages[0],t.pages));
    if(!t.pages[1].flowTitles) continue;
    if(!spill) {
      spill=k;
      assert.equal(t.pages.length,2);
      assert.ok(t.items.some(r=>r.originalPosition?.page===1 && r.page===2));
    }
    validateInvestigationTemplates([t]);
    assert.equal(t.items.length,originalCount+k);
    const ordered=t.items.slice().sort((a,b)=>a.page-b.page||a.column-b.column||a.y-b.y);
    assert.deepEqual(ordered.map(i=>i.number),ordered.map((_,i)=>i+1));
    for(const [idx,page] of t.pages.entries()){
      const blocks=[...t.items.filter(i=>i.page===idx+1),...(page.flowTitles||[])];
      for(const r of blocks){
        assert.ok(r.y+r.height<=page.pickerBottom+.01);
        assert.ok(!blocks.some(b=>b!==r && Math.abs(r.x-b.x)<8 && b.y>=r.y && b.y<r.y+r.height-.01),r.id);
      }
    }
    if(t.pages.length===4){
      console.log(t.id,'page 2 at',spill,'page 4 at',k);
      break;
    }
  }
  assert.equal(t.pages.length,4);
}
