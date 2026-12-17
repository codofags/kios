import React, { useState, useEffect, useMemo } from 'react';
import {
  socket,
  KITCHEN_MONITORS,
  detectItemMonitor,
  getMskDateKeyFromDate,
  getOrderMskDateKey,
  formatDateKeyRu,
  getOrderAmount
} from './adminHelpers';
import AdminWarehouse from './AdminWarehouse';

// Импорт вынесенных вкладок
import AuthScreen from './components/admin/AuthScreen';
import KitchenTab from './components/admin/KitchenTab';
import ManualOrdersTab from './components/admin/ManualOrdersTab';
import MenuTab from './components/admin/MenuTab';
import AnalyticsTab from './components/admin/AnalyticsTab';
import StaffTab from './components/admin/StaffTab';
import CategoriesTab from './components/admin/CategoriesTab';
import HardwareTab from './components/admin/HardwareTab';
import KitchenLoadTestTab from './components/admin/KitchenLoadTestTab';

export default function AdminApp() {
  const [menuItems, setMenuItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [history, setHistory] = useState([]);
  const [agentLogs, setAgentLogs] = useState([]);
  const [warehouse, setWarehouse] = useState({ ingredients: [], recipes: {}, logs: [], manualOrders: [] });

  const [isAuthenticated, setIsAuthenticated] = useState(() => sessionStorage.getItem('dp_admin_auth') === 'true');
  const [userRole, setUserRole] = useState(() => sessionStorage.getItem('dp_user_role') || 'admin');
  const [currentEmployeeName, setCurrentEmployeeName] = useState(() => sessionStorage.getItem('dp_user_name') || 'Владелец');
  const [currentEmployeeId, setCurrentEmployeeId] = useState(() => sessionStorage.getItem('dp_user_id') || '');
  const [tempAccessUntil, setTempAccessUntil] = useState(() => Number(sessionStorage.getItem('dp_temp_until')) || null);

  const [activeTab, setActiveTab] = useState('kitchen_archive');
  const [activeCategoryFilter, setActiveCategoryFilter] = useState('Все');
  const [saved, setSaved] = useState(false);

  const [isShiftNameModalOpen, setIsShiftNameModalOpen] = useState(false);
  const [shiftNameInput, setShiftNameInput] = useState('');

  const [activeKitchenOrders, setActiveKitchenOrders] = useState([]);
  const [kitchenHistory, setKitchenHistory] = useState([]);
  const [employees, setEmployees] = useState([]);

  // 💡 Фильтр по КОНКРЕТНЫМ ДАТАМ ([] = показаны все даты)
  const [selectedDates, setSelectedDates] = useState([]);
  const [multiDateMode, setMultiDateMode] = useState(false);

  // Фильтры для вкладки Зоны кухни
  const [zoneSearch, setZoneSearch] = useState('');
  const [zoneMonitorFilter, setZoneMonitorFilter] = useState('all');

  const showSavedIndicator = () => {
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const hasTempElevatedAccess = useMemo(() => {
    if (userRole === 'admin') return true;
    if (!tempAccessUntil) return false;
    return Date.now() < Number(tempAccessUntil);
  }, [userRole, tempAccessUntil]);

  const [timeLeftMinutes, setTimeLeftMinutes] = useState(0);

  useEffect(() => {
    if (!tempAccessUntil || userRole === 'admin') return;

    const checkTime = () => {
      const diff = Number(tempAccessUntil) - Date.now();
      if (diff <= 0) {
        setTempAccessUntil(null);
        sessionStorage.removeItem('dp_temp_until');
        setActiveTab((prev) => (prev === 'warehouse' || prev === 'menu' || prev === 'kitchen_zones' ? 'kitchen_archive' : prev));
        alert('⌛ Время действия временных прав истекло.');
      } else {
        setTimeLeftMinutes(Math.ceil(diff / 60000));
      }
    };

    checkTime();
    const interval = setInterval(checkTime, 15000);
    return () => clearInterval(interval);
  }, [tempAccessUntil, userRole]);

  const loadKitchenHistory = () => {
    socket.emit('get_kitchen_history', (data) => {
      if (Array.isArray(data)) setKitchenHistory(data);
    });
  };

  useEffect(() => {
    socket.on('menu_updated', (m) => setMenuItems(m || []));
    socket.on('categories_updated', (c) => setCategories(c || []));
    socket.on('history_updated', (h) => setHistory(h || []));
    socket.on('agent_logs_history', (l) => setAgentLogs(l || []));
    socket.on('new_agent_log', (log) => setAgentLogs((prev) => [...prev, log].slice(-200)));
    socket.on('warehouse_updated', (w) => setWarehouse(w || { ingredients: [], recipes: {}, logs: [], manualOrders: [] }));
    socket.on('orders_updated', (live) => {
      setActiveKitchenOrders(live || []);
      loadKitchenHistory();
    });
    socket.on('order_status_updated', () => loadKitchenHistory());
    socket.on('kitchen_history_updated', (h) => {
      if (Array.isArray(h)) setKitchenHistory(h);
    });

    socket.on('employees_updated', (serverEmployees) => {
      setEmployees(serverEmployees || []);
      if (currentEmployeeId) {
        const me = (serverEmployees || []).find((e) => String(e.id) === String(currentEmployeeId));
        if (me && me.tempAccessUntil && Date.now() < Number(me.tempAccessUntil)) {
          setTempAccessUntil(me.tempAccessUntil);
          sessionStorage.setItem('dp_temp_until', String(me.tempAccessUntil));
        } else if (me && !me.tempAccessUntil && userRole !== 'admin') {
          setTempAccessUntil(null);
          sessionStorage.removeItem('dp_temp_until');
        }
      }
    });

    socket.emit('get_initial_data');
    socket.emit('get_warehouse_data');
    socket.emit('get_employees');
    loadKitchenHistory();

    return () => {
      socket.off('menu_updated');
      socket.off('categories_updated');
      socket.off('history_updated');
      socket.off('agent_logs_history');
      socket.off('new_agent_log');
      socket.off('warehouse_updated');
      socket.off('orders_updated');
      socket.off('order_status_updated');
      socket.off('kitchen_history_updated');
      socket.off('employees_updated');
    };
  }, [currentEmployeeId, userRole]);

  // 💡 Все уникальные конкретные даты, в которые были оплаты (от новых к старым)
  const availableDates = useMemo(() => {
    const map = new Map();
    (history || []).forEach((order) => {
      const key = getOrderMskDateKey(order);
      if (!key) return;
      const cur = map.get(key) || { key, count: 0, sum: 0 };
      cur.count += 1;
      cur.sum += getOrderAmount(order);
      map.set(key, cur);
    });
    return Array.from(map.values()).sort((a, b) => b.key.localeCompare(a.key));
  }, [history]);

  // 💡 Отфильтрованная строго по выбранным конкретным датам история
  const filteredHistory = useMemo(() => {
    if (!selectedDates || selectedDates.length === 0) return history || [];
    const selectedSet = new Set(selectedDates);
    return (history || []).filter((o) => selectedSet.has(getOrderMskDateKey(o)));
  }, [history, selectedDates]);

  const filteredRevenue = useMemo(
    () => filteredHistory.reduce((sum, o) => sum + getOrderAmount(o), 0),
    [filteredHistory]
  );

  const totalAllRevenue = useMemo(
    () => (history || []).reduce((sum, o) => sum + getOrderAmount(o), 0),
    [history]
  );

  const toggleDateChip = (dateKey) => {
    if (!dateKey) {
      setSelectedDates([]);
      return;
    }
    if (multiDateMode) {
      setSelectedDates((prev) =>
        prev.includes(dateKey) ? prev.filter((d) => d !== dateKey) : [...prev, dateKey]
      );
    } else {
      setSelectedDates((prev) =>
        prev.length === 1 && prev[0] === dateKey ? [] : [dateKey]
      );
    }
  };

  const todayKey = getMskDateKeyFromDate(new Date());
  const yesterdayKey = getMskDateKeyFromDate(new Date(Date.now() - 86400000));

  const formatDateChipLabel = (key) => {
    const ru = formatDateKeyRu(key);
    if (key === todayKey) return `Сегодня (${ru})`;
    if (key === yesterdayKey) return `Вчера (${ru})`;
    return ru;
  };

  const zoneCounts = useMemo(() => {
    const counts = { '1': 0, '2': 0, '3': 0, '4': 0 };
    menuItems.forEach((item) => {
      const mId = detectItemMonitor(item);
      if (counts[mId] !== undefined) counts[mId] += 1;
    });
    return counts;
  }, [menuItems]);

  const filteredZoneItems = useMemo(() => {
    const q = zoneSearch.trim().toLowerCase();
    return menuItems.filter((item) => {
      const effectiveMonitor = detectItemMonitor(item);
      if (zoneMonitorFilter !== 'all' && effectiveMonitor !== zoneMonitorFilter) return false;
      if (q && !(item.name || '').toLowerCase().includes(q) && !(item.category || '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [menuItems, zoneSearch, zoneMonitorFilter]);

  const handleAssignKitchenZone = (itemId, zoneId) => {
    const updatedMenu = menuItems.map((item) =>
      String(item.id) === String(itemId) ? { ...item, kitchenZone: zoneId } : item
    );
    setMenuItems(updatedMenu);
    socket.emit('update_menu', updatedMenu);
    showSavedIndicator();
  };

  const handleLogout = () => {
    sessionStorage.removeItem('dp_admin_auth');
    sessionStorage.removeItem('dp_user_role');
    sessionStorage.removeItem('dp_user_name');
    sessionStorage.removeItem('dp_user_id');
    sessionStorage.removeItem('dp_temp_until');
    setIsAuthenticated(false);
  };

  const handleConfirmShiftName = (e) => {
    e.preventDefault();
    const trimmed = shiftNameInput.trim();
    if (!trimmed) return alert('Пожалуйста, укажите ваше имя!');
    setCurrentEmployeeName(trimmed);
    sessionStorage.setItem('dp_user_name', trimmed);
    localStorage.setItem('last_cashier_name', trimmed);
    setIsShiftNameModalOpen(false);
  };

  const availableTabs = useMemo(() => {
    if (userRole === 'admin') {
      return [
        { id: 'kitchen_archive', label: '👨‍🍳 Заказы кухни', isLocked: false },
        { id: 'manual_orders', label: '🚚 Вне киоска и списания', isLocked: false },
        { id: 'warehouse', label: '📦 Склад и Техкарты', isLocked: false },
        { id: 'menu', label: '🍕 Меню и Цены', isLocked: false },
        { id: 'kitchen_zones', label: '🖥 Зоны кухни (М-1/2/3/4)', isLocked: false },
        { id: 'history', label: '📊 Выручка и Отчёты', isLocked: false },
        { id: 'staff', label: '👥 Сотрудники и PIN', isLocked: false },
        { id: 'categories', label: '📁 Категории', isLocked: false },
        { id: 'hardware', label: '🖨 Касса и Терминалы', isLocked: false },
        { id: 'load_tests', label: '🧪 Нагрузочные тесты', isLocked: false }
      ];
    }
    return [
      { id: 'kitchen_archive', label: '👨‍🍳 Заказы кухни', isLocked: false },
      { id: 'manual_orders', label: '🚚 Доставка ВК / Обеды', isLocked: false },
      {
        id: 'warehouse',
        label: hasTempElevatedAccess ? `📦 Склад (⏱ ${timeLeftMinutes}м)` : '🔒 Склад (Закрыт)',
        isLocked: !hasTempElevatedAccess
      },
      {
        id: 'menu',
        label: hasTempElevatedAccess ? `🍕 Меню/Фото (⏱ ${timeLeftMinutes}м)` : '🍕 Стоп-лист меню',
        isLocked: false
      },
      ...(hasTempElevatedAccess ? [{ id: 'kitchen_zones', label: `🖥 Зоны кухни (⏱ ${timeLeftMinutes}м)`, isLocked: false }] : []),
      { id: 'hardware', label: '💳 Сверка терминалов', isLocked: false }
    ];
  }, [userRole, hasTempElevatedAccess, timeLeftMinutes]);

  if (!isAuthenticated) {
    return (
      <AuthScreen
        onLoginSuccess={({ role, empName, empId, tempUntil }) => {
          setIsAuthenticated(true);
          setUserRole(role);
          setCurrentEmployeeName(empName);
          setCurrentEmployeeId(empId);
          setTempAccessUntil(tempUntil);
          if (role === 'staff' && (empName === 'Кассир' || empName === 'Общий вход')) {
            setIsShiftNameModalOpen(true);
          }
          setActiveTab('kitchen_archive');
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#0A1A12] text-white font-sans p-3 sm:p-6 lg:p-8 flex flex-col items-center overflow-y-auto custom-scrollbar pb-32 w-full">
      
      {saved && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 bg-emerald-500 text-white px-6 py-3 rounded-full font-bold shadow-lg z-50 animate-bounce">
          ✅ Сохранено!
        </div>
      )}

      {isShiftNameModalOpen && (
        <div className="fixed inset-0 z-[200] bg-black/90 backdrop-blur-md flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmShiftName}
            className="bg-[#112A1D] border border-emerald-500/40 rounded-3xl w-full max-w-sm p-6 shadow-2xl space-y-4"
          >
            <h3 className="text-xl font-black text-amber-400 text-center">👋 Кто заступает на смену?</h3>
            <p className="text-xs text-white/60 text-center">Выберите имя, чтобы система подписывала ваши операции:</p>

            {employees.filter((e) => !e.isSharedPin).length > 0 && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                {employees.filter((e) => !e.isSharedPin).map((emp) => (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => {
                      setCurrentEmployeeName(emp.name);
                      sessionStorage.setItem('dp_user_name', emp.name);
                      localStorage.setItem('last_cashier_name', emp.name);
                      setIsShiftNameModalOpen(false);
                    }}
                    className="bg-white/10 hover:bg-amber-400 hover:text-green-950 text-white font-bold py-2.5 px-3 rounded-xl text-xs transition cursor-pointer truncate touch-manipulation select-none"
                  >
                    👤 {emp.name}
                  </button>
                ))}
              </div>
            )}

            <div>
              <label className="text-[11px] text-white/50 uppercase font-bold block mb-1">Или впишите свое имя:</label>
              <input
                type="text"
                value={shiftNameInput}
                onChange={(e) => setShiftNameInput(e.target.value)}
                placeholder="Например: Екатерина"
                className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 text-white font-bold outline-none focus:border-amber-400 text-base sm:text-sm"
                autoFocus
              />
            </div>

            <button type="submit" className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-black py-3 rounded-2xl text-xs transition cursor-pointer shadow-lg">
              Начать смену
            </button>
          </form>
        </div>
      )}

      {/* ШАПКА */}
      <div className="w-full max-w-[2560px] flex items-center justify-between mb-4 flex-wrap gap-4 px-1">
        <div className="flex items-center gap-3 select-none group">
          <div className="w-12 h-12 bg-amber-400 text-green-950 font-black text-xl rounded-2xl flex items-center justify-center shadow-lg shrink-0">
            ДП
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-black text-white leading-tight">
              {userRole === 'admin' ? 'Управление пиццерией' : 'Рабочее место смены'}
            </h1>
            <div className="flex items-center gap-2 mt-1 flex-wrap">
              <span className={`px-2.5 py-0.5 rounded text-[11px] font-bold ${userRole === 'admin' ? 'bg-amber-400/20 text-amber-300' : 'bg-emerald-500/20 text-emerald-300'}`}>
                {userRole === 'admin' ? '👑 Владелец (Полный доступ)' : `👤 На смене: ${currentEmployeeName}`}
              </span>

              {userRole !== 'admin' && (hasTempElevatedAccess ? (
                <span className="bg-yellow-500/20 border border-yellow-500/40 text-yellow-300 px-2.5 py-0.5 rounded text-[11px] font-bold animate-pulse">
                  ⏱ Склад открыт ({timeLeftMinutes} мин.)
                </span>
              ) : (
                <span className="bg-white/5 border border-white/10 text-white/40 px-2 py-0.5 rounded text-[11px] font-bold">
                  🔒 Склад закрыт
                </span>
              ))}

              {userRole === 'staff' && (
                <button
                  onClick={() => { setShiftNameInput(currentEmployeeName); setIsShiftNameModalOpen(true); }}
                  className="text-[11px] text-white/40 hover:text-amber-300 underline cursor-pointer"
                >
                  сменить имя
                </button>
              )}
            </div>
          </div>
        </div>

        <button onClick={handleLogout} className="bg-white/5 hover:bg-red-500/20 text-white px-5 py-2.5 rounded-xl font-bold border border-white/10 hover:border-red-500 text-xs sm:text-sm transition cursor-pointer shrink-0">
          🚪 Выйти
        </button>
      </div>

      {/* НАВИГАЦИЯ */}
      <div className="w-full max-w-[2560px] flex gap-2 overflow-x-auto pb-3 mb-4 px-1 custom-scrollbar overscroll-contain">
        {availableTabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => {
              if (tab.isLocked) {
                alert('🔒 Доступ закрыт! Попросите владельца выдать временный доступ.');
                return;
              }
              setActiveTab(tab.id);
            }}
            className={`px-4 sm:px-5 py-2.5 sm:py-3 rounded-2xl font-black text-xs sm:text-sm whitespace-nowrap transition shrink-0 touch-manipulation select-none ${
              tab.isLocked
                ? 'bg-black/40 border border-white/5 text-white/30 cursor-not-allowed opacity-50'
                : activeTab === tab.id
                ? 'bg-gradient-to-r from-[#DFB972] to-[#ECCB85] text-[#123024] shadow-lg scale-102 cursor-pointer'
                : 'bg-[#112A1D] border border-white/10 text-white/70 hover:bg-white/10 cursor-pointer'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* КОНТЕНТ */}
      <div className="w-full max-w-[2560px] flex flex-col gap-6">
        
        {activeTab === 'kitchen_archive' && (
          <KitchenTab socket={socket} activeKitchenOrders={activeKitchenOrders} kitchenHistory={kitchenHistory} loadKitchenHistory={loadKitchenHistory} />
        )}

        {activeTab === 'manual_orders' && (
          <ManualOrdersTab socket={socket} menuItems={menuItems} categories={categories} warehouse={warehouse} currentEmployeeName={currentEmployeeName} userRole={userRole} showSavedIndicator={showSavedIndicator} />
        )}

        {activeTab === 'warehouse' && (
          hasTempElevatedAccess ? (
            <AdminWarehouse socket={socket} warehouse={warehouse} menuItems={menuItems} history={history} showSavedIndicator={showSavedIndicator} />
          ) : (
            <div className="bg-[#112A1D] border border-white/10 p-12 rounded-3xl text-center space-y-3">
              <div className="text-5xl">🔒</div>
              <h3 className="text-xl font-bold text-white">Доступ к складу закрыт</h3>
            </div>
          )
        )}

        {activeTab === 'menu' && (
          <div className="space-y-4">
            {userRole === 'admin' && (
              <div className="bg-[#112A1D] border border-emerald-500/30 rounded-2xl p-4 flex flex-wrap justify-between items-center gap-3">
                <div className="text-xs sm:text-sm text-white/80">
                  👨‍🍳 Распределение блюд по <b>4-м мониторам кухни</b> настраивается во вкладке «Зоны кухни»:
                </div>
                <button onClick={() => setActiveTab('kitchen_zones')} className="bg-amber-400 hover:bg-amber-300 text-green-950 font-black px-4 py-2 rounded-xl text-xs transition cursor-pointer">
                  🖥 Настроить зоны кухни (М-1 / М-2 / М-3 / М-4)
                </button>
              </div>
            )}
            <MenuTab socket={socket} menuItems={menuItems} setMenuItems={setMenuItems} categories={categories} hasTempElevatedAccess={hasTempElevatedAccess} userRole={userRole} showSavedIndicator={showSavedIndicator} />
          </div>
        )}

        {/* ВКЛАДКА: ЗОНЫ КУХНИ */}
        {activeTab === 'kitchen_zones' && (
          <div className="bg-[#112A1D] border border-emerald-500/30 rounded-3xl p-5 sm:p-6 shadow-2xl space-y-5">
            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 border-b border-white/10 pb-4">
              <div>
                <h2 className="text-2xl font-black text-amber-400">🖥 Зоны кухни (Мониторы 1–4)</h2>
                <p className="text-xs text-white/60 mt-1">
                  Нажмите на номер монитора напротив любого блюда, чтобы закрепить его за нужным цехом.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {KITCHEN_MONITORS.map((m) => (
                  <a key={m.id} href={`/pizza/zones?monitor=${m.id}`} target="_blank" rel="noreferrer" className="bg-black/40 hover:bg-white/10 border border-white/15 px-3 py-2 rounded-xl text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                    <span>{m.icon}</span><span>Открыть М-{m.id}</span>
                  </a>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              {KITCHEN_MONITORS.map((m) => (
                <div
                  key={m.id}
                  onClick={() => setZoneMonitorFilter(zoneMonitorFilter === m.id ? 'all' : m.id)}
                  className={`p-4 rounded-2xl border cursor-pointer transition ${zoneMonitorFilter === m.id ? 'bg-amber-400/15 border-amber-400 shadow-lg' : 'bg-black/30 border-white/10 hover:bg-black/40'}`}
                >
                  <div className="flex justify-between items-center">
                    <span className="text-2xl">{m.icon}</span>
                    <span className="font-mono font-black text-lg text-amber-300">{zoneCounts[m.id]} блюд</span>
                  </div>
                  <div className="font-black text-sm text-white mt-2">{m.title}</div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-3 items-center">
              <input
                type="text"
                placeholder="🔍 Поиск блюда или категории..."
                value={zoneSearch}
                onChange={(e) => setZoneSearch(e.target.value)}
                className="flex-1 min-w-[240px] bg-black/40 border border-white/10 focus:border-amber-400 rounded-xl px-4 py-2.5 text-sm text-white font-bold outline-none"
              />
              <div className="flex gap-2">
                <button onClick={() => setZoneMonitorFilter('all')} className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${zoneMonitorFilter === 'all' ? 'bg-amber-400 text-green-950' : 'bg-white/5 text-white/70'}`}>
                  Все ({menuItems.length})
                </button>
                {KITCHEN_MONITORS.map((m) => (
                  <button key={m.id} onClick={() => setZoneMonitorFilter(m.id)} className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${zoneMonitorFilter === m.id ? 'bg-amber-400 text-green-950' : 'bg-white/5 text-white/70'}`}>
                    {m.icon} М-{m.id}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[600px] overflow-y-auto pr-1 custom-scrollbar">
              {filteredZoneItems.map((item) => {
                const effectiveMonitor = detectItemMonitor(item);
                const isManual = ['1', '2', '3', '4'].includes(String(item.kitchenZone || ''));
                const monObj = KITCHEN_MONITORS.find((m) => m.id === effectiveMonitor) || KITCHEN_MONITORS[0];

                return (
                  <div key={item.id} className="bg-black/30 border border-white/10 p-3.5 rounded-2xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-sm text-white truncate">{item.name}</div>
                      <div className="text-[11px] text-white/50 flex items-center gap-2 mt-0.5">
                        <span>{item.category || 'Без категории'}</span>
                        <span>•</span>
                        <span className={isManual ? 'text-amber-300 font-bold' : 'text-emerald-300'}>
                          {monObj.icon} М-{monObj.id} ({isManual ? 'вручную' : 'авто'})
                        </span>
                      </div>
                    </div>

                    <div className="flex gap-1.5 shrink-0">
                      <button onClick={() => handleAssignKitchenZone(item.id, '')} className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition ${!isManual ? 'bg-emerald-600 text-white border-emerald-400' : 'bg-white/5 text-white/60 border-white/10 hover:bg-white/10'}`}>
                        Авто
                      </button>
                      {KITCHEN_MONITORS.map((m) => (
                        <button key={m.id} onClick={() => handleAssignKitchenZone(item.id, m.id)} className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black border cursor-pointer transition ${isManual && String(item.kitchenZone) === m.id ? 'bg-amber-400 text-green-950 border-amber-300' : 'bg-white/5 text-white/70 border-white/10 hover:bg-white/15'}`}>
                          {m.icon} {m.id}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 💡 ВКЛАДКА: ВЫРУЧКА И ОТЧЁТЫ С ФИЛЬТРОМ ПО КОНКРЕТНЫМ ДАТАМ */}
        {activeTab === 'history' && userRole === 'admin' && (
          <div className="space-y-4">
            <div className="bg-[#112A1D] border border-emerald-500/30 rounded-3xl p-4 sm:p-5 shadow-xl space-y-4">
              
              {/* Верхняя строка: статус и итоги */}
              <div className="flex flex-wrap justify-between items-center gap-3">
                <div className="flex items-center gap-2 text-sm font-black text-amber-400">
                  <span>📅</span>
                  <span>
                    Фильтр по конкретным датам:{' '}
                    <b className="text-white">
                      {selectedDates.length === 0
                        ? `Все даты (${availableDates.length} дн.)`
                        : selectedDates.map(formatDateKeyRu).join(', ')}
                    </b>
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="bg-black/40 border border-white/10 px-3 py-1.5 rounded-xl">
                    Выбрано: <b className="text-amber-300">{filteredRevenue.toLocaleString('ru-RU')} ₽</b> ({filteredHistory.length} зак.)
                  </span>
                  <span className="bg-black/40 border border-white/10 px-3 py-1.5 rounded-xl">
                    Всего за всё время: <b className="text-emerald-400">{totalAllRevenue.toLocaleString('ru-RU')} ₽</b> ({history.length} зак.)
                  </span>
                </div>
              </div>

              {/* Панель выбора конкретной даты (календарь + список из БД + мультивыбор) */}
              <div className="flex flex-wrap items-center gap-2.5 bg-black/25 p-3 rounded-2xl border border-white/5">
                <button
                  onClick={() => setSelectedDates([])}
                  className={`px-3.5 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                    selectedDates.length === 0
                      ? 'bg-amber-400 text-green-950 shadow-md'
                      : 'bg-white/5 border border-white/10 text-white/70 hover:bg-white/10'
                  }`}
                >
                  Все даты
                </button>

                {/* Выпадающий список всех дат (удобно когда дат много) */}
                <select
                  value={!multiDateMode && selectedDates.length === 1 ? selectedDates[0] : ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) setSelectedDates([]);
                    else setSelectedDates([val]);
                  }}
                  className="bg-black/50 border border-white/15 rounded-xl px-3 py-2 text-xs text-white font-bold outline-none focus:border-amber-400 cursor-pointer"
                >
                  <option value="" className="bg-green-950">-- Выбрать конкретную дату из списка ({availableDates.length}) --</option>
                  {availableDates.map((d) => (
                    <option key={d.key} value={d.key} className="bg-green-950">
                      {formatDateChipLabel(d.key)} — {d.count} зак. ({d.sum.toLocaleString('ru-RU')} ₽)
                    </option>
                  ))}
                </select>

                {/* Календарь конкретной даты */}
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-white/50">Календарь:</span>
                  <input
                    type="date"
                    value={selectedDates.length === 1 ? selectedDates[0] : ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) setSelectedDates([]);
                      else if (multiDateMode) {
                        setSelectedDates((prev) => (prev.includes(val) ? prev : [...prev, val]));
                      } else {
                        setSelectedDates([val]);
                      }
                    }}
                    className="bg-black/50 border border-white/15 rounded-xl px-3 py-1.5 text-xs text-white font-mono outline-none focus:border-amber-400 cursor-pointer"
                  />
                </div>

                {/* Чекбокс мультивыбора нескольких конкретных дат */}
                <label className="flex items-center gap-2 text-xs font-bold text-white/70 cursor-pointer ml-auto select-none">
                  <input
                    type="checkbox"
                    checked={multiDateMode}
                    onChange={(e) => setMultiDateMode(e.target.checked)}
                    className="w-4 h-4 accent-amber-400 cursor-pointer"
                  />
                  Выбрать несколько дат
                </label>
              </div>

              {/* Горизонтальная лента кликабельных конкретных дат */}
              {availableDates.length > 0 && (
                <div className="flex gap-2 overflow-x-auto pb-1 custom-scrollbar">
                  {availableDates.map((d) => {
                    const isSelected = selectedDates.includes(d.key);
                    return (
                      <button
                        key={d.key}
                        onClick={() => toggleDateChip(d.key)}
                        className={`shrink-0 px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center gap-2 ${
                          isSelected
                            ? 'bg-emerald-600 border-emerald-400 text-white shadow-md'
                            : 'bg-black/30 border-white/10 text-white/75 hover:bg-white/10'
                        }`}
                      >
                        <span>{formatDateChipLabel(d.key)}</span>
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${isSelected ? 'bg-black/30 text-amber-300' : 'bg-white/10 text-white/60'}`}>
                          {d.count} • {d.sum.toLocaleString('ru-RU')}₽
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <AnalyticsTab
              history={filteredHistory}
              socket={socket}
            />
          </div>
        )}

        {activeTab === 'staff' && userRole === 'admin' && (
          <StaffTab employees={employees} setEmployees={setEmployees} socket={socket} currentEmployeeName={currentEmployeeName} showSavedIndicator={showSavedIndicator} />
        )}

        {activeTab === 'categories' && userRole === 'admin' && (
          <CategoriesTab categories={categories} setCategories={setCategories} menuItems={menuItems} activeCategoryFilter={activeCategoryFilter} setActiveCategoryFilter={setActiveCategoryFilter} socket={socket} showSavedIndicator={showSavedIndicator} />
        )}

        {activeTab === 'hardware' && (
          <HardwareTab socket={socket} agentLogs={agentLogs} setAgentLogs={setAgentLogs} currentEmployeeName={currentEmployeeName} userRole={userRole} />
        )}

        {activeTab === 'load_tests' && userRole === 'admin' && <KitchenLoadTestTab />}

      </div>

    </div>
  );
}