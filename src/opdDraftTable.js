import {canSelectPeriod, splitDose, doseUnits, periods, meals, timingMismatch} from './medicationDraftRows.js'
import {medicationOptions, durationOptions} from './medicationOrderOptions.js'

export function doseAmount(dose) {
  return splitDose(dose).amount;
}

function frequencyChoices(rows, selected) {
  const labels = new Map([['Once','ຄັ້ງດຽວ'],['OD','ມື້ລະ 1 ຄັ້ງ'],['BID','2'],['TID','3'],['QID','4']]);
  const order = [...labels.keys(),'STAT','PRN'];
  const rank = code => order.includes(code) ? order.indexOf(code) : order.length;
  const unique = new Map();
  for (const [code, label] of medicationOptions(rows, 'frequency').sort(([a],[b]) => rank(a)-rank(b))) {
    const text = labels.get(code) ?? label;
    const key = text.replace(/\s+/g,' ').toLowerCase();
    if (!unique.has(key) || code === selected) unique.set(key, [code,text]);
  }
  return [...unique.values()];
}

export function renderOpdDraftTable(target,draft,routes,masterDataStore,safe,append=false) {
  const draftRow = (item, index) => {
    const isFreeText = item.isFreeText || Boolean(item.freeText);

    const field = (name, placeholder, type = 'text') => `<input data-field="${name}" class="opdt-med-row-input" type="${type}" ${type === 'number' ? 'min="0" step="any"' : ''} ${name === 'duration' ? 'list="opdMedicationDraftDurationPresets"' : ''} value="${safe(name === 'dose' ? doseAmount(item.dose) : item[name] || '')}" placeholder="${placeholder}" aria-label="${placeholder} ${safe(item.name)}" onchange="window.opdTestUpdateMedicationDraftField(${index}, '${name}', this.value)">`;
    const renderOptions = (name, values) => {
      const option = ([value, text]) => `<option value="${safe(value)}"${item[name] === value ? ' selected' : ''}>${safe(text)}</option>`;

      if (name !== 'route') return values.map(option).join('');
      const groups = new Map(['ສີດ','ຢອດ','ລ້າງ'].map(label => [label, []]));
      const other = [];
      for (const entry of values) {
        const [code, label] = entry;
        if (['IV','IM','SC'].includes(code) || label.startsWith('ສີດ')) groups.get('ສີດ').push(entry);
        else if (['EyeDrops','EarDrops'].includes(code) || /^(ຫຍອດ|ຢອດ|ຍອດ)/.test(label)) groups.get('ຢອດ').push(entry);
        else if (code.endsWith('Wash') || label.startsWith('ລ້າງ')) groups.get('ລ້າງ').push(entry);
        else other.push(entry);
      }
      return other.map(option).join('') + [...groups].map(([label, entries]) =>
        entries.length ? '<optgroup label="'+label+'">'+entries.map(option).join('')+'</optgroup>' : ''
      ).join('');
    }
    const choices = (name, values, label, placeholder = '—') => `<select data-field="${name}" class="opdt-med-row-input" aria-label="${label} ${safe(item.name)}" onchange="window.opdTestUpdateMedicationDraftField(${index}, '${name}', this.value)"><option value="">${safe(placeholder)}</option>${renderOptions(name, values)}${item[name] && !values.some(([value]) => value === item[name]) ? `<option value="${safe(item[name])}" selected>${safe(item[name])}</option>` : ''}</select>`;
    const doseUnit = splitDose(item.dose).unit || item.doseUnit || "";
    const unitPicker = `<select data-dose-unit aria-label="ຫົວໜ່ວຍຕໍ່ຄັ້ງ" class="opdt-med-row-input" onchange="window.opdTestUpdateMedicationDraftField(${index},'doseUnit',this.value)"><option value="">-</option>${doseUnits.map(u => `<option ${doseUnit===u?"selected":""}>${u}</option>`).join("")}</select>`;
    const frequencies = frequencyChoices(masterDataStore.MedicationFrequency, item.frequency);
    // Only explicitly selected times are marked.
    const oral = !item.route || item.route === 'PO';
    const checks = (kind, options) => {
      if (!item.needsDetails || isFreeText) return '';
      const meal = kind === 'meal';
      return '<div class="rx-periods">' + options.map(value => {
        const checked = meal ? item.meal === value : item.periods?.includes(value);
        const disabled = meal ? !oral : !canSelectPeriod(item.frequency);
        return `<label><input type="checkbox" data-${kind}="${value}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}
          aria-label="${value} ${safe(item.name)}" onclick="window.opdTestUpdateMedicationDraftField(${index}, '${kind}', '${meal && checked ? '' : value}')">${meal ? value.replace('ອາຫານ','') : value}</label>`;
      }).join('') + '</div>';
    };
    return `<tr data-rx-row data-med-row="${index}"><td><span class="opdt-med-draft-number">${index + 1}</span></td>
      <td class="${isFreeText ? "" : "rx-drug-name"}" title="${safe(item.name || "")}"><strong>${safe(isFreeText ? 'Free-text Prescription' : item.name)}</strong>${item.unit ? '<small>'+safe(item.unit)+'</small>' : ''}${isFreeText ? `<small>${safe(item.freeText || item.instructions || '')}</small>` : ''}</td>
      <td>${item.needsDetails ? choices('route', routes, 'ວິທີໃຊ້') : safe(item.route || '—')}</td>
      <td>${item.needsDetails ? field('dose', 'ຈຳນວນ/ຄັ້ງ') : safe(doseAmount(item.dose) || '—')}</td>
      <td>${item.needsDetails ? unitPicker : safe(doseUnit || '—')}</td>
      <td>${item.needsDetails ? choices('frequency', frequencies, 'ຄັ້ງຕໍ່ມື້', '-') : safe(item.frequency || item.usage || '—')}</td>
      <td class="rx-schedule">${checks('meal', meals.slice(0, 2))}</td>
      <td class="rx-schedule">${checks('period', periods)}${timingMismatch(item) ? '<span role="alert" style="color:#b42318">ຈຳນວນເວລາບໍ່ກົງກັບຄັ້ງ/ມື້</span>' : ""}</td>
      <td>${item.needsDetails ? field('duration', 'ຈຳນວນມື້') : safe(item.duration || '—')}</td><td>${item.needsDetails ? `${field('quantity', 'ຈຳນວນທັງໝົດ', 'number')}<small class="opdt-med-auto-quantity" ${item.autoQuantity && item.quantity ? "" : "hidden"}>Auto</small>` : safe(item.quantity || item.qty || '—')}</td>
      <td class="opdt-med-row-actions"><button type="button" class="btn btn-outline-secondary btn-sm" onclick="window.opdTestEditMedicationDraftItem(${index})" aria-label="ແກ້ໄຂ ${safe(item.name)}"><i class="fas fa-pen"></i></button><button type="button" class="btn btn-outline-danger btn-sm" onclick="window.opdTestDeleteMedicationDraftItem(${index})" aria-label="ລຶບ ${safe(item.name)}"><i class="fas fa-trash"></i></button></td></tr>`;
  };
  // Preserve the existing controls when a catalogue selection adds one row.
  const body = target.querySelector('#opdTestMedicationDraftTable tbody');
  if (append && body && body.rows.length === draft.length - 1) {
    body.insertAdjacentHTML('beforeend', draftRow(draft.at(-1), draft.length - 1));
    return;
  }
  target.innerHTML = draft.length
    ? `<div class="opdt-med-table-wrap"><table class="opdt-med-draft-table" id="opdTestMedicationDraftTable"><thead><tr><th>#</th><th>ຊື່ຢາ / ຄວາມແຮງ</th><th>ວິທີໃຊ້</th><th>ຈຳນວນ/ຄັ້ງ</th><th>ຫົວໜ່ວຍ</th><th>ຄັ້ງ/ມື້</th><th>ອາຫານ</th><th>ເວລາໃຊ້ຢາ</th><th>ໄລຍະ</th><th>ຈຳນວນທັງໝົດ</th><th></th></tr></thead><tbody>${draft.map(draftRow).join('')}</tbody></table></div><datalist id="opdMedicationDraftDurationPresets">${durationOptions(masterDataStore.MedicationDuration).map(days => `<option value="${days}"></option>`).join('')}</datalist>`
    : `<div class="emr-order-empty"><i class="fas fa-prescription-bottle-medical"></i><strong>ຍັງບໍ່ມີລາຍການຢາ</strong><span>ກົດ + ຂ້າງຊື່ຢາຝັ່ງຊ້າຍເພື່ອເພີ່ມໃນຕາຕະລາງ</span></div>`;
}
