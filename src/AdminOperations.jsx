import React, { useState, useMemo } from 'react';

// Утилиты
const getOrderAmount = (order) => {
  if (!order) return 0;
  const candidates = [order.totalAmount, order.amount, order.total, order.sum];
  for (const c of candidates) {
    const n = Number(c);
    if (!isNaN(n) && n > 0) return n;
  }
  const items = Array.isArray(order.items) ? order.items : [];
  return items.reduce((s, i) => s + (Number(i.price) || 0) * (Number(i.quantity) || 0), 0);
};

const getOrderItems = (order) => {
  if (!order || !order.items) return [];
  if (Array.isArray(order.items)) return order.items;
  if (typeof order.items === 'string') {
    try {
      const parsed = JSON.parse(order.items);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) { return []; }
  }
  return [];
};

export default function AdminOperations({
  activeTab,
  socket,
  menuItems = [],
  categories = [],
  warehouse = {},
  activeKitchenOrders = [],
  kitchenHistory = [],
  loadKitchenHistory,
  currentEmployeeName = 'Сотрудник',
  userRole = 'admin',
  showSavedIndicator
}) {
  // Состояния для вкладки кухни
  const [kitchenFilter, setKitchenFilter] = useState('all');
  const [kitchenSearch, setKitchenSearch] = useState('');

  // Состояния для вкладки заказов вне киоска
  const [activeCategoryFilter, setActiveCategoryFilter] = useState('Все');
  const [manualOrderType, setManualOrderType] = useState('Доставка из ВКонтакте');
  const [manualAuthor, setManualAuthor] = useState(currentEmployeeName);
  const [manualComment, setManualComment] = useState('');
  const [manualCart, setManualCart] = useState([]);
  const [sendToKitchen, setSendToKitchen] = useState(true);

  // Группировка ручных операций по датам (как в кассе)
  const groupedManualOrders = useMemo(() => {
    const groups = {};
    const todayStr = new Date().toLocaleDateString('ru-RU');
    const orders = warehouse.manualOrders || [];

    orders.forEach(order => {
      let dateStr = 'Неизвестная дата';
      if (order.timestamp) {
        const d = new Date(order.timestamp);
        if (!isNaN(d.getTime())) {
          const dStr = d.toLocaleDateString('ru-RU');
          dateStr = dStr === todayStr ? `Сегодня (${dStr})` : dStr;
        }
      }
      if (!groups[dateStr]) groups[dateStr] = [];
      groups[dateStr].push(order);
    });

    return Object.entries(groups).map(([date, items]) => ({ date, items }));
  }, [warehouse.manualOrders]);

  const visibleItems = activeCategoryFilter === 'Все'
    ? menuItems
    : menuItems.filter(item => item.category === activeCategoryFilter);

  // Добавление в корзину списания
  const handleAddToManualCart = (item) => {
    setManualCart(prev => {
      const idx = prev.findIndex(i => String(i.id) === String(item.id));
      if (idx > -1) {
        const copy = [...prev];
        copy[idx].quantity += 1;
        return copy;
      }
      return [...prev, { id: item.id, name: item.name, price: item.price, quantity: 1 }];
    });
  };

  // Проведение заказа вне киоска
  const handleCreateManualOrderSubmit = (e) => {
    e.preventDefault();
    if (manualCart.length === 0) return alert('Выберите хотя бы одно блюдо в корзину!');
    if (!manualAuthor.trim()) return alert('Укажите имя сотрудника!');

    localStorage.setItem('last_cashier_name', manualAuthor.trim());

    socket.emit('create_manual_order', {
      items: manualCart,
      type: manualOrderType,
      author: manualAuthor.trim(),
      comment: manualComment.trim(),
      sendToKitchen: sendToKitchen
    }, (res) => {
      if (res?.success) {
        setManualCart([]);
        setManualComment('');
        showSavedIndicator();
      } else {
        alert('Ошибка создания заказа: ' + (res?.error || ''));
      }
    });
  };

  return (
    <div className="w-full">
      {/* ========================================================
          1. ВКЛАДКА: ЗАКАЗЫ КУХНИ (KDS)
      ======================================================== */}
      {activeTab === 'kitchen_archive' && (
        <div className="space-y-6">
          {/* СЕЙЧАС В РАБОТЕ */}
          <div className="bg-[#112A1D] border border-emerald-500/30 rounded-3xl p-5 sm:p-6 shadow-xl space-y-4">
            <div className="flex justify-between items-center border-b border-white/10 pb-3 flex-wrap gap-2">
              <div>
                <h3 className="text-xl font-black text-amber-400 flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span>👨‍🍳</span> Сейчас в работе на кухне
                </h3>
                <p className="text-xs text-white/50">Заказы в реальном времени (синхронизировано с телевизором кухни)</p>
              </div>
              <span className="bg-emerald-500/20 text-emerald-300 font-mono font-black text-sm px-3 py-1 rounded-xl">
                В очереди: {activeKitchenOrders.filter(o => o.status !== 'ready' && o.status !== 'completed').length} шт.
              </span>
            </div>

            {activeKitchenOrders.filter(o => o.status !== 'ready' && o.status !== 'completed').length === 0 ? (
              <div className="text-center py-8 text-white/30 italic">На кухонном мониторе сейчас нет активных заказов 🎉</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {activeKitchenOrders.filter(o => o.status !== 'ready' && o.status !== 'completed').map(order => {
                  const items = getOrderItems(order);
                  return (
                    <div key={order.orderId} className="bg-black/40 border border-emerald-500/40 p-4 rounded-2xl flex flex-col justify-between gap-3 shadow-lg">
                      <div>
                        <div className="flex justify-between items-center mb-2">
                          <span className="font-mono font-black text-2xl text-amber-400">#{order.orderId}</span>
                          <span className="bg-blue-500/20 text-blue-300 text-xs font-black px-2.5 py-0.5 rounded-lg animate-pulse">
                            ⏳ Готовится
                          </span>
                        </div>
                        
                        <div className="text-xs text-white/50 mb-2">
                          {order.tableNumber || (order.orderType === 'takeaway' ? '🛍 С собой' : '🍽 В зале')}
                        </div>

                        <div className="space-y-1 bg-white/5 p-2.5 rounded-xl border border-white/5">
                          {items.map((it, idx) => (
                            <div key={idx} className="flex justify-between text-xs font-bold text-white">
                              <span>{it.name}</span>
                              <span className="font-mono text-amber-300">×{it.quantity || 1}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="pt-2 border-t border-white/10 flex justify-between items-center">
                        <span className="font-mono font-black text-sm text-white/60">
                          {order.timestamp ? new Date(order.timestamp).toLocaleTimeString('ru-RU') : ''}
                        </span>
                        <button
                          onClick={() => socket.emit('update_order_status', { orderId: order.orderId, status: 'ready' })}
                          className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3 py-1.5 rounded-xl text-xs active:scale-95 transition cursor-pointer"
                        >
                          ✓ Отметить готовым
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* АРХИВ ЧЕКОВ ЗА СЕГОДНЯ */}
          <div className="bg-[#112A1D] border border-white/10 rounded-3xl p-5 sm:p-6 shadow-xl space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-white/10 pb-3">
              <div>
                <h3 className="text-xl font-black text-amber-400 flex items-center gap-2">
                  <span>📜</span> История заказов кухни за сегодня
                </h3>
                <p className="text-xs text-white/50">
                  Если чек случайно смахнули — найдите его здесь и нажмите «Вернуть на кухню»
                </p>
              </div>

              <div className="flex items-center gap-2.5 w-full sm:w-auto">
                <input
                  type="text"
                  value={kitchenSearch}
                  onChange={e => setKitchenSearch(e.target.value)}
                  placeholder="Поиск чека (#12 или пицца)..."
                  className="bg-black/40 border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white outline-none w-full sm:w-56 focus:border-amber-400"
                />
                <button
                  onClick={loadKitchenHistory}
                  className="bg-white/10 hover:bg-white/20 text-amber-300 px-3 py-1.5 rounded-xl text-xs font-bold transition shrink-0 cursor-pointer"
                >
                  🔄 Обновить
                </button>
              </div>
            </div>

            {/* Фильтры */}
            <div className="flex gap-2 flex-wrap">
              <button
                onClick={() => setKitchenFilter('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${kitchenFilter === 'all' ? 'bg-amber-400 text-green-950' : 'bg-white/5 text-white/70'}`}
              >
                Все заказы ({kitchenHistory.length})
              </button>
              <button
                onClick={() => setKitchenFilter('completed')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${kitchenFilter === 'completed' ? 'bg-emerald-500 text-white' : 'bg-white/5 text-white/70'}`}
              >
                ✓ Выданные / Завершенные
              </button>
              <button
                onClick={() => setKitchenFilter('active')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${kitchenFilter === 'active' ? 'bg-blue-500 text-white' : 'bg-white/5 text-white/70'}`}
              >
                ⏳ Сейчас на экране
              </button>
            </div>

            {/* Список чеков без наездов */}
            <div className="space-y-3 max-h-[500px] overflow-y-auto pr-1 custom-scrollbar">
              {kitchenHistory
                .filter(order => {
                  const isCompleted = order.kitchenStatus === 'completed' || order.status === 'completed';
                  if (kitchenFilter === 'completed' && !isCompleted) return false;
                  if (kitchenFilter === 'active' && isCompleted) return false;

                  if (kitchenSearch.trim()) {
                    const q = kitchenSearch.toLowerCase();
                    const idMatch = String(order.orderId || '').toLowerCase().includes(q);
                    const items = Array.isArray(order.items) ? order.items : [];
                    const itemsMatch = items.some(i => String(i.name || '').toLowerCase().includes(q));
                    return idMatch || itemsMatch;
                  }
                  return true;
                })
                .map(order => {
                  const items = getOrderItems(order);
                  const orderSum = getOrderAmount(order);
                  const timeStr = order.timestamp ? new Date(order.timestamp).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : '--:--';

                  return (
                    <div 
                      key={order.orderId} 
                      className="bg-black/30 border border-white/10 hover:border-white/20 p-4 rounded-2xl flex flex-col md:flex-row justify-between items-start md:items-center gap-4 transition"
                    >
                      <div className="space-y-1.5 flex-1 min-w-0 w-full">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <span className="font-mono font-black text-amber-400 text-lg">#{order.orderId}</span>
                          <span className="bg-emerald-500/20 text-emerald-300 text-xs px-2.5 py-0.5 rounded-lg font-bold">
                            ✓ Выдан / Готов
                          </span>
                          <span className="text-xs text-white/50">{timeStr}</span>
                          <span className="bg-white/10 px-2.5 py-0.5 rounded-lg text-xs font-medium text-white/80">
                            {order.tableNumber || 'В зале'}
                          </span>
                        </div>

                        <p className="text-xs sm:text-sm text-white/90 font-bold leading-relaxed break-words pt-0.5">
                          {items.map(i => `${i.name} × ${i.quantity || 1}`).join('  •  ')}
                        </p>
                      </div>

                      <div className="flex items-center justify-between md:justify-end gap-5 shrink-0 w-full md:w-auto pt-2 md:pt-0 border-t md:border-t-0 border-white/5">
                        <span className="font-mono font-black text-lg text-white whitespace-nowrap">
                          {orderSum} ₽
                        </span>

                        <button
                          onClick={() => {
                            socket.emit('restore_order_to_kitchen', { orderId: order.orderId }, (res) => {
                              if (res?.success) {
                                alert(`✅ Заказ #${order.orderId} возвращен на кухню!`);
                                loadKitchenHistory();
                              }
                            });
                          }}
                          className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-4 py-2 rounded-xl text-xs active:scale-95 transition shadow-lg shrink-0 whitespace-nowrap cursor-pointer flex items-center gap-1.5"
                        >
                          <span>↩️</span> Вернуть на кухню
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          2. ВКЛАДКА: ВНЕ КИОСКА И СПИСАНИЯ
      ======================================================== */}
      {activeTab === 'manual_orders' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Левая колонка: форма заказа */}
          <div className="lg:col-span-1 bg-[#112A1D] border border-white/10 rounded-3xl p-6 shadow-xl flex flex-col h-fit">
            <h3 className="text-xl font-black text-amber-400 mb-1">📝 Новый заказ / Списание</h3>
            <p className="text-xs text-white/50 mb-4">Склад спишется по техкартам блюд</p>

            <form onSubmit={handleCreateManualOrderSubmit} className="space-y-4">
              <div>
                <label className="text-[11px] text-white/50 uppercase font-bold block mb-1">Тип операции</label>
                <select
                  value={manualOrderType}
                  onChange={e => setManualOrderType(e.target.value)}
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none focus:border-amber-400"
                >
                  <option value="Доставка из ВКонтакте">🚚 Доставка из ВКонтакте</option>
                  <option value="Заказ по телефону">📞 Заказ по телефону</option>
                  <option value="Обед персонала">🍽 Питание персонала (Обед)</option>
                  <option value="Брак / Порча">💥 Списание (Брак / Порча)</option>
                  <option value="Самовывоз">🛍 Самовывоз (вне кассы)</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] text-white/50 uppercase font-bold block mb-1">Кто оформляет</label>
                <input
                  type="text"
                  required
                  value={manualAuthor}
                  onChange={e => setManualAuthor(e.target.value)}
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] text-white/50 uppercase font-bold block mb-1">Комментарий / Адрес</label>
                <input
                  type="text"
                  value={manualComment}
                  onChange={e => setManualComment(e.target.value)}
                  placeholder="Напр. ул. Мира 12..."
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-white outline-none"
                />
              </div>

              <div className="bg-black/40 p-3 rounded-2xl border border-white/5">
                <h4 className="text-[11px] font-bold text-emerald-400 uppercase mb-2">Корзина списания:</h4>
                {manualCart.length === 0 ? (
                  <div className="text-xs text-white/30 italic pb-1">Выберите блюда справа 👉</div>
                ) : (
                  <div className="space-y-1.5 mb-2 max-h-40 overflow-y-auto custom-scrollbar pr-1">
                    {manualCart.map(cItem => (
                      <div key={cItem.id} className="flex justify-between items-center bg-white/5 px-2.5 py-1.5 rounded-lg text-xs">
                        <span className="font-bold text-white truncate max-w-[120px]">{cItem.name}</span>
                        <div className="flex items-center gap-2">
                          <button type="button" onClick={() => setManualCart(prev => prev.map(i => i.id === cItem.id ? {...i, quantity: Math.max(1, i.quantity - 1)} : i))} className="w-5 h-5 bg-white/10 rounded font-bold cursor-pointer">-</button>
                          <span className="font-mono font-bold text-amber-300">{cItem.quantity}</span>
                          <button type="button" onClick={() => setManualCart(prev => prev.map(i => i.id === cItem.id ? {...i, quantity: i.quantity + 1} : i))} className="w-5 h-5 bg-white/10 rounded font-bold cursor-pointer">+</button>
                          <button type="button" onClick={() => setManualCart(prev => prev.filter(i => i.id !== cItem.id))} className="text-red-400 ml-1 font-bold cursor-pointer">&times;</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <label className="flex items-start gap-2 text-[11px] font-bold text-white/80 cursor-pointer select-none">
                <input type="checkbox" checked={sendToKitchen} onChange={e => setSendToKitchen(e.target.checked)} className="w-4 h-4 accent-emerald-500 mt-0.5 cursor-pointer" />
                Отправить заказ на монитор кухни (KDS)
              </label>

              <button type="submit" className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-black py-3.5 rounded-2xl text-xs active:scale-95 transition shadow-lg cursor-pointer">
                💾 Провести операцию
              </button>
            </form>
          </div>

          {/* Правая колонка: выбор блюд и журнал */}
          <div className="lg:col-span-2 flex flex-col gap-6">
            <div className="bg-[#112A1D] border border-white/10 rounded-3xl p-5 shadow-xl">
              <h3 className="text-sm font-bold text-white mb-2">🍕 Выберите блюда для заказа/списания:</h3>
              <div className="flex gap-2 overflow-x-auto pb-2 custom-scrollbar">
                <button onClick={() => setActiveCategoryFilter('Все')} className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap ${activeCategoryFilter === 'Все' ? 'bg-amber-400 text-green-950' : 'bg-white/5 border border-white/10 text-white'}`}>Все</button>
                {categories.map(cat => (
                  <button key={cat} onClick={() => setActiveCategoryFilter(cat)} className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap ${activeCategoryFilter === cat ? 'bg-amber-400 text-green-950' : 'bg-white/5 border border-white/10 text-white'}`}>{cat}</button>
                ))}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2 max-h-52 overflow-y-auto custom-scrollbar pr-1">
                {visibleItems.map(item => (
                  <button key={item.id} type="button" onClick={() => handleAddToManualCart(item)} className="bg-black/40 hover:bg-white/10 p-2.5 rounded-xl border border-white/5 text-left transition active:scale-95 cursor-pointer">
                    <div className="font-bold text-xs text-white truncate">{item.name}</div>
                    <div className="text-[10px] text-amber-400 font-mono mt-0.5">{item.price} ₽</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Журнал с группировкой по дням */}
            <div className="bg-[#112A1D] border border-white/10 rounded-3xl p-5 shadow-xl flex-1 flex flex-col">
              <div className="flex justify-between items-center mb-3 border-b border-white/10 pb-2">
                <h3 className="text-lg font-black text-amber-400">Журнал операций вне киоска</h3>
                
                {userRole === 'admin' && (warehouse.manualOrders || []).length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm('Очистить весь журнал заказов вне киоска?\nОстатки на складе останутся без изменений.')) {
                        socket.emit('clear_manual_orders', () => showSavedIndicator());
                      }
                    }}
                    className="text-xs text-red-400 hover:text-red-300 font-bold cursor-pointer"
                  >
                    Очистить журнал
                  </button>
                )}
              </div>
              
              {groupedManualOrders.length === 0 ? (
                <div className="text-center py-8 text-white/30 italic">Внекиосковых заказов пока нет.</div>
              ) : (
                <div className="space-y-4 max-h-[350px] overflow-y-auto pr-1 custom-scrollbar">
                  {groupedManualOrders.map(group => (
                    <div key={group.date}>
                      <div className="sticky top-0 bg-[#112A1D]/95 backdrop-blur-sm py-1.5 border-b border-emerald-500/20 mb-2 z-10 flex justify-between items-center">
                        <span className="text-emerald-400 font-black text-xs uppercase flex items-center gap-1.5">
                          <span>📅</span> {group.date}
                        </span>
                        <span className="text-[11px] text-white/40">Всего: {group.items.length} оп.</span>
                      </div>

                      <div className="space-y-2">
                        {group.items.map(mo => (
                          <div key={mo.id} className={`border border-white/10 p-3 rounded-2xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 transition ${mo.isCancelled ? 'bg-black/60 opacity-60' : 'bg-black/30'}`}>
                            <div className={mo.isCancelled ? 'line-through decoration-red-500/60' : ''}>
                              <div className="flex items-center gap-2 mb-1 flex-wrap">
                                <span className="font-black text-white text-xs">#{mo.id}</span>
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  mo.type?.includes('Доставка') ? 'bg-purple-500/20 text-purple-300' :
                                  mo.type?.includes('Обед') ? 'bg-blue-500/20 text-blue-300' : 'bg-red-500/20 text-red-300'
                                }`}>
                                  {mo.type}
                                </span>
                                <span className="text-[11px] text-white/50">{new Date(mo.timestamp).toLocaleTimeString('ru-RU')}</span>
                                <span className="bg-white/10 px-2 py-0.5 rounded text-[10px] text-amber-300 font-bold">{mo.author}</span>
                              </div>
                              <p className="text-xs text-white/80 font-bold mt-0.5">
                                {(mo.items || []).map(i => `${i.name} × ${i.quantity}`).join(', ')}
                              </p>
                              {mo.comment && <p className="text-[10px] text-white/50 italic mt-0.5">«{mo.comment}»</p>}
                            </div>

                            <div className="shrink-0 self-end sm:self-center">
                              {mo.isCancelled ? (
                                <span className="text-xs text-red-400 font-bold px-2 py-1 rounded bg-red-500/10">✕ Отменен</span>
                              ) : (
                                <button
                                  onClick={() => {
                                    if (window.confirm(`Отменить операцию #${mo.id}?\nВсе ингредиенты вернутся на склад.`)) {
                                      socket.emit('cancel_manual_order', { orderId: mo.id, author: currentEmployeeName }, (res) => {
                                        if (res?.success) showSavedIndicator();
                                        else alert('Ошибка отмены: ' + (res?.error || ''));
                                      });
                                    }
                                  }}
                                  className="text-xs text-red-400 hover:text-white hover:bg-red-500 px-3 py-1.5 rounded-lg border border-red-500/30 transition cursor-pointer font-bold"
                                >
                                  Отменить
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}