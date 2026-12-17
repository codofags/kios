import React, { useState, useMemo } from 'react';

export default function AdminCashierPOS({ socket, menuItems = [], showSavedIndicator }) {
  const [cart, setCart] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('Все');
  const [orderType, setOrderType] = useState('takeaway'); // takeaway | dine_in
  const [employeeName, setEmployeeName] = useState('Смена 1');
  const [customEmployee, setCustomEmployee] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const categories = useMemo(() => {
    const set = new Set(menuItems.map(i => i.category).filter(Boolean));
    return ['Все', ...Array.from(set)];
  }, [menuItems]);

  const filteredItems = useMemo(() => {
    return selectedCategory === 'Все'
      ? menuItems.filter(i => i.isAvailable !== false)
      : menuItems.filter(i => i.isAvailable !== false && i.category === selectedCategory);
  }, [menuItems, selectedCategory]);

  const addToCart = (item) => {
    setCart(prev => {
      const existing = prev.find(i => i.id === item.id);
      if (existing) {
        return prev.map(i => i.id === item.id ? { ...i, quantity: i.quantity + 1 } : i);
      }
      return [...prev, { ...item, quantity: 1 }];
    });
  };

  const updateQuantity = (id, delta) => {
    setCart(prev => prev.map(i => {
      if (i.id === id) {
        const newQty = i.quantity + delta;
        return newQty > 0 ? { ...i, quantity: newQty } : null;
      }
      return i;
    }).filter(Boolean));
  };

  const clearCart = () => setCart([]);

  const totalSum = useMemo(() => {
    return cart.reduce((sum, item) => sum + (Number(item.price) || 0) * item.quantity, 0);
  }, [cart]);

  const activeEmployee = customEmployee.trim() || employeeName;

  // Оформление заказа
  const handleCheckout = (paymentMethod) => {
    if (cart.length === 0) return alert('Корзина пуста! Выберите блюда слева.');
    if (!activeEmployee) return alert('Укажите имя сотрудника!');

    const isStaffMeal = paymentMethod === 'staff_meal';
    const confirmText = isStaffMeal
      ? `Списать блюда на обед сотрудника (${activeEmployee})? Сумма: 0 ₽, склад спишется.`
      : `Оформить заказ на ${totalSum} ₽?\nТип: ${orderType === 'takeaway' ? 'Самовывоз' : 'В зале'}\nОплата: ${paymentMethod === 'cash' ? 'Наличные' : 'Перевод/Карта'}`;

    if (!window.confirm(confirmText)) return;

    setIsSubmitting(true);
    socket.emit('save_counter_order', {
      items: cart,
      totalAmount: isStaffMeal ? 0 : totalSum,
      paymentMethod,
      orderType: isStaffMeal ? 'staff' : orderType,
      employeeName: activeEmployee
    }, (res) => {
      setIsSubmitting(false);
      if (res?.success) {
        clearCart();
        if (showSavedIndicator) showSavedIndicator();
        alert(isStaffMeal ? '🍽 Обед зафиксирован и списан со склада!' : `✅ Чек #${res.orderId} оформлен и отправлен на кухню!`);
      } else {
        alert('❌ Ошибка оформления заказа');
      }
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 min-h-[750px]">
      
      {/* ЛЕВАЯ КОЛОНКА: МЕНЮ БЛЮД (7 колонок) */}
      <div className="lg:col-span-7 bg-[#112A1D] border border-white/10 rounded-3xl p-5 shadow-xl flex flex-col space-y-4">
        
        {/* Фильтр категорий */}
        <div className="flex gap-2 overflow-x-auto pb-2 hide-scrollbar shrink-0">
          {categories.map(cat => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                selectedCategory === cat ? 'bg-amber-400 text-green-950 shadow-md' : 'bg-black/30 border border-white/10 text-white/70 hover:bg-white/10'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Сетка блюд */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 overflow-y-auto max-h-[620px] custom-scrollbar pr-1">
          {filteredItems.map(item => (
            <div
              key={item.id}
              onClick={() => addToCart(item)}
              className="bg-black/30 hover:bg-black/50 border border-white/5 hover:border-amber-400/50 p-3 rounded-2xl flex flex-col justify-between cursor-pointer transition active:scale-95 group shadow-sm select-none"
            >
              <div className="w-full h-24 rounded-xl overflow-hidden bg-black/40 mb-2 relative">
                <img src={item.image} alt="" className="w-full h-full object-cover group-hover:scale-105 transition" />
              </div>
              <div className="min-w-0">
                <h4 className="font-bold text-xs text-white truncate">{item.name}</h4>
                <div className="text-amber-400 font-black text-sm mt-0.5">{item.price} ₽</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ПРАВАЯ КОЛОНКА: КОРЗИНА И ОПЛАТА (5 колонок) */}
      <div className="lg:col-span-5 bg-[#112A1D] border border-emerald-500/30 rounded-3xl p-5 shadow-xl flex flex-col justify-between space-y-4">
        
        {/* Шапка корзины и выбор сотрудника */}
        <div className="space-y-3">
          <div className="flex justify-between items-center border-b border-white/10 pb-3">
            <h3 className="text-lg font-black text-white flex items-center gap-2">
              <span>🛒</span> Текущий заказ
            </h3>
            {cart.length > 0 && (
              <button onClick={clearCart} className="text-xs text-red-400 hover:text-red-300 font-bold cursor-pointer">
                Очистить
              </button>
            )}
          </div>

          {/* Кто пробивает */}
          <div className="bg-black/30 p-2.5 rounded-2xl border border-white/5 flex items-center gap-2">
            <span className="text-xs text-white/50 font-bold pl-1">Кто:</span>
            <input
              type="text"
              placeholder="Имя сотрудника (Иван, Смена 1)"
              value={customEmployee}
              onChange={e => setCustomEmployee(e.target.value)}
              className="bg-black/50 border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white font-bold outline-none focus:border-amber-400 flex-1"
            />
          </div>

          {/* Тип заказа: Самовывоз / В зале */}
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => setOrderType('takeaway')}
              className={`py-2 rounded-xl text-xs font-black transition cursor-pointer flex items-center justify-center gap-1.5 ${
                orderType === 'takeaway' ? 'bg-amber-400 text-green-950 shadow-md' : 'bg-black/30 text-white/60 border border-white/10'
              }`}
            >
              <span>🛍</span> Самовывоз
            </button>
            <button
              onClick={() => setOrderType('dine_in')}
              className={`py-2 rounded-xl text-xs font-black transition cursor-pointer flex items-center justify-center gap-1.5 ${
                orderType === 'dine_in' ? 'bg-amber-400 text-green-950 shadow-md' : 'bg-black/30 text-white/60 border border-white/10'
              }`}
            >
              <span>🍽</span> В зале
            </button>
          </div>
        </div>

        {/* Список позиций в чеке */}
        <div className="flex-1 overflow-y-auto max-h-[300px] custom-scrollbar space-y-2 pr-1">
          {cart.length === 0 ? (
            <div className="text-center py-16 text-white/30 italic text-sm">
              Нажмите на блюда слева, чтобы добавить их в заказ
            </div>
          ) : (
            cart.map(item => (
              <div key={item.id} className="bg-black/30 p-2.5 rounded-xl border border-white/5 flex justify-between items-center gap-2">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-white truncate">{item.name}</div>
                  <div className="text-[11px] text-amber-300 font-mono">{item.price * item.quantity} ₽</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button onClick={() => updateQuantity(item.id, -1)} className="w-6 h-6 bg-white/10 hover:bg-white/20 text-white rounded-lg font-bold flex items-center justify-center text-xs cursor-pointer">−</button>
                  <span className="font-mono font-bold text-xs text-white w-4 text-center">{item.quantity}</span>
                  <button onClick={() => updateQuantity(item.id, 1)} className="w-6 h-6 bg-white/10 hover:bg-white/20 text-white rounded-lg font-bold flex items-center justify-center text-xs cursor-pointer">+</button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Итог и Кнопки действий */}
        <div className="border-t border-white/10 pt-4 space-y-3">
          <div className="flex justify-between items-center px-1">
            <span className="text-xs text-white/60 uppercase font-bold">К оплате:</span>
            <span className="text-2xl font-black text-amber-400 font-mono">{totalSum.toLocaleString('ru-RU')} ₽</span>
          </div>

          {/* 3 ГЛАВНЫЕ КНОПКИ ДЛЯ ПЕРСОНАЛА */}
          <div className="grid grid-cols-2 gap-2">
            <button
              disabled={isSubmitting || cart.length === 0}
              onClick={() => handleCheckout('cash')}
              className="py-3.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-black rounded-2xl text-xs active:scale-95 transition shadow-lg flex flex-col items-center justify-center cursor-pointer"
            >
              <span>💵 Наличные</span>
              <span className="text-[10px] font-normal opacity-80">(Самовывоз / Зал)</span>
            </button>

            <button
              disabled={isSubmitting || cart.length === 0}
              onClick={() => handleCheckout('transfer')}
              className="py-3.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-black rounded-2xl text-xs active:scale-95 transition shadow-lg flex flex-col items-center justify-center cursor-pointer"
            >
              <span>📱 Перевод / Карта</span>
              <span className="text-[10px] font-normal opacity-80">(Стойка)</span>
            </button>
          </div>

          {/* КНОПКА: СЪЕЛИ САМИ (ОБЕД ПЕРСОНАЛА) */}
          <button
            disabled={isSubmitting || cart.length === 0}
            onClick={() => handleCheckout('staff_meal')}
            className="w-full py-3 bg-purple-600/30 hover:bg-purple-600/50 text-purple-200 border border-purple-500/40 font-black rounded-2xl text-xs active:scale-95 transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>🍽</span> «Съели сами» (Списать на обед сотрудника за 0 ₽)
          </button>
        </div>

      </div>

    </div>
  );
}