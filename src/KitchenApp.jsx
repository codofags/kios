import React, { useState, useEffect, useRef, useMemo } from 'react';
import { io } from 'socket.io-client';
// Единая кухня: все позиции всех активных заказов отображаются на одном экране.

const getServerUrl = () => {
  if (typeof window === 'undefined') return 'http://localhost:3000';
  const params = new URLSearchParams(window.location.search);
  const srv = params.get('server');
  if (srv) localStorage.setItem('KIOSK_SERVER_URL', srv);
  return localStorage.getItem('KIOSK_SERVER_URL') || (window.location.port === '5173' ? 'http://localhost:3000' : window.location.origin);
};

const BASE_PATH = '/pizza';
const socket = io(getServerUrl(), { path: `${BASE_PATH}/socket.io`, reconnection: true });

// ⏱ Пороги времени (в секундах): < 3 мин = зелёный, 3..7 мин = жёлтый, > 7 мин = красный
const YELLOW_THRESHOLD_SEC = 180; // 3 мин
const RED_THRESHOLD_SEC = 420;    // 7 мин

const getElapsedSeconds = (timestamp, nowMs) => {
  if (!timestamp) return 0;
  return Math.max(0, Math.floor((nowMs - new Date(timestamp).getTime()) / 1000));
};

const formatMMSS = (sec) => {
  const m = Math.floor(sec / 60).toString().padStart(2, '0');
  const s = (sec % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
};

const getTimeTheme = (sec) => {
  if (sec < YELLOW_THRESHOLD_SEC) {
    return {
      level: 'green',
      card: 'border-emerald-500/50 bg-[#101C17]',
      header: 'bg-gradient-to-r from-emerald-600/35 to-emerald-500/10 border-b border-emerald-500/30',
      stripe: 'bg-emerald-500',
      timerBadge: 'bg-emerald-500 text-emerald-950',
      pill: 'bg-emerald-500/15 border-emerald-500/50 text-emerald-200 hover:bg-emerald-500/25',
      pillTime: 'text-emerald-400'
    };
  }
  if (sec < RED_THRESHOLD_SEC) {
    return {
      level: 'yellow',
      card: 'border-amber-400/70 bg-[#1B180E]',
      header: 'bg-gradient-to-r from-amber-500/35 to-yellow-500/10 border-b border-amber-400/35',
      stripe: 'bg-amber-400',
      timerBadge: 'bg-amber-400 text-amber-950',
      pill: 'bg-amber-500/15 border-amber-400/60 text-amber-200 hover:bg-amber-500/25',
      pillTime: 'text-amber-300'
    };
  }
  return {
    level: 'red',
    card: 'border-red-500/85 bg-[#201012] shadow-[0_0_25px_rgba(239,68,68,0.22)]',
    header: 'bg-gradient-to-r from-red-600/45 to-rose-600/15 border-b border-red-500/40',
    stripe: 'bg-red-500 animate-pulse',
    timerBadge: 'bg-red-500 text-white animate-pulse',
    pill: 'bg-red-500/20 border-red-500/70 text-red-200 hover:bg-red-500/30',
    pillTime: 'text-red-400'
  };
};

// Разделяет название и модификаторы ("Пицца (Кусочек) + Сыр" -> база + модификатор)
const splitDishTitle = (rawName) => {
  const str = String(rawName || 'Блюдо');
  const plusIdx = str.indexOf(' + ');
  if (plusIdx > -1) {
    return { main: str.slice(0, plusIdx), extra: str.slice(plusIdx + 3) };
  }
  if (str.includes('(Кусочек)')) {
    return { main: str.replace('(Кусочек)', '').trim(), extra: 'Кусочек' };
  }
  return { main: str, extra: '' };
};

export default function KitchenApp() {
  const [orders, setOrders] = useState([]);
  const [isOnline, setIsOnline] = useState(socket.connected);
  const [nowTick, setNowTick] = useState(Date.now());
  const [viewMode, setViewMode] = useState('chrono'); // 'chrono' | 'grouped'
  const [hideDoneItems, setHideDoneItems] = useState(false);
  const [largeMode, setLargeMode] = useState(false);


  const maxOrderIdSeen = useRef(0);

  const playNotificationSound = () => {
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      const ctx = new AudioContext();
      const playTone = (freq, startTime, duration) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, startTime);
        gain.gain.setValueAtTime(0.3, startTime);
        gain.gain.exponentialRampToValueAtTime(0.01, startTime + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(startTime);
        osc.stop(startTime + duration);
      };
      playTone(880, ctx.currentTime, 0.2);
      playTone(1108.73, ctx.currentTime + 0.15, 0.4);
    } catch (e) {}
  };

  useEffect(() => {
    const handleOrders = (serverOrders) => {
      const list = serverOrders || [];
      setOrders(list);

      const currentMaxId = list.reduce((max, o) => Math.max(max, Number(o.orderId) || 0), 0);

      if (currentMaxId > maxOrderIdSeen.current && maxOrderIdSeen.current !== 0) {
        const hasNewActiveOrder = list.some(o =>
          (Number(o.orderId) || 0) > maxOrderIdSeen.current &&
          o.status !== 'ready' && o.status !== 'completed'
        );
        if (hasNewActiveOrder) playNotificationSound();
      }
      if (currentMaxId > maxOrderIdSeen.current) maxOrderIdSeen.current = currentMaxId;
    };

    const handleConnect = () => { setIsOnline(true); socket.emit('get_initial_data'); };
    const handleDisconnect = () => setIsOnline(false);

    socket.on('orders_updated', handleOrders);
    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    const syncTimer = setInterval(() => { if (socket.connected) socket.emit('request_orders_sync'); }, 8000);
    socket.emit('get_initial_data');

    return () => {
      clearInterval(syncTimer);
      socket.off('orders_updated', handleOrders);
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const toggleItemReady = (orderId, itemIndex) => {
    socket.emit('toggle_order_item_ready', { orderId, itemIndex });
  };


  // Общий экран кухни: показываем все позиции каждого активного заказа.
  const activeOrders = orders.filter(o => o.status !== 'ready' && o.status !== 'completed');

  const kitchenOrders = activeOrders
    .map(order => {
      const myItems = (order.items || [])
        .map((item, idx) => ({ item, idx, isDone: !!order.readyItems?.[String(idx)] }));

      if (myItems.length === 0) return null;
      const elapsedSec = getElapsedSeconds(order.timestamp, nowTick);
      const allMyDone = myItems.every(e => e.isDone);
      return { order, myItems, allMyDone, elapsedSec };
    })
    .filter(Boolean)
    .filter(card => !(hideDoneItems && card.allMyDone));

  const groupedDishes = useMemo(() => {
    const map = {};
    kitchenOrders.forEach(({ order, myItems, elapsedSec }) => {
      myItems.forEach(({ item, idx, isDone }) => {
        if (hideDoneItems && isDone) return;
        const key = item.name;
        if (!map[key]) {
          map[key] = { name: key, totalQty: 0, pendingQty: 0, maxWaitSec: 0, entries: [] };
        }
        const qty = Number(item.quantity) || 1;
        map[key].totalQty += qty;
        if (!isDone) {
          map[key].pendingQty += qty;
          if (elapsedSec > map[key].maxWaitSec) map[key].maxWaitSec = elapsedSec;
        }
        map[key].entries.push({
          orderId: order.orderId,
          tableNumber: order.tableNumber,
          orderType: order.orderType,
          elapsedSec,
          qty,
          idx,
          isDone
        });
      });
    });
    // Сортируем по самым срочным (по времени ожидания, затем по количеству)
    return Object.values(map).sort((a, b) => b.maxWaitSec - a.maxWaitSec || b.pendingQty - a.pendingQty);
  }, [kitchenOrders, hideDoneItems]);

  const pendingPositionsCount = kitchenOrders.reduce(
    (sum, c) => sum + c.myItems.filter(i => !i.isDone).reduce((s, x) => s + (Number(x.item.quantity) || 1), 0),
    0
  );

  const currentTimeStr = new Date(nowTick).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="h-screen w-screen bg-[#070B0E] text-white font-sans flex flex-col overflow-hidden select-none">
      
      {/* СТИЛЬНАЯ ШАПКА KDS */}
      <header className="bg-[#10161C] border-b border-white/10 px-5 py-3 flex flex-wrap justify-between items-center gap-3 shrink-0 shadow-lg">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#DFB972] to-[#ECCB85] text-[#123024] font-black text-xl flex items-center justify-center shadow">
            🍽️
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-lg sm:text-xl font-black text-white tracking-tight">Кухня</h1>
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-black ${pendingPositionsCount > 0 ? 'bg-amber-400 text-black' : 'bg-white/10 text-white/50'}`}>
                {pendingPositionsCount} позиций в работе
              </span>
            </div>
            {/* Легенда светофора */}
            <div className="flex items-center gap-3 text-[11px] font-bold mt-1 text-white/60">
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block"></span> до 3 мин</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block"></span> 3–7 мин</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-red-500 inline-block"></span> от 7 мин</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Режим просмотра */}
          <div className="flex bg-black/50 p-1 rounded-xl border border-white/10 text-xs font-bold">
            <button
              onClick={() => setViewMode('chrono')}
              className={`px-3.5 py-2 rounded-lg transition cursor-pointer ${viewMode === 'chrono' ? 'bg-[#DFB972] text-[#123024]' : 'text-white/60 hover:text-white'}`}
            >
              ⏱ По заказам
            </button>
            <button
              onClick={() => setViewMode('grouped')}
              className={`px-3.5 py-2 rounded-lg transition cursor-pointer ${viewMode === 'grouped' ? 'bg-[#DFB972] text-[#123024]' : 'text-white/60 hover:text-white'}`}
            >
              📊 По блюдам
            </button>
          </div>

          <button
            onClick={() => setHideDoneItems(v => !v)}
            className={`px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
              hideDoneItems ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300' : 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10'
            }`}
          >
            {hideDoneItems ? '👁 Скрыты готовые' : '👁 Видны все'}
          </button>

          <button
            onClick={() => setLargeMode(v => !v)}
            className={`px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
              largeMode ? 'bg-amber-400/20 border-amber-400 text-amber-300' : 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10'
            }`}
            title="Крупный масштаб для дальних телевизоров"
          >
            {largeMode ? '🔍 Крупно' : '🔍 Обычный'}
          </button>

          <span className={`text-xs font-bold px-2.5 py-1.5 rounded-xl ${isOnline ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30' : 'bg-red-500/25 text-red-300 animate-pulse border border-red-500/40'}`}>
            {isOnline ? '🟢 Онлайн' : '🔴 Нет связи'}
          </span>

          <div className="text-2xl font-black font-mono pl-1 text-white/90">{currentTimeStr}</div>
        </div>
      </header>

      {/* РАБОЧАЯ ОБЛАСТЬ ПОВАРОВ */}
      <main className="flex-1 overflow-y-auto p-4 sm:p-5 hide-scrollbar">
        {viewMode === 'chrono' ? (
          kitchenOrders.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center border-2 border-dashed border-white/10 rounded-3xl text-white/25 gap-3">
              <span className="text-6xl opacity-50">🍽️</span>
              <span className="text-2xl font-black tracking-wide">Нет активных заказов</span>
            </div>
          ) : (
            <div className={`grid gap-4 items-start ${largeMode ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'}`}>
              {kitchenOrders.map(({ order, myItems, allMyDone, elapsedSec }) => {
                const theme = getTimeTheme(elapsedSec);
                const tableStr = String(order.tableNumber || '');
                const isTable = order.tableNumber && !tableStr.includes('стойки') && !tableStr.includes('Сам');
                const progressPct = Math.min(100, Math.round((elapsedSec / RED_THRESHOLD_SEC) * 100));

                return (
                  <div
                    key={order.orderId}
                    className={`rounded-2xl border-2 overflow-hidden shadow-2xl transition-all duration-300 relative ${
                      allMyDone ? 'opacity-50 border-emerald-500/30 bg-[#0D1512]' : theme.card
                    }`}
                  >
                    {/* Шапка карточки со светофором */}
                    <div className={`px-4 py-3 ${theme.header} flex justify-between items-center gap-2`}>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`${largeMode ? 'text-3xl' : 'text-2xl'} font-black text-white tracking-tight`}>
                          #{order.orderId}
                        </span>
                        <span className={`px-2.5 py-0.5 rounded-lg text-xs font-black uppercase shadow-sm ${
                          isTable ? 'bg-[#DFB972] text-[#123024]' : 'bg-white/15 text-white'
                        }`}>
                          {order.tableNumber || (order.orderType === 'takeaway' ? '🛍 С собой' : '🥡 У стойки')}
                        </span>
                      </div>

                      <div className={`px-2.5 py-1 rounded-xl font-mono font-black ${largeMode ? 'text-lg' : 'text-sm'} ${theme.timerBadge} shadow`}>
                        {formatMMSS(elapsedSec)}
                      </div>
                    </div>

                    {/* Полоса прогресса времени */}
                    <div className="h-1.5 w-full bg-black/50">
                      <div style={{ width: `${progressPct}%` }} className={`h-full transition-all duration-1000 ${theme.stripe}`} />
                    </div>

                    {/* Список позиций этого цеха */}
                    <div className="p-3 space-y-2">
                      {myItems
                        .filter(e => !(hideDoneItems && e.isDone))
                        .map(({ item, idx, isDone }) => {
                          const { main, extra } = splitDishTitle(item.name);
                          return (
                            <button
                              key={idx}
                              onClick={() => toggleItemReady(order.orderId, idx)}
                              className={`w-full text-left p-3 rounded-xl border flex items-center justify-between gap-3 transition cursor-pointer active:scale-[0.98] ${
                                isDone
                                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                  : 'bg-black/35 border-white/10 hover:bg-white/10 text-white'
                              }`}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span className={`${largeMode ? 'w-11 h-11 text-xl' : 'w-9 h-9 text-lg'} rounded-xl flex items-center justify-center font-black shrink-0 shadow-inner ${
                                  isDone ? 'bg-emerald-500 text-black' : 'bg-white/15 text-amber-300'
                                }`}>
                                  {isDone ? '✓' : item.quantity}
                                </span>
                                <div className="min-w-0">
                                  <div className={`font-bold leading-snug ${largeMode ? 'text-lg' : 'text-base'} ${isDone ? 'line-through opacity-75' : ''}`}>
                                    {main}
                                  </div>
                                  {extra && (
                                    <div className="text-xs font-bold text-amber-300 bg-amber-400/10 border border-amber-400/20 px-2 py-0.5 rounded-md inline-block mt-1">
                                      + {extra}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : (
          /* РЕЖИМ ПО ПОЗИЦИЯМ (ГРУППИРОВКА БЛЮД С ЦВЕТОМ) */
          groupedDishes.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center border-2 border-dashed border-white/10 rounded-3xl text-white/25 gap-3">
              <span className="text-6xl opacity-50">🍽️</span>
              <span className="text-2xl font-black">Нет позиций для приготовления</span>
            </div>
          ) : (
            <div className={`grid gap-4 items-start ${largeMode ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'}`}>
              {groupedDishes.map(group => {
                const groupTheme = getTimeTheme(group.maxWaitSec);
                const { main, extra } = splitDishTitle(group.name);

                return (
                  <div key={group.name} className={`rounded-2xl border-2 p-4 shadow-2xl space-y-3 transition-all ${group.pendingQty === 0 ? 'opacity-50 border-emerald-500/30 bg-[#0D1512]' : groupTheme.card}`}>
                    <div className="flex justify-between items-start pb-3 border-b border-white/10 gap-3">
                      <div>
                        <h3 className={`${largeMode ? 'text-xl' : 'text-lg'} font-black text-white leading-tight`}>{main}</h3>
                        {extra && <span className="text-xs font-bold text-amber-300">+ {extra}</span>}
                      </div>
                      <span className={`px-3 py-1 rounded-xl font-black text-base shrink-0 ${
                        group.pendingQty > 0 ? groupTheme.timerBadge : 'bg-emerald-500/20 text-emerald-300'
                      }`}>
                        {group.pendingQty > 0 ? `Нужно: ${group.pendingQty} шт.` : 'Готово ✓'}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {group.entries.map((e, i) => {
                        const pillTheme = getTimeTheme(e.elapsedSec);
                        return (
                          <button
                            key={`${e.orderId}_${e.idx}_${i}`}
                            onClick={() => toggleItemReady(e.orderId, e.idx)}
                            className={`px-3 py-2 rounded-xl text-sm font-bold border transition cursor-pointer active:scale-95 flex items-center gap-2 ${
                              e.isDone
                                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300 line-through'
                                : pillTheme.pill
                            }`}
                          >
                            <span className="font-black text-white">#{e.orderId}</span>
                            <span>×{e.qty}</span>
                            {e.tableNumber && <span className="text-xs opacity-75">• {e.tableNumber}</span>}
                            {!e.isDone && <span className={`font-mono text-xs font-black ${pillTheme.pillTime}`}>{formatMMSS(e.elapsedSec)}</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}
      </main>

      <style dangerouslySetInnerHTML={{ __html: `.hide-scrollbar::-webkit-scrollbar { display: none; }` }} />
    </div>
  );
}