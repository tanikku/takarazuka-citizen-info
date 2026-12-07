// 旧形式の Excel（.xls、BIFF8）から、セルの文字列と数値だけを読む最小限の読み取り器。
// 宝塚市の「町丁・字別人口」が .xls でしか公開されていないため用意した（外部ライブラリは使わない）。
// 対応: OLE2 コンテナ、SST/CONTINUE、LABELSST、LABEL、NUMBER、RK、MULRK、FORMULA（数値の結果のみ）
// 戻り値: [[シート名, Map("行,列" → 値)], ...]

function oleStream(buf, names = ["Workbook", "Book"]) {
  const ssz = 1 << buf.readUInt16LE(30);
  const nFat = buf.readUInt32LE(44);
  const dirStart = buf.readUInt32LE(48);
  let difatStart = buf.readUInt32LE(68);
  const nDifat = buf.readUInt32LE(72);
  const sector = (n) => buf.subarray(512 + n * ssz, 512 + (n + 1) * ssz);
  const difat = [];
  for (let i = 0; i < 109; i++) difat.push(buf.readUInt32LE(76 + i * 4));
  for (let k = 0; k < nDifat; k++) {
    const s = sector(difatStart);
    const per = ssz / 4;
    for (let i = 0; i < per - 1; i++) difat.push(s.readUInt32LE(i * 4));
    difatStart = s.readUInt32LE((per - 1) * 4);
  }
  const fat = [];
  for (const f of difat.slice(0, nFat)) {
    const s = sector(f);
    for (let i = 0; i < ssz / 4; i++) fat.push(s.readUInt32LE(i * 4));
  }
  const chain = (start) => {
    const parts = [];
    for (let n = start, guard = 0; n < 0xfffffffa; n = fat[n]) {
      if (++guard > 1e6) throw new Error("xls: FAT chain loop");
      parts.push(sector(n));
    }
    return Buffer.concat(parts);
  };
  const dir = chain(dirStart);
  for (let i = 0; i + 128 <= dir.length; i += 128) {
    const nameLen = dir.readUInt16LE(i + 64);
    const name = dir.subarray(i, i + Math.max(nameLen - 2, 0)).toString("utf16le");
    if (names.includes(name)) return chain(dir.readUInt32LE(i + 116)).subarray(0, dir.readUInt32LE(i + 120));
  }
  throw new Error("xls: Workbook stream not found");
}

function rk(v) {
  let val;
  if (v & 2) {
    val = v >> 2; // signed 30-bit integer
  } else {
    const b = Buffer.alloc(8);
    b.writeUInt32LE(0, 0);
    b.writeUInt32LE((v & 0xfffffffc) >>> 0, 4);
    val = b.readDoubleLE(0);
  }
  return v & 1 ? val / 100 : val;
}

function parseSst(chunks) {
  let ci = 0, buf = chunks[0], p = 8;
  const unique = buf.readUInt32LE(4);
  const out = [];
  const next = () => { ci += 1; buf = chunks[ci]; p = 0; };
  for (let s = 0; s < unique; s++) {
    if (p >= buf.length) next();
    const cch = buf.readUInt16LE(p); p += 2;
    const flags = buf[p]; p += 1;
    let runs = 0, ext = 0;
    if (flags & 8) { runs = buf.readUInt16LE(p); p += 2; }
    if (flags & 4) { ext = buf.readUInt32LE(p); p += 4; }
    let hi = flags & 1, remaining = cch, str = "";
    while (remaining > 0) {
      if (p >= buf.length) { next(); hi = buf[p] & 1; p += 1; }
      const w = hi ? 2 : 1;
      const can = Math.min(remaining, Math.floor((buf.length - p) / w));
      const raw = buf.subarray(p, p + can * w);
      str += hi ? raw.toString("utf16le") : raw.toString("latin1");
      p += can * w; remaining -= can;
    }
    out.push(str);
    let skip = runs * 4 + ext;
    while (skip > 0) {
      if (p >= buf.length) next();
      const take = Math.min(skip, buf.length - p); p += take; skip -= take;
    }
  }
  return out;
}

export function readXls(buffer) {
  const wb = oleStream(buffer);
  const recs = [];
  for (let pos = 0; pos + 4 <= wb.length; ) {
    const type = wb.readUInt16LE(pos), len = wb.readUInt16LE(pos + 2);
    recs.push({ pos, type, body: wb.subarray(pos + 4, pos + 4 + len) });
    pos += 4 + len;
  }
  const sheets = [];
  let sst = [];
  recs.forEach((r, i) => {
    if (r.type === 0x0085) {
      const nl = r.body[6], hi = r.body[7] & 1;
      sheets.push({ name: r.body.subarray(8, 8 + nl * (hi ? 2 : 1)).toString(hi ? "utf16le" : "latin1"), offset: r.body.readUInt32LE(0) });
    } else if (r.type === 0x00fc) {
      const chunks = [r.body];
      for (let j = i + 1; j < recs.length && recs[j].type === 0x003c; j++) chunks.push(recs[j].body);
      sst = parseSst(chunks);
    }
  });
  const byOffset = new Map(sheets.map((s) => [s.offset, s.name]));
  const result = new Map(sheets.map((s) => [s.name, new Map()]));
  let cur = null;
  for (const { pos, type, body } of recs) {
    if (byOffset.has(pos)) cur = result.get(byOffset.get(pos));
    if (!cur) continue;
    const key = (r, c) => `${r},${c}`;
    if (type === 0x00fd) cur.set(key(body.readUInt16LE(0), body.readUInt16LE(2)), sst[body.readUInt32LE(6)]);
    else if (type === 0x0203) cur.set(key(body.readUInt16LE(0), body.readUInt16LE(2)), body.readDoubleLE(6));
    else if (type === 0x027e) cur.set(key(body.readUInt16LE(0), body.readUInt16LE(2)), rk(body.readInt32LE(6)));
    else if (type === 0x00bd) {
      const r = body.readUInt16LE(0), c1 = body.readUInt16LE(2), n = Math.floor((body.length - 6) / 6);
      for (let k = 0; k < n; k++) cur.set(key(r, c1 + k), rk(body.readInt32LE(4 + k * 6 + 2)));
    } else if (type === 0x0204) {
      const len = body.readUInt16LE(6), hi = body[8] & 1;
      cur.set(key(body.readUInt16LE(0), body.readUInt16LE(2)), body.subarray(9, 9 + len * (hi ? 2 : 1)).toString(hi ? "utf16le" : "latin1"));
    } else if (type === 0x0006) {
      if (!(body[12] === 0xff && body[13] === 0xff)) cur.set(key(body.readUInt16LE(0), body.readUInt16LE(2)), body.readDoubleLE(6));
    }
  }
  return sheets.map((s) => [s.name, result.get(s.name)]);
}
