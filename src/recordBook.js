import { drawCover } from './bookCover.js';
export function openRecordBook(content, patient, events, toolbar, valid) {
  const rows = [...content.querySelectorAll('.timeline-item')];
  const book = document.createElement('div');
  book.className = 'record-book';
  book.innerHTML = `<nav aria-label="ສາລະບານ"><h6>ສາລະບານ</h6></nav>
    <section class="record-reading"><div class="record-turn">
    <button type="button" aria-label="ໜ້າກ່ອນ"><i class="fas fa-chevron-left"></i></button>
    <strong aria-live="polite"></strong>
    <button type="button" aria-label="ໜ້າຕໍ່ໄປ"><i class="fas fa-chevron-right"></i></button>
    </div><div class="record-sheet"></div></section>`;
  const nav = book.querySelector('nav');
  const sheet = book.querySelector('.record-sheet');
  const history = patient.Underlying_Disease ? window.parsePatientDiseaseInfo(patient.Underlying_Disease || '') : {};
  sheet.append(...rows);
  const front=document.createElement('canvas');
  front.setAttribute('role','img');
  front.setAttribute('aria-label','OPD CARD · '+patient.Patient_ID+' · '+patient.First_Name+' '+patient.Last_Name);
  front.style.cssText='display:block;max-width:100%;max-height:100%;margin:auto;border:1px solid #ccd6df';
  sheet.prepend(front);
  drawCover(front,patient);
  const pages = [front,...rows];

  const [prev,next] = book.querySelectorAll('.record-turn button');
  let current = 0;
  const extra = document.createElement('select');
  extra.setAttribute('aria-label','ບັນທຶກອື່ນໆ');
  extra.add(new Option('ບັນທຶກອື່ນໆ','',true,true));
  extra.options[0].disabled = true;
  extra.onchange = () => turn(Number(extra.value));
  const links = pages.map((page,index) => {
    const link = document.createElement('button');
    link.type='button';
    const event = events[index-1];
    const date = event?.at.getTime() ? event.at.toLocaleString('en-GB',{dateStyle:'short',timeStyle:'short'}) : '';
    if (index && !event.visit) {
      const title = page.querySelector('.timeline-title span')?.textContent.trim() || event.kind;
      extra.add(new Option(date+' · '+title,index));
      return null;
    }
    link.innerHTML = '<strong></strong><small></small>';
    link.firstChild.textContent = index ? 'ຄັ້ງທີ '+event.ordinal : 'ໜ້າປົກ';
    link.lastChild.textContent = date.replace(',','');
    link.onclick = () => turn(index);
    nav.append(link);
    return link;
  });
  const tabs = document.createElement('div');
  tabs.className = 'book-tabs';
  const controls = book.querySelector('.record-turn');
  controls.prepend(tabs);
  if (extra.length > 1) controls.insertBefore(extra,prev);
  controls.append(toolbar);
  const view = document.createElement('div');
  sheet.prepend(view);
  let template;
  async function showForm(event, second) {
    const frame = document.createElement('iframe');
    frame.title = second ? 'Treatment Follow-up Form' : 'OPD Card';
    frame.setAttribute('sandbox','allow-same-origin');
    frame.style.cssText = 'width:100%;height:1110px;border:none;display:block';
    view.append(frame);
    try {
      if (!template) {
        const response = await fetch('/partials/print-areas.html');
        if (!response.ok) throw Error();
        const holder = document.createElement('template');
        holder.innerHTML = await response.text();
        template = holder.content.querySelector('#opd-print-area');
      }
      if (!valid() || !frame.isConnected) return;
      const doc = frame.contentDocument;
      for (const style of document.querySelectorAll('link[rel=stylesheet],style[data-vite-dev-id]')) {
        if (!style.href || new URL(style.href).origin === location.origin) doc.head.append(style.cloneNode(true));
      }
      const css = doc.createElement('style');
      css.textContent = 'html,body{display:block!important;height:auto!important;overflow:auto!important;background:white!important;margin:0!important;padding:0!important}body #opd-print-area.opdref{display:block!important;position:static!important;margin:auto!important;visibility:visible!important}';
      doc.head.append(css);
      const area = template.cloneNode(true);
      doc.body.append(area);
      const {visit:v,clinicalNote:n,doctor,nurse,at} = event;
      const date = at.getTime() ? at.toLocaleString('en-GB',{dateStyle:'short',timeStyle:'short'}) : '—';
      const cc = v.Chief_Complaint || v.Symptoms || n.chiefComplaint;
      const lines = (...parts) => parts.filter(Boolean).join('\n');
      await window.printOPDCard('history',0,{
        patientId:patient.Patient_ID,visitId:v.Visit_ID,symptoms:cc,recordedBy:nurse,
        temp:v.Temp,bp:v.BP,pulse:v.Pulse,rr:v.Respiratory_Rate,spo2:v.SpO2,weight:v.Weight,height:v.Height,
        opdPrintSymptoms:lines(cc,v.HPI || n.hpi,v.Physical_Exam || n.physicalExam),
        opdPrintTreatment:lines(v.Diagnosis,v.Treatment || n.treatment),
        opdPrintNotes:lines(v.Advice || n.advice,v.Follow_Up || n.followUp,doctor)
      },{doc,patient,date});
      area.querySelectorAll('.opd-page')[second ? 0 : 1].remove();
      const values = [date,cc,v.Notes || n.nurseNote,nurse,doctor];
      area.querySelectorAll('.opdref-nursing-note-table tbody tr:first-child td').forEach((cell,i)=>cell.textContent=values[i] || '');
      for (const [field,key] of [['Drug_Allergy','allergy'],['Underlying_Disease','disease'],['Underlying_Disease','medicine']]) {
        if (!patient[field] || (key==='medicine' && !history.regularMedicine)) doc.getElementById('popd_'+key+'_no')?.replaceChildren('☐');
      }
      const resize = () => { area.style.zoom = Math.min(1,doc.documentElement.clientWidth/706); };
      frame.contentWindow.onresize = resize;
      resize();
    } catch {
      if (frame.isConnected) frame.replaceWith('ໂຫຼດໃບກວດບໍ່ສຳເລັດ');
    }
  }
  function selectTab(key) {
    if (events[current-1]?.visit) tabs.dataset.active=key;
    view.replaceChildren();
    sheet.scrollTop = 0;
    for (const tab of tabs.children) tab.setAttribute('aria-pressed',String(tab.dataset.key===key));

    pages[current].hidden = key !== 'notes';
    if (key==='notes') return;
    if (key==='card' || key==='follow') return showForm(events[current-1],key==='follow');
    const sections = rows[current-1].querySelectorAll('.timeline-section-'+key);
    for (const section of sections) view.append(section.cloneNode(true));
    if (!sections.length) view.textContent='ບໍ່ພົບລາຍການໃນຄັ້ງກວດນີ້';
  }
  function menu(index) {
    tabs.replaceChildren();
    const visit = events[index-1]?.visit;
    for (const [key,label] of Object.entries({card:'OPD Card',follow:'ໃບຕິດຕາມ',notes:index?'ລາຍລະອຽດ':'ໜ້າປົກ',lab:'Lab',ultrasound:'US',xray:'X-Ray',med:'PMC'})) {
      if (!visit && key !== 'notes') continue;
      const button = document.createElement('button');
      button.type='button';
      button.dataset.key=key;
      button.textContent=label;
      button.onclick=()=>selectTab(key);
      tabs.append(button);
    }
    const active = tabs.dataset.active;
    selectTab(visit ? active || 'card' : 'notes');
  }
  function turn(index) {
    current = index;
    pages.forEach((page,i) => {
      page.hidden = i !== index;
      links[i]?.setAttribute('aria-current', i === index ? 'page' : 'false');
    });
    menu(index);
    prev.disabled = index === 0;
    next.disabled = index === pages.length-1;
    book.querySelector('.record-turn strong').textContent = 'ໜ້າ '+(index+1)+' / '+pages.length;
    sheet.scrollTop = 0;
    extra.value = links[index] ? "" : String(index);
    links[index]?.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  prev.onclick = () => turn(current-1);
  next.onclick = () => turn(current+1);
  content.replaceChildren(book);
  const start = () => { if (valid()) turn(0); };
  if (valid()) start();
  else content.closest('.modal').addEventListener('shown.bs.modal',start,{once:true});
  book.addEventListener('click', async e => {
    const link = e.target.closest('a.timeline-result-file');
    if (!link) return;
    const url = new URL(link.href, location.href);
    if (!['/api/lis/result-file','/api/uxi/result-file'].includes(url.pathname) ||
        ![location.origin,'https://his.luckxayhospitallaos.com'].includes(url.origin)) return;
    e.preventDefault();
    if (!valid()) return;
    const dialog = document.createElement('dialog');
    dialog.className='patient-book';
    dialog.innerHTML='<header><strong>ຜົນກວດ PDF</strong><span role="status">ກຳລັງໂຫຼດ…</span><a hidden download="result.pdf">ດາວໂຫຼດ PDF</a><button type="button" class="btn btn-outline-secondary">ປິດ</button></header>';
    book.append(dialog);
    let src;
    const timer=setInterval(()=>{if (!valid()) dialog.close()},500);
    dialog.onclose=()=>{
      clearInterval(timer);
      if (src) URL.revokeObjectURL(src);
      dialog.remove();
    };
    dialog.querySelector('button').onclick=()=>dialog.close();
    dialog.showModal();
    const status=dialog.querySelector('span');
    try {
      const blob=await window.fetchHisResultBlob(location.origin+url.pathname+url.search);
      if (!(await blob.slice(0,1024).text()).includes('%PDF-')) throw Error();
      if (!valid() || !dialog.open) return;
      src=URL.createObjectURL(blob.slice(0,blob.size,'application/pdf'));
      const frame=document.createElement('iframe');
      frame.title='ຜົນກວດ PDF';
      frame.src=src;
      dialog.append(frame);
      Object.assign(dialog.querySelector('a'),{href:src,hidden:false});
      status.textContent='';
    } catch {
      status.textContent='ເປີດ PDF ບໍ່ໄດ້ ກະລຸນາກວດສິດ ຫຼື ໄຟລ໌ຕົ້ນສະບັບ';
    }
  });
}
