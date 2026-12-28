import {createRequestFormPdf} from './requestFormPdf.js'
export function selectOrderSheets(row,q) {
  const rx=q.type==='medication'
  if(!row || !q.patientId || !q.visitId || row.Patient_ID!==q.patientId || row.Visit_ID!==q.visitId) return []
  const value=rx?row.Prescription_JSON:row.Lab_Orders_JSON
  const items=typeof value==='string'?JSON.parse(value):value
  if(!Array.isArray(items)) return []
  const groups=new Map()
  for(const item of items) {
    const destination=String(item.destinationSystem||'').toLowerCase()
    const kind=String(item.investigationType||item.orderType||item.type||'').toLowerCase()
    if(!rx && (kind==='laboratory'||(!kind && destination==='lis')?'lab':kind)!==q.type) continue
    if(!rx && destination && !(q.type==='lab'?['lis']:['ris','uxi']).includes(destination)) continue
    if(item.historyOnly && !(item.historySaved===true && item.attachDoctorPdf===true && !rx)) continue
    const key=rx?item.prescriptionBatchId||item.batchId:item.orderBatchId||item.batchId
    if(!rx && q.batch && key!==q.batch) continue
    if(!item.name || !key || (item.visitId && item.visitId!==q.visitId) ||
      (item.patientId && item.patientId!==q.patientId)) return []
    if([item.status,item.pharmacyStatus,item.lisStatus,item.risStatus].some(s=>/^(draft|cancelled|canceled|void|rejected)$/i.test(String(s).trim()))) continue
    const prescribedAt=item.prescribedAt||item.sentAt||item.orderedAt||q.times?.get(key)
    if(!Number.isFinite(Date.parse(rx?prescribedAt:item.orderedAt))) return []
    if(!groups.has(key)) groups.set(key,{key,entries:[],prescribedAt,orderedAt:item.orderedAt})
    groups.get(key).entries.push({item})
  }
  const sheets=[...groups.values()]
  if(rx) return Number.isSafeInteger(q.revision) && q.revision>0 && row.EMR_Revision===q.revision &&
    sheets.reduce((n,b)=>n+b.entries.length,0)===q.count ? sheets : []
  if(q.type==='lab') return q.batch && sheets.length===1?sheets:[]
  const matches=sheets.filter(({entries})=>Math.max(...entries.map(({item})=>Date.parse(item.orderedAt)))===Date.parse(q.ordered)
    && entries.length===q.names?.length && entries.every(({item},i)=>item.name.trim()===q.names[i].trim()))
  return matches.length===1?matches:[]
}

export async function orderPdf(documents) {
  let pdf
  let pages=0
  for(const html of documents) {
    if(!html) throw Error('Missing form')
    const frame=document.createElement('iframe')
    frame.style.cssText='position:fixed;left:-3000px;top:0;width:900px;height:1400px;border:none'
    frame.setAttribute('sandbox','allow-same-origin')
    try {
      await new Promise(resolve=>{frame.onload=resolve;frame.srcdoc=html;document.body.append(frame)})
      const doc=frame.contentDocument
      if(doc.querySelector('.it-sheet')) return await createRequestFormPdf(doc)
      const [{default:capture},{jsPDF}]=await Promise.all([import('html2canvas'),import('jspdf')])
      pdf ??= new jsPDF({unit:'mm',format:'a4'})
      await Promise.all([...doc.images].map(img=>img.decode()))
      await doc.fonts.ready
      const sheets=doc.querySelectorAll('main.sheet,main.it-document > section')
      if(!sheets.length) throw Error('Empty form')
      for(const sheet of sheets) {
        const canvas=await capture(sheet,{scale:2,logging:false,backgroundColor:'#fff'})
        const scale=Math.min(206/canvas.width,293/canvas.height)
        if(!Number.isFinite(scale)||!canvas.width||!canvas.height) throw Error('Invalid sheet')
        if(pages++) pdf.addPage()
        pdf.addImage(canvas,'JPEG',(210-canvas.width*scale)/2,2,canvas.width*scale,canvas.height*scale)
      }
    } finally { frame.remove() }
  }
  if(!pages) throw Error('No order')
  return pdf.output('blob')
}


// Only render the exact committed source, including every active line, before upload.
export async function attachOrderPdf(row,q,render,send) {
  const rx=q.type==='medication'
  if(!['lab','ultrasound','xray','medication'].includes(q.type) || (!rx&&!q.batch)) throw Error('Missing scope')
  const raw=rx?row.Prescription_JSON:row.Lab_Orders_JSON
  const lines=(typeof raw==='string'?JSON.parse(raw):raw).filter(line=>rx ||
    (line.orderBatchId===q.batch && line.investigationType===q.type))
  const sheets=selectOrderSheets(row,{...q,count:lines.length,names:lines.map(line=>line.name),
    ordered:rx?null:new Date(Math.max(...lines.map(line=>Date.parse(line.orderedAt)))).toISOString()})
  if(!sheets.length || sheets.flatMap(s=>s.entries).length!==lines.length) throw Error('Incomplete attachment')
  const pdf=await orderPdf(sheets.map(batch=>render(q.type,batch,row)))
  if(pdf.size>12582912) throw Error('Attachment too large')
  const encoded=await new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result.split(',')[1])
    reader.onerror=reject
    reader.readAsDataURL(pdf)
  })
  await send({p_hn:q.patientId,p_visit:q.visitId,p_kind:q.type,p_batch:rx?String(q.revision):q.batch,p_lines:lines,p_pdf:encoded})
}
