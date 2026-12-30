import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const start = source.indexOf("$(document).on('change', '#patientForm select");
let change;
vm.runInNewContext(source.slice(start, source.indexOf('window.submitPatientForm =', start)), {
  document: {},
  $: () => ({ on(event, selector, handler) {
    assert.equal(event, 'change');
    assert.equal(selector, '#patientForm select[name="p_title"]');
    change = handler;
  } })
});
const gender = { options: ['ຊາຍ', 'ຍິງ'].map(value => ({ value })) };
function select(value, action = 'new') {
  change.call({ value, form: { elements: { p_action: { value: action }, p_gender: gender } } });
  return gender.value;
}
for (const title of ['ເດັກຊາຍ', 'Mr', 'Mr.', 'ທ່ານ', 'ຄູບາ', 'ຈົວ', 'ພະອາຈານ']) {
  assert.equal(select(title), 'ຊາຍ');
  assert.equal(select('ນາງ'), 'ຍິງ');
}
assert.equal(select('ທ່ານ ດຣ.'), 'ຍິງ');
gender.value = 'ຊາຍ';
assert.equal(select(''), 'ຊາຍ');
assert.equal(select('ນາງ', 'edit'), 'ຊາຍ');
console.log('Patient title gender checks passed');
