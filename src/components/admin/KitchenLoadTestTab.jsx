import React, { useMemo, useState } from 'react';
import { getItemMonitorId, KITCHEN_MONITORS } from '../../utils/kitchenZones';

const SAMPLE_DISHES = [
  { name: 'Пицца Пепперони', category: 'Пицца', expected: '4' },
  { name: 'Пицца Маргарита', category: 'Пицца', expected: '4' },
  { name: 'Цезарь', category: 'Салаты', expected: '1' },
  { name: 'Борщ', category: 'Супы', expected: '1' },
  { name: 'Картофель фри', category: 'Фритюр', expected: '2' },
  { name: 'Капучино', category: 'Напитки', expected: '2' },
  { name: 'Чизкейк', category: 'Десерты', expected: '2' },
  { name: 'Котлета с пюре', category: 'Вторые блюда', expected: '3' },
  { name: 'Удон', category: 'Вторые блюда', expected: '3' }
];

const nowIso = () => new Date().toISOString();

function runRoutingChecks() {
  const failures = [];
  for (const dish of SAMPLE_DISHES) {
    const actual = getItemMonitorId(dish);
    if (actual !== dish.expected) failures.push(`${dish.name}: ожидалась зона ${dish.expected}, получена ${actual}`);
  }
  return failures;
}

function makeSyntheticOrders(count) {
  const orders = new Array(count);
  const baseTime = Date.now();
  for (let i = 0; i < count; i += 1) {
    const itemCount = 2 + (i % 4);
    const items = new Array(itemCount);
    for (let j = 0; j < itemCount; j += 1) {
      const dish = SAMPLE_DISHES[(i * 7 + j * 3) % SAMPLE_DISHES.length];
      items[j] = { name: dish.name, category: dish.category, quantity: 1 + ((i + j) % 3) };
    }
    orders[i] = {
      orderId: i + 1,
      timestamp: new Date(baseTime - (i % 900) * 1000).toISOString(),
      kitchenStatus: 'cooking',
      readyItems: {},
      items
    };
  }
  return orders;
}

function benchmarkOrders(orders) {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const zoneStats = { '1': { orders: new Set(), items: 0 }, '2': { orders: new Set(), items: 0 }, '3': { orders: new Set(), items: 0 }, '4': { orders: new Set(), items: 0 } };
  let totalItems = 0;
  let expectedUnits = 0;
  let unrouted = 0;
  let pizzaZoneLeakage = 0;
  let duplicateIds = 0;
  const seen = new Set();

  for (const order of orders) {
    const id = String(order.orderId);
    if (seen.has(id)) duplicateIds += 1;
    seen.add(id);
    for (const item of order.items || []) {
      totalItems += 1;
      expectedUnits += Number(item.quantity) || 1;
      const zoneId = getItemMonitorId(item);
      const bucket = zoneStats[zoneId];
      if (!bucket) {
        unrouted += 1;
        continue;
      }
      bucket.orders.add(id);
      bucket.items += Number(item.quantity) || 1;
      if (zoneId === '4' && !String(item.name || '').toLowerCase().includes('пицц') && !String(item.category || '').toLowerCase().includes('пицц')) pizzaZoneLeakage += 1;
    }
  }

  const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const assignedItems = Object.values(zoneStats).reduce((sum, z) => sum + z.items, 0);
  return {
    elapsedMs: Math.max(0, end - start),
    orders: orders.length,
    totalItems,
    expectedUnits,
    unrouted,
    pizzaZoneLeakage,
    duplicateIds,
    assignedItems,
    zoneStats: Object.fromEntries(Object.entries(zoneStats).map(([id, value]) => [id, { orders: value.orders.size, items: value.items }]))
  };
}

export default function KitchenLoadTestTab() {
  const [size, setSize] = useState(500);
  const [result, setResult] = useState(null);
  const [running, setRunning] = useState(false);
  const routingFailures = useMemo(() => runRoutingChecks(), []);

  const runTest = () => {
    setRunning(true);
    // Give React a frame to display the running state before the synchronous benchmark.
    requestAnimationFrame(() => {
      try {
        const syntheticOrders = makeSyntheticOrders(size);
        const stats = benchmarkOrders(syntheticOrders);
        setResult({ ...stats, completedAt: nowIso(), size });
      } finally {
        setRunning(false);
      }
    });
  };

  const passed = result && result.unrouted === 0 && result.duplicateIds === 0 && result.assignedItems === result.expectedUnits && result.pizzaZoneLeakage === 0;

  return (
    <div className="w-full max-w-6xl bg-[#112A1D] border border-emerald-500/30 rounded-3xl p-5 sm:p-6 shadow-2xl space-y-5">
      <div>
        <h2 className="text-2xl font-black text-amber-400">🧪 Проверка кухни под нагрузкой</h2>
        <p className="text-sm text-white/60 mt-1">Локальная симуляция маршрутизации и обработки заказов. Тестовые заказы не отправляются на сервер, не попадают на кухонные экраны, не списывают склад и не запускают оплату или печать.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end bg-black/25 border border-white/10 rounded-2xl p-4">
        <label className="text-sm font-bold text-white/80">Количество синтетических заказов
          <select value={size} onChange={e => setSize(Number(e.target.value))} className="mt-2 w-full bg-[#0A1A12] border border-white/15 rounded-xl px-3 py-3 text-white">
            <option value={100}>100 заказов — быстрая проверка</option>
            <option value={500}>500 заказов — средняя нагрузка</option>
            <option value={1000}>1 000 заказов — высокая нагрузка</option>
            <option value={3000}>3 000 заказов — стресс-тест браузера</option>
          </select>
        </label>
        <button disabled={running} onClick={runTest} className="px-6 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-green-950 font-black disabled:opacity-50">{running ? 'Выполняется…' : '▶ Запустить тест'}</button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="bg-black/25 rounded-2xl border border-white/10 p-4">
          <div className="font-black text-white mb-2">Проверка распределения блюд</div>
          {routingFailures.length === 0 ? <div className="text-emerald-300 text-sm font-bold">✓ Все {SAMPLE_DISHES.length} контрольных блюд направляются в правильные зоны.</div> : <div className="text-red-300 text-sm space-y-1">{routingFailures.map((failure, i) => <div key={i}>✕ {failure}</div>)}</div>}
        </div>
        <div className="bg-black/25 rounded-2xl border border-white/10 p-4">
          <div className="font-black text-white mb-2">Что измеряется</div>
          <ul className="text-sm text-white/65 space-y-1 list-disc pl-5">
            <li>Время маршрутизации всех позиций.</li>
            <li>Потерянные или нераспределённые позиции.</li>
            <li>Повторяющиеся ID заказов.</li>
            <li>Распределение нагрузки между четырьмя зонами.</li>
          </ul>
        </div>
      </div>

      {result && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-black text-white">Результат последнего запуска</h3>
            <span className={`px-3 py-1 rounded-lg text-xs font-black ${passed ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'}`}>{passed ? 'ПРОВЕРКА ПРОЙДЕНА' : 'ЕСТЬ ПРОБЛЕМЫ'}</span>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              ['Заказы', result.orders.toLocaleString('ru-RU')],
              ['Позиции', result.totalItems.toLocaleString('ru-RU')],
              ['Время обработки', `${result.elapsedMs.toFixed(2)} мс`],
              ['Не распределено', result.unrouted]
            ].map(([label, value]) => <div key={label} className="bg-black/30 border border-white/10 rounded-xl p-3"><div className="text-xs text-white/50">{label}</div><div className="text-xl font-black text-white mt-1">{value}</div></div>)}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            {KITCHEN_MONITORS.map(m => {
              const stats = result.zoneStats[m.id];
              return <div key={m.id} className="bg-black/30 border border-white/10 rounded-xl p-3"><div className="font-black text-white">{m.icon} {m.shortTitle}</div><div className="text-sm text-white/60 mt-2">Заказов: <b className="text-white">{stats.orders}</b></div><div className="text-sm text-white/60">Количество блюд: <b className="text-white">{stats.items}</b></div></div>;
            })}
          </div>
          <div className="text-xs text-white/40">Дубликаты ID: {result.duplicateIds}. Потеря единиц: {result.expectedUnits - result.assignedItems}. Непицца в зоне пиццы: {result.pizzaZoneLeakage}. Запуск: {new Date(result.completedAt).toLocaleString('ru-RU')}.</div>
        </div>
      )}
    </div>
  );
}
