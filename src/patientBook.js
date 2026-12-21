import { drawCover } from './bookCover.js';
import { PDFDocument } from 'pdf-lib';

const ink = '#153451', blue = '#146494', teal = '#087762';
const clean = x => String(x ?? '').trim() || '—';

export async function makeBook({ patient:p, gaps, records, sources, valid, progress }) {
  await document.fonts.ready;
  const pdf = await PDFDocument.create();
  const canvas = document.createElement('canvas');
  canvas.width = 1240;
  canvas.height = 1754;
  const ctx = canvas.getContext('2d');
  const font = getComputedStyle(document.body).fontFamily;
  const name = [p.Title,p.First_Name,p.Last_Name].filter(Boolean).join(' ');
  const assertCurrent = () => { if (!valid()) throw new Error('Timeline closed'); };
  function text(value,x,y,size=24,color=ink,bold=false,max=1112) {
    ctx.font = (bold?'700 ':'400 ') + size+'px '+font;
    ctx.fillStyle = color;
    ctx.fillText(clean(value),x,y,max);
  }
  let y, section;
  function begin(title) {
    section = title;
    ctx.fillStyle = 'white';
    ctx.fillRect(0,0,1240,1754);
    ctx.fillStyle = ink;
    ctx.fillRect(0,0,1240,106);
    text('LUCKXAY HOSPITAL',64,47,29,'white',true);
    text('ປື້ມຕິດຕາມການຮັກສາ   /   PATIENT RECORD',64,82,20,'#c4e6ee');
    text('HN   '+p.Patient_ID,740,47,25,'white',true,430);
    text(name,740,82,22,'white',false,430);
    text(title,64,175,34,blue,true);
    text('ຂໍ້ມູນສ່ວນບຸກຄົນ   •   CONFIDENTIAL     /     '+new Date().toLocaleDateString('en-GB'),64,1700,20,blue);
    text('ໜ້າ  '+(pdf.getPageCount()+1),1050,1700,22,blue,true);
    y=220;
  }
  async function finish() {
    assertCurrent();
    const img=await pdf.embedPng(await (await new Promise(resolve=>canvas.toBlob(resolve))).arrayBuffer());
    pdf.addPage([595,842]).drawImage(img,{x:0,y:0,width:595,height:842});
  }
  async function room(h) {
    if(y+h>1640){await finish();begin(section);}
  }
  const segmenter=new Intl.Segmenter('lo',{granularity:'grapheme'});
  async function line(value,strong=false) {
    for(const raw of clean(value).split(/\r?\n/)){
      let part='';
      for(const {segment} of segmenter.segment(raw)){
        ctx.font=(strong?'700 ':'400 ')+'24px '+font;
        if(ctx.measureText(part+segment).width>1080){
          await room(41);text(part,78,y+28,24,strong?blue:ink,strong);y+=41;part='';
        }
        part+=segment;
      }
      await room(41);text(part,78,y+28,24,strong?blue:ink,strong);y+=41;
    }
  }
  async function band(title) {
    await room(125);
    ctx.fillStyle='#e6f3f6';ctx.fillRect(64,y,1112,55);
    text(title,78,y+37,25,teal,true,1080);y+=64;
  }
  await drawCover(canvas,p);
  await finish();
  begin('ແຟ້ມປະຫວັດຄົນເຈັບ   /   OPD CARD');
  if(gaps.length) await line('ຂໍ້ມູນອາດບໍ່ຄົບ · '+gaps.join(', '),true);
  const allergy=p.Drug_Allergy ? window.parsePatientAllergyInfo(p.Drug_Allergy || '') : {};
  const history=p.Underlying_Disease ? window.parsePatientDiseaseInfo(p.Underlying_Disease || '') : {};
  await band('ຂໍ້ມູນຄົນເຈັບ');
  for(const [label,value] of [
    ['ຊື່ ແລະ ນາມສະກຸນ',name],['HN ເກົ່າ',p.Old_Patient_ID],['ເພດ',p.Gender],
    ['ວັນເກີດ',p.Date_of_Birth],['ອາຍຸ',window.formatAgeFromDob(p.Date_of_Birth,p.Age)],
    ['ເບີໂທ',p.Phone_Number],['ທີ່ຢູ່',[p.Address || p.House_No,p.Village,p.District,p.Province].filter(Boolean).join(' · ')],
    ['ອົງກອນ / ປະກັນ',[p.Name_Org,p.Insurance_Company].filter(Boolean).join(' · ')],
    ['ໝວດເລືອດ',p.Blood_Type],['ປະຫວັດແພ້ຢາ',[allergy.allergy,allergy.symptoms].filter(Boolean).join(' · ')],
    ['ພະຍາດປະຈຳຕົວ',history.disease],['ຢາປະຈຳ',history.regularMedicine || p.Regular_Medicine],
    ['ອາຊີບ',p.Occupation],['ສັນຊາດ',p.Nationality],['ຕິດຕໍ່ສຸກເສີນ',[p.Emergency_Name,p.Emergency_Relation,p.Emergency_Contact].filter(Boolean).join(' · ')]
  ]) await line(label+'   ·   '+clean(value));
  y+=28;
  await band('ສາລະບານ   /   '+records.length+' ບັນທຶກ');
  for(const [i,r] of records.entries()) await line((i+1)+'    '+r.date+'    '+r.title);
  await finish();
  begin('ປະຫວັດການຮັກສາ   /   ລ່າສຸດກ່ອນ');
  for(const [i,r] of records.entries()){
    await band((i+1)+'    '+r.date+'    '+r.title);
    for(const item of r.lines) await line(item);
    y+=18;
  }
  await finish();
  const failed=[];
  for(const [i,source] of sources.entries()){
    assertCurrent();
    progress(i+1,sources.length);
    try {
      const u=new URL(source.url,location.href);
      if(u.origin!==location.origin || !['/api/lis/result-file','/api/uxi/result-file'].includes(u.pathname)) throw new Error();
      const blob=await window.fetchHisResultBlob(u.href);
      assertCurrent();
      const report=await PDFDocument.load(await blob.arrayBuffer());
      if(!report.getPageCount()) throw new Error();
      const pages=await pdf.copyPages(report,report.getPageIndices());
      for(const page of pages) pdf.addPage(page);
    } catch {failed.push(source.label);}
  }
  assertCurrent();
  if(failed.length){
    begin('ເອກະສານທີ່ແນບບໍ່ໄດ້');
    for(const label of failed) await line(label);
    await finish();
  }
  return {blob:new Blob([await pdf.save()],{type:'application/pdf'}),failed};
}
