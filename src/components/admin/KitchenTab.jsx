import React, { useState, useMemo } from 'react';
import { getOrderAmount, getOrderItems } from '../../adminHelpers';

// Форматирование даты и времени
const formatOrderDateTime = (timestamp) => {
  if (!timestamp) return '--:--';
  const d = new Date(timestamp);
  if (isNaN(d.getTime())) return '--:--';

  const todayStr = new Date().toLocaleDateString('ru-RU');
  const orderDateStr = d.toLocaleDateString('ru-RU');
  const timeStr = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

  if (orderDateStr === todayStr) {
    return `Сегодня, ${timeStr}`;
  }
  return `${d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' })}, ${timeStr}`;
};

// Расчет времени приготовления
const getCookingDurationStr = (order) => {
  const start = order.timestamp ? new Date(order.timestamp).getTime() : 0;
  const end = order.completedAt || order.readyAt ? new Date(order.completedAt || order.readyAt).getTime() : 0;

  if (!start || !end || end <= start) return null;

  const diffSec = Math.round((end - start) / 1000);
  const minutes = Math.floor(diffSec / 60);
  const seconds = diffSec % 60;

  if (minutes === 0) return `${seconds} сек`;
  return `${minutes} мин ${seconds > 0 ? `${seconds}с` : ''}`;
};

export default function KitchenTab({
  socket,
  activeKitchenOrders = [],
  kitchenHistory = [],
  loadKitchenHistory
}) {
  const [kitchenFilter, setKitchenFilter] = useState('all'); // 'all' | 'completed' | 'cancelled'
  const [kitchenSearch, setKitchenSearch] = useState('');

  const isOrderCompleted = (order) => {
    const s = String(order.kitchenStatus || order.status || '').toLowerCase();
    return s === 'completed' || s === 'ready' || s === 'done' || s === 'served';
  };

  const isOrderCancelled = (order) => {
    const s = String(order.kitchenStatus || order.status || '').toLowerCase();
    return order.isCancelled || s === 'cancelled';
  };

  const closedHistory = useMemo(() => {
    return kitchenHistory.filter(o => isOrderCompleted(o) || isOrderCancelled(o));
  }, [kitchenHistory]);

  const completedCount = useMemo(
    () => closedHistory.filter(o => isOrderCompleted(o) && !isOrderCancelled(o)).length,
    [closedHistory]
  );

  const cancelledCount = useMemo(
    () => closedHistory.filter(isOrderCancelled).length,
    [closedHistory]
  );

  const filteredHistory = useMemo(() => {
    return closedHistory.filter((order) => {
      const cancelled = isOrderCancelled(order);
      const completed = isOrderCompleted(order) && !cancelled;

      if (kitchenFilter === 'completed' && !completed) return false;
      if (kitchenFilter === 'cancelled' && !cancelled) return false;

      if (kitchenSearch.trim()) {
        const q = kitchenSearch.toLowerCase();
        const idMatch = String(order.orderId || '').toLowerCase().includes(q);
        const items = getOrderItems(order);
        const itemsMatch = items.some((i) =>
          String(i.name || '').toLowerCase().includes(q)
        );
        return idMatch || itemsMatch;
      }
      return true;
    });
  }, [closedHistory, kitchenFilter, kitchenSearch]);

  const currentActiveOrders = activeKitchenOrders.filter(o => !isOrderCompleted(o) && !isOrderCancelled(o));

  // Очистка всех отмененных
  const handleClearCancelled = () => {
    if (window.confirm(`Окончательно удалить все ${cancelledCount} отмененных чеков из архива?`)) {
      socket.emit('clear_cancelled_kitchen_orders', () => {
        loadKitchenHistory();
        setKitchenFilter('all');
      });
    }
  };

  // Удаление одного чека
  const handleDeleteSingleOrder = (orderId) => {
    if (window.confirm(`Удалить чек #${orderId} из архива кухни навсегда?`)) {
      socket.emit('delete_kitchen_history_order', { orderId }, () => {
        loadKitchenHistory();
      });
    }
  };

  return (
    <div className="space-y-6">
      
      {/* 1. СЕЙЧАС В РАБОТЕ НА КУХНЕ */}
      <div className="bg-[#112A1D] border border-emerald-500/30 rounded-3xl p-5 sm:p-6 shadow-xl space-y-4">
        <div className="flex justify-between items-center border-b border-white/10 pb-3 flex-wrap gap-2">
          <div>
            <h3 className="text-xl font-black text-amber-400 flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-emerald-500 animate-pulse"></span>
              <span>👨‍🍳</span> Сейчас в работе на кухне
            </h3>
            <p className="text-xs text-white/50">
              Заказы в реальном времени (синхронизировано с телевизором кухни)
            </p>
          </div>
          <span className="bg-emerald-500/20 text-emerald-300 font-mono font-black text-sm px-3 py-1 rounded-xl">
            В очереди: {currentActiveOrders.length} шт.
          </span>
        </div>

        {currentActiveOrders.length === 0 ? (
          <div className="text-center py-8 text-white/30 italic">
            Очередь готовки пуста 🎉
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {currentActiveOrders.map((order) => {
              const items = getOrderItems(order);
              return (
                <div
                  key={order.orderId}
                  className="bg-black/40 border border-emerald-500/40 p-4 rounded-2xl flex flex-col justify-between gap-3 shadow-lg"
                >
                  <div>
                    <div className="flex justify-between items-center mb-2">
                      <span className="font-mono font-black text-2xl text-amber-400">
                        #{order.orderId}
                      </span>
                      <span className="bg-blue-500/20 text-blue-300 text-xs font-black px-2.5 py-0.5 rounded-lg animate-pulse">
                        ⏳ Готовится
                      </span>
                    </div>

                    <div className="text-xs text-white/50 mb-2">
                      {order.tableNumber || (order.orderType === 'takeaway' ? '🛍 С собой' : '🍽 В зале')}
                    </div>

                    <div className="space-y-1 bg-white/5 p-2.5 rounded-xl border border-white/5">
                      {items.map((it, idx) => (
                        <div
                          key={idx}
                          className="flex justify-between text-xs font-bold text-white"
                        >
                          <span>{it.name}</span>
                          <span className="font-mono text-amber-300 font-black">
                            ×{it.quantity || 1}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-white/10 flex justify-between items-center mt-2">
                    <span className="font-mono font-bold text-xs text-white/60">
                      {formatOrderDateTime(order.timestamp)}
                    </span>
                    <button
                      onClick={() =>
                        socket.emit('update_order_status', {
                          orderId: order.orderId,
                          status: 'completed'
                        })
                      }
                      className="bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-black px-3 py-2 rounded-xl text-xs transition cursor-pointer touch-manipulation select-none shadow-md"
                    >
                      ✓ Завершить (Выдать)
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. АРХИВ ЗАКРЫТЫХ ЗАКАЗОВ КУХНИ */}
      <div className="bg-[#112A1D] border border-white/10 rounded-3xl p-5 sm:p-6 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-white/10 pb-3">
          <div>
            <h3 className="text-xl font-black text-amber-400 flex items-center gap-2">
              <span>📜</span> Архив закрытых заказов кухни
            </h3>
            <p className="text-xs text-white/50">
              Календарная дата, время готовки и статус отмены
            </p>
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <input
              type="text"
              value={kitchenSearch}
              onChange={(e) => setKitchenSearch(e.target.value)}
              placeholder="Поиск чека (#504 или пицца)..."
              className="bg-black/40 border border-white/10 rounded-xl px-3 py-1.5 text-base sm:text-xs text-white outline-none w-full sm:w-56 focus:border-amber-400"
            />
            <button
              onClick={loadKitchenHistory}
              className="bg-white/10 hover:bg-white/20 active:bg-white/30 text-amber-300 px-3 py-1.5 rounded-xl text-xs font-bold transition shrink-0 cursor-pointer touch-manipulation select-none"
            >
              🔄 Обновить
            </button>
          </div>
        </div>

        {/* Фильтры архива с кнопкой очистки отмененных */}
        <div className="flex justify-between items-center flex-wrap gap-2">
          <div className="flex gap-2 flex-wrap">
            <button
              onClick={() => setKitchenFilter('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer touch-manipulation select-none ${
                kitchenFilter === 'all'
                  ? 'bg-amber-400 text-green-950 shadow-md'
                  : 'bg-white/5 text-white/70 hover:bg-white/10'
              }`}
            >
              Все закрытые ({closedHistory.length})
            </button>
            <button
              onClick={() => setKitchenFilter('completed')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer touch-manipulation select-none ${
                kitchenFilter === 'completed'
                  ? 'bg-emerald-500 text-white shadow-md'
                  : 'bg-white/5 text-white/70 hover:bg-white/10'
              }`}
            >
              ✓ Выданные ({completedCount})
            </button>
            {cancelledCount > 0 && (
              <button
                onClick={() => setKitchenFilter('cancelled')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer touch-manipulation select-none ${
                  kitchenFilter === 'cancelled'
                    ? 'bg-red-500 text-white shadow-md'
                    : 'bg-red-500/10 text-red-300 border border-red-500/30'
                }`}
              >
                ✕ Отмененные ({cancelledCount})
              </button>
            )}
          </div>

          {/* 🗑 КНОПКА ОЧИСТИТЬ ВСЕ ОТМЕНЕННЫЕ */}
          {cancelledCount > 0 && (
            <button
              onClick={handleClearCancelled}
              className="text-xs text-red-400 hover:text-white hover:bg-red-500/30 border border-red-500/30 px-3 py-1.5 rounded-xl transition cursor-pointer font-bold"
            >
              🗑 Очистить все отмененные ({cancelledCount})
            </button>
          )}
        </div>

        {/* Список чеков */}
        <div className="space-y-3 max-h-[550px] overflow-y-auto overscroll-contain pr-1 custom-scrollbar">
          {filteredHistory.length === 0 ? (
            <div className="text-center py-8 text-white/30 italic">
              {kitchenSearch ? `По запросу «${kitchenSearch}» ничего не найдено` : 'Заказы в архиве не найдены'}
            </div>
          ) : (
            filteredHistory.map((order) => {
              const items = getOrderItems(order);
              const orderSum = getOrderAmount(order);
              const durationStr = getCookingDurationStr(order);
              const isCancelled = isOrderCancelled(order);

              return (
                <div
                  key={order.orderId}
                  className={`border p-4 rounded-2xl flex flex-col md:flex-row justify-between items-start md:items-center gap-4 transition ${
                    isCancelled 
                      ? 'bg-red-950/20 border-red-500/40 opacity-70' 
                      : 'bg-black/30 border-white/10 hover:border-white/20'
                  }`}
                >
                  <div className="space-y-1.5 flex-1 min-w-0 w-full">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className={`font-mono font-black text-lg ${isCancelled ? 'text-red-400 line-through' : 'text-amber-400'}`}>
                        #{order.orderId}
                      </span>

                      {/* Статус чека */}
                      {isCancelled ? (
                        <span className="bg-red-600/30 border border-red-500/50 text-red-300 text-xs px-2.5 py-0.5 rounded-lg font-black">
                          ✕ АННУЛИРОВАН (Сырьё на складе)
                        </span>
                      ) : (
                        <span className="bg-emerald-500/20 text-emerald-300 text-xs px-2.5 py-0.5 rounded-lg font-bold">
                          ✓ Выдан
                        </span>
                      )}

                      <span className="text-xs text-white/60 font-mono">
                        📅 {formatOrderDateTime(order.timestamp)}
                      </span>

                      {durationStr && !isCancelled && (
                        <span className="bg-white/10 border border-white/10 px-2 py-0.5 rounded-lg text-xs font-mono text-emerald-300 font-bold">
                          ⏱ Готовился: {durationStr}
                        </span>
                      )}

                      <span className="bg-white/10 px-2.5 py-0.5 rounded-lg text-xs font-medium text-white/80">
                        {order.tableNumber || 'В зале'}
                      </span>
                    </div>

                    <p className={`text-xs sm:text-sm font-bold leading-relaxed break-words pt-0.5 ${
                      isCancelled ? 'text-white/40 line-through' : 'text-white/90'
                    }`}>
                      {items.map((i) => `${i.name} × ${i.quantity || 1}`).join('  •  ')}
                    </p>
                  </div>

                  <div className="flex items-center justify-between md:justify-end gap-3 shrink-0 w-full md:w-auto pt-2 md:pt-0 border-t md:border-t-0 border-white/5">
                    <span className={`font-mono font-black text-lg whitespace-nowrap ${isCancelled ? 'text-white/40 line-through' : 'text-white'}`}>
                      {orderSum} ₽
                    </span>

                    {/* Если отменен — показываем кнопку удаления из архива */}
                    {isCancelled ? (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-red-400 font-mono italic px-2.5 py-1 rounded-lg bg-black/40 border border-red-500/20">
                          Отменен
                        </span>
                        <button
                          onClick={() => handleDeleteSingleOrder(order.orderId)}
                          className="text-white/40 hover:text-red-400 p-1.5 rounded-lg hover:bg-white/5 transition font-bold"
                          title="Удалить из архива навсегда"
                        >
                          🗑
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => {
                          if (window.confirm(`Вернуть заказ #${order.orderId} на экран кухни в очередь готовки?`)) {
                            socket.emit(
                              'restore_order_to_kitchen',
                              { orderId: order.orderId },
                              (res) => {
                                if (res?.success) {
                                  alert(`✅ Заказ #${order.orderId} возвращен на экран кухни!`);
                                  loadKitchenHistory();
                                }
                              }
                            );
                          }
                        }}
                        className="bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold px-4 py-2 rounded-xl text-xs transition shadow-lg shrink-0 whitespace-nowrap cursor-pointer flex items-center gap-1.5 touch-manipulation select-none"
                      >
                        <span>↩️</span> На экран кухни
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

    </div>
  );
}