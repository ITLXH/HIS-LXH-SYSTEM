import assert from 'node:assert/strict'
import {createCatalogDraft,updateCatalogDraft,localRoutes} from '../src/medicationDraftRows.js'
import {buildOpdOrderPrintDocument} from '../src/opdOrderPrint.js'
for(const [route,label] of Object.entries(localRoutes)){
 let row=createCatalogDraft({name:'Sample',unit:'ຂວດ'},{route,frequency:'BID',duration:'3 days'})
 row=updateCatalogDraft(row,'doseUnit','mL')
 for(const text of ['2','2.','2.5'])row=updateCatalogDraft(row,'dose',text)
 assert.equal(row.dose,'2.5 mL')
 assert.equal(row.quantity,'')
 assert.ok(row.instructions.includes(label))
 row=updateCatalogDraft(row,'doseUnit','cc')
 assert.equal(row.dose,'2.5 cc')
 assert.equal(updateCatalogDraft(row,'dose','1 mg').dose,'1 mg')
 const html=buildOpdOrderPrintDocument({type:'medication',items:[row],draft:true,autoPrint:false,patient:{id:'TEST'}})
 assert.ok(html.includes('2.5 cc')&&html.includes('TEST')&&html.includes('ຮ່າງ'))
 assert.ok(!html.includes('setTimeout'))
}
console.log('Prescription routes, liquid units and draft print passed')
import {renderOpdDraftTable} from '../src/opdDraftTable.js'
const target = {querySelector:()=>null}
const options = ['Once|single','TID|three','STAT|now','OD|one','QID|four','BID|two','BID|two','Immediate|now']
renderOpdDraftTable(target,[{name:'Sample',needsDetails:true,dose:'2.5 mL',frequency:'Immediate'}],[],{MedicationFrequency:options.map(value=>({value}))},String)
assert.match(target.innerHTML,/value="2\.5"[^>]*><\/td>\s*<td><select data-dose-unit/)
assert.match(target.innerHTML,/<option selected>mL/)
const freq=target.innerHTML.split('data-field="frequency"')[1].split('</select>')[0]
assert.deepEqual([...freq.matchAll(/<option [^>]*>([^<]*)/g)].map(m=>m[1]),['-','ຄັ້ງດຽວ','ມື້ລະ 1 ຄັ້ງ','2','3','4','now'])
assert.match(freq,/value="Immediate" selected/)

assert.ok(freq.includes('value="Once">ຄັ້ງດຽວ</option>'))
assert.ok(freq.includes('value="OD">ມື້ລະ 1 ຄັ້ງ</option>'))
for (const [drug, expected] of [
  [{desc:'ເມັດ'},'ເມັດ'], [{unit:'capsule'},'ແຄັບຊູນ'],
  [{unit:'ຂວດ',doseUnit:'mL'},'mL'], [{unit:'ຂວດ'},'ຂວດ'], [{desc:'ຫຼອດ'},'ຫຼອດ'], [{unit:'ຫຼອດ (Amp)'},'ຫຼອດ'], [{desc:'ກ່ອງ'},'ກ່ອງ'],
  [{unit:'drops'},'ຢອດ'], [{name:'Demo 5 mL'},'']
]) {
  const row = createCatalogDraft({name:'Sample',...drug})
  assert.equal(row.doseUnit || '',expected)
  const filled = updateCatalogDraft(row,'dose','2')
  assert.equal(filled.dose,('2 '+expected).trim())
  const changed = updateCatalogDraft(filled,'doseUnit','cc')
  assert.equal(changed.dose,'2 cc')
  assert.equal(changed.unit,row.unit)
  assert.equal(changed.instructions,'2 cc')
}
assert.equal(createCatalogDraft({unit:'ເມັດ'},{dose:'5 mg'}).doseUnit,'mg')

import {prepareNativeLines} from '../src/nativePrescriptionSubmit.js'
const pmc=createCatalogDraft({name:'Example',id:'TEST',unitCode:'TAB',source:'pmc'}, {dose:'1.5',route:'PO',frequency:'BID',duration:'3',quantity:'9'})
const changedUnit=updateCatalogDraft(pmc,'doseUnit','mg')
const [line]=prepareNativeLines([{...changedUnit,quantity:'9',prescriptionItemId:'TEST-1'}])
assert.equal(line.dose,'1.5')
assert.equal(line.unitCode,'TAB')
assert.ok(line.instructions.includes('1.5 mg'))
const savedPrint=buildOpdOrderPrintDocument({type:'medication',items:[line],autoPrint:false,patient:{id:'TEST'}})
assert.ok(savedPrint.includes('class="rx-dose">1.5 mg</td>'))
