const fields = ['dose', 'route', 'frequency', 'duration', 'quantity'];
const dailyFrequency = { OD: 1, BID: 2, TID: 3, QID: 4 };


const isOnce = code => /^once$/i.test(code);
export function canSelectPeriod(code) {
  return !code || isOnce(code) || Object.hasOwn(dailyFrequency, code);
}

export const periods = ['ເຊົ້າ','ສວາຍ','ແລງ','ກ່ອນນອນ'];
export const meals = ['ກ່ອນອາຫານ','ຫຼັງອາຫານ','ພ້ອມອາຫານ','ບໍ່ກ່ຽວກັບອາຫານ'];
export const localRoutes = {EyeDrops:'ຫຍອດຕາ',EarDrops:'ຫຍອດຫູ',EyeWash:'ລ້າງຕາ',NasalWash:'ລ້າງດັງ',EarWash:'ລ້າງຫູ'};
export const routes = {...localRoutes,PO:'ກິນ', IV:'ສີດເຂົ້າເສັ້ນ', IM:'ສີດເຂົ້າກ້າມ', SC:'ສີດໃຕ້ຜິວ', Topical:'ທາ', Inhaled:'ສູດດົມ'};
export const doseUnits = ['ເມັດ','ແຄັບຊູນ','ຊອງ','ຢອດ','mL','cc','mg','g','ຫຼອດ','ຂວດ','ຕຸກ','ກ່ອງ','ບ່ວງ','Dose','vial','tube'];
function knownUnit(raw) {
  const unit = String(raw || '').trim().toLowerCase();
  const aliases = new Map([
    ['ເມັດ (tab)','ເມັດ'], ['ແຄັບຊູນ (cap)','ແຄັບຊູນ'], ['ຊອງ (sachet)','ຊອງ'],
    ['ມິນລິລິດ (ml)','mL'], ['ກຣາມ (g)','g'], ['ບ່ວງ (spoon)','ບ່ວງ'],
    ['ຫຼອດ (amp)','ຫຼອດ'], ['ຫລອດ','ຫຼອດ'], ['ຕຸກ (bottle)','ຕຸກ']
  ]);
  if (aliases.has(unit)) return aliases.get(unit);
  if (/^(amp|ampoules?|ampules?)$/.test(unit)) return 'ຫຼອດ';
  if (/^bottles?$/.test(unit)) return 'ຂວດ';
  if (/^box(es)?$/.test(unit)) return 'ກ່ອງ';
  if (/^(tabs?|tablets?)$/.test(unit)) return 'ເມັດ';
  if (/^(caps?|capsules?)$/.test(unit)) return 'ແຄັບຊູນ';
  if (/^drops?$/.test(unit)) return 'ຢອດ';
  if (/^sachets?$/.test(unit)) return 'ຊອງ';
  return doseUnits.find(u => u.toLowerCase() === unit) || '';
}

export function splitDose(dose) {
  const text = String(dose || '').trim();
  const match = text.match(/^(\d+(?:\.\d+)?)\s*([^\d\s]+)$/);
  const unit = knownUnit(match?.[2]);
  return {amount: unit ? match[1] : text, unit};
}

function directions(row) {
  const dose = row.doseUnit && /^\d+(?:\.\d+)?$/.test(row.dose) ? row.dose+' '+row.doseUnit : row.dose;
  if (!row.periods?.length && !row.meal) {
    const days = /^\d+$/.test(row.duration) && routes[row.route] ? row.duration+' ມື້' : row.duration;
    const frequency = localRoutes[row.route] && dailyFrequency[row.frequency]
      ? 'ວັນລະ '+dailyFrequency[row.frequency]+' ຄັ້ງ' : row.frequency;
    return [dose,localRoutes[row.route] || row.route,frequency,days].filter(Boolean).join(' · ');
  }
  const timing = isOnce(row.frequency) ? ['ຄັ້ງດຽວ', ...(row.periods || [])].join(' ')
    : row.periods?.length ? row.periods.join(' / ') : row.frequency;
  const duration = /^\d+$/.test(row.duration) ? row.duration+' ມື້' : row.duration;
  return [routes[row.route] || row.route,dose,timing,row.meal,duration].filter(Boolean).join(' · ');
}
function normalizeDose(value) {
  return value.replace(/^(\d*)\s*([¼½¾])/, (_,whole,fraction)=>String(Number(whole)+({'¼':0.25,'½':0.5,'¾':0.75})[fraction]));
}

export function calculateQuantity(dose, frequency, duration, unit = "") {
  const raw = String(dose || '').trim();
  const countDose = /^\d+(?:\.\d+)?$/.test(raw) ? raw+' '+unit : raw;
  const amount = countDose.match(/^(\d+(?:\.\d+)?)\s*(?:ເມັດ|ແຄັບຊູນ|ຊອງ|tablets?|tabs?|capsules?|caps?|sachets?)$/i);
  const days = String(duration || '').trim().match(/^(\d+)\s*(?:days?|ມື້)?$/i);
  const count = Number(amount?.[1]) * dailyFrequency[String(frequency || '').toUpperCase()] * Number(days?.[1]);
  return Number.isSafeInteger(count) && count > 0 && count <= 9999 ? String(count) : '';
}

export function createCatalogDraft(drug, template = {}) {
  const row = {
    name: String(drug.name || '').trim(),
    unit: String(drug.unitCode || drug.unit || drug.desc || '').trim(),
    sourceDrugId: String(drug.id || '').trim(),
    unitCode: String(drug.unitCode || '').trim(),
    ...(drug.catalogueVersion ? { catalogueVersion: drug.catalogueVersion } : {}),
    source: 'catalog',
    needsDetails: true,
    ...Object.fromEntries(fields.map(field => [field, String(template[field] || '').trim()]))
  };
  // Prefer explicit dose data. Never infer a dose from the product name or pack size.
  const plain = !row.dose || /^\d+(?:\.\d+)?$/.test(row.dose);
  row.doseUnit = splitDose(row.dose).unit;
  if (plain) {
    row.doseUnit = knownUnit(drug.doseUnit) || knownUnit(drug.unit) || knownUnit(drug.unitCode) || knownUnit(drug.desc) || knownUnit(template.doseUnit);
    if (!row.unitCode && row.dose && row.doseUnit) row.dose += ' ' + row.doseUnit;
  }
  if (row.unitCode && row.doseUnit) row.dose = splitDose(row.dose).amount;
  if (!row.doseUnit) delete row.doseUnit;
  const calculated = calculateQuantity(row.dose, row.frequency, row.duration, row.doseUnit);
  row.quantityMode = !row.quantity || row.quantity === calculated ? 'auto' : 'template';
  row.autoQuantity = row.quantityMode === 'auto';
  if (row.autoQuantity) row.quantity = calculated;
  row.instructions = directions(row);
  return row;
}

export function updateCatalogDraft(row, field, value) {

  if (field==='doseUnit') {
    const {amount} = splitDose(row.dose);
    if (value !== '' && !doseUnits.includes(value)) return row;
    if (!amount) return {...row,doseUnit:value};
    if (!/^\d+(?:\.\d+)?$/.test(amount)) return row;
    return updateCatalogDraft({...row,doseUnit:value},'dose',[amount,value].filter(Boolean).join(' '));
  }
  if (field==='period') {
    if (!canSelectPeriod(row.frequency)) return row;
    if (!periods.includes(value)) return row;
    const previous = row.periods || [];
    if (isOnce(row.frequency)) {
      const updated = {...row, periods:previous.includes(value) ? [] : [value]};
      return {...updated, instructions:directions(updated)};
    }
    const selected = periods.filter(p=>p===value ? !previous.includes(p) : previous.includes(p));
    if (row.explicitFrequency) {
      const updated = {...row,periods:selected};
      return {...updated,instructions:directions(updated)};
    }
    return updateCatalogDraft({...row,periods:selected},'frequencyFromPeriods',['','OD','BID','TID','QID'][selected.length]);
  }
  if (field==='meal' && value && !meals.includes(value)) return row;
  if (field==='frequencyFromPeriods') field='frequency';
  else if (field==='frequency') {
    row={...row,explicitFrequency:!!value,periods:dailyFrequency[value] || (isOnce(value) && row.periods?.length === 1) ? row.periods || [] : []};
  }
  if (!fields.includes(field) && field!=='meal') return row;
  if (field==='dose') {
    value=normalizeDose(String(value).trim());
    if(row.doseUnit && /^\d+(?:\.\d+)?$/.test(value)) value+=' '+row.doseUnit;
    const {unit,amount} = splitDose(value);
    if (row.unitCode && unit) value=amount;
    if (unit || (row.doseUnit && value && !/^\d*\.$/.test(value))) row={...row,doseUnit:unit};
  }
  const updated = { ...row, [field]: String(value || '').trim() };
  if (field === 'quantity') updated.quantityMode = updated.quantity ? 'manual' : 'auto';
  else if (updated.quantityMode === 'template' && updated[field] !== row[field]) updated.quantityMode = 'auto';
  updated.autoQuantity = updated.quantityMode === 'auto';
  if (updated.autoQuantity) updated.quantity = calculateQuantity(updated.dose, updated.frequency, updated.duration, updated.doseUnit ?? updated.unit);
  if (updated.route && updated.route !== 'PO') updated.meal='';
  updated.instructions = directions(updated);
  return updated;
}

export function timingMismatch(row) {
  return !!row.periods?.length && (isOnce(row.frequency) ? 1 : dailyFrequency[row.frequency]) !== row.periods.length;
}

export function invalidCatalogDraftIndex(rows) {
  return rows.findIndex(row => row.needsDetails && (
    (row.periods?.length && (timingMismatch(row) || new Set(row.periods).size!==row.periods.length || row.periods.some(p=>!periods.includes(p)))) ||
    fields.some(field => !String(row[field] || '').trim()) ||
    !/^(?:[1-9]\d*|0\.\d*[1-9]\d*|[1-9]\d*\.\d*[1-9]\d*)$/.test(String(row.quantity || ''))
  ));
}

export function syncCatalogDraftValues(row, values) {
  if (!row?.needsDetails) return row;
  return fields.reduce((current, field) => (
    Object.hasOwn(values, field) && values[field] !== current[field] ? updateCatalogDraft(current, field, values[field]) : current
  ), row);
}

export function savedSchedule(instructions) {
  const parts = String(instructions || '').split(' · ');
  if (parts.length !== 4 && parts.length !== 5) return [];
  const times = parts[2].split(' / ');
  const labels = times.every(t => periods.includes(t)) ? times : [];
  if (parts.length === 5 && meals.includes(parts[3])) labels.unshift(parts[3]);
  return labels;
}
