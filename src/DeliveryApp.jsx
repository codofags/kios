import React, { useState, useEffect, useMemo, useRef } from 'react';
import { io } from 'socket.io-client';

const SERVER_URL = (typeof window !== 'undefined' && window.location.protocol.startsWith('http') && window.location.port !== '5173' ? window.location.origin : 'http://localhost:3000');
const BASE_PATH = '/pizza';

const socket = io(SERVER_URL, { 
  path: `${BASE_PATH}/socket.io`,
  reconnection: true,
  reconnectionDelayMax: 5000
});

// Координаты и адрес кафе «Деда Пицца» в пос. Чална
const CAFE_COORDS = [61.8540, 34.1680];
const CAFE_ADDRESS = 'Республика Карелия, пос. Чална, ул. Новогодняя, д. 3';
const FREE_DELIVERY_THRESHOLD = 800;

// Чистые плоские стили (Flat UI)
const FLAT_STYLES = `
  .hide-scrollbar::-webkit-scrollbar { display: none; }
  .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
  .safe-bottom { padding-bottom: calc(env(safe-area-inset-bottom, 20px) + 80px); }
  @keyframes slideUp { from { transform: translateY(100%); } to { transform: translateY(0); } }
  .anim-slide-up { animation: slideUp 0.24s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
`;

export default function DeliveryApp() {
  const [menu, setMenu] = useState([]);
  const [categories, setCategories] = useState([]);
  const [activeCategory, setActiveCategory] = useState('Все');
  
  const [cart, setCart] = useState([]);
  const [view, setView] = useState('menu'); // 'menu' | 'cart' | 'checkout'
  
  // Доставка или самовывоз
  const [deliveryType, setDeliveryType] = useState('delivery'); // 'delivery' | 'pickup'
  const [isMapModalOpen, setIsAddressMapModalOpen] = useState(false);

  // Кастомизация пиццы
  const [customizingItem, setCustomizingItem] = useState(null);
  const [isSlice, setIsSlice] = useState(false);
  const [selectedAddons, setSelectedAddons] = useState([]);

  // Полноценные данные адреса и клиента
  const [clientData, setClientData] = useState({ 
    name: '', 
    phone: '', 
    street: '', 
    house: '', 
    apartment: '', 
    entrance: '', 
    floor: '', 
    intercom: '',
    comment: '',
    coords: null
  });

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  const isSuccessScreen = typeof window !== 'undefined' && window.location.pathname.includes('/success');

  // Рефы для Яндекс.Карт
  const mapContainerRef = useRef(null);
  const yandexMapInstance = useRef(null);
  const userPlacemarkRef = useRef(null);

  useEffect(() => {
    socket.on('menu_updated', (data) => setMenu(data || []));
    socket.on('categories_updated', (data) => setCategories(data || []));
    socket.emit('get_initial_data');

    try {
      const savedCart = localStorage.getItem('dp_flat_cart');
      const savedClient = localStorage.getItem('dp_flat_client');
      const savedType = localStorage.getItem('dp_flat_type');
      if (savedCart) setCart(JSON.parse(savedCart));
      if (savedClient) setClientData(prev => ({ ...prev, ...JSON.parse(savedClient) }));
      if (savedType) setDeliveryType(savedType);
    } catch(e) {}

    return () => {
      socket.off('menu_updated');
      socket.off('categories_updated');
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('dp_flat_cart', JSON.stringify(cart));
      localStorage.setItem('dp_flat_client', JSON.stringify(clientData));
      localStorage.setItem('dp_flat_type', deliveryType);
    } catch(e) {}
  }, [cart, clientData, deliveryType]);

  // ========================================================
  // 🗺 ИНИЦИАЛИЗАЦИЯ И ПОДГРУЗКА ЯНДЕКС.КАРТ
  // ========================================================
  useEffect(() => {
    if (!isMapModalOpen) return;

    const loadYandexMaps = () => {
      if (window.ymaps) {
        window.ymaps.ready(initYandexMap);
        return;
      }
      const existingScript = document.getElementById('ymaps-script');
      if (!existingScript) {
        const script = document.createElement('script');
        script.id = 'ymaps-script';
        script.src = 'https://api-maps.yandex.ru/2.1/?lang=ru_RU';
        script.async = true;
        script.onload = () => {
          if (window.ymaps) window.ymaps.ready(initYandexMap);
        };
        document.body.appendChild(script);
      }
    };

    const initYandexMap = () => {
      if (!mapContainerRef.current) return;
      if (yandexMapInstance.current) {
        yandexMapInstance.current.container.fitToViewport();
        return;
      }

      const initialCenter = clientData.coords || CAFE_COORDS;

      const map = new window.ymaps.Map(mapContainerRef.current, {
        center: initialCenter,
        zoom: 14,
        controls: ['zoomControl', 'geolocationControl']
      });

      // Метка пиццерии
      const cafePlacemark = new window.ymaps.Placemark(CAFE_COORDS, {
        balloonContent: `<strong>Деда Пицца</strong><br/>${CAFE_ADDRESS}`
      }, {
        preset: 'islands#darkGreenDotIconWithCaption',
        iconCaption: 'Деда Пицца (Чална)'
      });
      map.geoObjects.add(cafePlacemark);

      // Метка пользователя (перетаскиваемая)
      const userPlacemark = new window.ymaps.Placemark(initialCenter, {
        iconCaption: 'Точка доставки'
      }, {
        preset: 'islands#redCircleDotIcon',
        draggable: true
      });

      userPlacemark.events.add('dragend', () => {
        const coords = userPlacemark.geometry.getCoordinates();
        reverseGeocode(coords);
      });

      map.geoObjects.add(userPlacemark);
      userPlacemarkRef.current = userPlacemark;

      // Клик по карте переносит метку
      map.events.add('click', (e) => {
        const coords = e.get('coords');
        userPlacemark.geometry.setCoordinates(coords);
        reverseGeocode(coords);
      });

      yandexMapInstance.current = map;
    };

    const reverseGeocode = (coords) => {
      setClientData(prev => ({ ...prev, coords }));
      if (!window.ymaps) return;

      window.ymaps.geocode(coords).then((res) => {
        const firstGeoObject = res.geoObjects.get(0);
        if (firstGeoObject) {
          const thoroughfare = firstGeoObject.getThoroughfare(); // Улица
          const premiseNumber = firstGeoObject.getPremiseNumber(); // Номер дома
          const locality = firstGeoObject.getLocalite(); // Населенный пункт

          const streetText = thoroughfare ? `${locality ? locality + ', ' : ''}${thoroughfare}` : firstGeoObject.getAddressLine();
          setClientData(prev => ({
            ...prev,
            street: streetText || prev.street,
            house: premiseNumber || prev.house
          }));

          if (userPlacemarkRef.current) {
            userPlacemarkRef.current.properties.set({
              iconCaption: thoroughfare ? `${thoroughfare}${premiseNumber ? ', ' + premiseNumber : ''}` : 'Выбрано'
            });
          }
        }
      });
    };

    loadYandexMaps();
  }, [isMapModalOpen]);

  // Меню
  const availableMenu = useMemo(() => menu.filter(i => !i.isHidden && i.isAvailable !== false), [menu]);
  const filteredMenu = useMemo(() => {
    return activeCategory === 'Все' ? availableMenu : availableMenu.filter(i => i.category === activeCategory);
  }, [availableMenu, activeCategory]);

  const totalItemsCount = cart.reduce((s, i) => s + i.quantity, 0);
  const rawTotalPrice = cart.reduce((s, i) => s + (i.price * i.quantity), 0);
  const discountAmount = deliveryType === 'pickup' ? Math.round(rawTotalPrice * 0.10) : 0;
  const totalPrice = Math.max(0, rawTotalPrice - discountAmount);

  const handleAddToCart = (item, sliceOption = false, addons = []) => {
    setCart(prev => {
      const addonKey = addons.map(a => a.name).sort().join('-');
      const cartItemId = `${item.id}_${sliceOption ? 'slice' : 'whole'}_${addonKey}`;
      
      const basePrice = sliceOption ? (item.slicePrice || Math.round(item.price / 4)) : item.price;
      const addonsPrice = addons.reduce((s, a) => s + (Number(a.price) || 0), 0);
      const finalPrice = basePrice + addonsPrice;
      
      let finalName = sliceOption ? `${item.name} (Кусочек)` : item.name;
      if (addons.length > 0) finalName += ` + ${addons.map(a => a.name).join(', ')}`;

      const exists = prev.find(i => i.id === cartItemId);
      if (exists) {
        return prev.map(i => i.id === cartItemId ? { ...i, quantity: i.quantity + 1 } : i);
      }
      return [...prev, { ...item, id: cartItemId, originalId: item.id, name: finalName, price: finalPrice, quantity: 1, isSlice: sliceOption, selectedAddons: addons }];
    });
    setCustomizingItem(null);
  };

  const updateQuantity = (cartItemId, delta) => {
    setCart(prev => prev.map(i => {
      if (i.id === cartItemId) return { ...i, quantity: Math.max(0, i.quantity + delta) };
      return i;
    }).filter(i => i.quantity > 0));
  };

  const openCustomizer = (item) => {
    if (item.canBuySlice || (item.hasAddons && item.addons?.length > 0)) {
      setCustomizingItem(item);
      setIsSlice(false);
      setSelectedAddons([]);
    } else {
      handleAddToCart(item);
    }
  };

  // Оплата ЮKassa
  const handleCheckoutPayment = async () => {
    if (!clientData.name.trim() || !clientData.phone.trim()) {
      setError('Укажите имя и номер телефона');
      return;
    }

    if (deliveryType === 'delivery' && !clientData.street.trim()) {
      setError('Укажите адрес доставки на карте или впишите вручную');
      return;
    }

    setIsLoading(true);
    setError(null);

    let formattedAddress = '';
    if (deliveryType === 'pickup') {
      formattedAddress = `🚶 САМОВЫВОЗ (-10%): ${CAFE_ADDRESS}`;
    } else {
      formattedAddress = `🛵 ДОСТАВКА: ${clientData.street}`;
      if (clientData.house) formattedAddress += `, д. ${clientData.house}`;
      if (clientData.apartment) formattedAddress += `, кв. ${clientData.apartment}`;
      if (clientData.entrance) formattedAddress += `, под. ${clientData.entrance}`;
      if (clientData.floor) formattedAddress += `, эт. ${clientData.floor}`;
      if (clientData.intercom) formattedAddress += `, домофон: ${clientData.intercom}`;
      if (clientData.comment) formattedAddress += ` | Коммент: ${clientData.comment}`;
    }

    try {
      const res = await fetch(`${SERVER_URL}${BASE_PATH}/api/yookassa/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: totalPrice,
          items: cart,
          client: { name: clientData.name, phone: clientData.phone },
          tableNumber: formattedAddress
        })
      });

      const data = await res.json();
      if (data.success && data.paymentUrl) {
        localStorage.removeItem('dp_flat_cart');
        window.location.href = data.paymentUrl;
      } else {
        setError(data.error || 'Ошибка создания платежа в ЮKassa');
        setIsLoading(false);
      }
    } catch (err) {
      setError('Ошибка соединения с сервером');
      setIsLoading(false);
    }
  };

  // Экран успеха
  if (isSuccessScreen) {
    return (
      <div className="min-h-screen bg-white text-slate-900 font-sans flex flex-col items-center justify-center p-6 text-center max-w-md mx-auto">
        <style>{FLAT_STYLES}</style>
        <div className="w-20 h-20 bg-emerald-600 text-white rounded-full flex items-center justify-center text-4xl mb-6 shadow-md">
          ✓
        </div>
        <h1 className="text-2xl font-black mb-2 tracking-tight">Заказ оплачен</h1>
        <p className="text-slate-500 text-sm mb-8 leading-relaxed max-w-xs">
          {deliveryType === 'pickup' 
            ? 'Шеф уже начал готовить. Забрать заказ можно в Чалне на ул. Новогодней, 3.' 
            : 'Заказ передан на кухню. Курьер привезет пиццу горячей!'}
        </p>

        <button 
          onClick={() => window.location.href = '/pizza/delivery'} 
          className="w-full py-4 bg-slate-900 text-white font-bold text-sm rounded-2xl active:scale-95 transition"
        >
          Вернуться в меню
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans flex flex-col relative max-w-md mx-auto select-none border-x border-slate-200/80">
      <style>{FLAT_STYLES}</style>

      {/* ========================================================
          1. HEADER (ПЛОСКАЯ ШАПКА С АДРЕСОМ)
      ======================================================== */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md px-4 pt-3 pb-2 border-b border-slate-200">
        
        <div className="flex items-center justify-between gap-3 mb-2.5">
          <div className="flex items-center gap-2.5" onClick={() => setView('menu')}>
            <div className="w-9 h-9 bg-[#0F3F30] rounded-xl flex items-center justify-center text-amber-400 font-black text-xs tracking-wider">
              ДП
            </div>
            <div>
              <h1 className="text-sm font-black tracking-tight text-slate-900 leading-none">ДЕДА ПИЦЦА</h1>
              <span className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">Чална</span>
            </div>
          </div>

          {/* Кнопка с картой и адресом */}
          <button 
            onClick={() => setIsAddressMapModalOpen(true)}
            className="flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 border border-slate-200 px-3 py-1.5 rounded-full transition active:scale-95 text-left"
          >
            <span className="text-xs">{deliveryType === 'delivery' ? '🛵' : '🚶'}</span>
            <span className="text-xs font-bold text-slate-800 max-w-[130px] truncate">
              {deliveryType === 'pickup' ? 'Самовывоз' : (clientData.street ? clientData.street : 'Выбрать на карте')}
            </span>
            <span className="text-slate-400 text-[10px]">▼</span>
          </button>
        </div>

        {/* Плоские категории меню */}
        {view === 'menu' && (
          <div className="flex gap-1.5 overflow-x-auto hide-scrollbar pt-1">
            <button
              onClick={() => setActiveCategory('Все')}
              className={`shrink-0 px-3.5 py-1.5 rounded-xl text-xs font-bold transition ${
                activeCategory === 'Все'
                  ? 'bg-[#0F3F30] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Все
            </button>
            {categories.map(cat => (
              <button
                key={cat}
                onClick={() => setActiveCategory(cat)}
                className={`shrink-0 px-3.5 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap ${
                  activeCategory === cat
                    ? 'bg-[#0F3F30] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* ========================================================
          2. ЭКРАН 1: МЕНЮ (ПЛОСКИЙ СТИЛЬ)
      ======================================================== */}
      {view === 'menu' && (
        <main className="flex-1 overflow-y-auto px-4 py-3 safe-bottom hide-scrollbar">
          
          <div className="space-y-3">
            {filteredMenu.map(item => {
              const inCartItems = cart.filter(c => c.originalId === item.id);
              const inCartCount = inCartItems.reduce((s, i) => s + i.quantity, 0);
              const isSimpleItem = inCartItems.length === 1 && !item.canBuySlice && (!item.addons || item.addons.length === 0);

              return (
                <div 
                  key={item.id}
                  className="bg-white rounded-2xl p-3 border border-slate-200/90 shadow-sm flex gap-3.5 items-center transition"
                >
                  {/* Изображение блюда */}
                  <div 
                    onClick={() => openCustomizer(item)}
                    className="w-24 h-24 shrink-0 relative bg-slate-50 rounded-xl p-1.5 flex items-center justify-center cursor-pointer border border-slate-100"
                  >
                    {item.image ? (
                      <img src={item.image} alt={item.name} className="w-full h-full object-contain" />
                    ) : (
                      <span className="text-3xl">🍕</span>
                    )}
                    {item.canBuySlice && (
                      <span className="absolute top-1 left-1 bg-amber-400 text-slate-900 font-bold text-[9px] px-1.5 py-0.5 rounded">
                        Кусочки
                      </span>
                    )}
                  </div>

                  {/* Описание блюда */}
                  <div className="flex-1 flex flex-col justify-between self-stretch min-w-0">
                    <div>
                      <h3 
                        onClick={() => openCustomizer(item)}
                        className="font-bold text-sm text-slate-900 leading-snug mb-0.5 truncate cursor-pointer"
                      >
                        {item.name}
                      </h3>
                      <p className="text-[11px] text-slate-500 line-clamp-2 leading-relaxed mb-2">
                        {item.desc || 'Свежие ингредиенты, фирменный соус и тесто на закваске.'}
                      </p>
                    </div>

                    {/* Цена и действие */}
                    <div className="flex justify-between items-center pt-1 border-t border-slate-100 mt-auto">
                      <span className="text-sm font-black text-slate-900">
                        {item.canBuySlice ? `от ${item.slicePrice || Math.round(item.price / 4)} ₽` : `${item.price} ₽`}
                      </span>

                      {/* Интерактивный степпер [- 1 +] на карточке */}
                      {isSimpleItem ? (
                        <div className="flex items-center gap-2 bg-[#0F3F30] text-white rounded-xl px-2 py-1">
                          <button 
                            onClick={() => updateQuantity(inCartItems[0].id, -1)} 
                            className="font-black text-xs w-4 text-center active:scale-75"
                          >
                            −
                          </button>
                          <span className="font-bold text-xs min-w-[12px] text-center text-amber-300">
                            {inCartCount}
                          </span>
                          <button 
                            onClick={() => updateQuantity(inCartItems[0].id, 1)} 
                            className="font-black text-xs w-4 text-center active:scale-75"
                          >
                            +
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => openCustomizer(item)}
                          className={`px-3 py-1.5 rounded-xl font-bold text-xs transition active:scale-95 ${
                            inCartCount > 0
                              ? 'bg-[#0F3F30] text-amber-300'
                              : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                          }`}
                        >
                          {inCartCount > 0 ? `В корзине (${inCartCount})` : '+ Выбрать'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </main>
      )}

      {/* ========================================================
          3. ЭКРАН 2: КОРЗИНА
      ======================================================== */}
      {view === 'cart' && (
        <main className="flex-1 overflow-y-auto px-4 py-4 safe-bottom hide-scrollbar">
          <div className="flex justify-between items-center mb-3">
            <h2 className="text-xl font-black text-slate-900">Корзина</h2>
            {cart.length > 0 && (
              <button 
                onClick={() => setCart([])} 
                className="text-xs text-red-500 font-bold uppercase tracking-wider"
              >
                Очистить
              </button>
            )}
          </div>

          {cart.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-24 text-center text-slate-400">
              <span className="text-5xl block mb-2">🛒</span>
              <p className="font-bold text-sm text-slate-700">Корзина пуста</p>
              <button 
                onClick={() => setView('menu')} 
                className="mt-4 bg-[#0F3F30] text-white px-6 py-2.5 rounded-xl text-xs font-bold"
              >
                В меню
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {cart.map(item => (
                <div key={item.id} className="bg-white p-3 rounded-2xl border border-slate-200/90 shadow-sm flex gap-3 items-center">
                  <div className="w-14 h-14 bg-slate-50 rounded-xl p-1 shrink-0 flex items-center justify-center border border-slate-100">
                    <img src={item.image} className="max-h-full object-contain" alt="" />
                  </div>

                  <div className="flex-1 min-w-0">
                    <h4 className="font-bold text-xs text-slate-900 truncate mb-0.5">{item.name}</h4>
                    <div className="font-black text-slate-800 text-sm mb-1">{item.price * item.quantity} ₽</div>
                    
                    <div className="flex items-center gap-2 bg-slate-100 w-fit rounded-lg px-2 py-0.5 border border-slate-200">
                      <button onClick={() => updateQuantity(item.id, -1)} className="font-black text-xs text-slate-700 w-4 text-center">−</button>
                      <span className="font-bold text-xs text-slate-900 w-4 text-center">{item.quantity}</span>
                      <button onClick={() => updateQuantity(item.id, 1)} className="font-black text-xs text-slate-700 w-4 text-center">+</button>
                    </div>
                  </div>
                </div>
              ))}

              {/* Расчет суммы */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2 text-xs font-bold text-slate-600 mt-4">
                <div className="flex justify-between">
                  <span>Товары ({totalItemsCount} шт.)</span>
                  <span>{rawTotalPrice} ₽</span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-600">
                    <span>Скидка за самовывоз (10%)</span>
                    <span>−{discountAmount} ₽</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Доставка по Чалне</span>
                  <span className="text-emerald-600">Бесплатно</span>
                </div>
                <div className="flex justify-between text-base font-black text-slate-900 pt-2 border-t border-slate-100">
                  <span>Итого к оплате</span>
                  <span className="text-[#0F3F30]">{totalPrice} ₽</span>
                </div>
              </div>

              {/* Кнопка оформления */}
              <button 
                onClick={() => setView('checkout')}
                className="w-full py-4 bg-[#0F3F30] text-white font-bold text-sm rounded-2xl shadow-sm active:scale-95 transition flex justify-between px-5 items-center mt-3"
              >
                <span>Оформить заказ</span>
                <span className="text-amber-400 font-black">{totalPrice} ₽ →</span>
              </button>
            </div>
          )}
        </main>
      )}

      {/* ========================================================
          4. ЭКРАН 3: ОФОРМЛЕНИЕ И КАРТА ДОСТАВКИ
      ======================================================== */}
      {view === 'checkout' && (
        <main className="flex-1 overflow-y-auto px-4 py-4 safe-bottom hide-scrollbar">
          <div className="flex items-center gap-3 mb-4">
            <button 
              onClick={() => setView('cart')} 
              className="w-8 h-8 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center font-bold text-xs"
            >
              ←
            </button>
            <h2 className="text-xl font-black text-slate-900">Оформление</h2>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-3.5 py-2.5 rounded-xl text-xs font-bold mb-3">
              ⚠️ {error}
            </div>
          )}

          <div className="space-y-3.5">
            
            {/* Переключатель Доставка / Самовывоз */}
            <div className="flex bg-slate-200 p-1 rounded-xl">
              <button 
                onClick={() => setDeliveryType('delivery')}
                className={`flex-1 py-2 rounded-lg font-bold text-xs transition ${
                  deliveryType === 'delivery' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                🛵 Доставка курьером
              </button>
              <button 
                onClick={() => setDeliveryType('pickup')}
                className={`flex-1 py-2 rounded-lg font-bold text-xs transition ${
                  deliveryType === 'pickup' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                🚶 Самовывоз (-10%)
              </button>
            </div>

            {/* Блок адреса с кнопкой карты */}
            {deliveryType === 'delivery' ? (
              <div className="bg-white p-3.5 rounded-2xl border border-slate-200 space-y-2.5">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">Куда доставить</span>
                  <button 
                    onClick={() => setIsAddressMapModalOpen(true)}
                    className="text-xs font-bold text-emerald-700 flex items-center gap-1 hover:underline"
                  >
                    🗺 Указать на карте
                  </button>
                </div>

                <input 
                  type="text" 
                  value={clientData.street} 
                  onChange={e => setClientData({...clientData, street: e.target.value})} 
                  placeholder="Чална, улица и номер дома" 
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-900 outline-none focus:border-slate-400"
                />
                
                <div className="grid grid-cols-4 gap-2">
                  <input 
                    type="text" value={clientData.house} onChange={e=>setClientData({...clientData, house: e.target.value})}
                    placeholder="Дом" className="bg-slate-50 border border-slate-200 rounded-xl px-2 py-2 text-xs font-bold outline-none text-center" 
                  />
                  <input 
                    type="text" value={clientData.apartment} onChange={e=>setClientData({...clientData, apartment: e.target.value})}
                    placeholder="Кв" className="bg-slate-50 border border-slate-200 rounded-xl px-2 py-2 text-xs font-bold outline-none text-center" 
                  />
                  <input 
                    type="text" value={clientData.entrance} onChange={e=>setClientData({...clientData, entrance: e.target.value})}
                    placeholder="Подъезд" className="bg-slate-50 border border-slate-200 rounded-xl px-2 py-2 text-xs font-bold outline-none text-center" 
                  />
                  <input 
                    type="text" value={clientData.floor} onChange={e=>setClientData({...clientData, floor: e.target.value})}
                    placeholder="Этаж" className="bg-slate-50 border border-slate-200 rounded-xl px-2 py-2 text-xs font-bold outline-none text-center" 
                  />
                </div>

                <input 
                  type="text" 
                  value={clientData.comment} 
                  onChange={e => setClientData({...clientData, comment: e.target.value})} 
                  placeholder="Комментарий для курьера (домофон, ворота и т.д.)" 
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-medium outline-none"
                />
              </div>
            ) : (
              <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-1">
                <div className="text-xs font-bold text-slate-500 uppercase">Пункт самовывоза</div>
                <div className="text-sm font-bold text-slate-900">Пиццерия «Деда Пицца»</div>
                <div className="text-xs text-slate-600">{CAFE_ADDRESS}</div>
                <div className="text-xs font-bold text-emerald-600 pt-1">Скидка 10% учтена в сумме заказа</div>
              </div>
            )}

            {/* Контакты */}
            <div className="bg-white p-3.5 rounded-2xl border border-slate-200 space-y-2">
              <span className="text-xs font-bold text-slate-700 uppercase tracking-wider block">Контактные данные</span>
              <input 
                type="text" 
                value={clientData.name} 
                onChange={e => setClientData({...clientData, name: e.target.value})} 
                placeholder="Ваше имя" 
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-900 outline-none"
              />
              <input 
                type="tel" 
                value={clientData.phone} 
                onChange={e => setClientData({...clientData, phone: e.target.value})} 
                placeholder="Номер телефона (+7 ...)" 
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-900 outline-none"
              />
            </div>

            {/* Кнопка оплаты */}
            <div className="pt-2">
              <button 
                onClick={handleCheckoutPayment}
                disabled={isLoading}
                className="w-full py-4 bg-[#0F3F30] text-white font-bold text-sm rounded-2xl shadow-sm active:scale-95 transition flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {isLoading ? (
                  <span className="animate-spin text-lg">↻</span>
                ) : (
                  <span>Оплатить {totalPrice} ₽ (ЮKassa)</span>
                )}
              </button>
              <p className="text-center text-[10px] text-slate-400 mt-2 font-medium">
                Безопасная онлайн-оплата: СБП, банковские карты, SberPay
              </p>
            </div>

          </div>
        </main>
      )}

      {/* ========================================================
          5. ПЛАВАЮЩИЙ ТАБ-БАР (МЕНЮ / КОРЗИНА)
      ======================================================== */}
      {view !== 'checkout' && (
        <div className="fixed bottom-0 left-0 right-0 max-w-md mx-auto z-40 bg-white border-t border-slate-200 px-6 py-2 pb-safe">
          <div className="flex justify-around items-center h-14">
            <button 
              onClick={() => setView('menu')}
              className={`flex flex-col items-center gap-1 transition ${
                view === 'menu' ? 'text-[#0F3F30] font-black' : 'text-slate-400 font-bold'
              }`}
            >
              <span className="text-lg">🍕</span>
              <span className="text-[10px] uppercase tracking-wider">Меню</span>
            </button>

            <button 
              onClick={() => setView('cart')}
              className={`flex flex-col items-center gap-1 transition relative ${
                view === 'cart' ? 'text-[#0F3F30] font-black' : 'text-slate-400 font-bold'
              }`}
            >
              <div className="relative">
                <span className="text-lg">🛍</span>
                {totalItemsCount > 0 && (
                  <span className="absolute -top-1 -right-2 bg-amber-500 text-white font-black text-[9px] w-4 h-4 rounded-full flex items-center justify-center">
                    {totalItemsCount}
                  </span>
                )}
              </div>
              <span className="text-[10px] uppercase tracking-wider">
                {totalPrice > 0 ? `${totalPrice} ₽` : 'Корзина'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* ПЛАВАЮЩАЯ ПЛАШКА КОРЗИНЫ НАД ТАБ-БАРОМ */}
      {view === 'menu' && totalItemsCount > 0 && (
        <div className="fixed bottom-16 left-4 right-4 max-w-md mx-auto z-40">
          <button
            onClick={() => setView('cart')}
            className="w-full bg-[#0F3F30] text-white py-3.5 px-5 rounded-2xl font-bold text-xs shadow-md flex justify-between items-center active:scale-95 transition"
          >
            <span>В корзине {totalItemsCount} шт.</span>
            <span className="text-amber-300 font-black text-sm">{totalPrice} ₽ →</span>
          </button>
        </div>
      )}

      {/* ========================================================
          6. МОДАЛКА КАСТОМИЗАЦИИ (ПЛОСКИЙ СТИЛЬ)
      ======================================================== */}
      {customizingItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex flex-col justify-end">
          <div className="bg-white rounded-t-3xl p-5 anim-slide-up max-h-[85vh] flex flex-col relative pb-safe">
            <button 
              onClick={() => setCustomizingItem(null)} 
              className="absolute top-4 right-4 w-8 h-8 bg-slate-100 rounded-full flex items-center justify-center text-sm font-bold text-slate-700"
            >
              ✕
            </button>

            <div className="flex-1 overflow-y-auto hide-scrollbar pt-2">
              <div className="w-full flex justify-center mb-3">
                <img src={customizingItem.image} className="w-36 h-36 object-contain" alt="" />
              </div>

              <h2 className="text-lg font-black text-slate-900 mb-1">{customizingItem.name}</h2>
              <p className="text-xs text-slate-500 mb-4">{customizingItem.desc}</p>

              {customizingItem.canBuySlice && (
                <div className="mb-4">
                  <span className="text-[10px] font-bold uppercase text-slate-400 mb-1.5 block">Размер</span>
                  <div className="flex bg-slate-100 p-1 rounded-xl">
                    <button
                      onClick={() => setIsSlice(false)}
                      className={`flex-1 py-2 rounded-lg font-bold text-xs transition ${
                        !isSlice ? 'bg-white shadow text-slate-900' : 'text-slate-500'
                      }`}
                    >
                      Целая ({customizingItem.price} ₽)
                    </button>
                    <button
                      onClick={() => setIsSlice(true)}
                      className={`flex-1 py-2 rounded-lg font-bold text-xs transition ${
                        isSlice ? 'bg-white shadow text-slate-900' : 'text-slate-500'
                      }`}
                    >
                      Кусочек ({customizingItem.slicePrice || Math.round(customizingItem.price / 4)} ₽)
                    </button>
                  </div>
                </div>
              )}

              {/* Добавки */}
              {customizingItem.hasAddons && customizingItem.addons?.length > 0 && (
                <div className="mb-4">
                  <span className="text-[10px] font-bold uppercase text-slate-400 mb-1.5 block">Добавить ингредиенты</span>
                  <div className="grid grid-cols-2 gap-2">
                    {customizingItem.addons.map(addon => {
                      const isSelected = selectedAddons.some(a => a.name === addon.name);
                      return (
                        <div
                          key={addon.name}
                          onClick={() => setSelectedAddons(prev => 
                            isSelected ? prev.filter(a => a.name !== addon.name) : [...prev, addon]
                          )}
                          className={`p-2.5 rounded-xl border flex flex-col justify-between cursor-pointer transition ${
                            isSelected 
                              ? 'bg-slate-900 border-slate-900 text-white' 
                              : 'bg-slate-50 border-slate-200 text-slate-800'
                          }`}
                        >
                          <span className="font-semibold text-xs mb-1 truncate">{addon.name}</span>
                          <span className={`text-xs font-black ${isSelected ? 'text-amber-400' : 'text-emerald-700'}`}>
                            +{addon.price} ₽
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100">
              <button
                onClick={() => handleAddToCart(customizingItem, isSlice, selectedAddons)}
                className="w-full py-3.5 bg-[#0F3F30] text-white font-bold text-xs rounded-xl transition flex justify-between px-5 items-center"
              >
                <span>Добавить</span>
                <span className="text-amber-300 font-black">
                  {(isSlice ? (customizingItem.slicePrice || Math.round(customizingItem.price / 4)) : customizingItem.price) + selectedAddons.reduce((s, a) => s + Number(a.price || 0), 0)} ₽
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          7. МОДАЛКА ИНТЕРАКТИВНОЙ КАРТЫ (ЯНДЕКС.КАРТЫ)
      ======================================================== */}
      {isMapModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex flex-col justify-end">
          <div className="bg-white rounded-t-3xl p-5 anim-slide-up max-h-[92vh] flex flex-col relative pb-safe">
            
            <div className="flex justify-between items-center pb-2.5 border-b border-slate-100 mb-3">
              <div>
                <h3 className="text-base font-black text-slate-900">Адрес доставки</h3>
                <p className="text-[11px] text-slate-400">Нажмите на карту или переместите метку к дому</p>
              </div>
              <button onClick={() => setIsAddressMapModalOpen(false)} className="text-slate-400 hover:text-slate-700 text-xl font-bold">
                ✕
              </button>
            </div>

            <div className="space-y-3 flex-1 flex flex-col">
              
              {/* Переключатель Доставка / Самовывоз */}
              <div className="flex bg-slate-100 p-1 rounded-xl">
                <button
                  onClick={() => setDeliveryType('delivery')}
                  className={`flex-1 py-1.5 rounded-lg font-bold text-xs transition ${
                    deliveryType === 'delivery' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                  }`}
                >
                  🛵 Доставка
                </button>
                <button
                  onClick={() => setDeliveryType('pickup')}
                  className={`flex-1 py-1.5 rounded-lg font-bold text-xs transition ${
                    deliveryType === 'pickup' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                  }`}
                >
                  🚶 Самовывоз (-10%)
                </button>
              </div>

              {deliveryType === 'delivery' ? (
                <>
                  {/* КОНТЕЙНЕР ЯНДЕКС.КАРТЫ */}
                  <div className="w-full h-56 rounded-2xl overflow-hidden border border-slate-200 relative bg-slate-100">
                    <div ref={mapContainerRef} className="w-full h-full" />
                  </div>

                  {/* Поле адреса, определенного картой */}
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold uppercase text-slate-400">Определенный адрес</label>
                    <input
                      type="text"
                      value={clientData.street}
                      onChange={e => setClientData({...clientData, street: e.target.value})}
                      placeholder="Улица, поселок (или кликните по карте)"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-900 outline-none"
                    />
                  </div>
                </>
              ) : (
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-1.5 my-4">
                  <span className="text-[10px] font-bold uppercase text-slate-400">Точка выдачи заказа</span>
                  <div className="text-sm font-black text-slate-900">Пиццерия «Деда Пицца»</div>
                  <div className="text-xs text-slate-600">{CAFE_ADDRESS}</div>
                  <div className="text-xs font-bold text-emerald-600 pt-1">Ежедневно с 10:00 до 21:00</div>
                </div>
              )}

              <button
                onClick={() => setIsAddressMapModalOpen(false)}
                className="w-full py-3.5 bg-[#0F3F30] text-white font-bold text-xs rounded-xl shadow-sm transition active:scale-95 mt-auto"
              >
                Подтвердить адрес
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}