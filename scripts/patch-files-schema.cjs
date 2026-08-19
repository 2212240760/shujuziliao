/* Patch data.db files 表：加 is_folder / folder_structure / folder_file_count 三列（SQLite 列不存在才 ALTER） */
(async () => {
  try {
    const path = require('path');
    const mod = require(path.join(process.cwd(), 'server/database/db.js'));
    await mod.ready();
    const db = mod;
    const cols = db.prepare("PRAGMA table_info('files')").all();
    const existing = {}; cols.forEach(c => existing[c.name] = true);
    console.log('===== PRAGMA table_info(files) ====='); cols.forEach(c => console.log(c.cid + '\t' + c.name + '\t' + c.type + (c.pk ? '  PK' : '') + (c.notnull ? '  NOTNULL' : '') + (c.dflt_value ? '  DEFAULT ' + c.dflt_value : '')));
    const todo = [
      { col: 'is_folder',          def: 'INTEGER DEFAULT 0' },
      { col: 'folder_structure',   def: 'TEXT' },
      { col: 'folder_file_count',  def: 'INTEGER DEFAULT 0' },
      { col: 'uploader_name',      def: 'TEXT' },
      { col: 'updated_at',         def: 'DATETIME DEFAULT CURRENT_TIMESTAMP' },
      { col: 'storage_mode',       def: "TEXT DEFAULT 'disk'" }
    ];
    for (const t of todo) {
      if (existing[t.col]) {
        console.log('SKIP exists: ' + t.col);
      } else {
        const sql = 'ALTER TABLE files ADD COLUMN ' + t.col + ' ' + t.def;
        console.log(sql);
        try { db.exec(sql); }
        catch (e) {
          if (/non-constant default/i.test(e.message) || /syntax/i.test(e.message)) {
            const defNoDefault = 'ALTER TABLE files ADD COLUMN ' + t.col + ' ' + t.def.replace(/\s+DEFAULT[\s\S]*$/i, '');
            console.log('  fallback: ' + defNoDefault);
            try { db.exec(defNoDefault); } catch (e2) { console.warn('  WARN fallback fail:', e2.message); }
          } else {
            console.warn('  WARN:', e.message);
          }
        }
      }
    }
    db._save && db._save();
    console.log('OK');
  } catch (e) {
    console.error('ERR: ' + e.message);
    console.error(e.stack);
    process.exit(1);
  }
})();
