export const itemFonts = ['Times New Roman', 'Phetsarath OT', 'Noto Sans Lao', 'Arial', 'Calibri', 'Tahoma'];

export function itemSize(item, page) {
  const height = (item.originalPosition || item).height;
  return item.fontSize ?? (item.original && height >= 9 && height <= 14
    ? Math.round((height - 2) * 100) / 100 : page.image.includes('imaging-') ? 10 : 8);
}

const slot = ({page,x,y,width,height}) => ({page,x,y,width,height});
export function moveBox(item, box) {
  if (item.original) item.originalPosition ??= slot(item);
  Object.assign(item, box);
}

function number(item, value) {
  if (item.number === value) return;
  if (item.original) item.originalNumber ??= item.number;
  item.number = value;
}

// Bound a run by gaps between printed sections. Never push rows into the next heading.
function run(items, target) {
  const column = items.filter(i => i.enabled !== false && i.page === target.page &&
    Math.abs(i.x-target.x)<5).sort((a,b)=>a.y-b.y);
  let first = column.indexOf(target), last = first;
  const adjacent = (a,b) => b.y-a.y-a.height <= Math.max(2,a.height*.55);
  while (first>0 && adjacent(column[first-1],column[first])) first--;
  while (last+1<column.length && adjacent(column[last],column[last+1])) last++;
  return column.slice(first,last+1);
}

export function insertBox(items, item, target, after, isNew = false, page = null, pages = null) {
  const group = run(isNew ? items.filter(i=>i!==item) : items, target);
  const slots = group.map(slot);
  const inside = group.includes(item);
  const order = group.filter(i => i!==item);
  const index = order.indexOf(target) + Number(after);
  order.splice(index,0,item);
  if (order.every((i,n)=>i===group[n])) return true;
  const start = slots[0].y, end = slots.at(-1).y + slots.at(-1).height;
  const height = order.reduce((sum,i)=>sum+i.height,0);
  const scale = Math.min(1,(end-start)/height);
  const flowed = !inside && page ? flow(items,item,target,after,page,pages) : null;
  if (flowed===false || (flowed===null && scale < .66)) return false;
  const gap = Math.max(0,end-start-height)/(order.length-1);
  const old = item.number;
  const dest = target.number + Number(after) - Number(old < target.number);
  if (inside) {
    const numbers = group.map(i=>i.number);
    order.forEach((i,n)=>number(i,numbers[n]));
  } else {
    for (const i of items) {
      if (i===item || i.enabled===false) continue;
      if (i.number>=dest && i.number<old) number(i,i.number+1);
      else if (i.number>old && i.number<=dest) number(i,i.number-1);
    }
    number(item,dest);
  }
  let y = start;
  if (!flowed) order.forEach((i,n)=>{
    const h = i.height*scale;
    moveBox(i,{...slots[Math.min(n,slots.length-1)],y,height:h});
    y+=h+gap;
  });
  const source = items.indexOf(item);
  items.splice(source,1);
  items.splice(items.indexOf(target)+Number(after),0,item);
  if (pages?.some(p=>p.flowTitles)) {
    let n=1;
    for (const row of items) if (row.enabled!==false) number(row,n++);
  }
  return true;
}

// Coordinates in points for the printed tables. Columns without editable
// records (notably the MRI artwork) are deliberately outside the flow.
const layouts = {
  '/order-forms/blank.png': {edges:[12,202,392,583],top:36,bottom:732,titles:[]},
  '/order-forms/lab-1.png': {
    edges:[10,146,277,433,585], top:214, bottom:734,
    titles:[[0,215,'Hematology'],[0,330,'Biochemistry'],[0,563,'Immunology'],
      [1,293,'Stool/Urine'],[1,392,'Cardiology'],[1,458,'Ultrasound'],
      [2,214,'Xray'],[3,619,'ENT']]
  },
  '/order-forms/lab-2.png': {
    edges:[8,178,315,583], top:88, bottom:733,
    titles:[[0,88,'Ob-Gynecology Investigation'],[1,88,'Lab'],[2,88,'Surgical']]
  },
  '/order-forms/imaging-1.png': {
    edges:[10,199,392,585], top:325, bottom:727,
    titles:[[0,328,'Xray',23],[1,672,'Ultrasound']]
  },
  '/order-forms/imaging-2.png': {
    edges:[10,299], top:99, bottom:500, titles:[[0,105,'CT SCAN',28]]
  }
};

export function tableTitles(page) {
  const layout=layouts[page.image];
  if (!layout) return [];
  return layout.titles.map(([column,y,text,height=16],index)=>{
    const original={x:layout.edges[column]+1,y,width:layout.edges[column+1]-layout.edges[column]-3,height};
    const box=page.headingBoxes?.[index] || original;
    return {index,text,original,...slot(box)};
  });
}

export function validHeadings(page) {
  if (page.flowTitles!==undefined && (!Array.isArray(page.flowTitles) || page.flowTitles.length>40 ||
    !page.flowTitles.every(h=>h && typeof h.text==='string' && h.text.length<=80 &&
      [h.x,h.y,h.width,h.height].every(Number.isFinite) && h.x>=0 && h.y>=0 &&
      h.width>0 && h.height>0 && h.x+h.width<=page.width && h.y+h.height<=page.height))) return false;
  if (page.headingBoxes===undefined) return true;
  return Array.isArray(page.headingBoxes) && page.headingBoxes.length===layouts[page.image]?.titles.length &&
    page.headingBoxes.every(b=>b && [b.x,b.y,b.width,b.height].every(Number.isFinite) &&
      b.x>=0 && b.y>=0 && b.width>0 && b.height>0 && b.x+b.width<=page.width && b.y+b.height<=page.height);
}

// Stage every page before applying positions. Existing continuation pages come first.
function flow(items,item,target,after,page,pages) {
  const plan=[];
  const positions=new Map();
  const titles=new Set();
  let carry=[];
  let pageNumber=target.page;
  do {
    const layout=layouts[page.image];
    if (!layout) return plan.length ? false : null;
    const {edges,top,bottom}=layout;
    const columnOf=r=>edges.findIndex((edge,i)=>r.x>=edge && r.x<edges[i+1]);
    const start=plan.length?0:columnOf(target);
    if (start<0 || (!plan.length && (target.y<top || target.y>=bottom))) return null;
    const labels=page.flowTitles || tableTitles(page);
    labels.forEach(h=>titles.add(h));
    const records=items.filter(i=>i!==item && i.page===pageNumber && i.enabled!==false && i.y>=top && i.y<bottom);
    const here=[...records,...labels];
    const firstPage=!plan.length;
    plan.push({page,pageNumber,labels});
    for (let c=start;c<edges.length-1;c++) {
      const existing=here.filter(r=>columnOf(r)===c).sort((a,b)=>a.y-b.y);
      let queue, y, offset;
      if(firstPage && c===start) {
        const k=existing.indexOf(target)+Number(after);
        const prev=existing[k-1];
        y=after?target.y+target.height:target.y;
        if(prev) y=Math.max(y,prev.y+prev.height);
        queue=[item,...existing.slice(k)];
        offset=item.height;
      } else {
        y=top;
        queue=[...carry,...existing];
        offset=carry.reduce((s,r)=>s+r.height,0);
      }
      carry=[];
      const last=c===edges.length-2;
      let remaining=queue.reduce((s,r)=>s+r.height,0);
      for(let n=0;n<queue.length;n++){
        const r=queue[n], heading=titles.has(r);
        if(existing.includes(r)) {
          const preferred=r.y+offset;
          y=Math.max(y,last?Math.min(preferred,bottom-remaining):preferred);
        }
        const needed=r.height+(heading?(queue[n+1]?.height||0):0);
        if(y+needed>bottom+.01){
          const previous=queue[n-1];
          if(titles.has(previous)) {
            positions.delete(previous);
            carry=queue.slice(n-1);
          } else carry=queue.slice(n);
          break;
        }
        const x=edges[c]+(heading?1:3);
        positions.set(r,{page:pageNumber,x,y,width:edges[c+1]-x-2,height:r.height,column:c+1});
        y+=r.height;
        remaining-=r.height;
      }
      if(!carry.length) break;
    }
    if(carry.length) {
      if(!pages || pageNumber>=10) return false;
      pageNumber++;
      page=pages[pageNumber-1] || {image:'/order-forms/blank.png',width:595.276,height:841.89,pickerTop:36,pickerBottom:732};
    }
  } while(carry.length);

  for(const entry of plan) {
    const {page,pageNumber,labels}=entry;
    if(pages && pageNumber>pages.length) pages.push(page);
    if(plan.length===1 && !page.flowTitles) {
      page.headingBoxes=labels.map(h=>slot(positions.get(h)||h));
    } else {
      page.flowTitles=Array.from(titles).filter(h=>(positions.get(h)?.page===pageNumber ||
        (!positions.has(h) && labels.includes(h)))).map(h=>({...slot(positions.get(h)||h),text:h.text}));
      delete page.headingBoxes;
    }
  }
  for(const [row,box] of positions) if(!titles.has(row)) moveBox(row,box);
  return true;
}

// Close the vacancy in visual order, keeping a section label with its first row.
function closeGap(template, removed) {
  const columns=[];
  const headings=new Set();
  for(let i=removed.page-1;i<template.pages.length;i++){
    const page=template.pages[i], layout=layouts[page.image];
    if(!layout) break;
    const labels=page.flowTitles || tableTitles(page);
    labels.forEach(h=>headings.add(h));
    const rows=template.items.filter(r=>r.page===i+1 && r.enabled!==false);
    const {edges,top,bottom}=layout;
    for(let c=0;c<edges.length-1;c++){
      const left=edges[c],right=edges[c+1];
      const blocks=[...labels,...rows].filter(r=>r.x>=left && r.x<right && r.y>=top && r.y<bottom)
        .sort((a,b)=>a.y-b.y);
      columns.push({page,index:i+1,c,left,right,top,bottom,blocks});
    }
  }
  const start=columns.findIndex(col=>col.blocks.includes(removed));
  if(start<0){
    // Free-positioned items on a custom image have no known table boundaries.
    for(const row of template.items){
      if(row.page===removed.page && row.enabled!==false && row.y>removed.y && Math.abs(row.x-removed.x)<5)
        moveBox(row,{y:Math.max(removed.y,row.y-removed.height)});
    }
    return;
  }
  const all=columns.flatMap(col=>col.blocks);
  const before=all[all.indexOf(removed)-1], after=all[all.indexOf(removed)+1];
  const emptyTitle=headings.has(before) && (!after || headings.has(after)) ? before : null;
  const oldY=new Map(all.map(r=>[r,r.y]));
  const changed=new Set();
  const remove=new Set([removed,emptyTitle]);
  for(let i=start;i<columns.length;i++){
    const col=columns[i];
    const first=col.blocks.findIndex(r=>remove.has(r));
    if(first<0) break;
    changed.add(col.page);
    let y=oldY.get(col.blocks[first]);
    const kept=col.blocks.slice(0,first);
    const rest=col.blocks.slice(first).filter(r=>!remove.has(r));
    const next=columns[i+1]?.blocks || [];
    const pull=next.slice(0,headings.has(next[0])?2:1);
    const required=pull.reduce((sum,r)=>sum+r.height,0);
    let remaining=rest.reduce((sum,r)=>sum+r.height,0);
    const fits=pull.length && y+remaining+required<=col.bottom+.001;
    const limit=col.bottom-(fits?required:0);
    const shift=(rest[0]?.y??y)-y;
    for(const r of rest){
      y=Math.max(y,Math.min(r.y-shift,limit-remaining));
      if(headings.has(r)) r.y=y;
      else moveBox(r,{y});
      kept.push(r);
      y+=r.height;
      remaining-=r.height;
    }
    if(fits){
      for(const r of pull){
        const x=col.left+(headings.has(r)?1:3);
        const box={page:col.index,column:col.c+1,x,y,width:col.right-x-2,height:r.height};
        if(headings.has(r)) Object.assign(r,box);
        else moveBox(r,box);
        kept.push(r);
        remove.add(r);
        y+=r.height;
      }
    }
    col.blocks=kept;
    if(!fits) break;
  }
  for(const page of changed){
    page.flowTitles=columns.filter(c=>c.page===page).flatMap(c=>c.blocks)
      .filter(r=>headings.has(r)).map(r=>({...slot(r),text:r.text}));
    delete page.headingBoxes;
  }
}

export function deleteBox(template,id) {
  const active=template.items.filter(r=>r.enabled!==false);
  const index=active.findIndex(r=>r.id===id);
  const row=active[index];
  if(row){
    closeGap(template,row);
    if(row.original){
      // Retain a mask for text baked into the background, not a selectable row.
      row.originalPosition ??= slot(row);
      row.enabled=false;
      row.hiddenOriginal=true;
    } else template.items.splice(template.items.indexOf(row),1);
    let n=1;
    for(const item of template.items) if(item.enabled!==false) number(item,n++);
  } else {
    template.fields=template.fields.filter(f=>f.id!==id);
  }
  while(template.pages.length>1){
    const last=template.pages.length;
    if(template.fields.some(f=>f.page===last) ||
       template.items.some(i=>i.page===last && !i.hiddenOriginal)) break;
    template.pages.pop();
    template.items=template.items.filter(i=>{
      if(i.originalPosition?.page===last){
        if(i.hiddenOriginal) return false;
        delete i.originalPosition;
        i.original=false;
      }
      if(i.page===last && i.hiddenOriginal) i.page=i.originalPosition?.page ?? last-1;
      return true;
    });
  }
  return active[index+1] || active[index-1];
}
