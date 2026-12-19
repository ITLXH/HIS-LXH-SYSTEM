import {periods, meals, timingMismatch} from './medicationDraftRows.js'
import {medicationOptions, durationOptions} from './medicationOrderOptions.js'

export function renderOpdDraftTable(target,draft,routes,masterDataStore,safe,append=false) {
  const draftRow = (item, index) => {
    const isFreeText = item.isFreeText || Boolean(item.freeText);

    const field = (name, placeholder, type = 'text') => `<input data-field="${name}" class="opdt-med-row-input" type="${type}" ${type === 'number' ? 'min="0" step="any"' : ''} ${name === 'duration' ? 'list="opdMedicationDraftDurationPresets"' : ''} value="${safe(item[name] || '')}" placeholder="${placeholder}" aria-label="${placeholder} ${safe(item.name)}" onchange="window.opdTestUpdateMedicationDraftField(${index}, '${name}', this.value)">`;
    const choices = (name, values, label, placeholder = '—') => `<select data-field="${name}" class="opdt-med-row-input" aria-label="${label} ${safe(item.name)}" onchange="window.opdTestUpdateMedicationDraftField(${index}, '${name}', this.value)"><option value="">${safe(placeholder)}</option>${values.map(([value, text]) => `<option value="${safe(value)}"${item[name] === value ? ' selected' : ''}>${safe(text)}</option>`).join('')}${item[name] && !values.some(([value]) => value === item[name]) ? `<option value="${safe(item[name])}" selected>${safe(item[name])}</option>` : ''}</select>`;
    // Only explicitly selected times are marked.
    const oral = !item.route || item.route === 'PO';
    const checks = (kind, options) => {
      if (!item.needsDetails || isFreeText) return '';
      const meal = kind === 'meal';
      return '<div class="rx-periods">' + options.map(value => {
        const checked = meal ? item.meal === value : item.periods?.includes(value);
        const disabled = meal ? !oral : item.frequency && !['OD','BID','TID','QID'].includes(item.frequency);
        return `<label><input type="checkbox" data-${kind}="${value}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}
          aria-label="${value} ${safe(item.name)}" onclick="window.opdTestUpdateMedicationDraftField(${index}, '${kind}', '${meal && checked ? '' : value}')">${meal ? value.replace('ອາຫານ','') : value}</label>`;
      }).join('') + '</div>';
    };
    return `<tr data-rx-row data-med-row="${index}"><td><span class="opdt-med-draft-number">${index + 1}</span></td>
      <td><strong>${safe(isFreeText ? 'Free-text Prescription' : item.name)}</strong>${item.unit ? '<small>'+safe(item.unit)+'</small>' : ''}${isFreeText ? `<small>${safe(item.freeText || item.instructions || '')}</small>` : ''}</td>
      <td>${item.needsDetails ? choices('route', routes, 'ວິທີໃຊ້') : safe(item.route || '—')}</td>
      <td>${item.needsDetails ? field('dose', 'ຈຳນວນ/ຄັ້ງ') : safe(item.dose || '—')}</td>
      <td>${item.needsDetails ? choices('frequency', medicationOptions(masterDataStore.MedicationFrequency, 'frequency'), 'ຄັ້ງຕໍ່ມື້', 'Auto') : safe(item.frequency || item.usage || '—')}</td>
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
    ? `<div class="opdt-med-table-wrap"><table class="opdt-med-draft-table" id="opdTestMedicationDraftTable"><thead><tr><th>#</th><th>ຊື່ຢາ / ຄວາມແຮງ</th><th>ວິທີໃຊ້</th><th>ຈຳນວນ/ຄັ້ງ</th><th>ຄັ້ງ/ມື້</th><th>ອາຫານ</th><th>ເວລາໃຊ້ຢາ</th><th>ໄລຍະ</th><th>ຈຳນວນທັງໝົດ</th><th></th></tr></thead><tbody>${draft.map(draftRow).join('')}</tbody></table></div><datalist id="opdMedicationDraftDurationPresets">${durationOptions(masterDataStore.MedicationDuration).map(days => `<option value="${days} days"></option>`).join('')}</datalist>`
    : `<div class="emr-order-empty"><i class="fas fa-prescription-bottle-medical"></i><strong>ຍັງບໍ່ມີລາຍການຢາ</strong><span>ກົດ + ຂ້າງຊື່ຢາຝັ່ງຊ້າຍເພື່ອເພີ່ມໃນຕາຕະລາງ</span></div>`;
}
