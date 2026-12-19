import assert from 'node:assert/strict';
import {watchVisitResults,paintServiceCounts} from '../src/opdVisitResults.js';
const hooks={};
globalThis.window=globalThis.document={
  addEventListener(k,fn){hooks[k]=fn},removeEventListener(k){delete hooks[k]}
};
const channels=[];
let row={Visit_ID:'V1',Patient_ID:'P1',Lab_Orders_JSON:[],Prescription_JSON:[]};
let gate;
const client={
  channel(){
    const c={on(_,filter,fn){this.filter=filter;this.receive=fn;return this},subscribe(fn){this.status=fn}};
    channels.push(c);
    return c;
  },
  removeChannel(c){c.removed=true},
  from(){return {select(){return {in:async()=>{const initial=row;await gate;return {data:[initial]}}}}}}
};
const buttons=['ultrasound','xray','medication'].map(service=>({dataset:{service},setAttribute(){},querySelector(){return this}}));
const node={querySelectorAll:()=>buttons};
let visit={visitId:'V1',patientId:'P1'};
const watcher=watchVisitResults({client,table:'Visits',targets:()=>[visit],allowed:()=>true,
  paint:(_,result)=>paintServiceCounts(node,result,true)});
const flush=()=>new Promise(resolve=>setImmediate(resolve));
try {
  await flush();
  const c=channels[0];
  assert.equal(c.filter.filter,'Visit_ID=in.(V1)');
  assert.deepEqual(buttons.map(b=>b.textContent),['+','+','+']);
  row={...row,Lab_Orders_JSON:[{name:'Ultrasound',report:'ok'},{name:'X-Ray',resultUrl:'/file'},{name:'X-Ray'}],
    Prescription_JSON:[{pharmacyStatus:'ready'}]};
  await c.receive();
  assert.deepEqual(buttons.map(b=>b.textContent),['1/1','1/2','0/1']);
  row.Prescription_JSON[0].pharmacyStatus='dispensed';
  await c.receive();
  assert.equal(buttons[2].textContent,'1/1');
  row.Patient_ID='P2';
  await c.receive();
  assert.ok(buttons.every(b=>b.textContent==='?'));
  let release;
  gate=new Promise(resolve=>release=resolve);
  const pending=c.receive();
  visit={visitId:'V2',patientId:'P1'};
  row={...row,Visit_ID:'V2',Patient_ID:'P1',Prescription_JSON:[]};
  watcher.redraw();
  release();
  await pending;
  await flush();
  assert.equal(c.removed,true);
  assert.equal(buttons[2].textContent,'+');
  assert.equal(channels[1].filter.filter,'Visit_ID=in.(V2)');
} finally {watcher.stop()}
assert.equal(hooks.online,undefined);
console.log('Visit result watcher checks passed');
