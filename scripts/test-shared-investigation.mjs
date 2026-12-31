import assert from 'node:assert/strict';
import {installInvestigationTemplates, defaultInvestigationTemplates} from '../src/investigationTemplates.js';

const alerts=[];
const events={addEventListener(){},removeEventListener(){}};
globalThis.document={...events,getElementById:()=>null};
globalThis.window={...events,confirm:()=>true,alert:m=>alerts.push(m)};
globalThis.localStorage={getItem(){throw Error('unexpected browser read')},setItem(){throw Error('unexpected browser write')}};
let revision=1, templates=defaultInvestigationTemplates(), writes=0, failure=false;
const client={async rpc(name,args){
  if(failure) throw Error('offline');
  if(name==='his_read_investigation_templates'){
    return {data:{revision,templates:args.known_revision===revision?null:structuredClone(templates)}};
  }
  assert.equal(name,'his_save_investigation_templates');
  if(args.expected_revision!==revision) return {error:{code:'PT409'}};
  templates=structuredClone(args.forms);
  writes++;
  return {data:++revision};
}};
function device(admin=true){
  const sync=installInvestigationTemplates({client,canEdit:()=>admin});
  const action=window.itEditorAction;
  const update=window.itEditorUpdate;
  const edit=name=>{action('select',templates[0].items[0].id);update('name',name)};
  return {...sync,edit,action,name:()=>sync.getTemplates()[0].items[0].name};
}
const a=device(),b=device(),readOnly=device(false);
try {
  await Promise.all([a.start(),b.start(),readOnly.start()]);
  a.edit('Synthetic one');b.edit('Another draft');
  await a.action('save');
  await b.action('save');
  assert.equal(writes,1);
  assert.equal(b.name(),'Synthetic one');
  await b.action('save');
  assert.equal(writes,1);
  b.action('discard');
  b.edit('Synthetic two');
  failure=true;await b.action('save');failure=false;
  assert.equal(b.name(),'Synthetic one');
  await b.action('save');
  await a.sync();await readOnly.sync();
  assert.equal(a.name(),'Synthetic two');assert.equal(readOnly.name(),a.name());
  readOnly.edit('Forbidden');await readOnly.action('save');assert.equal(writes,2);
  a.stop();await a.sync();assert.notEqual(a.name(),'Synthetic two');
  console.log('Shared forms: concurrent drafts, retry, sync, read-only and logout passed');
}finally{a.stop();b.stop();readOnly.stop();}
