const fs = require('fs');
const path = require('path');
const UP = path.join(__dirname, '..', 'server', 'uploads');

function checkPNG(buf, name) {
  console.log(`\n===== PNG 完整性检查: ${name} (size=${buf.length})`);
  const sig = buf.slice(0, 8).toString('hex');
  console.log('  签名: ' + sig + ' ' + (sig === '89504e470d0a1a0a' ? '✅合法 PNG' : '❌非法'));
  let p = 8;
  let chunks = [];
  let hasIEND = false;
  while (p + 8 < buf.length) {
    if (p + 8 > buf.length) { console.log(`  ❌ 截断在 p=${p}`); break; }
    const len = buf.readUInt32BE(p);
    const type = buf.slice(p+4, p+8).toString('ascii');
    chunks.push(type + '(' + len + 'B');
    if (type === 'IEND') { hasIEND = true; }
    if (type === 'IHDR') {
      const w = buf.readUInt32BE(p+8), h = buf.readUInt32BE(p+12);
      console.log(`  IHDR: ${w}x${h}`);
    }
    p += 12 + len;
    if (len > buf.length) { console.log('  ❌ len 超界, 停止'); break; }
  }
  console.log('  Chunks:', chunks.join(' → '));
  console.log('  IEND结尾: ' + (hasIEND ? '✅存在' : '❌缺失（PNG不完整）'));
  console.log('  文件总大小匹配: ' + (p <= buf.length ? '✅' : '❌超界'));
}

function checkZIP(buf, name) {
  console.log(`\n===== ZIP 完整性检查: ${name} (size=${buf.length})`);
  const sig = buf.slice(0,4).toString('hex');
  console.log('  头部签名: ' + sig + ' ' + (sig === '504b0304' ? '✅合法 LFH' : '❌非法'));

  // 找 EOCD: 50 4B 05 06
  let eocdOff = -1;
  const tailMax = Math.min(65536 + 22, buf.length);
  for (let i = buf.length - 22; i >= buf.length - tailMax && i >= 0; i--) {
    if (buf[i] === 0x50 && buf[i+1] === 0x4B && buf[i+2] === 0x05 && buf[i+3] === 0x06) {
      eocdOff = i; break;
    }
  }
  console.log('  EOCD 位置: ' + (eocdOff >= 0 ? ('✅偏移 ' + eocdOff) : '❌找不到（会报 end of central directory 缺失）'));
  if (eocdOff >= 0) {
    // EOCD 结构（无注释: 22 字节
    //  0: sig(4)  4: disk#(2)  6: disk#CD(2)  8: entriesDisk(2) 10: entriesTotal(2)
    // 12: CDsize(4)  16: CDoffset(4)  20: commentLen(2)
    const entriesDisk = buf.readUInt16LE(eocdOff+8);
    const entriesTotal = buf.readUInt16LE(eocdOff+10);
    const cdSize = buf.readUInt32LE(eocdOff+12);
    const cdOff = buf.readUInt32LE(eocdOff+16);
    const commentLen = buf.readUInt16LE(eocdOff+20);
    console.log(`    entries(disk): ${entriesDisk} / total:${entriesTotal}   CD size=${cdSize}  CD offset=${cdOff}  commentLen=${commentLen}`);
    console.log('    CD offset 合法: ' + (cdOff + cdSize <= eocdOff ? '✅CD在EOCD前' : '❌CD越界（CD到EOCD之外，中央目录损坏或文件被截断/追加垃圾）'));
    // 检查 CD 签名: 50 4B 01 02
    if (cdOff < buf.length) {
      const cdSig = buf.slice(cdOff, cdOff+4).toString('hex');
      console.log('    CD 开头签名: ' + cdSig + ' ' + (cdSig === '504b0102' ? '✅合法中央文件头' : '❌不是中央文件头'));
    }
  }

  // 枚举 LFH 看看前 10 个文件
  console.log('  ===== 前 10 个 Local File Header =====');
  let p = 0; let cnt = 0;
  while (p < buf.length - 30 && cnt < 10) {
    if (buf[p] !== 0x50 || buf[p+1] !== 0x4B || buf[p+2] !== 0x03 || buf[p+3] !== 0x04) {
      // 可能已经到 CD / data descriptor
      let stop = true;
      // 尝试找下一个 LFH
      break;
    }
    // LFH: 30 字节头
    const compSize = buf.readUInt32LE(p+18);
    const uncompSize = buf.readUInt32LE(p+22);
    const nameLen = buf.readUInt16LE(p+26);
    const extraLen = buf.readUInt16LE(p+28);
    const fname = buf.slice(p+30, p+30+nameLen).toString('utf8');
    console.log(`    #${cnt+1} offset=${p} name=${fname}  compressed=${compSize} uncompressed=${uncompSize}`);
    p += 30 + nameLen + extraLen + compSize;
    cnt++;
  }
  console.log(`  枚举了 ${cnt} 个 LFH，结束位置 p=${p}`);
}

const targets = [
  '1786416130581_5a3a7cdea36b8f56.png',
  '1786416130559_315dc28f69e4e66b.xlsx',
  '1786416130569_584459101d6c3ba3.docx',
  '1786416130205_344472146cf42bd8.xlsx',
];

for (const fn of targets) {
  const fp = path.join(UP, fn);
  if (!fs.existsSync(fp)) { console.log(`${fn}: ❌不存在`); continue; }
  const buf = fs.readFileSync(fp);
  if (fn.endsWith('.png')) checkPNG(buf, fn);
  else checkZIP(buf, fn);
}
