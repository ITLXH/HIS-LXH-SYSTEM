import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const main = fs.readFileSync(path.join(root, 'src', 'main.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'src', 'style.css'), 'utf8');
const view = fs.readFileSync(path.join(root, 'public', 'partials', 'views', 'triage.html'), 'utf8');

// Check each current action explicitly. Delete is in the menu and Call was retired.
const buttons = main.slice(main.indexOf('const receivingNurseBadge ='),main.indexOf("$('#triageTableBody').html(h)")).split('<button ').slice(1).map(part=>part.split('>')[0]);
const hasIcon = marker => buttons.some(tag => tag.includes(marker) && tag.includes('triage-action-btn--icon'));
const checks = [
  ['OPD/IPD header is replaced by the receiving nurse', /triage-nurse-column[^>]*>ພະຍາບານຮັບເຄດ</.test(view) && !/>OPD\/IPD</.test(view)],
  ['Receiving nurse comes from the saved triage recorder', /const receivingNurse = String\(r\.recordedBy \|\| ''\)\.trim\(\)/.test(main)],
  ['Receiving nurse is rendered in its own table cell', /class="text-center triage-nurse-cell">\$\{receivingNurseBadge\}/.test(main)],
  ['Receiving nurse badge supports readable full names', /\.triage-nurse-badge\s*\{[\s\S]{0,500}white-space:\s*normal/.test(css)],
  ['Triage action header reserves an orderly action column', /triage-action-column/.test(view)],
  ['Action cell uses the dedicated action rail', /class="text-center triage-action-cell"[\s\S]{0,180}class="triage-actions"/.test(main)],
  ['Action rail is exposed as an accessible button group', /class="triage-actions" role="group" aria-label=/.test(main)],
  ['All Triage controls use the shared action-button class', (main.match(/triage-action-btn/g) || []).length >= 8],
  ['Triage edit, history, card, QR and menu use shared icon sizing',
    ['btn-primary', 'patient-history-button', 'window.printOPDCard(', 'window.printTriageQrAt(', 'popovertarget="triage-more-'].every(hasIcon)],
  ['Action rail never wraps onto a second row', /\.triage-actions\s*\{[\s\S]{0,180}flex-wrap:\s*nowrap/.test(css)],
  ['Action buttons use a compact 28px height', /#triageTable \.triage-action-btn\s*\{[\s\S]{0,220}height:\s*28px/.test(css)],
  ['Default icon button width is 28px before control-specific overrides', /#triageTable \.triage-action-btn--icon\s*\{[\s\S]{0,100}width:\s*28px/.test(css)],
  ['Triage data rows use compact vertical padding', /#triageTable tbody > tr > td\s*\{[\s\S]{0,100}padding-top:\s*1px[\s\S]{0,80}padding-bottom:\s*1px/.test(css)],
  ['Narrow screens use horizontal table scrolling', /#view-triage \.card-body\.table-responsive[\s\S]{0,100}overflow-x:\s*auto/.test(css)]
];

let failed = 0;
for (const [label, passed] of checks) {
  if (passed) console.log(`PASS ${label}`);
  else {
    failed += 1;
    console.error(`FAIL ${label}`);
  }
}

if (failed) {
  console.error(`\n${failed} Triage action UI check(s) failed.`);
  process.exit(1);
}

console.log(`\nAll ${checks.length} Triage action UI checks passed.`);
