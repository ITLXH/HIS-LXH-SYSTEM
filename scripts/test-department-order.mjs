import assert from 'node:assert/strict'
import {selectOrderSheets} from '../src/departmentOrderPdf.js'
const key={visitId:'V1',patientId:'P1'}
const ordered='2026-12-27T02:00:00Z'
const line={...key,orderedAt:ordered,name:'A',orderBatchId:'B',investigationType:'lab'}
const row={Visit_ID:'V1',Patient_ID:'P1',Lab_Orders_JSON:[line,{...line,orderBatchId:'C',investigationType:'xray'}],EMR_Revision:3,Prescription_JSON:[{...key,name:'D',prescribedAt:ordered,prescriptionBatchId:'R'}]}
const lab={...key,type:'lab',batch:'B'}
const xray={...key,type:'xray',names:['A'],ordered}
const rx={...key,type:'medication',revision:3,count:1}
for(const q of [lab,xray,rx]){
  assert.equal(selectOrderSheets(row,q).length,1)
  for(const invalid of [{patientId:'wrong'},{visitId:'wrong'}]) assert.deepEqual(selectOrderSheets(row,{...q,...invalid}),[])
}
for(const q of [{...lab,batch:'C'},{...xray,names:['B']},{...rx,revision:2},{...rx,count:2}])assert.deepEqual(selectOrderSheets(row,q),[])
assert.deepEqual(selectOrderSheets({...row,Lab_Orders_JSON:[{...line,status:'cancelled'}]},lab),[])
assert.deepEqual(selectOrderSheets({...row,Lab_Orders_JSON:[row.Lab_Orders_JSON[1],{...row.Lab_Orders_JSON[1],orderBatchId:'D'}]},xray),[])
for(const patch of [{historyOnly:true},{destinationSystem:'RIS'},{orderedAt:null}]) assert.deepEqual(selectOrderSheets({...row,Lab_Orders_JSON:[{...line,...patch}]},lab),[])
assert.equal(selectOrderSheets({...row,Lab_Orders_JSON:[{...line,historyOnly:true,historySaved:true,attachDoctorPdf:true}]},lab).length,1)
console.log('Order matching passed')
