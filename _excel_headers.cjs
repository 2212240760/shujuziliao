const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');
const root = process.cwd();
const files = ['物料台账.xlsx', '终端台账.xlsx'];
const result = {};
for (const name of files) {
  const f = path.join(root, name);
  if (!fs.existsSync(f)) continue;
  const wb = XLSX.readFile(f, { codepage: 65001 });
  const sn = wb.SheetNames[0];
  const ws = wb.Sheets[sn];
  const arr = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
  const header = (arr[0] || []).map(v => v == null ? '' : String(v));
  const sample = arr.slice(1, 4).map(r => (r || []).slice(0, header.length).map(v => v == null ? '' : String(v)));
  result[name] = { sheet: sn, header, sample };
}
fs.writeFileSync(path.join(root, '_excel_headers.json'), JSON.stringify(result, null, 2), 'utf8');
