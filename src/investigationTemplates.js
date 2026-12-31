import { deleteBox, tableTitles, validHeadings, itemFonts, itemSize, insertBox, moveBox } from './investigationBoxes.js';
import defaults from './investigationTemplateDefaults.json' with { type: 'json' };
import { escapeHisHtml as esc } from '../shared/his-html.js';
import { createRequestFormPdf } from './requestFormPdf.js';

const STORAGE_KEY = 'his_investigation_templates_v1';
const clone = value => JSON.parse(JSON.stringify(value));
export const normalizeInvestigationName = value => String(value || '').toLowerCase()
  .replace(/\((?:lab\s*imdc|lab\s*thai|150\s*hospital|sth|mtp\s*lab)\)/gi, '')
  .replace(/[^a-z0-9\u0e80-\u0eff]+/g, '');
export const defaultInvestigationTemplates = () => clone(defaults);
const safeImage = value => /^\/order-forms\/[a-z0-9-]+\.png$/i.test(value)
  || /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(value);

export function validateInvestigationTemplates(templates) {
  if (!Array.isArray(templates) || !templates.length || templates.length > 20) throw new Error('ຕ້ອງມີແບບໃບສັ່ງ 1–20 ແບບ');
  const ids = new Set();
  for (const template of templates) {
    if (!/^[a-z0-9_-]+$/i.test(template.id || '') || ids.has(template.id) || !String(template.title || '').trim()) throw new Error('ຊື່ ຫຼື ID ແບບໃບສັ່ງບໍ່ຖືກຕ້ອງ');
    ids.add(template.id);
    if (!Array.isArray(template.pages) || !template.pages.length || template.pages.length > 10) throw new Error('ຈຳນວນໜ້າບໍ່ຖືກຕ້ອງ');
    template.pages.forEach(page => {
      if (!validHeadings(page) || !safeImage(page.image) || !Number.isFinite(page.width) || page.width <= 0 || !Number.isFinite(page.height) || page.height <= 0) throw new Error('ຮູບໜ້າໃບສັ່ງບໍ່ຖືກຕ້ອງ');
    });
    if (!Array.isArray(template.items) || !Array.isArray(template.fields) || template.items.length > 1000 || template.fields.length > 100) throw new Error('ລາຍການໃນແບບໃບສັ່ງບໍ່ຖືກຕ້ອງ');
    if (template.preferredFor?.some(type => !['lab','ultrasound','xray'].includes(type))) throw new Error('ປະເພດແບບໃບສັ່ງບໍ່ຖືກຕ້ອງ');
    const rowIds = new Set();
    for (const row of [...template.items, ...template.fields]) {
      if (row.fontFamily !== undefined && !itemFonts.includes(row.fontFamily)) throw new Error('ຟອນບໍ່ຖືກຕ້ອງ');
      if (row.fontSize !== undefined && (!Number.isFinite(row.fontSize) || row.fontSize<5 || row.fontSize>36)) throw new Error('ຂະໜາດຟອນ 5–36 pt');
      const page = template.pages[row.page - 1];
      if (!/^[a-z0-9_-]+$/i.test(row.id || '') || rowIds.has(row.id) || !page || !Number.isInteger(row.page)) throw new Error('ລາຍການ ຫຼື ໜ້າບໍ່ຖືກຕ້ອງ');
      rowIds.add(row.id);
      if (![row.x, row.y, row.width, row.height].every(Number.isFinite) || row.x < 0 || row.y < 0 || row.width <= 0 || row.height <= 0 || row.x + row.width > page.width + 1 || row.y + row.height > page.height + 1) throw new Error('ຕຳແໜ່ງລາຍການຕ້ອງຢູ່ພາຍໃນໜ້າ');
      if ('name' in row && (!row.name.trim() || !['lab', 'ultrasound', 'xray'].includes(row.type))) throw new Error('ຊື່ ຫຼື ປະເພດກວດບໍ່ຖືກຕ້ອງ');
      if ('key' in row && (!['patientId','patientName','phone','orderNo','date','diagnosis','history','doctor'].includes(row.key) || !Number.isFinite(row.fontSize) || row.fontSize < 5 || row.fontSize > 36)) throw new Error('ຊ່ອງຂໍ້ມູນບໍ່ຖືກຕ້ອງ');
      if (row.originalPosition && (!template.pages[row.originalPosition.page-1] || ![row.originalPosition.x,row.originalPosition.y,row.originalPosition.width,row.originalPosition.height].every(Number.isFinite))) throw new Error('ຕຳແໜ່ງເດີມບໍ່ຖືກຕ້ອງ');
    }
  }
  return templates;
}

export function loadInvestigationTemplates(storage = globalThis.localStorage) {
  try {
    const saved = storage?.getItem(STORAGE_KEY);
    const templates = saved ? validateInvestigationTemplates(JSON.parse(saved)) : defaultInvestigationTemplates();
    const row = templates.find(t=>t.id==='lab')?.items.find(x=>x.id==='lab-2-1-33');
    if (row?.name === 'NGD NIPS All Chromosome Others Us………………………...') {
      row.name = row.baseName = 'NGD NIPS All Chromosome';
      row.height = 10;
    }
    return templates;
  } catch { return defaultInvestigationTemplates(); }
}

export function saveInvestigationTemplates(templates, storage = globalThis.localStorage) {
  validateInvestigationTemplates(templates);
  storage.setItem(STORAGE_KEY, JSON.stringify(templates));
}

const position = (row, page) => `left:${row.x / page.width * 100}%;top:${row.y / page.height * 100}%;width:${row.width / page.width * 100}%;height:${row.height / page.height * 100}%;`;
const itemMatches = (item, name) => [item.name, item.baseName].some(candidate => normalizeInvestigationName(candidate) === normalizeInvestigationName(name));

export function investigationCatalog(templates) {
  const unique = new Map();
  for (const template of templates) for (const item of template.items) {
    if (item.enabled === false) continue;
    const key = `${item.type}:${normalizeInvestigationName(item.name)}`;
    if (!unique.has(key)) unique.set(key, { ...item, templateId: template.id });
  }
  return [...unique.values()];
}

export function renderInvestigationSheet(template, pageNumber, options = {}) {
  const page = template.pages[pageNumber - 1];
  const selected = options.selected || [];
  const query = String(options.query || '').toLowerCase().trim();
  const rows = template.items.filter(item => item.page === pageNumber);
  const byId = new Map();
  for (const entry of options.catalog || []) {
    const ref = entry.formReference;
    if (ref?.templateId === template.id && !byId.has(ref.id)) byId.set(ref.id, entry);
  }
  // The imaging artwork repeats 63/64 in the preceding column. Keep the
  // last active occurrence together with the remaining ultrasound choices.
  const ultrasoundRows = new Map();
  const choiceKey = item => JSON.stringify([item.number, item.name]);
  if (options.interactive || options.type === 'ultrasound') {
    for (const row of rows) {
      if (row.type === 'ultrasound' && row.enabled !== false && row.number) {
        ultrasoundRows.set(choiceKey(row), row);
      }
    }
  }
  const editAttrs = row => options.editor && row.enabled!==false ? `${'name' in row?'draggable="true"':''} data-edit-id="${esc(row.id)}" title="${esc(row.name || row.label)}"` : '';
  const overlay = rows.map(item => {
    const canonical = item.type === 'ultrasound' && ultrasoundRows.get(choiceKey(item));
    if (canonical && canonical !== item) {
      return `<span aria-hidden="true" style="position:absolute;background:white;pointer-events:none;${position(item,page)}"></span>`;
    }
    const isSelected = selected.some(name => itemMatches(item, name));
    const active = item.enabled !== false && (!options.restrictType || item.type === options.type);
    const matches = !query || `${item.number} ${item.name} ${item.baseName || ''}`.toLowerCase().includes(query);
    const catalogItem = byId.get(item.id)
      || options.catalog?.find(row => itemMatches(item, row.formReference?.name || row.name));
    if (item.hiddenOriginal && item.originalPosition) return '';
    const changed = item.fontFamily || item.fontSize || !item.original || item.name !== item.baseName || item.number !== (item.originalNumber ?? item.number) || item.hiddenOriginal || item.originalPosition;
    // Extracted rows start 10pt before the number, with 1pt above and below the text.
    let replacement = '';
    if (changed) {
      const size = itemSize(item,page);
      const font = itemFonts.includes(item.fontFamily) ? item.fontFamily : itemFonts[0];
      const unit = 100 / page.width;
      // Keep printed line breaks, secondary checkboxes and bilingual text during flow.
      const src = item.originalPosition;
      const reuse = (page.headingBoxes || page.flowTitles) && item.original && src?.page===pageNumber &&
        src.width>0 && src.height>0 && item.name===item.baseName && !item.fontFamily &&
        !item.fontSize && item.enabled!==false && Math.abs(src.height-item.height)<.01 &&
        String(item.originalNumber??item.number).length===String(item.number).length;
      const keepBox = item.original && (!src || reuse) && item.enabled !== false;
      const inset = keepBox ? 'left' : 'padding-left';
      const numberOnly = keepBox && !item.fontFamily && !item.fontSize && item.name === item.baseName &&
        item.originalNumber != null && String(item.originalNumber).length === String(item.number).length;
      // Extracted heights can include Lao diacritics. Only mask the printed
      // digits, not the beginning of the adjacent clinical label.
      const printSize = page.image.includes('/lab-') ? 8 : page.image.includes('imaging-2') ? 10.5 : 10;
      const numberWidth = (1 + printSize * (.5 * String(item.number).length + .35)) * unit;
      const text = item.enabled === false ? '' : numberOnly ? `${esc(item.number)}.` : `${esc(item.number || '')}. ${esc(item.name)}`;
      replacement = `<span class="it-replacement" style="${numberOnly?'width:'+numberWidth+'cqw;right:auto;':''}font-family:'${font}','Phetsarath OT','Noto Sans Lao',serif;font-size:${(numberOnly?printSize:size)*unit}cqw;${inset}:${(keepBox?9:10)*unit}cqw;${keepBox?'padding-left:'+unit+'cqw':''}">${text}</span>`;
      if (reuse) {
        const w = Math.min(src.width,item.width);
        const crop = [src.x/page.width,src.y/page.height,w/page.width,src.height/page.height];
        const patch = `<span aria-hidden="true" class="it-print-crop" data-crop="${crop.join(',')}" style="width:${w*unit}cqw;background-size:100cqw auto;background-position:${-src.x*unit}cqw ${-src.y*unit}cqw;background-image:url('${safeImage(page.image)?page.image:''}')"></span>`;
        replacement = patch + (numberOnly ? replacement : '');
      }
      if (!keepBox && text) replacement += `<span class="it-empty-box" style="width:${5*unit}cqw;height:${5*unit}cqw;top:${2*unit}cqw"></span>`;
    }
    if (options.interactive && active && matches && catalogItem) {
      const nativeMark = options.type === 'lab';
      return `<label class="it-row ${nativeMark ? 'it-lab-choice' : isSelected ? 'it-selected' : ''} ${query ? 'it-match' : ''}" style="${position(item,page)}" title="${esc(item.name)}">
        ${replacement}<input aria-label="${esc(item.name)}" type="checkbox" ${isSelected ? 'checked' : ''} data-catalog-index="${catalogItem.index}" onchange="window.toggleEMRLabPickerSelection(${catalogItem.index},this.checked)"><span aria-hidden="true" class="it-check">${nativeMark || isSelected ? '✓' : ''}</span></label>`;
    }
    return `<div ${editAttrs(item)} class="it-row ${options.interactive && (!active || !matches) ? 'it-muted' : ''}" style="${position(item,page)}">${replacement}${isSelected && active && !options.interactive ? '<span class="it-check">✓</span>' : ''}</div>`;
  }).join('');
  const masks = template.items.filter(item => item.originalPosition?.page === pageNumber).map(item =>
    `<span class="it-row" style="${position(item.originalPosition,page)}background:white"></span>`).join('');
  const fields = (options.fields || []).filter(field => field.page === pageNumber).map(field => {
    const value = options.values?.[field.key] || (options.editor && field.label);
    if (!value) return '';
    return `<span class="it-field" ${editAttrs(field)} style="${position(field,page)}font-size:${options.editor?(field.fontSize||11)*100/page.width+'cqw':(field.fontSize||11)+'pt'}">${esc(value)}</span>`;
  }).join('');
  const shifted = page.headingBoxes ? tableTitles(page).filter(h =>
    h.y!==h.original.y || h.x!==h.original.x || h.width!==h.original.width) : [];
  const erasedTitles = (page.flowTitles ? tableTitles(page) : shifted).map(h=>`<span class="it-row" style="${position(h.original,page)}background:white"></span>`).join('');
  const movedTitles = (page.flowTitles || shifted).map(h=>`<span class="it-flow-title" style="${position(h,page)}font-size:${Math.min(11,h.width*1.65/h.text.length)*100/page.width}cqw">${esc(h.text)}</span>`).join('');
  const imaging = !page.headingBoxes && !page.flowTitles && options.interactive && !options.fullPage && page.image === '/order-forms/imaging-1.png'
    && rows.some(item => (item.originalNumber ?? item.number) == 63 && item.x > 390 && item.enabled !== false)
    && rows.some(item => (item.originalNumber ?? item.number) == 63 && item.x < 390 && item.original && !item.originalPosition)
    && !rows.some(item => item.x > 200 && item.x < 390 && item.y > 668 && ![63,64].includes(Number(item.originalNumber ?? item.number)));
  // Cover the printed duplicate heading and checkbox edges, not the live right column.
  const heading = imaging ? `<span style="position:absolute;background:white;${position({x:0,y:304,width:page.width,height:19.82},page)}"></span><span aria-hidden="true" style="position:absolute;background:white;${position({x:201,y:668,width:191,height:59},page)}"></span>
    <span class="it-us-title" style="${position({x:399,y:306,width:181,height:16},page)}">Ultrasound</span>` : '';
  const last = rows.find(x=>x.id==='lab-2-1-33' && (x.originalNumber ?? x.number)===180);
  const other = last && template.id==='lab' && options.interactive && options.type==='lab'
    ? `<div class="it-other" style="${position({x:last.x,y:last.y+12,width:last.width,height:22},page)}">
        <label>Other US <input maxlength="120" aria-label="Other US" placeholder="ພິມລາຍການ…"></label><button type="button" aria-label="ເພີ່ມ Other US">+</button></div>` : '';
  const annotations = (options.annotations || []).map(row =>
    '<span class="it-field" style="'+position(row,page)+'font-size:10pt">'+esc(row.text)+'</span>').join('');
  const continuation = page.image==='/order-forms/blank.png' && page.flowTitles
    ? `<span class="it-flow-title" style="${position({x:12,y:8,width:571,height:21},page)}font-size:1.65cqw">${esc(template.title)} · ໜ້າ ${pageNumber} / ${template.pages.length}</span>` : '';
  const sheet = `<section class="it-sheet"  style="aspect-ratio:${page.width}/${page.height}" data-template-page="${pageNumber}"><img class="it-background" src="${esc(page.image)}" alt="${esc(template.title)} — ${pageNumber}" draggable="false">${continuation}${masks}${erasedTitles}${heading}${movedTitles}${overlay}${fields}${other}${annotations}</section>`;
  if (!options.interactive || options.fullPage) return sheet;
  const top = imaging ? 304 : Math.max(0,Math.min(page.pickerTop ?? Math.min(...rows.map(row=>row.y))-20,...rows.map(row=>row.y)));
  const bottom = Math.min(page.height,Math.max(page.pickerBottom ?? 0,...rows.map(row=>row.y+row.height)));
  return `<div class="it-picker-crop" style="aspect-ratio:${page.width}/${bottom-top};width:min(100%,calc(var(--it-picker-content-height,65dvh) * ${page.width/(bottom-top)}))"><div style="position:absolute;left:0;right:0;top:-${top/(bottom-top)*100}%">${sheet}</div></div>`;
}

export const investigationSheetStyles = `
.it-sheet{container-type:inline-size;position:relative;width:100%;background:white;overflow:hidden;isolation:isolate}
.it-us-title{position:absolute;display:grid;place-items:center;background:#cbf0ff;border-radius:6px;font:600 12px/1 Arial;color:#172535}
.it-background{position:absolute;inset:0;width:100%;height:100%;object-fit:fill;z-index:-1}
.it-row{position:absolute;margin:0;display:block;box-sizing:border-box;color:#111}
label.it-row{cursor:pointer;border-radius:2px}label.it-row:hover{background:#0078d42b;outline:1px solid #0078d4}
.it-row input{position:absolute;opacity:0;width:100%;height:100%;margin:0;cursor:pointer}
.it-row:focus-within{outline:2px solid #0078d4}.it-muted{background:#ffffffcc;pointer-events:none}
.it-selected{background:#0078d417;outline:1px solid #0078d4}.it-match{background:#ffdf5f55}
.it-check{position:absolute;left:0;top:0;color:#000;font:bold 11pt Arial;line-height:1}
.it-lab-choice .it-check{inset:0;pointer-events:none;background:#0078d417;outline:1px solid #0078d4}
.it-lab-choice input:not(:checked) + .it-check{visibility:hidden}
.it-print-crop{position:absolute;left:0;top:0;height:100%;pointer-events:none;background-repeat:no-repeat}
.it-flow-title{position:absolute;display:flex;justify-content:center;align-items:center;background:#cceffc;border-radius:4px;color:#161616;font:normal 11pt/1 'Times New Roman',serif;pointer-events:none}
.it-empty-box{position:absolute;left:0;border:0.09cqw solid #222;border-radius:12%;box-sizing:border-box;pointer-events:none}
.it-replacement{position:absolute;inset:0;background:#fff;font:normal 8pt/1.2 'Times New Roman','Phetsarath OT','Noto Sans Lao',serif;overflow:hidden;color:#111;box-sizing:border-box}
.it-field{position:absolute;background:white;white-space:nowrap;overflow:hidden;color:#111;line-height:1.1;font-family:'Phetsarath OT','Noto Sans Lao',Arial,sans-serif}
.it-picker-pages{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:start}
.it-picker-page{min-width:0;overflow:hidden;border:1px solid #cbd5e1;background:white}
.it-picker-page-number{position:sticky;top:0;z-index:2;background:#eaf3fb;color:#17496a;padding:5px 10px;font-size:12px}
.it-page-label{display:flex;justify-content:space-between;padding:8px 12px;background:#eaf3fb;color:#17496a}
.it-other,.it-other label{display:flex;align-items:center;gap:4px;background:white;font:13px Arial,sans-serif;white-space:nowrap;margin:0}
.it-other{position:absolute;min-height:24px}.it-other label{min-width:0;flex:1}.it-other input{min-width:0;width:100%;border:1px solid #97b4cd;padding:3px}.it-other button{background:#19649b;color:white;border:0;border-radius:3px}
.it-picker-viewport:has(.it-linked){flex-direction:column}
.it-picker-viewport:has(.it-linked) .it-picker-crop{--it-picker-content-height:calc(100cqh - 56px)}
.it-linked{display:flex;flex-wrap:wrap;overflow:auto;max-height:54px;width:100%;justify-content:center}
.it-linked .it-row{position:static;display:flex;gap:6px;padding:5px;font-size:13px;border-bottom:1px solid #e2eaf1;line-height:1.4}
.it-linked .it-row:has(:checked){background:#edf6ff}
.it-linked .it-row input{position:static;opacity:1;width:15px;height:15px;flex:none;margin-top:2px}
.it-picker-crop{position:relative;overflow:hidden;background:white;margin:0 auto}
.it-search-results{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;max-height:65dvh;overflow:auto}
.it-search-choice{display:flex;align-items:center;gap:12px;min-height:48px;padding:10px 14px;border:1px solid #cbd5e1;border-radius:6px;background:white;cursor:pointer;font-size:16px}
.it-search-choice:has(input:checked){background:#e4f2ff;border-color:#1769aa}.it-search-choice input{width:22px;height:22px;flex-shrink:0;cursor:pointer}
#emrLabModal.it-wide-picker .modal-dialog{width:calc(100vw - 24px);max-width:none;margin:12px auto}
#emrLabModal.it-wide-picker .emr-lis-layout{grid-template-columns:minmax(0,1fr) 280px;gap:8px}
#emrLabModal.it-wide-picker .emr-lis-summary-panel{font-size:12px}
#emrLabModal.it-wide-picker .emr-lis-panel-title span{display:none}
#emrLabModal.it-wide-picker .emr-lis-panel-header{padding:5px 8px}
#emrLabModal.it-wide-picker .emr-lis-search-row{padding:5px 8px}
#emrLabModal.it-wide-picker .emr-lis-summary-text strong,#emrLabModal.it-wide-picker .emr-lis-panel-title strong{font-size:12px}
#emrLabModal.it-wide-picker .emr-lis-summary-body{max-height:65dvh;overflow:auto}
#emrLabModal.it-wide-picker .modal-body{padding:6px!important}
#emrLabModal.it-wide-picker .emr-lis-shell{padding:6px}
#emrLabModal.it-wide-picker .emr-lis-layout>section.emr-lis-panel{display:grid;grid-template-columns:auto minmax(0,1fr);grid-template-rows:42px minmax(0,1fr)}
#emrLabModal.it-wide-picker .emr-lis-panel-header{min-width:0;gap:6px;padding:4px 8px}
#emrLabModal.it-wide-picker .emr-lis-layout>section .emr-lis-panel-header{border-bottom:0}
#emrLabModal.it-wide-picker .emr-lis-layout>section .emr-lis-panel-title i,#emrLabModal.it-wide-picker .emr-lis-refresh{display:none}
#emrLabModal.it-wide-picker .emr-lis-search-row{padding:4px 8px 4px 0;min-width:0}
#emrLabModal.it-wide-picker #labCheckboxContainer{grid-column:1/-1;display:grid;grid-template-rows:minmax(0,1fr) auto;min-height:0;max-height:none;overflow:hidden;padding:0 8px 4px;background:white;scrollbar-gutter:auto}
.it-picker-viewport{min-height:0;min-width:0;container-type:size;overflow:hidden;display:flex;align-items:center;justify-content:center}
.it-picker-viewport .it-picker-crop{--it-picker-content-height:100cqh;flex-shrink:0}
.it-pagination{display:flex;justify-content:flex-end;gap:6px;padding:4px 0;min-height:36px;background:white}.it-pagination button{font-size:12px}
#emrLabModal.it-wide-picker .emr-lis-summary-body{min-height:0;max-height:none;overflow:auto;font-size:12px}
#emrLabModal.it-wide-picker .emr-lis-summary-body strong{font-size:12px}
#emrLabModal.it-wide-picker .emr-lis-summary-count{font-size:12px;min-width:28px;height:28px}
#emrLabModal.it-wide-picker .it-search-results{max-height:none;min-height:0}
@media(max-width:850px){.it-picker-pages{grid-template-columns:1fr}.it-picker-page{max-height:65dvh}}
@media print{.it-selected{background:transparent;outline:0}.it-sheet{break-after:page;break-inside:avoid}.it-sheet:last-child{break-after:auto}}
`;

export function buildInvestigationPreviewDocument({ embedded = false, type, template, items = [], patient = {}, encounter = {}, draft = false, orderedAt }) {
  const selected = items.map(item => item.formName || item.name);
  const date = new Date(orderedAt || Date.now());
  const fullName = patient.title && !String(patient.name || '').startsWith(patient.title) ? `${patient.title} ${patient.name || ''}` : patient.name;
  const values = { patientId: patient.id, patientName: fullName, phone: patient.phone,
    diagnosis: encounter.diagnosis, history: encounter.history, doctor: encounter.doctor,
    date: Number.isNaN(date.getTime()) ? String(orderedAt || '') : date.toLocaleDateString('en-GB') };
  const active = template.items.filter(row => row.enabled !== false);
  const used = new Set(active.filter(row => selected.some(name => itemMatches(row,name))).map(row => row.page));
  const missing = items.filter(item => !active.some(row => itemMatches(row,item.formName || item.name)));
  const annotations = [];
  const slot = type === 'ultrasound' && active.find(row => row.page === 1 && row.type === type && /^others? us/i.test(row.name));
  if (missing.length && slot && slot.width >= 170 && missing[0].name.length <= 22) {
    selected.push(slot.name);
    used.add(1);
    annotations.push({x:slot.x+65,y:slot.y,width:slot.width-65,height:slot.height,text:missing.shift().name});
  }
  // Keep overflow and clinical notes on the appendix rather than clipping them.
  const first = template.pages[0];
  if (missing.length && ['/order-forms/lab-1.png','/order-forms/imaging-1.png'].includes(first.image)
      && !active.some(row => row.page === 1 && row.y+row.height>741)) {
    const names = [];
    while (missing.length && [...names,missing[0].name].join(' / ').length <= 60) names.push(missing.shift().name);
    if (names.length) {
      used.add(1);
      annotations.push({x:14,y:745,width:566,height:22,text:'✓ Others · '+names.join(' / ')});
    }
  }
  const sheets = template.pages.flatMap((page,index) => {
    if (items.length && !used.has(index+1)) return [];
    const identity = [draft && "ຮ່າງ",values.patientId,fullName,values.date].filter(Boolean).join(' · ');
    const extra = index === 0 ? [...annotations] : [
      {x:14,y:749,width:566,height:20,text:identity},
      {x:14,y:770,width:566,height:18,text:[values.diagnosis,values.doctor].filter(Boolean).join(' · ')}
    ];
    if (draft && index === 0) extra.push({x:14,y:773,width:180,height:15,text:'ຮ່າງ · ຍັງບໍ່ບັນທຶກ'});
    return [renderInvestigationSheet(template,index+1,{selected,type,fields:template.fields,values,annotations:extra})];
  });
  const notes = items.filter(item => item.instructions || item.priority === 'Urgent');
  const appendix = missing.length || notes.length ? `<section class="it-appendix"><h2>ລາຍການເພີ່ມເຕີມ / ຄຳແນະນຳ</h2><p>${esc(values.patientId)} · ${esc(values.patientName)}${draft?' · ຮ່າງ':''}</p>${missing.map(item => `<p>☑ ${esc(item.name)}</p>`).join('')}${notes.map(item => `<p><b>${esc(item.name)}</b>: ${esc(item.instructions || '')} ${item.priority === 'Urgent' ? '— Urgent' : ''}</p>`).join('')}</section>` : '';
  const origin = globalThis.location?.origin;
  const base = origin && /^https?:\/\//.test(origin) ? `<base href="${esc(origin)}/">` : '';
  const head = `<!doctype html><html lang="lo"><head><meta charset="utf-8">${base}<title>${esc(template.title)} — ${esc(patient.id || '')}</title><style>
  @page{size:A4 portrait;margin:5mm}*{box-sizing:border-box}body{margin:0;background:#dce3eb;font-family:'Phetsarath OT','Noto Sans Lao',Arial,sans-serif}
  ${investigationSheetStyles}
  .it-document .it-check{font:900 14pt/1 Arial;left:-3px;top:-3px;-webkit-text-stroke:.65px black}
  .it-toolbar{position:sticky;top:0;z-index:3;display:flex;gap:16px;align-items:center;padding:12px 20px;background:#173e62;color:white}.it-toolbar button{padding:10px 20px;cursor:pointer;border:0;border-radius:6px;font:inherit}.it-document{width:210mm;margin:20px auto}.it-sheet{width:210mm;height:297mm;margin-bottom:16px;box-shadow:0 3px 16px #0002}.it-appendix{background:white;padding:15mm;min-height:297mm;break-before:page}
  @media print{html,body{background:white;width:auto;height:auto}.it-toolbar{display:none}.it-document{margin:0;width:100%}.it-sheet{width:100%;height:auto;min-height:0;margin:0;box-shadow:none;break-inside:avoid;page-break-inside:avoid;break-after:page;page-break-after:always}.it-sheet:last-child{break-after:auto;page-break-after:auto}.it-appendix{margin:0;min-height:0;padding:5mm;break-before:page}}
  </style></head><body>`;
  const content = `<main class="it-document">${sheets.join('')}${appendix}</main>`;
  if (embedded) return head + content + "</body></html>";
  return `${head}<header class="it-toolbar"><button id="backButton" onclick="returnToOrder()">← ກັບຄືນ</button><strong>${esc(template.title)} · Preview</strong><button id="printButton" disabled onclick="printRequestPdf()">ພິມ / Print PDF</button><span id="previewStatus">ກຳລັງໂຫຼດ...</span></header>${content}<script>
  const createRequestFormPdf = ${createRequestFormPdf.toString()};
  let requestPdfUrl = '';
  async function printRequestPdf() {
    const target = window.open('', '_blank');
    if (!target) { document.getElementById('previewStatus').textContent='ກະລຸນາອະນຸຍາດ Pop-up ເພື່ອເປີດ PDF'; return; }
    try {
      await window.itPreviewReady;
      if (!requestPdfUrl) requestPdfUrl=URL.createObjectURL(await createRequestFormPdf(document));
      target.location.replace(requestPdfUrl);
    } catch { target.close(); document.getElementById('previewStatus').textContent='ສ້າງ PDF ບໍ່ສຳເລັດ'; }
  }
  function returnToOrder() {
    if (window.opener && !window.opener.closed) { window.opener.focus(); window.close(); }
    else if (window.history.length > 1) { window.history.back(); }
    else { window.close(); }
  }
  window.itPreviewReady = (async () => {
    try {
      await Promise.all([...document.images].map(image => image.decode()));
      await document.fonts.ready;
      document.querySelectorAll('.it-field').forEach(field => {
        let size = parseFloat(getComputedStyle(field).fontSize);
        while ((field.scrollWidth > field.clientWidth || field.scrollHeight > field.clientHeight) && size > 8) { size -= .5; field.style.fontSize = size + 'px'; }
      });
      document.getElementById('printButton').disabled = false;
      document.getElementById('previewStatus').textContent = 'A4 · ${sheets.length + Number(!!appendix)} ໜ້າ · ຂອບ 5mm';
    } catch { document.getElementById('previewStatus').textContent = 'ໂຫຼດຮູບແບບຟອມບໍ່ສຳເລັດ · ກະລຸນາເປີດ preview ໃໝ່'; }
  })();
  </script></body></html>`;
}

export function installInvestigationTemplates({ client = null, onChange = () => {}, canEdit = () => false } = {}) {
  let templates = client ? defaultInvestigationTemplates() : loadInvestigationTemplates();
  let draft = clone(templates), activeId = templates[0].id, pageNumber = 1, selectedId = '', search = '';
  const active = () => draft.find(t => t.id === activeId) || draft[0];
  window.getInvestigationTemplates = () => clone(templates);
  window.getInvestigationTemplateForType = type => templates.find(t => t.preferredFor?.includes(type)) || templates.find(t => t.items.some(row => row.enabled !== false && row.type === type) && (type === 'lab' ? t.id === 'lab' : t.id === 'imaging')) || templates.find(t => t.items.some(row => row.enabled !== false && row.type === type));
  window.getInvestigationCatalog = () => investigationCatalog(templates);
  window.renderInvestigationPicker = (catalog, selected, type, query, page = window.investigationPickerPage) => {
    query = String(query || '').trim().toLowerCase();
    const template = window.getInvestigationTemplateForType(type);
    if (!template) return '<p>ຍັງບໍ່ມີແບບໃບສັ່ງກວດ</p>';
    const relevant = template.items.filter(row => row.enabled !== false && (!query || `${row.number} ${row.name}`.toLowerCase().includes(query)));
    const extras = catalog.filter(row => !template.items.some(item => itemMatches(item,row.formReference?.name || row.name)) && row.type === type && (!query || row.name.toLowerCase().includes(query)));
    if (query) {
      const matches = relevant.map(item => ({item,entry:catalog.find(row => row.formReference?.templateId === template.id && row.formReference?.id === item.id) || catalog.find(row=>itemMatches(item,row.formReference?.name || row.name))})).filter(row=>row.entry);
      const unique = new Map(matches.map(row=>[row.entry.index,row]));
      extras.forEach(entry=>unique.set(entry.index,{entry,item:entry.formReference || entry}));
      return `<style>${investigationSheetStyles}</style><div class="it-search-results">${[...unique.values()].map(({entry,item})=>`<label class="it-search-choice"><input type="checkbox" aria-label="${esc(entry.name)}" ${selected.includes(entry.name)?'checked':''} data-catalog-index="${entry.index}" onchange="window.toggleEMRLabPickerSelection(${entry.index},this.checked)"><span>${esc(item.number || '')}${item.number?'. ':''}${esc(entry.name)}</span></label>`).join('')}</div>${!unique.size?'<p class="p-3">ບໍ່ພົບລາຍການກວດ</p>':''}`;
    }
    const selectedPage=Math.min(page || 1,template.pages.length);
    const pages = template.pages.map((_,index) => {
      if(index+1!==selectedPage)return '';
      if (query && !relevant.some(row => row.page === index+1)) return '';
      return renderInvestigationSheet(template,index+1,{interactive:true,catalog,selected,query,type});
    }).join('');
    // Reference the original Lab entry when no printed imaging box exists.
    const extraRows = type==='lab' ? [] : extras.filter(x=>selected.includes(x.name) && x.formReference?.templateId==='lab' && x.formReference.page===selectedPage);
    const supplement = extraRows.length ? `<div class="it-linked">${extraRows.map(x=>
      `<label class="it-row it-lab-choice" title="${esc(x.name)}"><input type="checkbox" aria-label="${esc(x.name)}" data-catalog-index="${x.index}" ${selected.includes(x.name)?'checked':''} onchange="window.toggleEMRLabPickerSelection(${x.index},this.checked)">${esc(x.formReference.number)}. ${esc(x.name)}</label>`).join('')}</div>` : '';
    return `<style>${investigationSheetStyles}</style><div class="it-picker-viewport" data-picker-page="${esc(type)}-${selectedPage}">${pages}${supplement}</div><nav class="it-pagination" aria-label="Order form pages">${template.pages.map((_,i)=>`<button type="button" class="btn btn-sm ${i+1===selectedPage?'btn-primary':'btn-outline-primary'}" onclick="window.selectInvestigationPage(${i+1})">ໜ້າ ${i+1}</button>`).join('')}</nav>${!relevant.length ? '<p class="p-3">ບໍ່ພົບລາຍການກວດ</p>' : ''}`;
  };
  const editable = () => { if (!canEdit()) { window.alert('ບໍ່ມີສິດແກ້ໄຂການຕັ້ງຄ່າ'); return false; } return true; };
  const host = () => document.getElementById('investigationTemplateEditor');
  let zoom = 0;
  window.itZoom = delta => {
    const preview = host().querySelector('.it-editor-preview');
    const sheet = preview.querySelector('.it-sheet');
    const current = Math.round(sheet.offsetWidth/12);
    zoom = delta ? Math.min(250, Math.max(20, (zoom||current) + delta)) : 0;
    preview.style.setProperty('--paper',paperWidth());
    host().querySelector('.it-fit').textContent=zoom?zoom+'%':'ພໍດີຈໍ';
    const selected = sheet.querySelector('.it-current');
    if (selected && zoom) {
      preview.scrollLeft=selected.offsetLeft-preview.clientWidth/2+selected.offsetWidth/2;
      preview.scrollTop=selected.offsetTop-preview.clientHeight/2;
    }

  };
  const paperWidth = () => {
    const page = active().pages[pageNumber-1];
    return zoom ? zoom*12+'px' : `min(100%, ${99.8*page.width/page.height}cqh)`;
  };
  let placing = '';
  let moving = false;
  const filterList = () => {
    const query = search.trim().toLowerCase();
    host().querySelectorAll('.it-editor-list button').forEach(button => {
      button.style.display = button.textContent.toLowerCase().includes(query) ? '' : 'none';
    });
  };
  const editorSheet = template => renderInvestigationSheet(template,pageNumber,{editor:true,fields:template.fields,values:{patientId:'LXH2026-000001',patientName:'ທົດສອບ ແບບໃບສັ່ງ',diagnosis:'Preview',doctor:'ທ່ານໝໍ'}});
  const selectedRow = () => [...active().items,...active().fields].find(item => item.id === selectedId);
  const highlight = () => {
    const target = host()?.querySelector('[data-edit-id="' + selectedId + '"]');
    target?.classList.add('it-current');
    const label = target?.querySelector('.it-replacement');
    const warning = host()?.querySelector('.it-overflow');
    if(warning) warning.hidden = !label || (label.scrollHeight<=label.clientHeight+1 && label.scrollWidth<=label.clientWidth+1);
    return target;
  };
  // A draft keeps its base revision until the editor discards or saves it.
  let revision=null, base=null, epoch=0, timer, reading=false, saving=false, offline=false;
  const dirty=()=>JSON.stringify(templates)!==JSON.stringify(draft);
  const status=()=>!client ? (dirty()?'ຍັງບໍ່ໄດ້ບັນທຶກ':'ບັນທຶກໃນເຄື່ອງນີ້') :
    saving?'ກຳລັງບັນທຶກ…':offline?'ຕິດຕໍ່ Supabase ບໍ່ໄດ້':
    revision===null?'ກຳລັງໂຫຼດ…':base!==revision?'ມີສະບັບໃໝ່ · ກົດຍົກເລີກເພື່ອໂຫຼດ':
    dirty()?'ຍັງບໍ່ໄດ້ບັນທຶກ':revision?'ແບບກາງ · v'+revision:'ແບບເລີ່ມຕົ້ນ';
  const showStatus=()=>{
    const label=host()?.querySelector('.it-state');
    if(label) label.textContent=status();
  };
  function refreshDraft(){
    draft=clone(templates);
    base=revision;
    if(!draft.some(t=>t.id===activeId)) activeId=draft[0].id;
    pageNumber=Math.min(pageNumber,active().pages.length);
    if(selectedRow()?.page!==pageNumber) selectedId='';
    if(host()?.querySelector('.it-studio')) render();
  }
  async function sync(){
    if(!client || !timer || reading || saving || (document.hidden && revision!==null)) return;
    const session=epoch;
    reading=true;
    try {
      const request=client.rpc('his_read_investigation_templates',{known_revision:revision??-1});
      const {data,error}=await (request.abortSignal && AbortSignal.timeout
        ? request.abortSignal(AbortSignal.timeout(8000)) : request);
      if(session!==epoch || saving) return;
      if(error || !Number.isInteger(data?.revision)) throw new Error('read');
      if(data.revision>(revision??-1)){
        const editing=dirty() || host()?.querySelector('.it-quick');
        const next=data.revision===0?defaultInvestigationTemplates():validateInvestigationTemplates(data.templates);
        templates=clone(next);
        revision=data.revision;
        if(!editing) refreshDraft();
        onChange();
      }
      offline=false;
    }catch{
      if(session===epoch) {
        if(!offline && revision===null) window.Swal?.fire({icon:'warning',title:'ໂຫຼດແບບໃບສັ່ງກາງບໍ່ສຳເລັດ',text:'ກຳລັງໃຊ້ແບບເລີ່ມຕົ້ນຊົ່ວຄາວ'});
        offline=true;
      }
    }finally{
      if(session===epoch){reading=false;showStatus();}
    }
  }
  function stop(){
    if(!client || !timer) return;
    epoch++;
    clearInterval(timer);
    timer=null;
    document.removeEventListener('visibilitychange',sync);
    window.removeEventListener('online',sync);
    window.removeEventListener('focus',sync);
    revision=base=null;
    reading=saving=offline=false;
    templates=defaultInvestigationTemplates();
    draft=clone(templates);
    activeId=draft[0].id;selectedId=search=placing='';pageNumber=1;moving=false;
    host()?.replaceChildren();
    onChange();
  }
  function start(){
    if(!client) return;
    if(timer) return sync();
    timer=setInterval(sync,30000);
    document.addEventListener('visibilitychange',sync);
    window.addEventListener('online',sync);
    window.addEventListener('focus',sync);
    return sync();
  }
  async function publish(){
    if(saving || !editable()) return;
    if(revision===null){window.alert('ລໍຖ້າໂຫຼດແບບກາງກ່ອນບັນທຶກ');return sync();}
    const conflict='ມີການແກ້ໄຂຈາກເຄື່ອງອື່ນ. Export ສຳຮອງວຽກໄວ້ ແລ້ວກົດຍົກເລີກເພື່ອໂຫຼດສະບັບໃໝ່';
    if(base!==revision) return window.alert(conflict);
    let forms;
    try{forms=clone(validateInvestigationTemplates(draft));}catch(e){return window.alert(e.message);}
    if(!window.confirm('ບັນທຶກແບບໃບສັ່ງກວດໃຫ້ທຸກເຄື່ອງໃນໂຮງໝໍໃຊ້ຮ່ວມກັນ?')) return;
    const session=epoch;
    saving=true;showStatus();
    try{
      const {data,error}=await client.rpc('his_save_investigation_templates',{expected_revision:base,forms});
      if(session!==epoch) return;
      if(error || data!==base+1) throw error || new Error('save');
      templates=forms;
      revision=base=data;
      offline=false;
    }catch(error){
      if(session!==epoch) return;
      window.alert(error.code==='PT409'?conflict:'ບັນທຶກ Supabase ບໍ່ສຳເລັດ · ກະລຸນາກວດສິດ ແລະ ການເຊື່ອມຕໍ່');
      if(error.code==='PT409') {saving=false;await sync();}
      return;
    }finally{
      if(session===epoch){saving=false;showStatus();}
    }
    window.logAction?.('Update','Investigation templates v'+revision,'Settings');
    onChange();
    window.alert('ບັນທຶກແບບກາງໃນ Supabase ແລ້ວ');
  }
  const render = (reveal = false) => {
    if (!host()) return;
    if (placing==='addItem') placing='';
    const template = active();
    if (!selectedId) selectedId = [...template.items,...template.fields].find(item => item.page===pageNumber && item.enabled!==false)?.id || '';
    const row = selectedRow();
    const left = host().querySelector('.it-editor-preview')?.scrollLeft || 0;
    const top = host().querySelector('.it-editor-preview')?.scrollTop || 0;
    const listTop = host().querySelector('.it-editor-list')?.scrollTop || 0;
    host().innerHTML = `<style>${investigationSheetStyles}
.it-studio{font:15px/1.5 "Noto Sans Lao","Phetsarath OT",Arial,sans-serif;color:#19324b;display:flex;flex-direction:column;gap:12px;height:calc(100dvh - 190px);min-height:510px}
.it-studio *{box-sizing:border-box}
.it-bar,.it-tools,.it-side>.d-flex{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.it-studio :is(button,.btn,summary,.form-control,.form-select){font:inherit;border:1px solid #cbd8e5;border-radius:7px;background:white;color:#195b90;padding:7px 11px;cursor:pointer}
.it-studio :is(.form-control,.form-select){color:#162d44;width:100%;min-width:0}
.it-studio input.form-control{cursor:text}
.it-studio .it-bar>select{width:105px}
.it-studio .btn-primary{background:#0968b3;color:white;border-color:#0968b3;font-weight:600}
.it-studio .btn-outline-danger{color:#ac3344}
.it-studio button:hover{border-color:#187aca;box-shadow:0 1px 5px #184e8425}
.it-studio :focus-visible{outline:2px solid #46a6fd}
.it-state{margin-left:auto;color:#49657b;font-size:13px}
.it-settings{position:relative}
.it-settings>div{position:absolute;z-index:9;top:100%;right:0;width:365px;padding:16px;background:white;border:1px solid #d2deeb;box-shadow:0 10px 30px #23436729;border-radius:10px;max-height:65vh;overflow:auto}
.it-settings>div>*{margin-bottom:10px}
.it-editor-grid{display:grid;grid-template-columns:316px minmax(0,1fr);grid-template-rows:minmax(0,1fr);gap:12px;min-height:0;flex:1}
.it-side,.it-canvas{display:flex;flex-direction:column;background:white;border:1px solid #d5e1ec;border-radius:12px;overflow:auto;min-width:0}
.it-side{padding:14px;gap:10px}
.it-side>*{flex:none;margin:0!important}
.it-side>.d-flex button{flex:1;white-space:nowrap}
.it-edit-box{background:#f0f7ff;border:1px solid #c7def3;border-radius:9px;padding:12px}
.it-editor-fields,.it-coords{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:8px 0}
.it-editor-fields label{min-width:0;font-size:14px}
.it-editor-fields>label:first-child,.it-editor-fields details{grid-column:1/-1}
.it-editor-fields>label:first-child input{font-size:17px;font-weight:600}
.it-editor-fields summary{background:none;border:none;font-size:14px;padding:3px}
.it-edit-box button{font-size:14px;margin:0 6px 0 0}
.it-side .it-editor-list{flex:1;min-height:110px;overflow:auto}
.it-studio .it-editor-list button{display:block;width:100%;text-align:left;border:none;border-bottom:1px solid #edf2f7;color:#203c54}
.it-editor-list button.active{background:#ddecff;color:#085a9c;font-weight:bold}
.it-canvas>.it-tools{padding:9px 14px;border-bottom:1px solid #d6e0ea}
.it-tools strong{margin-right:auto}
.it-canvas button{padding:4px 12px}
.it-editor-preview{overflow:auto;flex:1;background:#e7eef5;padding:14px;min-height:0}
.it-editor-preview .it-sheet{width:var(--paper);margin:auto;box-shadow:0 3px 12px #27486624;container-type:inline-size}
.it-editor-preview [data-edit-id]{cursor:pointer}
.it-editor-preview [data-edit-id]:hover,.it-editor-preview .it-current{outline:2px solid #0674ce;z-index:2;background:#d5ecffbf}
.it-editor-preview .it-current{background:#1487e62b;outline-offset:0;box-shadow:inset 0 0 0 1px #0674ce}
.it-editor-preview [draggable=true]{cursor:grab;user-select:none}
.it-editor-preview .it-before,.it-editor-preview .it-after{z-index:5;outline:2px solid #009477}
.it-before:after,.it-after:after{content:'';position:absolute;left:0;right:0;height:3px;background:#009477;top:-2px}
.it-after:after{top:auto;bottom:-2px}
.it-quick{display:grid;grid-template-columns:minmax(100px,1fr) minmax(130px,2fr);gap:7px;padding:10px;background:#eff8ff;border-bottom:2px solid #2074b8}
.it-quick strong{grid-column:1/-1}
.it-quick [draggable]{cursor:grab;color:#095ba1;background:white;border:1px dashed #3888c0;padding:6px;border-radius:6px}
.it-quick label{min-width:0}
.it-studio .it-editor-fields select[name=fontFamily]{padding-left:4px;font-size:13px}
.it-editor-preview.moving *{cursor:crosshair}
.it-canvas:has(.moving)>.it-tools{background:#fff2cf;color:#754308}
@media(max-width:1100px){.it-state{display:none}.it-editor-grid{grid-template-columns:290px minmax(0,1fr)}.it-studio .it-bar>select:first-child{width:155px!important}}
@media(max-width:720px){.it-editor-grid{display:flex;flex-direction:column;overflow:auto}.it-side,.it-canvas{flex:none;height:52vh}.it-studio{height:auto}.it-settings>div{position:fixed;top:15%;left:4%;width:92%}}

    .it-studio{font-size:13px;gap:6px;min-height:0}
    .it-studio :is(button,.btn,summary,.form-control,.form-select){font-size:13px;line-height:1.4;padding:5px 8px}
    .it-studio .it-bar>select:first-child{width:165px!important}
    .it-bar,.it-tools,.it-side>.d-flex{gap:5px}
    .it-editor-grid{grid-template-columns:270px minmax(0,1fr);gap:8px}
    .it-side{padding:8px;gap:6px}
    .it-side .it-editor-list{min-height:60px}
    .it-editor-fields,.it-coords{gap:5px;grid-template-columns:1.4fr 1fr;margin:4px 0}
    .it-editor-fields label,.it-editor-fields summary{font-size:12px}
    .it-editor-fields>label:first-child input{font-size:14px}
    .it-edit-box{padding:7px}
    .it-canvas>.it-tools{padding:4px 8px}
    .it-canvas .it-tools button{padding:3px 9px}
    .it-editor-preview{container-type:size;padding:5px}
    .it-side:has(.it-quick) :is(.it-edit-box,p){display:none}
    .it-side .it-quick{grid-template-columns:1fr 1.35fr;padding:6px;gap:5px}
    .it-quick strong{font-size:12px}
    .it-studio .it-quick input,.it-studio .it-quick select{padding:5px}
    .it-bar .it-settings{z-index:10}
    @media(max-width:720px){.it-editor-grid{display:grid;grid-template-columns:minmax(170px,40%) minmax(0,1fr)}.it-side,.it-canvas{height:auto}.it-side>.d-flex button{white-space:normal}.it-canvas .it-tools strong{display:none}.it-side .it-quick{grid-template-columns:1fr}.it-state{display:none}}
    </style>
    <div class="it-studio">
      <div class="it-bar">
        <select class="form-select" style="width:220px" onchange="window.itEditorAction('template',this.value)">${draft.map(t=>`<option value="${esc(t.id)}" ${t.id===template.id?'selected':''}>${esc(t.title)}</option>`).join('')}</select>
        <select class="form-select" onchange="window.itEditorAction('page',this.value)">${template.pages.map((_,i)=>`<option ${pageNumber===i+1?'selected':''} value="${i+1}">ໜ້າ ${i+1} / ${template.pages.length}</option>`).join('')}</select>
        <details class="it-settings"><summary>ຕັ້ງຄ່າແບບ</summary><div>
          <label class="form-label">ຊື່ແບບໃບສັ່ງ</label><input class="form-control mb-2" value="${esc(template.title)}" oninput="window.itEditorAction('title',this.value)">
          <div class="mb-3">ໃຊ້ແບບນີ້ສຳລັບ: ${['lab','ultrasound','xray'].map(type=>`<label class="me-2"><input type="checkbox" ${template.preferredFor?.includes(type)?'checked':''} onchange="window.itEditorAction('prefer','${type}')"> ${type}</label>`).join('')}</div>
          <label class="form-label">ປ່ຽນຮູບໜ້າໃບສັ່ງ (PNG/JPG)</label><input class="form-control mb-3" type="file" accept="image/png,image/jpeg,image/webp" onchange="window.itEditorImage(this.files[0])">
          <div class="it-tools"><button class="btn btn-outline-primary" onclick="window.itEditorAction('addPage')">+ ໜ້າ</button><button class="btn btn-outline-danger" onclick="window.itEditorAction('deletePage')">− ໜ້າ</button></div>
          <div class="it-tools"><button class="btn btn-outline-secondary" onclick="window.itEditorAction('export')">Export</button>${client?`<button class="btn btn-outline-secondary" onclick="window.itEditorAction('legacy')">ເປີດແບບເກົ່າໃນເຄື່ອງນີ້</button>`:''}<label class="btn btn-outline-secondary mb-0">Import<input hidden type="file" accept="application/json" onchange="window.itEditorImport(this.files[0])"></label></div>
          <div class="it-tools"><button class="btn btn-outline-primary" onclick="window.itEditorAction('copy')">ເພີ່ມແບບ</button><button class="btn btn-outline-danger" onclick="window.itEditorAction('deleteTemplate')">ລຶບແບບ</button><button class="btn btn-outline-secondary" onclick="window.itEditorAction('reset')">ຄືນຄ່າເດີມ</button></div>
        </div></details>
        <span class="it-state" role="status" style="display:inline">${status()}</span>
        <button class="btn btn-outline-primary" onclick="window.itEditorAction('preview')">Preview ແບບໃບສັ່ງ</button> <button class="btn btn-outline-secondary" onclick="window.itEditorAction('discard')">ຍົກເລີກ</button> <button class="btn btn-primary" onclick="window.itEditorAction('save')">ບັນທຶກ</button>
      </div>
      <div class="it-editor-grid">
        <div class="it-side">
          <div class="d-flex gap-2 mb-2"><button class="btn btn-primary" onclick="window.itEditorAction('place','addItem')">+ ລາຍການກວດ</button><button class="btn btn-outline-primary" onclick="window.itEditorAction('place','addField')">+ ຊ່ອງຂໍ້ມູນ</button></div>
          ${row ? `<section class="it-edit-box mb-3"><strong>ແກ້ໄຂລາຍການ</strong><div class="it-editor-fields">${['name' in row?'name':'label',...('name' in row?['number','type']:['key','fontSize']),'page','x','y','width','height'].map((key,i)=>`${i===3 && 'name' in row ? fontControls(row,true):''}${i===3?'<details><summary>ຕຳແໜ່ງ ແລະ ຂະໜາດ</summary><div class=it-coords>':''}<label>${esc(({name:'ຊື່ການກວດ',label:'ປ້າຍຊ່ອງ',number:'ເລກລຳດັບ',type:'ປະເພດ',key:'ຂໍ້ມູນ',fontSize:'ຂະໜາດໂຕໜັງສື',page:'ໜ້າ',x:'ແນວນອນ X (pt)',y:'ແນວຕັ້ງ Y (pt)',width:'ຄວາມກວ້າງ (pt)',height:'ຄວາມສູງ (pt)'})[key])}${key==='type'?`<select class="form-select" oninput="window.itEditorUpdate('${key}',this.value)">${['lab','ultrasound','xray'].map(type=>`<option ${row.type===type?'selected':''}>${type}</option>`).join('')}</select>`:key==='key'?`<select class="form-select" oninput="window.itEditorUpdate('${key}',this.value)">${['patientId','patientName','phone','orderNo','date','diagnosis','history','doctor'].map(k=>`<option ${row.key===k?'selected':''}>${k}</option>`).join('')}</select>`:`<input class="form-control" ${['name','label'].includes(key)?'':'type="number" step="0.1"'} value="${esc(row[key] ?? '')}" oninput="window.itEditorUpdate('${key}',this.value)">`}</label>`).join('')}</div></details></div>
          <small class="it-overflow" hidden style="color:#9a4600">ຂໍ້ຄວາມເກີນກ່ອງ · ຫຼຸດຂະໜາດຟອນ ຫຼື ຂະຫຍາຍກ່ອງ</small>
          <button class="btn btn-outline-primary mt-2" onclick="window.itEditorAction('move')">${moving?'ຍົກເລີກຍ້າຍ':'ຍ້າຍ'}</button>
          <button class="btn btn-outline-danger mt-2" onclick="window.itEditorAction('deleteRow')">ລຶບລາຍການ / ຊ່ອງ</button></section>`:'<p>ເລືອກລາຍການ ຫຼື ເພີ່ມລາຍການໃໝ່</p>'}
          <strong>ລາຍການໃນໜ້າ ${pageNumber}</strong>
          <input class="form-control mb-2" placeholder="ຄົ້ນຫາລາຍການ..." value="${esc(search)}" oninput="window.itEditorAction('search',this.value)">
          <div class="it-editor-list mb-3">${[...template.items,...template.fields].filter(item=>item.page===pageNumber && !item.hiddenOriginal).map(item=>`<button class="${item.id===selectedId?'active':''}" onclick="window.itEditorAction('select','${esc(item.id)}')">${esc(item.number || '')} ${esc(item.name || item.label)}${item.enabled===false?' (ປິດ)':''}</button>`).join('')}</div>
        </div>
        <div class="it-canvas">
          <div class="it-tools">
            <strong>${placing?'ກົດບ່ອນວ່າງໃນໃບສັ່ງເພື່ອວາງ'+(placing==='addItem'?'ລາຍການໃໝ່':'ຊ່ອງໃໝ່'):moving?'ກົດຈຸດໃໝ່ເພື່ອຍ້າຍ':'ລາກເພື່ອຍ້າຍ · ດັບເບິນຄລິກເພື່ອແກ້ໄຂ'}</strong>
            ${placing?`<button onclick="window.itEditorAction('place','')">ຍົກເລີກການວາງ</button>`:''}
            <button aria-label="Zoom out"  onclick="window.itZoom(-25)">−</button>
            <button class="it-fit" onclick="window.itZoom(0)">${zoom?zoom+'%':'ພໍດີຈໍ'}</button>
            <button aria-label="Zoom in" onclick="window.itZoom(25)">+</button>
          </div>
          <div class="it-editor-preview ${moving || placing?'moving':''}" onclick="window.itEditorMove(event)">${editorSheet(template)}</div></div>
      </div>
    </div>`;
    const preview = host().querySelector('.it-editor-preview');
    preview.style.setProperty('--paper', paperWidth());
    bindBoxes(preview);
    preview.scrollLeft = left;
    preview.scrollTop = top;
    host().querySelector('.it-editor-list').scrollTop = listTop;
    if (search) filterList();
    const target = highlight();
    if (reveal && target) {
      const list = host().querySelector('.it-editor-list');
      const selected = list.querySelector('.active');
      if (selected) list.scrollTop += selected.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientHeight / 2;
      preview.scrollLeft += target.getBoundingClientRect().left - preview.getBoundingClientRect().left + (target.offsetWidth - preview.clientWidth)/2;
      preview.scrollTop += target.getBoundingClientRect().top - preview.getBoundingClientRect().top - preview.clientHeight / 2;
      const input = host().querySelector('.it-editor-fields input');
      input.focus({ preventScroll:true });
      input.select();

    }
  };
  window.itEditorUpdate = (key,value) => {
    if (!editable()) return;
    const row = selectedRow();
    if (!row) return;
    if (row.original && ['x','y','page','width','height'].includes(key) && !row.originalPosition) row.originalPosition={page:row.page,x:row.x,y:row.y,width:row.width,height:row.height};
    if (row.original && key==='number' && !row.originalNumber) row.originalNumber=row.number;
    row[key] = ['name','label','type','key','fontFamily'].includes(key) ? value : Number(value);
    const preview = host()?.querySelector('.it-editor-preview');
    if (!preview) return;
    showStatus();
    preview.innerHTML = editorSheet(active());
    highlight();
    const button = host().querySelector('.it-editor-list .active');
    if (button) button.textContent = [row.number, row.name ?? row.label].filter(Boolean).join(' ');
  };
  function fontControls(row, update = false) {
    const size = itemSize(row, active().pages[pageNumber-1]);
    const handler = update ? 'oninput="window.itEditorUpdate(this.name,this.value)"' : '';
    return `<label>ຟອນ<select class="form-select" name="fontFamily" ${handler}>${itemFonts.map(f =>
      `<option ${row.fontFamily===f?'selected':''}>${f}</option>`).join('')}</select></label>
      <label>ຂະໜາດ (pt)<input class="form-control" name="fontSize" type="number" min="5" max="36" step="any" required value="${size}" ${handler}></label>`;
  }
  function boxEditor(item) {
    if (!editable()) return;
    const root = host();
    root.querySelector('.it-quick')?.remove();
    const form = document.createElement('form');
    form.className = 'it-quick';
    const next = Math.max(0,...active().items.map(i=>Number(i.number)||0))+1;
    form.innerHTML = `<strong ${item?'':'draggable="true"'}>${item?'ແກ້ໄຂລາຍການ':'⠿  ☐  ລາກຈາກນີ້ໄປວາງໃນໃບສັ່ງ'}</strong>
      <label>ເລກ<input class="form-control" type="number" min="1" required name="number" value="${esc(item?.number??next)}"></label>
      <label>ຊື່ລາຍການ<input class="form-control" name="label" required value="${esc(item?.name||'')}"></label>
      ${fontControls(item||{})}
      <button type="button" class="btn">ຍົກເລີກ</button>
      <button class="btn btn-primary">${item?'ຕົກລົງ':'ເລືອກຈຸດວາງ'}</button>`;
    root.querySelector('.it-edit-box, .it-side>p').before(form);
    form.querySelector('button').onclick = () => form.remove();
    form.onkeydown = e => { if(e.key==='Escape') form.remove(); };
    form.elements.label.focus();
    form.elements.label.select();
    form.onsubmit = e => {
      e.preventDefault();
      const values = readBox(form);
      if (!values || !editable()) return;
      if (item) {
        if (item.original) item.originalNumber ??= item.number;
        Object.assign(item,values);
        selectedId=item.id;
        render();
      } else {
        placing='addItem';
        form.querySelector('strong').textContent='☐  ກົດໃນໃບສັ່ງເພື່ອວາງ';
        form.querySelector('button').onclick=()=>{placing='';form.remove();};
      }
    };
  }
  function readBox(form) {
    const f = form.elements;
    if (!form.reportValidity() || !f.label.value.trim()) return null;
    return {name:f.label.value.trim(),number:Number(f.number.value),fontSize:Number(f.fontSize.value),fontFamily:f.fontFamily.value};
  }
  function bindBoxes(preview) {

    let drag, marker;
    const clear = () => {marker?.classList.remove('it-before','it-after');marker=null;};
    host().ondragstart = e => {
      const el = e.target.closest('[draggable=true]');
      if (!el || !editable()) { e.preventDefault(); return; }
      const form=el.closest('.it-quick');
      const values=form && readBox(form);
      if (form && !values) {e.preventDefault();return;}
      const rect=el.getBoundingClientRect();
      drag={id:el.dataset.editId,values,dx:form?0:e.clientX-rect.left,dy:form?0:e.clientY-rect.top};
      e.dataTransfer.setData('text/plain', drag.id||'new');
      e.dataTransfer.effectAllowed='move';
    };
    host().ondragend=()=>{clear();drag=null;};
    preview.ondragover=e=>{
      if(!drag) return;
      e.preventDefault();
      clear();
      marker=e.target.closest('.it-row[data-edit-id]');
      if(marker && marker.dataset.editId!==drag.id) {
        const rect=marker.getBoundingClientRect();
        marker.classList.add(e.clientY<rect.top+rect.height/2?'it-before':'it-after');
      }
    };
    preview.ondrop=e=>{
      if(!drag) return;
      e.preventDefault();
      const data=drag;
      drag=null;
      clear();
      placeBox(e,data);
    };
  }
  function placeBox(event,data) {
    const sheet=event.target.closest('.it-sheet');
    if (!sheet || !editable()) return;
    const template=active(), page=template.pages[pageNumber-1];
    const rect=sheet.getBoundingClientRect();
    const el=event.target.closest('.it-row[data-edit-id]');
    const target=template.items.find(i=>i.id===el?.dataset.editId && i.enabled!==false);
    const item=data.values ? {id:'custom-'+Date.now(),enabled:true,original:false,
      page:pageNumber,type:target?.type || selectedRow()?.type || (template.id==='lab'?'lab':'ultrasound'),
      width:Math.min(130,page.width),height:Math.min(page.height,Math.max(10,data.values.fontSize*1.25)),...data.values}
      : template.items.find(i=>i.id===data.id);
    if(!item || target===item) return;
    if(data.values) template.items.push(item);
    if(target) {
      const bounds=el.getBoundingClientRect();
      if(data.values) item.number=Math.max(...template.items.map(i=>Number(i.number)||0))+1;
      if(!insertBox(template.items,item,target,event.clientY>=bounds.top+bounds.height/2,Boolean(data.values), page, template.pages)){
        if(data.values) template.items.pop();
        window.alert('ຈັດໜ້າຕໍ່ບໍ່ໄດ້ · ກວດແບບໜ້າຖັດໄປ ຫຼື ຂີດຈຳກັດ 10 ໜ້າ');
        return;
      }
    } else {
      const x=(event.clientX-rect.left-data.dx)*page.width/rect.width;
      const y=(event.clientY-rect.top-data.dy)*page.height/rect.height;
      moveBox(item,{x:Math.max(0,Math.min(page.width-item.width,x)),y:Math.max(0,Math.min(page.height-item.height,y))});
    }
    const previousPage=pageNumber;
    pageNumber=item.page;
    placing=''; moving=false; search=''; selectedId=item.id;
    render(previousPage!==pageNumber);
  }

  let lastClick;
  window.itEditorMove = event => {
    if (placing==='addItem') {
      const values=readBox(host().querySelector('.it-quick'));
      if(values) placeBox(event,{values,dx:0,dy:0});
      return;
    }
    if (placing) {
      const sheet = event.target.closest('.it-sheet');
      if (!sheet) return;
      const rect = sheet.getBoundingClientRect();
      const page = active().pages[pageNumber-1];
      window.itEditorAction(placing, {
        x: (event.clientX-rect.left)*page.width/rect.width,
        y: (event.clientY-rect.top)*page.height/rect.height
      });
      return;
    }
    if (!moving) {
      const target = event.target.closest('[data-edit-id]');
      if (target && editable()) {
        const id=target.dataset.editId;
        const item=active().items.find(i=>i.id===id);
        if (item && lastClick?.id===id && event.timeStamp-lastClick.time<550) {
          lastClick=null;
          boxEditor(item);
          return;
        }
        lastClick={id,time:event.timeStamp};
        selectedId=id;
        render();
      }
      return;
    }
    if (!editable() || !selectedId) return;
    const sheet = event.target.closest('.it-sheet');
    const row = selectedRow();
    if (!sheet || !row) return;
    moving = false;
    if (row.original && !row.originalPosition) row.originalPosition={page:row.page,x:row.x,y:row.y,width:row.width,height:row.height};
    const rect = sheet.getBoundingClientRect(), page = active().pages[pageNumber-1];
    row.x = Math.max(0,Math.min(page.width-row.width,(event.clientX-rect.left)/rect.width*page.width));
    row.y = Math.max(0,Math.min(page.height-row.height,(event.clientY-rect.top)/rect.height*page.height));
    row.page = pageNumber;
    render();
  };
  window.itEditorImage = async file => {
    if (!file || !editable()) return;
    if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size>3*1024*1024) return window.alert('ຮູບ PNG/JPG/WebP ສູງສຸດ 3 MB');
    const reader = new FileReader(); reader.onload = () => { delete active().pages[pageNumber-1].flowTitles; delete active().pages[pageNumber-1].headingBoxes; active().pages[pageNumber-1].image=reader.result; render(); }; reader.readAsDataURL(file);
  };
  window.itEditorImport = async file => {
    if (!file || !editable()) return;
    try { draft = clone(validateInvestigationTemplates(JSON.parse(await file.text()))); activeId=draft[0].id; pageNumber=1; selectedId=''; render(); } catch(error) { window.alert(error.message); }
  };
  window.itEditorAction = (action,value) => {
    if (!editable()) return;
    const template = active();
    if (saving) return;
    if (placing==='addItem' && action!=='search' && !['save','preview','export'].includes(action)) placing='';
    if (['save','preview','export'].includes(action) && host()?.querySelector('.it-quick')) {
      window.alert('ກະລຸນາຢືນຢັນການແກ້ໄຂ ຫຼື ວາງກ່ອງໃໝ່ກ່ອນ');
      return;
    }
    if(action==='legacy' && client){
      try {
        const raw=localStorage.getItem(STORAGE_KEY);
        if(!raw) return window.alert('ບໍ່ພົບແບບເກົ່າໃນເຄື່ອງນີ້');
        if(!window.confirm('ເປີດແບບເກົ່າແທນຮ່າງນີ້? ແບບກາງຈະປ່ຽນເມື່ອກົດບັນທຶກ')) return;
        draft=clone(validateInvestigationTemplates(JSON.parse(raw)));
        activeId=draft[0].id;pageNumber=1;selectedId=search='';
        render(true);
      }catch{window.alert('ໂຫຼດແບບເກົ່າບໍ່ສຳເລັດ');}
      return;
    }
    if (action==='place' && value==='addItem') {
      placing='';moving=false;boxEditor();return;
    }
    if (action==='search') {
      search = value;
      filterList();
      return;
    }
    if (['page','template','reset','discard'].includes(action)) search = '';
    placing = action==='place' ? value : '';
    moving = action==='move' && !moving;
    if (action==='template') { activeId=value; pageNumber=1; selectedId=''; }
    if (action==='page') { pageNumber=Number(value); selectedId=''; }
    if (action==='select') selectedId=value;
    if (action==='title') {
      template.title=value;
      showStatus();
      host().querySelector('select').selectedOptions[0].textContent=value;
      return;
    }
    if (action==='prefer') {
      const remove=template.preferredFor?.includes(value);
      draft.forEach(t=>{t.preferredFor=(t.preferredFor || []).filter(type=>type!==value);});
      if(!remove) template.preferredFor.push(value);
    }
    if (action==='copy') { const copy=clone(template); copy.id=`custom-${Date.now()}`; copy.title+=' (ໃໝ່)'; copy.preferredFor=[]; draft.push(copy); activeId=copy.id; }
    if (action==='deleteTemplate' && draft.length>1 && window.confirm('ລຶບແບບໃບສັ່ງນີ້?')) { draft=draft.filter(t=>t.id!==template.id); activeId=draft[0].id; pageNumber=1; }
    if (action==='addPage') { template.pages.push({image:'/order-forms/blank.png',width:595.276,height:841.89}); pageNumber=template.pages.length; }
    if (action==='deletePage' && template.pages.length>1 && window.confirm('ລຶບໜ້າ ແລະ ລາຍການໃນໜ້ານີ້?')) {
      template.pages.splice(pageNumber-1,1);
      for (const key of ['items','fields']) template[key]=template[key].filter(row=>row.page!==pageNumber).map(row=>({...row,page:row.page>pageNumber?row.page-1:row.page,
        originalPosition:row.originalPosition ? {...row.originalPosition,page:row.originalPosition.page>pageNumber?row.originalPosition.page-1:row.originalPosition.page} : undefined}));
      pageNumber=1;selectedId='';
    }
    if (action==='addItem' || action==='addField') {
      search='';
      const row={id:`custom-${Date.now()}`,page:pageNumber,x:30,y:100,width:180,height:18};
      if (value) {
        const page = template.pages[pageNumber-1];
        row.width = Math.min(130,page.width);
        row.height = Math.min(12,page.height);
        row.x = Math.max(0,Math.min(value.x,page.width-row.width));
        row.y = Math.max(0,Math.min(value.y,page.height-row.height));
      }
      if(action==='addItem') { Object.assign(row,{name:'ລາຍການກວດໃໝ່',number:Math.max(0,...template.items.map(item=>Number(item.number)||0))+1,type:template.id==='lab'?'lab':'ultrasound',enabled:true,original:false});template.items.push(row); }
      else { Object.assign(row,{key:'diagnosis',label:'ຊ່ອງໃໝ່',fontSize:11});template.fields.push(row); }
      selectedId=row.id;
    }
    if (action==='deleteRow' && window.confirm('ຢືນຢັນລຶບລາຍການນີ້?')) {
      const next=deleteBox(template,selectedId);
      pageNumber=next?.page || Math.min(pageNumber,template.pages.length);
      selectedId=next?.id || '';
      search='';
    }
    if(action==='discard' && JSON.stringify(draft)!==JSON.stringify(templates) && !window.confirm('ຍົກເລີກທຸກການແກ້ໄຂທີ່ຍັງບໍ່ບັນທຶກ?')) return;
    if(action==='discard') {base=revision;draft=clone(templates);activeId=draft[0].id;pageNumber=1;selectedId='';}
    if(action==='reset' && window.confirm('ຄືນຄ່າແບບຕົ້ນສະບັບທັງໝົດ?')) {draft=defaultInvestigationTemplates();activeId=draft[0].id;pageNumber=1;selectedId='';}
    if(action==='save' && client) return publish();
    if(action==='save') {try {saveInvestigationTemplates(draft);templates=clone(draft);onChange();window.alert('ບັນທຶກໃນ local ແລ້ວ');} catch(error){window.alert(error.message);} }
    if(action==='preview') {const popup=window.open('','_blank');if(popup){popup.document.write(buildInvestigationPreviewDocument({type:template.id==='lab'?'lab':'ultrasound',template}));popup.document.close();}}
    if(action==='export') {const url=URL.createObjectURL(new Blob([JSON.stringify(draft,null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='investigation-templates.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
    render(['deleteRow','select','addItem','addField','page','template','discard','reset'].includes(action));
  };
  window.renderInvestigationTemplateEditor = () => {render(true); if(client) sync();};
  return { start, stop, sync, getTemplates:()=>clone(templates) };
}

export function bindOtherUS(root, add) {
  const field=root.querySelector('.it-other input');
  if (!field) return;
  const submit=()=>{
    const value=field.value.trim();
    if (!value) return field.focus();
    field.value='';
    add('Other US: '+value);
  };
  root.querySelector('.it-other button').onclick=submit;
  field.onkeydown=e=>{
    if(e.key==='Enter' && !e.isComposing){e.preventDefault();submit();}
  };
}
