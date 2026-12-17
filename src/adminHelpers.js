import { io } from 'socket.io-client';
import { KITCHEN_MONITORS, getItemMonitorId } from './utils/kitchenZones';

// ========================================================
// СЕТЕВЫЕ НАСТРОЙКИ И СОКЕТ
// ========================================================
export const SERVER_URL =
  typeof window !== 'undefined' &&
  window.location.protocol.startsWith('http') &&
  window.location.port !== '5173'
    ? window.location.origin
    : 'http://localhost:3000';

export const BASE_PATH = '/pizza';

export const socket = io(SERVER_URL, {
  path: `${BASE_PATH}/socket.io`,
  reconnection: true,
  reconnectionDelayMax: 5000
});

// Единый справочник зон для админки и кухонных мониторов.
export { KITCHEN_MONITORS };
export const detectItemMonitor = getItemMonitorId;

// ========================================================
// 📅 РАБОТА С КОНКРЕТНЫМИ ДАТАМИ (МСК YYYY-MM-DD)
// ========================================================
export const getMskDateKeyFromDate = (d) => {
  if (!d || isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Moscow',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(d);
  const map = {};
  parts.forEach((p) => { map[p.type] = p.value; });
  return `${map.year}-${map.month}-${map.day}`;
};

export const getOrderMskDateKey = (order) => {
  const raw = order?.timestamp || order?.createdAt || order?.date || order?.addedAt;
  if (!raw) return '';
  return getMskDateKeyFromDate(new Date(raw));
};

export const formatDateKeyRu = (key) => {
  if (!key || !key.includes('-')) return key || '';
  const [y, m, d] = key.split('-');
  return `${d}.${m}.${y}`;
};

// ========================================================
// УТИЛИТЫ ПОДСЧЁТА И ОБРАБОТКИ ЗАКАЗОВ
// ========================================================
export const getOrderItems = (order) => {
  if (!order || !order.items) return [];
  if (Array.isArray(order.items)) return order.items;
  if (typeof order.items === 'string') {
    try {
      const parsed = JSON.parse(order.items);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }
  return [];
};

export const getOrderAmount = (order) => {
  if (!order) return 0;
  const candidates = [order.totalAmount, order.amount, order.total, order.sum];
  for (const c of candidates) {
    const n = Number(c);
    if (!isNaN(n) && n > 0) return n;
  }
  const items = getOrderItems(order);
  return items.reduce(
    (s, i) => s + (Number(i.price) || 0) * (Number(i.quantity) || 0),
    0
  );
};

export const formatOrderTime = (order) => {
  const raw = order?.timestamp || order?.createdAt || order?.date || order?.addedAt;
  const d = raw ? new Date(raw) : null;
  return d && !isNaN(d.getTime())
    ? d.toLocaleTimeString('ru-RU', {
        timeZone: 'Europe/Moscow',
        hour: '2-digit',
        minute: '2-digit'
      })
    : '--:--';
};

// ========================================================
// СЖАТИЕ ИЗОБРАЖЕНИЙ ПЕРЕД ОТПРАВКОЙ
// ========================================================
export const compressImage = (file) => {
  return new Promise((resolve) => {
    try {
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();

      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const MAX_WIDTH = 500;
          let scaleSize = MAX_WIDTH / img.width;
          if (scaleSize > 1) scaleSize = 1;

          canvas.width = img.width * scaleSize;
          canvas.height = img.height * scaleSize;

          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

          const compressedBase64 = canvas.toDataURL('image/jpeg', 0.75);
          URL.revokeObjectURL(objectUrl);
          resolve(compressedBase64);
        } catch (e) {
          resolve(null);
        }
      };

      img.onerror = () => resolve(null);
      img.src = objectUrl;
    } catch (e) {
      resolve(null);
    }
  });
};

// ========================================================
// ЭКСПОРТ ТЕХКАРТ В CSV / EXCEL
// ========================================================
export const exportRecipesToExcel = (menuItems, warehouse) => {
  if (!menuItems || menuItems.length === 0) {
    alert('Меню пустое!');
    return;
  }

  const recipes = warehouse?.recipes || {};
  const ingredients = warehouse?.ingredients || [];

  const rows = [
    [
      'Категория',
      'Блюдо меню',
      'Цена продажи (руб)',
      'Ингредиент',
      'Расход в блюде',
      'Ед. изм.',
      'Себестоимость ингр. (руб/ед)',
      'Стоимость в порции (руб)'
    ]
  ];

  menuItems.forEach((item) => {
    const itemRecipe = recipes[String(item.id)] || [];

    if (itemRecipe.length === 0) {
      rows.push([
        item.category || 'Без категории',
        item.name,
        item.price || 0,
        'Рецепт не задан',
        0,
        '-',
        0,
        0
      ]);
    } else {
      itemRecipe.forEach((r) => {
        const ing = ingredients.find((i) => String(i.id) === String(r.ingredientId));
        const ingName = ing ? ing.name : r.tempName || 'Неизвестный продукт';
        const unit = ing ? ing.unit : r.tempUnit || 'г';
        const costPerUnit = Number(ing?.costPerUnit || 0);
        const amount = Number(r.amount || 0);
        const totalIngCost = Number((amount * costPerUnit).toFixed(2));

        rows.push([
          item.category || 'Без категории',
          item.name,
          item.price || 0,
          ingName,
          amount,
          unit,
          costPerUnit,
          totalIngCost
        ]);
      });
    }
  });

  const csvContent =
    '\uFEFF' +
    rows
      .map((row) =>
        row.map((val) => `"${String(val).replace(/"/g, '""')}"`).join(';')
      )
      .join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);

  link.setAttribute('href', url);
  link.setAttribute(
    'download',
    `Техкарты_Деда_Пицца_${new Date().toLocaleDateString('ru-RU')}.csv`
  );

  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

// ========================================================
// 📊 ВЫГРУЗКА ФИНАНСОВ В .XLSX
// ========================================================
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipStore(files) {
  const enc = new TextEncoder();
  const localParts = [];
  const cdParts = [];
  let offset = 0;

  files.forEach((f) => {
    const nameBytes = enc.encode(f.name);
    const dataBytes = enc.encode(f.content);
    const crc = crc32(dataBytes);

    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5421, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    lh.set(nameBytes, 30);

    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);

    localParts.push(lh, dataBytes);
    cdParts.push(ch);
    offset += lh.length + dataBytes.length;
  });

  const cdSize = cdParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...cdParts, eocd], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
}

function xmlEsc(v) {
  return String(v ?? '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function colRef(idx) {
  let s = '';
  let n = idx + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function buildSheetXml(rows) {
  const maxLens = [];
  rows.forEach((row) => {
    row.forEach((cell, cIdx) => {
      const l = String(cell ?? '').length;
      if (!maxLens[cIdx] || l > maxLens[cIdx]) maxLens[cIdx] = l;
    });
  });

  const colsXml = maxLens
    .map((len, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.min(48, Math.max(12, len + 4))}" customWidth="1"/>`)
    .join('');

  const rowsXml = rows
    .map((row, rIdx) => {
      const style = rIdx === 0 ? '1' : '0';
      const cellsXml = row
        .map((val, cIdx) => {
          const ref = `${colRef(cIdx)}${rIdx + 1}`;
          if (typeof val === 'number' && !isNaN(val) && rIdx > 0) {
            return `<c r="${ref}" t="n" s="${style}"><v>${val}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr" s="${style}"><is><t>${xmlEsc(val)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rIdx + 1}">${cellsXml}</row>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cols>${colsXml}</cols>
  <sheetData>${rowsXml}</sheetData>
</worksheet>`;
}

export const exportFinanceToExcel = (ordersList = [], periodLabel = 'Все_даты') => {
  if (!ordersList || ordersList.length === 0) {
    alert('За выбранный период нет заказов для выгрузки!');
    return;
  }

  const daysMap = new Map();
  ordersList.forEach((o) => {
    const key = getOrderMskDateKey(o) || 'Без даты';
    const cur = daysMap.get(key) || { key, count: 0, card: 0, sbp: 0, other: 0, total: 0 };
    const sum = getOrderAmount(o);
    cur.count += 1;
    cur.total += sum;
    if (o.paymentMethod === 'card') cur.card += sum;
    else if (o.paymentMethod === 'sbp') cur.sbp += sum;
    else cur.other += sum;
    daysMap.set(key, cur);
  });

  const summaryRows = [['Дата', 'Заказов (шт)', 'Карта (₽)', 'СБП (₽)', 'Онлайн / Нал (₽)', 'Выручка Итого (₽)']];
  let grandTotal = 0;
  let grandCount = 0;
  Array.from(daysMap.values())
    .sort((a, b) => b.key.localeCompare(a.key))
    .forEach((d) => {
      grandTotal += d.total;
      grandCount += d.count;
      summaryRows.push([formatDateKeyRu(d.key), d.count, d.card, d.sbp, d.other, d.total]);
    });
  summaryRows.push(['ИТОГО', grandCount, '', '', '', grandTotal]);

  const dishMap = new Map();
  ordersList.forEach((o) => {
    getOrderItems(o).forEach((it) => {
      const name = it.name || 'Без названия';
      const cur = dishMap.get(name) || { name, category: it.category || '—', qty: 0, sum: 0 };
      const q = Number(it.quantity) || 1;
      cur.qty += q;
      cur.sum += (Number(it.price) || 0) * q;
      dishMap.set(name, cur);
    });
  });

  const dishRows = [['Блюдо', 'Категория', 'Продано (шт)', 'Выручка (₽)']];
  Array.from(dishMap.values())
    .sort((a, b) => b.sum - a.sum)
    .forEach((d) => dishRows.push([d.name, d.category, d.qty, d.sum]));

  const detailRows = [['№ Заказа', 'Дата', 'Время', 'Киоск / Источник', 'Тип', 'Стол / Адрес', 'Оплата', 'Состав заказа', 'Сумма (₽)']];
  [...ordersList].reverse().forEach((o) => {
    const itemsStr = getOrderItems(o).map((i) => `${i.name} x${i.quantity || 1}`).join(', ');
    const typeStr = o.orderType === 'delivery' ? 'Доставка' : (o.orderType === 'takeaway' ? 'С собой' : 'В зале');
    const payStr = o.paymentMethod === 'sbp' ? 'СБП' : (o.paymentMethod === 'card' ? 'Карта' : (o.paymentMethod || 'Другое'));
    detailRows.push([
      String(o.orderId || '—'),
      formatDateKeyRu(getOrderMskDateKey(o)),
      formatOrderTime(o),
      o.source || (o.kioskId ? `Киоск #${o.kioskId}` : '—'),
      typeStr,
      String(o.tableNumber || '—'),
      payStr,
      itemsStr,
      getOrderAmount(o)
    ]);
  });

  const sheets = [
    { name: 'Сводка по дням', rows: summaryRows },
    { name: 'Топ блюд', rows: dishRows },
    { name: 'Все заказы', rows: detailRows }
  ];

  const files = [
    {
      name: '[Content_Types].xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('\n  ')}
</Types>`
    },
    {
      name: '_rels/.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
    },
    {
      name: 'xl/workbook.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${sheets.map((s, i) => `<sheet name="${xmlEsc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('\n    ')}
  </sheets>
</workbook>`
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('\n  ')}
  <Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
    },
    {
      name: 'xl/styles.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><name val="Calibri"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFDFB972"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border><left style="thin"><color rgb="FFD0D0D0"/></left><right style="thin"><color rgb="FFD0D0D0"/></right><top style="thin"><color rgb="FFD0D0D0"/></top><bottom style="thin"><color rgb="FFD0D0D0"/></bottom><diagonal/></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
  </cellXfs>
</styleSheet>`
    },
    ...sheets.map((s, i) => ({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      content: buildSheetXml(s.rows)
    }))
  ];

  const blob = buildZipStore(files);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeLabel = String(periodLabel).replace(/[^a-zA-Zа-яА-Я0-9._-]/g, '_');
  a.href = url;
  a.download = `Финансы_Деда_Пицца_${safeLabel}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
