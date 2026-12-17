import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { io } from 'socket.io-client';

// =========================================================
// 🌐 СЕТЕВЫЕ НАСТРОЙКИ
// =========================================================
const SERVER_URL = (typeof window !== 'undefined' && window.location.protocol.startsWith('http') && window.location.port !== '5173' ? window.location.origin : 'http://localhost:3000');
const BASE_PATH = '/pizza';

const socket = io(SERVER_URL, {
  path: `${BASE_PATH}/socket.io`,
  reconnection: true,
  reconnectionDelayMax: 5000,
  timeout: 20000,
});

// =========================================================
// ⏱ ТАЙМАУТЫ КИОСКА
// =========================================================
const INACTIVITY_RESET_MS = 60000;  // 60 сек бездействия в каталоге
const PAYMENT_SAFETY_MS = 180000;   // 3 минуты на ввод пин-кода / прикладывание карты
const SUCCESS_SCREEN_TIME = 7000;   // ⚡️ 7 СЕКУНД НА ПОКАЗ НОМЕРА ЗАКАЗА

// =========================================================
// 🏷 ПОНЯТНЫЕ СООБЩЕНИЯ ОШИБОК ДЛЯ ГОСТЯ
// =========================================================
const ERROR_MESSAGES = {
  NO_INTERNET: {
    icon: '🌐',
    title: 'Нет подключения к интернету',
    message: 'Связь с сервером временно потеряна. Пожалуйста, обратитесь к сотруднику заведения.'
  },
  PAPER_OUT: {
    icon: '🧾', 
    title: 'В кассе закончилась чековая лента',
    message: 'Ваш заказ принят и уже на кухне! Позовите сотрудника — он заменит ленту и выдаст чек.'
  },
  INSUFFICIENT_FUNDS: {
    icon: '💳', 
    title: 'Недостаточно средств на карте',
    message: 'На карте недостаточно средств для оплаты. Попробуйте другую карту или оплату через СБП.'
  },
  LIMIT_EXCEEDED: {
    icon: '🛡', 
    title: 'Превышен лимит операций',
    message: 'Банк отклонил операцию по лимиту карты. Попробуйте другую карту или оплатите по QR-коду.'
  },
  CARD_RETAINED: {
    icon: '⚠️', 
    title: 'Карта изъята терминалом',
    message: 'Позовите сотрудника — ваша карта осталась в платёжном терминале.'
  },
  BANK_DECLINED: {
    icon: '🚫', 
    title: 'Банк отклонил оплату',
    message: 'Банк отказал в проведении операции. Попробуйте другую карту или оплатите по QR-коду.'
  },
  NO_CONNECTION: {
    icon: '📡', 
    title: 'Нет связи с кассой',
    message: 'Кассовый узел временно не отвечает. Попробуйте ещё раз через минуту.'
  },
  TIMEOUT: {
    icon: '⏱', 
    title: 'Время ожидания истекло',
    message: 'Оплата не была завершена вовремя. Если средства списались, банк вернёт их автоматически.'
  },
  CANCELLED: {
    icon: '✋', 
    title: 'Оплата отменена',
    message: 'Операция была отменена. Вы можете попробовать оформить заказ заново.'
  },
  UNKNOWN: {
    icon: '⚠️', 
    title: 'Произошла ошибка',
    message: 'Попробуйте ещё раз или обратитесь к сотруднику заведения.'
  }
};

function mapErrorToDisplay(source, fallbackTitle) {
  const code = source && source.errorCode;
  if (code && ERROR_MESSAGES[code]) return { code, ...ERROR_MESSAGES[code], raw: source.error || '' };

  const raw = (source && (source.error || source.message)) || '';
  const text = String(raw).toLowerCase();
  if (text.includes('internet') || text.includes('интернет') || text.includes('offline')) return { code: 'NO_INTERNET', ...ERROR_MESSAGES.NO_INTERNET, raw };
  if (text.includes('лент') || text.includes('бумаг')) return { code: 'PAPER_OUT', ...ERROR_MESSAGES.PAPER_OUT, raw };
  if (text.includes('недостаточно средств')) return { code: 'INSUFFICIENT_FUNDS', ...ERROR_MESSAGES.INSUFFICIENT_FUNDS, raw };
  if (text.includes('изъят') || text.includes('заблокир')) return { code: 'CARD_RETAINED', ...ERROR_MESSAGES.CARD_RETAINED, raw };
  if (text.includes('лимит')) return { code: 'LIMIT_EXCEEDED', ...ERROR_MESSAGES.LIMIT_EXCEEDED, raw };
  if (text.includes('connection') || text.includes('связ') || text.includes('fetch')) return { code: 'NO_CONNECTION', ...ERROR_MESSAGES.NO_CONNECTION, raw };
  if (text.includes('таймаут') || text.includes('время')) return { code: 'TIMEOUT', ...ERROR_MESSAGES.TIMEOUT, raw };
  if (text.includes('отмен')) return { code: 'CANCELLED', ...ERROR_MESSAGES.CANCELLED, raw };
  return { code: 'UNKNOWN', ...ERROR_MESSAGES.UNKNOWN, title: fallbackTitle || ERROR_MESSAGES.UNKNOWN.title, raw };
}

function initKioskId() {
  if (typeof window === 'undefined') return '1';
  try {
    const urlParams = new URLSearchParams(window.location.search);
    const pinFromUrl = urlParams.get('pin') || urlParams.get('kiosk');
    if (pinFromUrl) {
      localStorage.setItem('KIOSK_ID', pinFromUrl);
      const cleanUrl = window.location.pathname;
      // [KEEP PIN IN URL] Параметр ?pin= остаётся в URL
      return pinFromUrl;
    }
    return localStorage.getItem('KIOSK_ID') || '1';
  } catch (e) {
    return '1';
  }
}

const KIOSK_ID = initKioskId();

// =========================================================
// 🍕 ХУК КИОСКА
// =========================================================
export default function useKioskLogic() {
  const [step, setStep] = useState('onboarding');
  const [activeCategory, setActiveCategory] = useState('Все');
  const [activeTag, setActiveTag] = useState(null);
  const [cart, setCart] = useState([]);
  const [isCartModalOpen, setIsCartModalOpen] = useState(false);
  const [transition, setTransition] = useState({ type: 'idle', previous: null, next: null });
  const [lastOrderId, setLastOrderId] = useState(null);
  const [orderType, setOrderType] = useState('in_hall');
  const [printPaperReceipt, setPrintPaperReceipt] = useState(true);
  const [receiptData, setReceiptData] = useState(null);
  const [globalError, setGlobalError] = useState(null);
  const [printerWarning, setPrinterWarning] = useState(null);

  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));

  const [tableNumber, setTableNumber] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('card');
  const [sbpQrString, setSbpQrString] = useState(null);
  const pollingIntervalRef = useRef(null);

  const [dynamicMenu, setDynamicMenu] = useState([]);
  const [categoriesList, setCategoriesList] = useState([]);
  const [tagsList, setTagsList] = useState([]);

  const stepRef = useRef(step);
  stepRef.current = step;

  const lastActivityRef = useRef(Date.now());
  const [idleResetInSeconds, setIdleResetInSeconds] = useState(null);
  const paymentCancelledRef = useRef(false);
  const paymentMethodRef = useRef('card');
  const errorTimerRef = useRef(null);

  const markActivity = useCallback(() => {
    lastActivityRef.current = Date.now();
  }, []);

  useEffect(() => {
    const events = ['pointerdown', 'touchstart', 'click', 'keydown'];
    events.forEach((e) => window.addEventListener(e, markActivity, { passive: true }));
    return () => events.forEach((e) => window.removeEventListener(e, markActivity));
  }, [markActivity]);

  useEffect(() => {
    lastActivityRef.current = Date.now();
    setIdleResetInSeconds(null);
  }, [step]);

  const showKioskError = useCallback((errorSource, options = {}) => {
    const display = errorSource && errorSource.code ? errorSource : mapErrorToDisplay(errorSource, options.fallbackTitle);
    socket.emit('kiosk_log', { level: 'error', message: `[${display.code}] ${display.title}`, details: display.raw || '' });

    if (pollingIntervalRef.current) clearInterval(pollingIntervalRef.current);
    setGlobalError(display);

    if (errorTimerRef.current) clearTimeout(errorTimerRef.current);
    const duration = display.code === 'NO_INTERNET' ? 20000 : 12000;
    errorTimerRef.current = setTimeout(() => setGlobalError(null), duration);

    if (!options.stayOnScreen) setStep('menu');
  }, []);

  // 🌐 Отслеживание связи
  useEffect(() => {
    const handleOffline = () => { setIsOnline(false); showKioskError({ errorCode: 'NO_INTERNET' }, { stayOnScreen: true }); };
    const handleOnline = () => { setIsOnline(true); setGlobalError(prev => prev?.code === 'NO_INTERNET' ? null : prev); socket.emit('get_initial_data'); };
    const handleSocketDisconnect = (reason) => {
      if (reason === 'transport close' || reason === 'ping timeout') {
        setIsOnline(false);
        showKioskError({ errorCode: 'NO_INTERNET' }, { stayOnScreen: true });
      }
    };
    const handleSocketConnect = () => { setIsOnline(true); setGlobalError(prev => prev?.code === 'NO_INTERNET' ? null : prev); socket.emit('get_initial_data'); };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    socket.on('disconnect', handleSocketDisconnect);
    socket.on('connect', handleSocketConnect);

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      socket.off('disconnect', handleSocketDisconnect);
      socket.off('connect', handleSocketConnect);
    };
  }, [showKioskError]);

  useEffect(() => {
    const handleMenu = (menu) => setDynamicMenu(menu || []);
    const handleCategories = (cats) => setCategoriesList(cats || []);
    const handleTags = (tags) => setTagsList(tags || []);

    socket.on('menu_updated', handleMenu);
    socket.on('categories_updated', handleCategories);
    socket.on('tags_updated', handleTags);
    socket.emit('get_initial_data');

    return () => {
      socket.off('menu_updated', handleMenu);
      socket.off('categories_updated', handleCategories);
      socket.off('tags_updated', handleTags);
      if (pollingIntervalRef.current) clearInterval(pollingIntervalRef.current);
    };
  }, []);

  const categories = useMemo(() => {
    const cats = ['Все', ...categoriesList];
    return cats.map((c) => ({ key: c, label: c }));
  }, [categoriesList]);

  const handleCategoryChange = (catKey) => {
    setActiveCategory(catKey);
    setActiveTag(null);
  };

  const navigateTo = useCallback((targetStep) => {
    if (transition.type !== 'idle' || targetStep === stepRef.current) return;
    setTransition({ type: 'transitioning', previous: stepRef.current, next: targetStep });
    setStep(targetStep);
    setTimeout(() => setTransition({ type: 'idle', previous: null, next: null }), 300);
  }, [transition.type]);

  const resetKiosk = useCallback(() => {
    if (pollingIntervalRef.current) clearInterval(pollingIntervalRef.current);
    navigateTo('onboarding');
    setLastOrderId(null);
    setReceiptData(null);
    setCart([]);
    setActiveTag(null);
    setSbpQrString(null);
    setTableNumber(null);
    setIsCartModalOpen(false);
    setPrinterWarning(null);
    setGlobalError(null);
  }, [navigateTo]);

  // =========================================================
  // ⚡️ АВТО-СБРОС ЭКРАНА УСПЕХА ЧЕРЕЗ 7 СЕКУНД
  // =========================================================
  useEffect(() => {
    if (step === 'success') {
      const successTimer = setTimeout(() => {
        resetKiosk();
      }, SUCCESS_SCREEN_TIME);
      return () => clearTimeout(successTimer);
    }
  }, [step, resetKiosk]);

  // Таймер бездействия (сброс в меню / оплате)
  useEffect(() => {
    const checker = setInterval(() => {
      const idleMs = Date.now() - lastActivityRef.current;
      const currentStep = stepRef.current;

      // Экран успеха сбрасывается отдельным таймером
      if (currentStep === 'success') return;

      const isPaymentStep = currentStep === 'nfc' || currentStep === 'sbp' || currentStep === 'processing';
      if (isPaymentStep) {
        setIdleResetInSeconds(null);
        if (idleMs >= PAYMENT_SAFETY_MS) {
          paymentCancelledRef.current = true;
          if (paymentMethodRef.current === 'card') {
            fetch(`${SERVER_URL}${BASE_PATH}/api/sber/cancel`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ kioskId: KIOSK_ID })
            }).catch(() => {});
          }
          resetKiosk();
        }
        return;
      }

      if (currentStep === 'onboarding') {
        setIdleResetInSeconds(null);
        return;
      }

      const remainingMs = INACTIVITY_RESET_MS - idleMs;
      if (remainingMs <= 0) {
        resetKiosk();
      } else {
        const remainingSec = Math.ceil(remainingMs / 1000);
        setIdleResetInSeconds((prev) => (prev === remainingSec ? prev : remainingSec));
      }
    }, 1000);
    return () => clearInterval(checker);
  }, [resetKiosk]);

  const clearCart = useCallback(() => setCart([]), []);
  const dismissGlobalError = useCallback(() => { if (errorTimerRef.current) clearTimeout(errorTimerRef.current); setGlobalError(null); }, []);
  const clearPrinterWarning = useCallback(() => setPrinterWarning(null), []);

  // Запасная печать чека через облако (для СБП)
  const printFiscalOnAtol = async (orderItems, totalSum) => {
    const isElectronicOnly = printPaperReceipt === false;
    const items = orderItems.map((i) => ({
      type: 'position',
      name: String(i.name || 'Товар').trim().substring(0, 128),
      price: parseFloat(Number(i.price).toFixed(2)),
      quantity: parseFloat(Number(i.quantity).toFixed(3)),
      amount: parseFloat((Number(i.price) * Number(i.quantity)).toFixed(2)),
      department: 1,
      paymentMethod: 'fullPayment',
      paymentObject: 'commodity',
      tax: { type: 'none' },
      measurementUnit: 'piece'
    }));

    const total = parseFloat(items.reduce((acc, item) => acc + item.amount, 0).toFixed(2));
    const requestBlock = {
      type: 'sell',
      taxationType: 'usnIncome',
      operator: { name: 'Касса самообслуживания' },
      items: items,
      payments: [{ type: 'electronically', sum: total }],
      total: total,
      electronically: isElectronicOnly
    };

    try {
      const res = await fetch(`${SERVER_URL}${BASE_PATH}/api/atol/print`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uuid: 'kiosk-task-' + Date.now(), request: [requestBlock] })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      return { success: false, errorCode: 'NO_CONNECTION', error: `Нет связи: ${e.message}` };
    }
  };

  const addToCart = useCallback((item, isSlice = false, selectedAddons = []) => {
    if (!item) return;
    setCart((prev) => {
      const safeAddons = Array.isArray(selectedAddons) ? selectedAddons : [];
      const addonKey = safeAddons.map((a) => (a ? a.name : '')).filter(Boolean).sort().join('-');
      const itemId = item.id || Date.now();
      const cartItemId = `${itemId}_${isSlice ? 'slice' : 'whole'}_${addonKey}`;
      const basePrice = Number(isSlice ? item.slicePrice || 0 : item.price || 0);
      const addonsPrice = safeAddons.reduce((sum, a) => sum + Number(a?.price || 0), 0);
      const finalPrice = basePrice + addonsPrice;
      const baseName = item.name || 'Без названия';
      let finalName = isSlice ? `${baseName} (Кусочек)` : baseName;
      if (safeAddons.length > 0) finalName += ` + ${safeAddons.map((a) => a.name).join(', ')}`;

      const existingIndex = prev.findIndex((i) => i.id === cartItemId);
      if (existingIndex > -1) {
        return prev.map((i, index) => (index === existingIndex ? { ...i, quantity: i.quantity + 1 } : i));
      }
      return [...prev, { ...item, id: cartItemId, originalId: itemId, name: finalName, price: finalPrice, quantity: 1, isSlice, selectedAddons: safeAddons }];
    });
  }, []);

  const updateQuantity = (id, delta) =>
    setCart((prev) => prev.map((item) => {
      if (item.id === id) return { ...item, quantity: item.quantity + delta > 0 ? item.quantity + delta : 0 };
      return item;
    }).filter((item) => item.quantity > 0));

  const totalPrice = cart.reduce((sum, i) => sum + i.price * i.quantity, 0);

  let filteredItems = (activeCategory === 'Все' ? dynamicMenu : dynamicMenu.filter((i) => i.category === activeCategory)).filter((item) => !item.isHidden && item.isAvailable !== false);
  if (activeTag) filteredItems = filteredItems.filter((i) => i.tags && i.tags.includes(activeTag));

  // =========================================================
  // ⚡️ ФИНАЛИЗАЦИЯ ЗАКАЗА (БЕЗ ФОТОГРАФИЙ И БЕЗ ЗАВИСАНИЙ)
  // =========================================================
  const finalizeOrder = (isAutoPrinted = false) => {
    if (paymentCancelledRef.current || !cart || cart.length === 0) return;

    const cartSnapshot = [...cart];
    const orderTotal = totalPrice;
    const currentOrderType = orderType;
    const formattedTable = tableNumber ? `Стол №${tableNumber}` : 'У стойки / Сам';
    const orderId = Date.now().toString().slice(-4); 

    setLastOrderId(orderId);
    
    // 💡 1. Мгновенно переключаем экран — гость видит "Успешно"
    navigateTo('success');

    // 💡 2. Очищаем позиции от Base64-фотографий перед отправкой в базу
    const cleanItems = cartSnapshot.map(i => ({
      id: i.id || i.originalId,
      originalId: i.originalId || i.id,
      name: i.name,
      price: Number(i.price) || 0,
      quantity: Number(i.quantity) || 1,
      size: i.size || ''
    }));

    const orderPayload = {
      orderId, 
      timestamp: new Date().toISOString(),
      items: cleanItems, // ✅ Легковесный массив без фото!
      totalAmount: orderTotal,
      status: 'new',
      orderType: currentOrderType,
      paymentMethod: paymentMethodRef.current,
      tableNumber: formattedTable,
      kioskId: KIOSK_ID
    };

    // 💡 3. Фоновая отправка в базу и на экран кухни KDS
    socket.emit('save_new_order', orderPayload, () => {});

    // 4. Очистка состояния для следующего гостя
    setCart([]);
    setOrderType('in_hall');
    setPrintPaperReceipt(true);
    setActiveTag(null);
    setSbpQrString(null);
    setTableNumber(null);

    // 5. Печать чека: если агент НЕ напечатал сам (при СБП), печатаем через облако
    if (!isAutoPrinted) {
      printFiscalOnAtol(cleanItems, orderTotal).then((atolRes) => {
        if (!atolRes || !atolRes.success) {
          const display = mapErrorToDisplay(atolRes, 'Чек не напечатан');
          setPrinterWarning(display);
        }
        setReceiptData({
          items: cleanItems, total: orderTotal, orderId,
          orderType: currentOrderType, tableNumber: formattedTable,
          evotorUuid: atolRes?.uuid || 'uuid', date: new Date().toLocaleString('ru-RU'),
          fn: atolRes?.fiscalData?.fn || 'Эмуляция',
          fd: atolRes?.fiscalData?.fd || 'Эмуляция',
          fp: atolRes?.fiscalData?.fp || 'Эмуляция',
          qrString: '', fiscalPending: !atolRes?.success
        });
      }).catch(() => {});
    } else {
      setReceiptData({ items: cleanItems, total: orderTotal, orderId, orderType: currentOrderType, tableNumber: formattedTable, date: new Date().toLocaleString('ru-RU') });
    }
  };

  const cancelPayment = useCallback(async () => {
    if (paymentMethodRef.current === 'card') {
      try {
        await fetch(`${SERVER_URL}${BASE_PATH}/api/sber/cancel`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kioskId: KIOSK_ID })
        });
      } catch (e) {}
    }
    if (pollingIntervalRef.current) clearInterval(pollingIntervalRef.current);
    navigateTo('menu');
    setIsCartModalOpen(true);
  }, [navigateTo]);

  // =========================================================
  // 💳 ЗАПУСК ОПЛАТЫ
  // =========================================================
  const startPayment = useCallback(
    async (methodOrEvent) => {
      if (!navigator.onLine || !socket.connected) {
        showKioskError({ errorCode: 'NO_INTERNET' }, { stayOnScreen: true });
        return;
      }

      const method = typeof methodOrEvent === 'string' ? methodOrEvent : 'card';
      setPaymentMethod(method);
      paymentMethodRef.current = method;
      paymentCancelledRef.current = false;
      setIsCartModalOpen(false);

      if (method === 'sbp') {
        navigateTo('sbp');
        setSbpQrString(null);

        try {
          const res = await fetch(`${SERVER_URL}${BASE_PATH}/api/alfa/generate-qr`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ amount: totalPrice, orderId: Date.now(), kioskId: KIOSK_ID })
          });
          const data = await res.json();

          if (data.success) {
            setSbpQrString(data.payload);
            pollingIntervalRef.current = setInterval(async () => {
              if (paymentCancelledRef.current) {
                clearInterval(pollingIntervalRef.current);
                return;
              }
              try {
                const statusRes = await fetch(`${SERVER_URL}${BASE_PATH}/api/alfa/status/${data.bankOrderId}`);
                const statusData = await statusRes.json();
                if (statusData.isPaid) {
                  clearInterval(pollingIntervalRef.current);
                  finalizeOrder(false);
                }
              } catch (err) {}
            }, 3000);
          } else {
            setSbpQrString(`https://qr.nspk.ru/TEST_MODE_SIMULATION`);
          }
        } catch (err) {
          setSbpQrString(`https://qr.nspk.ru/TEST_MODE_SIMULATION`);
        }
      } else {
        // ОПЛАТА КАРТОЙ (ОТПРАВЛЯЕМ ЛЁГКИЙ МАССИВ БЕЗ ФОТО)
        navigateTo('nfc');
        try {
          // 💡 Вычищаем фото перед отправкой на сервер и агент:
          const cleanItems = cart.map(i => ({
            id: i.id || i.originalId,
            name: i.name,
            price: Number(i.price) || 0,
            quantity: Number(i.quantity) || 1,
            size: i.size || ''
          }));

          const res = await fetch(`${SERVER_URL}${BASE_PATH}/api/sber/pay`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
              amount: totalPrice, 
              kioskId: KIOSK_ID,
              items: cleanItems // ✅ Весит 200 байт вместо 2 МБ!
            })
          });

          // 🛡 Безопасный разбор ответа (защита от "Unexpected token <")
          const rawText = await res.text();
          let data;
          try {
            data = JSON.parse(rawText);
          } catch (e) {
            throw new Error(`Ошибка сервера (${res.status}): ${rawText.slice(0, 80)}`);
          }

          if (paymentCancelledRef.current) return;

          if (data.success) {
            finalizeOrder(data.autoPrinted);
          } else {
            showKioskError(data, { fallbackTitle: 'Оплата не прошла', stayOnScreen: true });
          }
        } catch (err) {
          if (paymentCancelledRef.current) return;
          showKioskError(
            { errorCode: 'NO_CONNECTION', error: `Сервер кассы недоступен: ${err.message}` },
            { stayOnScreen: true }
          );
        }
      }
    },
    [navigateTo, totalPrice, cart, tableNumber, showKioskError] // eslint-disable-line
  );

  return {
    step,
    activeCategory,
    cart,
    isCartModalOpen,
    transition,
    tagsList,
    activeTag,
    tableNumber,
    setTableNumber,
    setStep,
    setActiveCategory: handleCategoryChange,
    setActiveTag,
    setIsCartModalOpen,
    addToCart,
    updateQuantity,
    handleStartOrder: (type = 'in_hall') => {
      if (!navigator.onLine || !socket.connected) {
        showKioskError({ errorCode: 'NO_INTERNET' }, { stayOnScreen: true });
        return;
      }
      setOrderType(type);
      navigateTo('menu');
    },
    startPayment,
    navigateTo,
    resetKiosk,
    clearCart,
    cancelPayment,
    menuItems: dynamicMenu,
    categories,
    filteredItems,
    totalPrice,
    lastOrderId,
    orderType,
    setOrderType,
    receiptData,
    printPaperReceipt,
    setPrintPaperReceipt,
    globalError,
    dismissGlobalError,
    printerWarning,
    clearPrinterWarning,
    sbpQrString,
    kioskId: KIOSK_ID,
    idleResetInSeconds,
    isOnline
  };
}