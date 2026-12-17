import React, { useState, useMemo } from 'react';
import { getOrderAmount, getOrderItems, formatOrderTime } from '../../adminHelpers';

// Хелпер определения источника заказа (Киоск, Вне киоска, Касса, Доставка)
const getOrderSourceInfo = (order) => {
  const src = String(order.source || order.kioskId || '').toLowerCase();
  const table = String(order.tableNumber || '').toLowerCase();
  const pay = String(order.paymentMethod || '').toLowerCase();

  if (src.includes('вк') || src.includes('vk') || table.includes('вк')) {
    return { label: '🚚 Вне киоска (ВК)', type: 'offkiosk', color: 'bg-purple-500/20 text-purple-300 border border-purple-500/40' };
  }
  if (src.includes('телефон') || table.includes('телефон')) {
    return { label: '📞 Вне киоска (Телефон)', type: 'offkiosk', color: 'bg-blue-500/20 text-blue-300 border border-blue-500/40' };
  }
  if (src.includes('ручн') || src.includes('manual') || table.includes('вне')) {
    return { label: '🚚 Вне киоска', type: 'offkiosk', color: 'bg-amber-500/20 text-amber-300 border border-amber-500/40' };
  }
  if (src.includes('касса') || pay === 'cash' || pay === 'transfer' || table.includes('стойка')) {
    return { label: '💵 Касса / Стойка', type: 'counter', color: 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' };
  }
  if (src.includes('foodsoul') || src.includes('yookassa') || src.includes('delivery')) {
    return { label: '🛵 Доставка', type: 'delivery', color: 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/40' };
  }
  return { label: '🖥 Киоск', type: 'kiosk', color: 'bg-white/10 text-white/80 border border-white/20' };
};

export default function AnalyticsTab({ history = [], socket }) {
  const [historySearchQuery, setHistorySearchQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all'); // 'all' | 'kiosk' | 'offkiosk' | 'counter'

  const totalRevenue = useMemo(
    () => history.reduce((sum, order) => sum + getOrderAmount(order), 0),
    [history]
  );
  const totalOrdersCount = history.length;

  const now = new Date();
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();

  // 1. Выручка сегодня с разбивкой по киоску и вне киоска
  const todayStats = useMemo(() => {
    const todayStr = new Date().toLocaleDateString('ru-RU');
    let total = 0;
    let kiosk = 0;
    let offkiosk = 0;
    let counter = 0;

    history.forEach(order => {
      const raw = order.timestamp || order.createdAt || order.date || order.addedAt;
      if (!raw) return;
      const orderDate = new Date(raw);
      if (isNaN(orderDate.getTime())) return;

      if (orderDate.toLocaleDateString('ru-RU') === todayStr) {
        const amount = getOrderAmount(order);
        total += amount;

        const info = getOrderSourceInfo(order);
        if (info.type === 'kiosk') kiosk += amount;
        else if (info.type === 'offkiosk') offkiosk += amount;
        else if (info.type === 'counter') counter += amount;
        else offkiosk += amount;
      }
    });

    return { total, kiosk, offkiosk, counter };
  }, [history]);

  // Выручка за месяц
  const monthRevenue = useMemo(() => {
    return history.reduce((sum, order) => {
      const raw = order.timestamp || order.createdAt || order.date || order.addedAt;
      if (!raw) return sum;
      const orderDate = new Date(raw);
      if (isNaN(orderDate.getTime())) return sum;
      if (
        orderDate.getMonth() === currentMonth &&
        orderDate.getFullYear() === currentYear
      ) {
        return sum + getOrderAmount(order);
      }
      return sum;
    }, 0);
  }, [history, currentMonth, currentYear]);

  // Топ блюд за месяц
  const monthlyDishStats = useMemo(() => {
    const map = {};
    history.forEach((order) => {
      const raw = order.timestamp || order.createdAt || order.date || order.addedAt;
      if (!raw) return;
      const orderDate = new Date(raw);
      if (isNaN(orderDate.getTime())) return;
      if (
        orderDate.getMonth() === currentMonth &&
        orderDate.getFullYear() === currentYear
      ) {
        const items = getOrderItems(order);
        items.forEach((item) => {
          const name = item.name || 'Без названия';
          const qty = Number(item.quantity) || 1;
          const price = Number(item.price) || 0;
          if (!map[name]) map[name] = { count: 0, revenue: 0 };
          map[name].count += qty;
          map[name].revenue += price * qty;
        });
      }
    });
    return Object.entries(map)
      .map(([name, data]) => ({ name, ...data }))
      .sort((a, b) => b.count - a.count);
  }, [history, currentMonth, currentYear]);

  // 2. Группировка чеков по дням с подсчетом сумм и разбивкой
  const groupedHistory = useMemo(() => {
    const groups = {};
    const todayStr = new Date().toLocaleDateString('ru-RU');
    const sortedHistory = [...history].reverse();

    const filtered = sortedHistory.filter((order) => {
      // Фильтр по источнику
      if (sourceFilter !== 'all') {
        const info = getOrderSourceInfo(order);
        if (sourceFilter === 'kiosk' && info.type !== 'kiosk') return false;
        if (sourceFilter === 'offkiosk' && info.type !== 'offkiosk') return false;
        if (sourceFilter === 'counter' && info.type !== 'counter') return false;
      }

      // Поиск по номеру или блюду
      if (!historySearchQuery.trim()) return true;
      const q = historySearchQuery.toLowerCase();
      const idMatch = String(order.orderId || '').toLowerCase().includes(q);
      const itemsMatch = getOrderItems(order).some((it) =>
        String(it.name || '').toLowerCase().includes(q)
      );
      return idMatch || itemsMatch;
    });

    filtered.forEach((order) => {
      const rawDate = order.timestamp || order.createdAt || order.date || order.addedAt;
      let dateStr = 'Неизвестная дата';
      if (rawDate) {
        const d = new Date(rawDate);
        if (!isNaN(d.getTime())) {
          const dStr = d.toLocaleDateString('ru-RU');
          dateStr = dStr === todayStr ? `СЕГОДНЯ (${dStr})` : dStr;
        }
      }

      if (!groups[dateStr]) {
        groups[dateStr] = {
          date: dateStr,
          orders: [],
          totalSum: 0,
          kioskSum: 0,
          offKioskSum: 0,
          counterSum: 0
        };
      }

      const amt = getOrderAmount(order);
      const info = getOrderSourceInfo(order);

      groups[dateStr].orders.push(order);
      groups[dateStr].totalSum += amt;

      if (info.type === 'kiosk') groups[dateStr].kioskSum += amt;
      else if (info.type === 'offkiosk') groups[dateStr].offKioskSum += amt;
      else if (info.type === 'counter') groups[dateStr].counterSum += amt;
      else groups[dateStr].offKioskSum += amt;
    });

    return Object.values(groups);
  }, [history, historySearchQuery, sourceFilter]);

  return (
    <div className="space-y-6">
      
      {/* 1. БЛОК ЦИФР ВЫРУЧКИ С РАЗБИВКОЙ ВЫРУЧКИ ЗА ДЕНЬ */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        
        {/* Карточка выручки за сегодня: сразу показывает вклад киоска и вне киоска */}
        <div className="bg-gradient-to-br from-[#123024] to-[#1A473A] p-5 rounded-2xl border border-yellow-500/30 shadow-lg flex flex-col justify-between">
          <div>
            <span className="text-xs text-yellow-400 font-bold uppercase mb-1 block">
              Выручка сегодня
            </span>
            <span className="text-3xl font-black text-white font-mono">
              {todayStats.total.toLocaleString('ru-RU')} ₽
            </span>
          </div>

          <div className="mt-3 pt-2.5 border-t border-white/10 text-[11px] font-mono text-white/70 space-y-0.5">
            <div className="flex justify-between">
              <span>🖥 Киоск:</span>
              <span className="text-white font-bold">{todayStats.kiosk.toLocaleString('ru-RU')} ₽</span>
            </div>
            <div className="flex justify-between">
              <span>🚚 Вне киоска:</span>
              <span className="text-amber-300 font-bold">{todayStats.offkiosk.toLocaleString('ru-RU')} ₽</span>
            </div>
            {todayStats.counter > 0 && (
              <div className="flex justify-between">
                <span>💵 Касса:</span>
                <span className="text-emerald-300 font-bold">{todayStats.counter.toLocaleString('ru-RU')} ₽</span>
              </div>
            )}
          </div>
        </div>

        <div className="bg-[#112A1D] p-5 rounded-2xl border border-white/10 shadow-lg flex flex-col justify-between">
          <div>
            <span className="text-xs text-white/50 font-bold uppercase mb-1 block">
              Выручка за месяц
            </span>
            <span className="text-3xl font-black text-amber-400 font-mono">
              {monthRevenue.toLocaleString('ru-RU')} ₽
            </span>
          </div>
          <span className="text-xs text-white/40 mt-3">Текущий месяц</span>
        </div>

        <div className="bg-[#112A1D] p-5 rounded-2xl border border-white/10 shadow-lg flex flex-col justify-between">
          <div>
            <span className="text-xs text-white/50 font-bold uppercase mb-1 block">
              Всего за всё время
            </span>
            <span className="text-3xl font-black text-emerald-400 font-mono">
              {totalRevenue.toLocaleString('ru-RU')} ₽
            </span>
          </div>
          <span className="text-xs text-white/40 mt-3">Общий валовый доход</span>
        </div>

        <div className="bg-[#112A1D] p-5 rounded-2xl border border-white/10 shadow-lg flex flex-col justify-between">
          <div>
            <span className="text-xs text-white/50 font-bold uppercase mb-1 block">
              Заказов всего
            </span>
            <span className="text-3xl font-black text-white font-mono">
              {totalOrdersCount} шт.
            </span>
          </div>
          <span className="text-xs text-white/40 mt-3">Все пробитые чеки</span>
        </div>
      </div>

      {/* 2. РЕЙТИНГ ПРОДАЖ ЗА МЕСЯЦ */}
      <div className="bg-[#112A1D] border border-emerald-500/30 rounded-3xl p-6 shadow-xl space-y-4">
        <div className="flex justify-between items-center flex-wrap gap-2">
          <div>
            <h3 className="text-lg font-black text-amber-400 flex items-center gap-2">
              <span>🍕</span> Самые продаваемые блюда за месяц
            </h3>
            <p className="text-xs text-white/50">
              Рейтинг популярности от лидеров продаж к менее популярным позициям
            </p>
          </div>
          <span className="bg-amber-400/20 text-amber-300 font-bold text-xs px-3 py-1 rounded-xl">
            {monthlyDishStats.length} позиций
          </span>
        </div>

        {monthlyDishStats.length === 0 ? (
          <div className="text-center py-8 text-white/30 italic">
            В этом месяце пока не было продаж.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 max-h-80 overflow-y-auto overscroll-contain pr-2 custom-scrollbar">
            {monthlyDishStats.map((dish, idx) => (
              <div
                key={dish.name}
                className="bg-black/30 p-3.5 rounded-2xl border border-white/5 flex justify-between items-center"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center font-black text-xs shrink-0 ${
                      idx < 3
                        ? 'bg-amber-400 text-black shadow-sm'
                        : 'bg-white/10 text-white/60'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <div className="truncate">
                    <div className="font-bold text-sm text-white truncate">
                      {dish.name}
                    </div>
                    <div className="text-[11px] text-white/50 font-mono">
                      на {dish.revenue.toLocaleString('ru-RU')} ₽
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0 pl-2">
                  <span className="bg-emerald-500/20 text-emerald-300 font-black text-sm px-2.5 py-1 rounded-lg">
                    {dish.count} шт.
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. ФИНАНСОВЫЙ ЖУРНАЛ ВСЕХ ЧЕКОВ (С БЕЙДЖАМИ «ВНЕ КИОСКА» И ВЫРУЧКОЙ ЗА ДЕНЬ) */}
      <div className="bg-[#112A1D] border border-white/10 rounded-3xl p-6 shadow-xl space-y-4">
        
        {/* Шапка журнала с фильтрами каналов */}
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 pb-3 border-b border-white/10">
          <div>
            <h3 className="text-lg font-black text-white flex items-center gap-2">
              <span>🧾</span> Финансовый журнал всех заказов
            </h3>
            <p className="text-xs text-white/50">Полный архив пробитых чеков со всех каналов</p>
          </div>

          {/* Фильтр: Все / Киоск / Вне киоска / Касса */}
          <div className="flex items-center gap-2 flex-wrap w-full lg:w-auto">
            <div className="flex bg-black/40 p-1 rounded-xl border border-white/10">
              <button
                onClick={() => setSourceFilter('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer touch-manipulation select-none ${
                  sourceFilter === 'all' ? 'bg-amber-400 text-green-950 shadow' : 'text-white/60 hover:text-white'
                }`}
              >
                Все чеки
              </button>
              <button
                onClick={() => setSourceFilter('kiosk')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer touch-manipulation select-none ${
                  sourceFilter === 'kiosk' ? 'bg-amber-400 text-green-950 shadow' : 'text-white/60 hover:text-white'
                }`}
              >
                🖥 Киоск
              </button>
              <button
                onClick={() => setSourceFilter('offkiosk')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer touch-manipulation select-none ${
                  sourceFilter === 'offkiosk' ? 'bg-amber-400 text-green-950 shadow' : 'text-white/60 hover:text-white'
                }`}
              >
                🚚 Вне киоска
              </button>
              <button
                onClick={() => setSourceFilter('counter')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer touch-manipulation select-none ${
                  sourceFilter === 'counter' ? 'bg-amber-400 text-green-950 shadow' : 'text-white/60 hover:text-white'
                }`}
              >
                💵 Касса
              </button>
            </div>

            <input
              type="text"
              value={historySearchQuery}
              onChange={(e) => setHistorySearchQuery(e.target.value)}
              placeholder="Поиск по чеку (#491 или пицца)..."
              className="bg-black/40 border border-white/10 rounded-xl px-3 py-1.5 text-base sm:text-xs text-white outline-none w-full sm:w-56 focus:border-amber-400"
            />
          </div>
        </div>

        {/* Список дней с итоговой выручкой по каждому дню */}
        <div className="space-y-6 max-h-[550px] overflow-y-auto overscroll-contain pr-2 custom-scrollbar relative">
          {groupedHistory.length === 0 ? (
            <p className="text-center text-white/30 py-8 italic">Чеки не найдены.</p>
          ) : (
            groupedHistory.map((group) => (
              <div key={group.date}>
                
                {/* 📅 ДНЕВНОЙ ЗАГОЛОВОК С СУММОЙ И ВЫРУЧКОЙ КИОСКА / ВНЕ КИОСКА */}
                <div className="sticky top-0 bg-[#112A1D]/95 backdrop-blur-md z-10 py-2.5 px-3.5 border border-emerald-500/20 rounded-2xl mb-3 flex flex-wrap items-center justify-between gap-2 shadow-md">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h4 className="text-emerald-400 font-black text-sm uppercase tracking-wider flex items-center gap-1.5">
                      <span>📅</span> {group.date}
                    </h4>
                    <span className="bg-emerald-500/20 text-emerald-300 font-mono font-black text-xs px-2.5 py-0.5 rounded-lg">
                      Выручка дня: {group.totalSum.toLocaleString('ru-RU')} ₽
                    </span>
                    <span className="text-xs text-white/40">
                      ({group.orders.length} чеков)
                    </span>
                  </div>

                  {/* Разбивка выручки за этот конкретный день */}
                  <div className="flex items-center gap-3 text-xs font-mono text-white/70 flex-wrap">
                    {group.kioskSum > 0 && (
                      <span>🖥 Киоск: <b className="text-white">{group.kioskSum.toLocaleString('ru-RU')} ₽</b></span>
                    )}
                    {group.offKioskSum > 0 && (
                      <span>• 🚚 Вне киоска: <b className="text-amber-300">{group.offKioskSum.toLocaleString('ru-RU')} ₽</b></span>
                    )}
                    {group.counterSum > 0 && (
                      <span>• 💵 Касса: <b className="text-emerald-300">{group.counterSum.toLocaleString('ru-RU')} ₽</b></span>
                    )}
                  </div>
                </div>

                {/* Чеки за этот день */}
                <div className="space-y-2.5">
                  {group.orders.map((order, i) => {
                    const orderSum = getOrderAmount(order);
                    const orderItems = getOrderItems(order);
                    const sourceInfo = getOrderSourceInfo(order);

                    return (
                      <div
                        key={order.orderId || i}
                        className="bg-white/5 border border-white/10 p-3.5 rounded-2xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 hover:bg-white/10 transition"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <span className="font-bold text-base text-emerald-400 font-mono">
                              #{order.orderId}
                            </span>

                            {/* 🏷 ЧЕТКИЙ БЕЙДЖ КАНАЛА: КИОСК / ВНЕ КИОСКА / КАССА */}
                            <span className={`px-2.5 py-0.5 rounded-lg text-xs font-bold ${sourceInfo.color}`}>
                              {sourceInfo.label}
                            </span>

                            <span className="bg-white/10 px-2 py-0.5 rounded text-xs text-white/80">
                              {order.orderType === 'takeaway'
                                ? '🛍 С собой'
                                : order.orderType === 'delivery'
                                ? '🚚 Доставка'
                                : '🍽 В зале'}
                            </span>

                            {order.tableNumber && !String(order.tableNumber).includes('Стойка') && (
                              <span className="px-2 py-0.5 rounded text-xs font-bold bg-amber-400/20 text-amber-300">
                                {order.tableNumber}
                              </span>
                            )}
                          </div>

                          <p className="text-[11px] text-white/50">
                            {formatOrderTime(order)} •{' '}
                            {order.paymentMethod === 'sbp'
                              ? '📱 СБП'
                              : order.paymentMethod === 'cash'
                              ? '💵 Наличные'
                              : order.paymentMethod === 'transfer'
                              ? '📱 Перевод'
                              : order.paymentMethod === 'online'
                              ? '🌐 Онлайн'
                              : '💳 Карта'}
                          </p>

                          <p className="text-xs text-white/90 font-semibold pt-0.5">
                            {orderItems.map((it) => `${it.name} × ${it.quantity}`).join(', ') ||
                              'Состав не сохранён'}
                          </p>
                        </div>

                        <span className="font-black text-lg text-white whitespace-nowrap font-mono">
                          {orderSum} ₽
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

    </div>
  );
}