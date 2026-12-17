import React, { useState, useEffect, useRef, useMemo } from 'react';
import { io } from 'socket.io-client';
import { KITCHEN_MONITORS, getItemMonitorId } from './utils/kitchenZones';

const getServerUrl = () => {
  if (typeof window === 'undefined') return 'http://localhost:3000';
  const params = new URLSearchParams(window.location.search);
  const srv = params.get('server');
  if (srv) localStorage.setItem('KIOSK_SERVER_URL', srv);
  return localStorage.getItem('KIOSK_SERVER_URL') || (window.location.port === '5173' ? 'http://localhost:3000' : window.location.origin);
};

const BASE_PATH = '/pizza';
const socket = io(getServerUrl(), { path: `${BASE_PATH}/socket.io`, reconnection: true });

const getElapsedTime = (timestamp) => {
  const diff = Math.max(0, Math.floor((new Date() - new Date(timestamp)) / 1000));
  const m = Math.floor(diff / 60).toString().padStart(2, '0');
  const s = (diff % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
};

export default function KitchenZonesApp() {
  const [orders, setOrders] = useState([]);
  const [isOnline, setIsOnline] = useState(socket.connected);
  const [nowTick, setNowTick] = useState(Date.now());
  const [viewMode, setViewMode] = useState('chrono'); // 'chrono' | 'grouped'
  const [hideDone, setHideDone] = useState(false);

  const [monitorId, setMonitorId] = useState(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('monitor') || null;
  });

  const maxOrderIdSeen = useRef(0);
  const audioContextRef = useRef(null);
  const monitorIdRef = useRef(monitorId);
  monitorIdRef.current = monitorId;

  const playNotificationSound = () => {
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      if (!audioContextRef.current) audioContextRef.current = new AudioContext();
      const ctx = audioContextRef.current;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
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
    const handleOrdersUpdated = (serverOrders) => {
      const list = Array.isArray(serverOrders) ? serverOrders : [];
      setOrders(list);

      const activeMonitor = monitorIdRef.current;
      const currentMaxId = list.reduce((max, order) => Math.max(max, Number(order.orderId) || 0), 0);
      if (currentMaxId > maxOrderIdSeen.current && maxOrderIdSeen.current !== 0) {
        const newOrders = list.filter(order => (Number(order.orderId) || 0) > maxOrderIdSeen.current);
        const hasForMe = !activeMonitor || newOrders.some(order =>
          (order.items || []).some(item => getItemMonitorId(item) === activeMonitor)
        );
        if (hasForMe) playNotificationSound();
      }
      if (currentMaxId > maxOrderIdSeen.current) maxOrderIdSeen.current = currentMaxId;
    };
    const handleConnect = () => {
      setIsOnline(true);
      socket.emit('get_initial_data');
    };
    const handleDisconnect = () => setIsOnline(false);

    socket.on('orders_updated', handleOrdersUpdated);
    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    if (socket.connected) handleConnect();

    return () => {
      socket.off('orders_updated', handleOrdersUpdated);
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

  const selectMonitor = (id) => {
    setMonitorId(id);
    const url = new URL(window.location.href);
    url.searchParams.set('monitor', id);
    window.history.replaceState({}, '', url.toString());
  };


  const monitorCfg = KITCHEN_MONITORS.find(m => m.id === monitorId) || KITCHEN_MONITORS[0];
  const zoneOrders = useMemo(() => {
    const result = [];
    for (const order of orders) {
      if (order.status === 'completed' || order.kitchenStatus === 'completed') continue;
      const sourceItems = Array.isArray(order.items) ? order.items : [];
      const myItems = [];
      for (let idx = 0; idx < sourceItems.length; idx += 1) {
        const item = sourceItems[idx];
        if (getItemMonitorId(item) === monitorId) {
          myItems.push({ item, idx, isDone: !!order.readyItems?.[String(idx)] });
        }
      }
      if (!myItems.length) continue;
      const allMyDone = myItems.every(entry => entry.isDone);
      if (hideDone && allMyDone) continue;
      result.push({ order, myItems, allMyDone });
    }
    return result;
  }, [orders, monitorId, hideDone]);

  const groupedDishes = useMemo(() => {
    const map = {};
    zoneOrders.forEach(({ order, myItems }) => {
      myItems.forEach(({ item, idx, isDone }) => {
        if (hideDone && isDone) return;
        const key = item.name;
        if (!map[key]) map[key] = { name: key, totalQty: 0, pendingQty: 0, entries: [] };
        const qty = Number(item.quantity) || 1;
        map[key].totalQty += qty;
        if (!isDone) map[key].pendingQty += qty;
        map[key].entries.push({
          orderId: order.orderId,
          tableNumber: order.tableNumber,
          orderType: order.orderType,
          timestamp: order.timestamp,
          qty,
          idx,
          isDone
        });
      });
    });
    return Object.values(map).sort((a, b) => b.pendingQty - a.pendingQty);
  }, [zoneOrders, hideDone]);

  const pendingPositionsCount = useMemo(() => zoneOrders.reduce(
    (sum, card) => sum + card.myItems.reduce((subtotal, entry) => subtotal + (!entry.isDone ? (Number(entry.item.quantity) || 1) : 0), 0),
    0
  ), [zoneOrders]);

  const currentTimeStr = new Date(nowTick).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });


  if (!monitorId) {
    return (
      <div className="min-h-screen bg-[#0B0F12] text-white flex flex-col items-center justify-center p-6 select-none">
        <h1 className="text-3xl font-black text-amber-400 mb-2">Деда Пицца • Кухонные зоны</h1>
        <p className="text-white/50 mb-8 text-sm">Выберите цех (или откройте ?monitor=1, ?monitor=2, ?monitor=3, ?monitor=4)</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 w-full max-w-6xl">
          {KITCHEN_MONITORS.map(m => (
            <button
              key={m.id}
              onClick={() => selectMonitor(m.id)}
              className={`bg-[#161B20] hover:bg-[#1E252C] border ${m.border} p-8 rounded-3xl text-left flex flex-col gap-3 shadow-2xl transition active:scale-95 cursor-pointer`}
            >
              <span className="text-5xl">{m.icon}</span>
              <h2 className="text-xl font-black text-white">{m.title}</h2>
              <span className="text-xs text-white/50 font-mono">?monitor={m.id}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen bg-[#0B0F12] text-white font-sans flex flex-col overflow-hidden select-none">
      <header className={`bg-gradient-to-r ${monitorCfg.headerBg} bg-[#161B20] border-b border-white/10 px-5 py-3 flex flex-wrap justify-between items-center gap-3 shrink-0`}>
        <div className="flex items-center gap-3">
          <span className="text-3xl">{monitorCfg.icon}</span>
          <div>
            <h1 className="text-xl font-black text-white leading-tight">{monitorCfg.title}</h1>
            <div className="text-xs text-white/60 font-bold flex items-center gap-2">
              <span className={`inline-block w-2 h-2 rounded-full ${isOnline ? 'bg-emerald-400' : 'bg-red-500'}`} />
              {isOnline ? 'Связь с сервером' : 'Нет связи с сервером'}
              <span className="opacity-40">•</span>
              В работе позиций: <span className="text-amber-400 font-black">{pendingPositionsCount}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex bg-black/50 p-1 rounded-xl border border-white/10 text-xs font-bold">
            <button
              onClick={() => setViewMode('chrono')}
              className={`px-4 py-2 rounded-lg transition cursor-pointer ${viewMode === 'chrono' ? 'bg-amber-400 text-black' : 'text-white/60 hover:text-white'}`}
            >
              ⏱ По заказам
            </button>
            <button
              onClick={() => setViewMode('grouped')}
              className={`px-4 py-2 rounded-lg transition cursor-pointer ${viewMode === 'grouped' ? 'bg-amber-400 text-black' : 'text-white/60 hover:text-white'}`}
            >
              📊 По позициям (Группы)
            </button>
          </div>

          <button
            onClick={() => setHideDone(v => !v)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
              hideDone ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300' : 'bg-white/5 border-white/10 text-white/70'
            }`}
          >
            {hideDone ? '👁 Скрыты готовые' : '👁 Показывать готовые'}
          </button>

          <button
            onClick={() => setMonitorId(null)}
            className="px-3.5 py-2 bg-white/10 hover:bg-white/20 rounded-xl text-xs font-bold cursor-pointer"
          >
            Сменить монитор
          </button>

          <div className="text-2xl font-black font-mono pl-2">{currentTimeStr}</div>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto p-5 hide-scrollbar">
        {viewMode === 'chrono' ? (
          zoneOrders.length === 0 ? (
            <div className="h-full flex items-center justify-center border-2 border-dashed border-white/10 rounded-3xl text-white/30 text-2xl font-bold">
              В этой зоне пока нет активных позиций
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 items-start">
              {zoneOrders.map(({ order, myItems, allMyDone }) => {
                const tableStr = String(order.tableNumber || '');
                const isTable = order.tableNumber && !tableStr.includes('стойки') && !tableStr.includes('Сам');
                const elapsed = getElapsedTime(order.timestamp);

                return (
                  <div
                    key={order.orderId}
                    className={`rounded-2xl border overflow-hidden shadow-xl transition-all ${
                      allMyDone ? 'bg-emerald-950/30 border-emerald-500/30 opacity-60' : 'bg-[#1C1C1E] border-white/15'
                    }`}
                  >
                    <div className="px-4 py-3 bg-white/5 border-b border-white/10 flex justify-between items-center">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-2xl font-black text-white">#{order.orderId}</span>
                        <span className={`px-2.5 py-0.5 rounded-lg text-xs font-black uppercase ${
                          isTable ? 'bg-amber-400 text-black' : 'bg-emerald-500 text-white'
                        }`}>
                          {order.tableNumber || (order.orderType === 'takeaway' ? '🛍 С собой' : 'У стойки')}
                        </span>
                      </div>
                      <span className={`font-mono text-base font-bold ${elapsed.startsWith('00') ? 'text-white' : 'text-orange-400'}`}>
                        {elapsed}
                      </span>
                    </div>

                    <div className="p-3 space-y-2">
                      {myItems
                        .filter(e => !(hideDone && e.isDone))
                        .map(({ item, idx, isDone }) => (
                          <button
                            key={idx}
                            onClick={() => toggleItemReady(order.orderId, idx)}
                            className={`w-full text-left p-3 rounded-xl border flex items-center justify-between gap-3 transition cursor-pointer active:scale-[0.98] ${
                              isDone
                                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 line-through'
                                : 'bg-black/30 border-white/10 hover:bg-white/10 text-white'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className={`w-9 h-9 rounded-md flex items-center justify-center font-black text-lg shrink-0 ${
                                isDone ? 'bg-emerald-500 text-black' : 'bg-white/10 text-amber-400'
                              }`}>
                                {isDone ? '✓' : item.quantity}
                              </span>
                              <span className="font-bold text-base leading-tight">{item.name}</span>
                            </div>
                            <span className={`text-xs font-black uppercase shrink-0 ${isDone ? 'text-emerald-400' : 'text-white/40'}`}>
                              {isDone ? 'Готово' : 'Отметить'}
                            </span>
                          </button>
                        ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : (
          groupedDishes.length === 0 ? (
            <div className="h-full flex items-center justify-center border-2 border-dashed border-white/10 rounded-3xl text-white/30 text-2xl font-bold">
              Нет позиций для приготовления
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
              {groupedDishes.map(group => (
                <div key={group.name} className="bg-[#1C1C1E] border border-white/15 rounded-2xl p-4 shadow-xl space-y-3">
                  <div className="flex justify-between items-center pb-3 border-b border-white/10 gap-3">
                    <h3 className="text-lg font-black text-white leading-tight">{group.name}</h3>
                    <span className={`px-3 py-1 rounded-xl font-black text-base shrink-0 ${
                      group.pendingQty > 0 ? 'bg-amber-400 text-black' : 'bg-emerald-500/20 text-emerald-300'
                    }`}>
                      {group.pendingQty > 0 ? `Нужно: ${group.pendingQty} шт.` : 'Готово ✓'}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {group.entries.map((e, i) => (
                      <button
                        key={`${e.orderId}_${e.idx}_${i}`}
                        onClick={() => toggleItemReady(e.orderId, e.idx)}
                        className={`px-3 py-2 rounded-xl text-sm font-bold border transition cursor-pointer active:scale-95 flex items-center gap-2 ${
                          e.isDone
                            ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300 line-through'
                            : 'bg-black/40 border-white/15 hover:bg-white/15 text-white'
                        }`}
                      >
                        <span className="font-black text-amber-400">#{e.orderId}</span>
                        <span>(×{e.qty})</span>
                        {e.tableNumber && <span className="text-xs opacity-70">• {e.tableNumber}</span>}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )
        )}
      </main>

      <style dangerouslySetInnerHTML={{ __html: `.hide-scrollbar::-webkit-scrollbar { display: none; }` }} />
    </div>
  );
}
