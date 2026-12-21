export async function drawCover(canvas, patient) {
  canvas.width=1240;
  canvas.height=1754;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#fff';
  ctx.fillRect(0,0,1240,1754);
  ctx.strokeStyle='#166ab4';
  ctx.lineWidth=2;
  ctx.strokeRect(118,106,1004,1540);
  ctx.strokeRect(215,555,810,1);
  const logo=new Image();
  logo.src='/luckxay-logo.jpg';
  await Promise.all([document.fonts.ready,logo.decode().catch(()=>{})]);
  const family=getComputedStyle(document.body).fontFamily;
  function write(value,x,y,size,width,color='#111') {
    ctx.fillStyle=color;
    ctx.font='700 '+size+'px '+family;
    ctx.fillText(value || '—',x,y,width);
  }
  ctx.textAlign='center';
  if (logo.naturalWidth) {
    const scale=220/Math.max(logo.naturalWidth,logo.naturalHeight);
    const w=logo.naturalWidth*scale;
    ctx.drawImage(logo,620-w/2,240,w,logo.naturalHeight*scale);
  } else write('LUCKXAY HOSPITAL',620,360,44,810,'#166ab4');
  write('OPD CARD',620,920,80,810,'#166ab4');
  write('ໃບບັນທຶກຄົນເຈັບນອກ',620,982,30,810);
  ctx.textAlign='left';
  ctx.strokeStyle='#444';
  const name=[patient.Title,patient.First_Name,patient.Last_Name].filter(Boolean).join(' ');
  for(const [label,value,y] of [['HN',patient.Patient_ID,1350],['ຊື່ ແລະ ນາມສະກຸນ',name,1495]]) {
    write(label,215,y,28,255);
    write(value,505,y,44,520);
    ctx.strokeRect(215,y+36,810,0.5);
  }
}