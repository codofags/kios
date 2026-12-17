import React, { useState, useMemo } from 'react';

export default function ManualOrdersTab({
  socket,
  menuItems = [],
  categories = [],
  warehouse = {},
  currentEmployeeName = 'Владелец',
  userRole = 'admin',
  showSavedIndicator
}) {
  // 1. Поля формы создания заказа / списания
  const [manualOrderType, setManualOrderType] = useState('💵 Оплата наличными (Касса)');
  const [manualAuthor, setManualAuthor] = useState(
    () => localStorage.getItem('last_cashier_name') || currentEmployeeName || 'Владелец'
  );
  const [manualComment, setManualComment] = useState('');
  const [manualCart, setManualCart] = useState([]);
  const [sendToKitchen, setSendToKitchen] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Аккордеон списанных ингредиентов в журнале
  const [expandedOrders, setExpandedOrders] = useState({});

  const toggleOrderExpand = (id) => {
    setExpandedOrders(prev => ({ ...prev, [id]: !prev[id] }));
  };

  // Фильтр категорий каталога блюд
  const [activeCategoryFilter, setActiveCategoryFilter] = useState('Все');

  const visibleItems = useMemo(() => {
    return activeCategoryFilter === 'Все'
      ? menuItems
      : menuItems.filter((item) => item.category === activeCategoryFilter);
  }, [menuItems, activeCategoryFilter]);

  // Общая сумма выбранных блюд в корзине
  const cartTotalSum = useMemo(() => {
    return manualCart.reduce((s, i) => s + (Number(i.price) || 0) * (Number(i.quantity) || 1), 0);
  }, [manualCart]);

  // 2. Группировка истории операций вне киоска по дням
  const groupedManualOrders = useMemo(() => {
    const groups = {};
    const todayStr = new Date().toLocaleDateString('ru-RU');
    const orders = warehouse.manualOrders || [];

    orders.forEach((order) => {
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

  // 3. Расчет расхода сырья по техкарте для конкретного заказа
  const getOrderIngredientsBreakdown = (items) => {
    const recipes = warehouse.recipes || {};
    const ingredients = warehouse.ingredients || [];
    const breakdown = [];

    (items || []).forEach(item => {
      const itemRecipe = recipes[String(item.id)] || [];
      const qty = Number(item.quantity) || 1;

      itemRecipe.forEach(r => {
        const ing = ingredients.find(i => String(i.id) === String(r.ingredientId));
        const totalAmount = Number((Number(r.amount) * qty).toFixed(2));
        breakdown.push({
          name: ing ? ing.name : (r.tempName || 'Ингредиент'),
          amount: totalAmount,
          unit: ing ? ing.unit : (r.tempUnit || 'г')
        });
      });
    });

    return breakdown;
  };

  // 4. Управление корзиной
  const handleAddToCart = (item) => {
    setManualCart((prev) => {
      const idx = prev.findIndex((i) => String(i.id) === String(item.id));
      if (idx > -1) {
        const copy = [...prev];
        copy[idx].quantity += 1;
        return copy;
      }
      return [...prev, { id: item.id, name: item.name, price: item.price, quantity: 1 }];
    });
  };

  const handleUpdateCartQuantity = (id, delta) => {
    setManualCart((prev) =>
      prev.map((i) =>
        i.id === id ? { ...i, quantity: Math.max(1, i.quantity + delta) } : i
      )
    );
  };

  const handleRemoveFromCart = (id) => {
    setManualCart((prev) => prev.filter((i) => i.id !== id));
  };

  const handleClearCart = () => {
    if (manualCart.length > 0 && window.confirm('Очистить корзину?')) {
      setManualCart([]);
    }
  };

  // 5. НАДЕЖНОЕ ПРОВЕДЕНИЕ ОПЕРАЦИИ (МГНОВЕННАЯ ОЧИСТКА КОРЗИНЫ)
  const handleSubmitOrder = (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (manualCart.length === 0) {
      return alert('Выберите хотя бы одно блюдо в корзину справа!');
    }
    if (!manualAuthor.trim()) {
      return alert('Укажите имя сотрудника!');
    }

    localStorage.setItem('last_cashier_name', manualAuthor.trim());

    const currentCart = [...manualCart];
    const orderSum = cartTotalSum;
    const isFree = manualOrderType.includes('Обед') || manualOrderType.includes('Брак') || manualOrderType.includes('Порча');

    setIsSubmitting(true);

    // ⚡ ОЧИЩАЕМ КОРЗИНУ И КОММЕНТАРИЙ МГНОВЕННО (НЕ ДОЖИДАЯСЬ ЗАВИСАНИЙ СЕТИ)
    setManualCart([]);
    setManualComment('');

    socket.emit(
      'create_manual_order',
      {
        items: currentCart,
        type: manualOrderType,
        author: manualAuthor.trim(),
        comment: manualComment.trim(),
        sendToKitchen: sendToKitchen
      },
      (res) => {
        setIsSubmitting(false);

        if (res?.success) {
          if (showSavedIndicator) showSavedIndicator();
          if (isFree) {
            alert('✅ Списание сырья успешно проведено (0 ₽ в выручку).');
          } else {
            alert(`✅ Заказ на сумму ${orderSum.toLocaleString('ru-RU')} ₽ успешно проведен!\nСклад списан, сумма добавлена в выручку.`);
          }
        } else {
          // Если сервер вернул ошибку — восстанавливаем блюда обратно в корзину
          setManualCart(currentCart);
          alert('🚨 Ошибка проведения: ' + (res?.error || 'Сервер не подтвердил операцию'));
        }
      }
    );

    // Страховочный сброс блокировки кнопки через 3 секунды
    setTimeout(() => setIsSubmitting(false), 3000);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
      
      {/* ЛЕВАЯ КОЛОНКА: ФОРМА СОЗДАНИЯ ЗАКАЗА / СПИСАНИЯ */}
      <div className="lg:col-span-1 bg-[#112A1D] border border-white/10 rounded-3xl p-6 shadow-xl flex flex-col">
        <h3 className="text-xl font-black text-amber-400 mb-1">
          📝 Новый заказ / Списание
        </h3>
        <p className="text-xs text-white/50 mb-4">
          Склад автоматически спишется по техкартам блюд
        </p>

        <form onSubmit={handleSubmitOrder} className="space-y-4">
          <div>
            <label className="text-[11px] text-white/50 uppercase font-bold block mb-1">
              Тип операции (Оплата / Списание)
            </label>
            <select
              value={manualOrderType}
              onChange={(e) => setManualOrderType(e.target.value)}
              className="w-full bg-black/40 border border-amber-400/50 rounded-xl px-3 py-2.5 text-base sm:text-xs font-bold text-amber-300 outline-none focus:border-amber-400"
            >
              <optgroup label="💰 Оплата на кассе (идет в выручку)">
                <option value="💵 Оплата наличными (Касса)">💵 Оплата наличными (Касса)</option>
                <option value="📱 Оплата переводом (Касса)">📱 Оплата переводом (Касса)</option>
              </optgroup>
              <optgroup label="🚚 Доставка и заказы (идет в выручку)">
                <option value="Доставка из ВКонтакте">🚚 Доставка из ВКонтакте</option>
                <option value="Заказ по телефону">📞 Заказ по телефону</option>
                <option value="Самовывоз (вне терминала)">🛍 Самовывоз (вне терминала)</option>
              </optgroup>
              <optgroup label="🍽 Внутренний расход (0 ₽ в выручку)">
                <option value="Обед персонала">🍽 Питание персонала (Обед)</option>
                <option value="Брак / Порча">💥 Списание (Брак / Порча)</option>
                <option value="Проработка меню">👨‍🍳 Проработка / Тест</option>
              </optgroup>
            </select>
          </div>

          <div>
            <label className="text-[11px] text-white/50 uppercase font-bold block mb-1">
              Кто оформляет
            </label>
            <input
              type="text"
              required
              value={manualAuthor}
              onChange={(e) => setManualAuthor(e.target.value)}
              className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2.5 text-base sm:text-xs font-bold text-white outline-none focus:border-amber-400"
            />
          </div>

          <div>
            <label className="text-[11px] text-white/50 uppercase font-bold block mb-1">
              Комментарий / Адрес доставки / Телефон
            </label>
            <input
              type="text"
              value={manualComment}
              onChange={(e) => setManualComment(e.target.value)}
              placeholder="Напр. ул. Мира 12, кв 4..."
              className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2.5 text-base sm:text-xs text-white outline-none focus:border-amber-400"
            />
          </div>

          {/* КОРЗИНА БЛЮД С КНОПКОЙ БЫСТРОЙ ОЧИСТКИ */}
          <div className="bg-black/40 p-3.5 rounded-2xl border border-white/5">
            <div className="flex justify-between items-center mb-2">
              <h4 className="text-[11px] font-bold text-emerald-400 uppercase">
                Выбранные блюда:
              </h4>

              {manualCart.length > 0 && (
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-black text-amber-300">
                    {cartTotalSum.toLocaleString('ru-RU')} ₽
                  </span>
                  <button
                    type="button"
                    onClick={handleClearCart}
                    className="text-[10px] text-red-400 hover:text-red-300 font-bold underline cursor-pointer ml-1"
                  >
                    Очистить
                  </button>
                </div>
              )}
            </div>

            {manualCart.length === 0 ? (
              <div className="text-xs text-white/30 italic py-3 text-center">
                Выберите блюда в каталоге справа 👉
              </div>
            ) : (
              <div className="space-y-2 mb-2 max-h-60 overflow-y-auto overscroll-contain custom-scrollbar pr-1">
                {manualCart.map((cItem) => (
                  <div
                    key={cItem.id}
                    className="flex justify-between items-center gap-3 bg-white/5 hover:bg-white/10 px-3 py-2 rounded-xl text-xs transition"
                  >
                    {/* НАЗВАНИЕ ПОЛНОСТЬЮ БЕЗ ОБРЕЗКИ И ТРОЕТОЧИЙ */}
                    <div className="flex-1 min-w-0">
                      <div className="font-bold text-white leading-snug break-words">
                        {cItem.name}
                      </div>
                      <div className="text-[10px] text-amber-400 font-mono mt-0.5">
                        {cItem.price} ₽ × {cItem.quantity} = {cItem.price * cItem.quantity} ₽
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleUpdateCartQuantity(cItem.id, -1)}
                        className="w-6 h-6 bg-white/10 hover:bg-white/20 active:bg-white/30 rounded-lg font-bold cursor-pointer touch-manipulation select-none flex items-center justify-center transition"
                      >
                        -
                      </button>
                      <span className="font-mono font-bold text-amber-300 min-w-[18px] text-center">
                        {cItem.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleUpdateCartQuantity(cItem.id, 1)}
                        className="w-6 h-6 bg-white/10 hover:bg-white/20 active:bg-white/30 rounded-lg font-bold cursor-pointer touch-manipulation select-none flex items-center justify-center transition"
                      >
                        +
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveFromCart(cItem.id)}
                        className="text-red-400 hover:text-red-300 active:text-red-500 font-bold text-lg leading-none ml-1 cursor-pointer touch-manipulation select-none"
                        title="Удалить из корзины"
                      >
                        &times;
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <label className="flex items-start gap-2 text-xs font-bold text-white/80 cursor-pointer select-none touch-manipulation">
            <input
              type="checkbox"
              checked={sendToKitchen}
              onChange={(e) => setSendToKitchen(e.target.checked)}
              className="w-4 h-4 accent-emerald-500 mt-0.5 cursor-pointer"
            />
            Отправить заказ на монитор кухни (KDS)
          </label>

          <button
            type="submit"
            disabled={isSubmitting || manualCart.length === 0}
            className={`w-full py-3.5 rounded-2xl text-xs font-black transition shadow-lg cursor-pointer touch-manipulation select-none ${
              isSubmitting
                ? 'bg-gray-600 text-white/50 cursor-wait'
                : manualCart.length === 0
                ? 'bg-emerald-800/40 text-white/30 cursor-not-allowed'
                : 'bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white'
            }`}
          >
            {isSubmitting
              ? '⏳ Оформление...'
              : manualOrderType.includes('Касса')
              ? `💵 Пробить чек (${cartTotalSum.toLocaleString('ru-RU')} ₽) и списать склад`
              : manualOrderType.includes('Обед') || manualOrderType.includes('Брак')
              ? '💾 Провести списание сырья (0 ₽)'
              : `💾 Оформить заказ (${cartTotalSum.toLocaleString('ru-RU')} ₽)`}
          </button>
        </form>
      </div>

      {/* ПРАВАЯ КОЛОНКА: ВЫБОР БЛЮД И ЖУРНАЛ ОПЕРАЦИЙ */}
      <div className="lg:col-span-2 flex flex-col gap-6">
        
        {/* Каталог блюд */}
        <div className="bg-[#112A1D] border border-white/10 rounded-3xl p-5 shadow-xl">
          <h3 className="text-sm font-bold text-white mb-2">
            🍕 Выберите блюда для заказа/списания:
          </h3>
          <div className="flex gap-2 overflow-x-auto overscroll-contain pb-2 custom-scrollbar">
            <button
              onClick={() => setActiveCategoryFilter('Все')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap touch-manipulation select-none ${
                activeCategoryFilter === 'Все'
                  ? 'bg-amber-400 text-green-950 shadow-md'
                  : 'bg-white/5 border border-white/10 text-white hover:bg-white/10'
              }`}
            >
              Все
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setActiveCategoryFilter(cat)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap touch-manipulation select-none ${
                  activeCategoryFilter === cat
                    ? 'bg-amber-400 text-green-950 shadow-md'
                    : 'bg-white/5 border border-white/10 text-white hover:bg-white/10'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2 mt-2 max-h-56 overflow-y-auto overscroll-contain custom-scrollbar pr-1">
            {visibleItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleAddToCart(item)}
                className="bg-black/40 hover:bg-white/10 active:bg-white/20 p-3 rounded-xl border border-white/5 text-left transition cursor-pointer touch-manipulation select-none flex flex-col justify-between"
              >
                <div className="font-bold text-xs text-white leading-snug line-clamp-2">
                  {item.name}
                </div>
                <div className="text-[10px] text-amber-400 font-mono mt-1 font-black">
                  {item.price} ₽
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Журнал операций вне киоска */}
        <div className="bg-[#112A1D] border border-white/10 rounded-3xl p-5 shadow-xl flex-1 flex flex-col">
          <div className="flex justify-between items-center mb-3 border-b border-white/10 pb-2">
            <div>
              <h3 className="text-lg font-black text-amber-400">
                Журнал заказов вне киоска и списаний
              </h3>
              <p className="text-[11px] text-white/50">
                Нажмите «Списанное сырьё», чтобы увидеть граммы списанных продуктов
              </p>
            </div>

            {userRole === 'admin' && (warehouse.manualOrders || []).length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      'Очистить весь журнал заказов вне киоска?\nВсе ручные заказы будут удалены из базы, выручки и кухни.'
                    )
                  ) {
                    socket.emit('clear_manual_orders', () => {
                      if (showSavedIndicator) showSavedIndicator();
                    });
                  }
                }}
                className="text-xs text-red-400 hover:text-red-300 font-bold cursor-pointer touch-manipulation select-none"
              >
                Очистить журнал
              </button>
            )}
          </div>

          {groupedManualOrders.length === 0 ? (
            <div className="text-center py-8 text-white/30 italic">
              Заказов вне киоска пока не зафиксировано.
            </div>
          ) : (
            <div className="space-y-4 max-h-[420px] overflow-y-auto overscroll-contain pr-1 custom-scrollbar">
              {groupedManualOrders.map((group) => (
                <div key={group.date}>
                  <div className="sticky top-0 bg-[#112A1D]/95 backdrop-blur-sm py-1.5 border-b border-emerald-500/20 mb-2 z-10 flex justify-between items-center">
                    <span className="text-emerald-400 font-black text-xs uppercase flex items-center gap-1.5">
                      <span>📅</span> {group.date}
                    </span>
                    <span className="text-[11px] text-white/40">
                      Всего: {group.items.length} оп.
                    </span>
                  </div>

                  <div className="space-y-2">
                    {group.items.map((mo) => {
                      const isExpanded = !!expandedOrders[mo.id];
                      const ingredientsList = getOrderIngredientsBreakdown(mo.items);

                      return (
                        <div
                          key={mo.id}
                          className={`border border-white/10 rounded-2xl overflow-hidden transition ${
                            mo.isCancelled ? 'bg-black/60 opacity-60' : 'bg-black/30'
                          }`}
                        >
                          <div className="p-3.5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                            <div className={mo.isCancelled ? 'line-through decoration-red-500/60' : ''}>
                              <div className="flex items-center gap-2 mb-1 flex-wrap">
                                <span className="font-black text-white text-xs">#{mo.id}</span>
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                    mo.type?.includes('наличными') || mo.type?.includes('Касса')
                                      ? 'bg-emerald-500/20 text-emerald-300'
                                      : mo.type?.includes('Доставка')
                                      ? 'bg-purple-500/20 text-purple-300'
                                      : mo.type?.includes('Обед')
                                      ? 'bg-blue-500/20 text-blue-300'
                                      : 'bg-red-500/20 text-red-300'
                                  }`}
                                >
                                  {mo.type}
                                </span>
                                <span className="text-[11px] text-white/50">
                                  {new Date(mo.timestamp).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
                                </span>
                                <span className="bg-white/10 px-2 py-0.5 rounded text-[10px] text-amber-300 font-bold">
                                  {mo.author}
                                </span>
                              </div>

                              <p className="text-xs text-white/90 font-bold mt-1">
                                {(mo.items || []).map((i) => `${i.name} × ${i.quantity}`).join(', ')}
                              </p>
                              {mo.comment && (
                                <p className="text-[11px] text-white/50 italic mt-0.5">
                                  «{mo.comment}»
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
                              {/* Отображение суммы */}
                              <span className="font-mono font-black text-sm text-white">
                                {mo.totalAmount > 0 ? (
                                  <span className="text-emerald-400 font-bold">+{mo.totalAmount.toLocaleString('ru-RU')} ₽</span>
                                ) : (
                                  <span className="text-white/40 text-xs">0 ₽ (Списание)</span>
                                )}
                              </span>

                              <button
                                type="button"
                                onClick={() => toggleOrderExpand(mo.id)}
                                className="bg-white/10 hover:bg-white/20 text-amber-300 px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer touch-manipulation select-none"
                              >
                                {isExpanded ? 'Скрыть сырьё' : '🧀 Списанное сырьё'}
                              </button>

                              {mo.isCancelled ? (
                                <span className="text-xs text-red-400 font-bold px-2 py-1 rounded bg-red-500/10">
                                  ✕ Отменен
                                </span>
                              ) : (
                                <button
                                  onClick={() => {
                                    if (
                                      window.confirm(
                                        `Отменить операцию #${mo.id}?\nСырьё вернется на склад, заказ будет удален из выручки и снят с кухни.`
                                      )
                                    ) {
                                      socket.emit(
                                        'cancel_manual_order',
                                        { orderId: mo.id, author: currentEmployeeName },
                                        (res) => {
                                          if (res?.success) {
                                            if (showSavedIndicator) showSavedIndicator();
                                          } else {
                                            alert('Ошибка отмены: ' + (res?.error || ''));
                                          }
                                        }
                                      );
                                    }
                                  }}
                                  className="text-xs text-red-400 hover:text-white hover:bg-red-500 px-3 py-1.5 rounded-lg border border-red-500/30 transition cursor-pointer font-bold touch-manipulation select-none"
                                >
                                  Отменить
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Список списанного сырья */}
                          {isExpanded && (
                            <div className="bg-black/60 px-5 py-3 border-t border-white/5 space-y-1.5">
                              <div className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider mb-1">
                                Со склада списаны ингредиенты по рецептам блюд:
                              </div>
                              {ingredientsList.length === 0 ? (
                                <div className="text-xs text-white/40 italic">
                                  У выбранных блюд не была настроена техкарта.
                                </div>
                              ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 pt-1">
                                  {ingredientsList.map((ing, ingIdx) => (
                                    <div key={ingIdx} className="bg-white/5 px-2.5 py-1.5 rounded-lg flex justify-between text-xs">
                                      <span className="text-white/80 truncate mr-2">{ing.name}</span>
                                      <span className="font-mono font-bold text-amber-300 whitespace-nowrap">
                                        −{ing.amount} {ing.unit}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

    </div>
  );
}