import React, { useState, useMemo, useEffect } from 'react';

export default function AdminWarehouse({
  socket,
  warehouse = {},
  menuItems = [],
  history = [],
  showSavedIndicator
}) {
  // ========================================================
  // 1. СОСТОЯНИЯ ПОИСКА И ФИЛЬТРОВ
  // ========================================================
  const [ingredientSearch, setIngredientSearch] = useState('');
  const [ingredientFilter, setIngredientFilter] = useState('all'); // 'all' | 'low'
  
  const [recipeSearch, setRecipeSearch] = useState('');
  const [recipeFilter, setRecipeFilter] = useState('all'); // 'all' | 'empty' | 'configured'

  // 🔍 ЖИВОЙ ПОИСК И СОЗДАНИЕ ВНУТРИ ТЕХКАРТЫ
  const [recipeIngSearch, setRecipeIngSearch] = useState('');
  const [isIngSelectOpen, setIsIngSelectOpen] = useState(false);
  const [isCreatingInlineIng, setIsCreatingInlineIng] = useState(false);
  const [inlineIng, setInlineIng] = useState({ name: '', unit: 'г', costPerUnit: '', amount: '' });

  // ========================================================
  // 2. 📈 ГРАФИК И АНАЛИЗ РАСХОДА
  // ========================================================
  const [isAnalyticsOpen, setIsAnalyticsOpen] = useState(false);
  const [selectedAnalysisIngId, setSelectedAnalysisIngId] = useState('');
  const [analysisPeriod, setAnalysisPeriod] = useState('all');
  const [analysisData, setAnalysisData] = useState(null);
  const [isLoadingAnalysis, setIsLoadingAnalysis] = useState(false);

  // ========================================================
  // 3. ЖУРНАЛ СПИСАНИЙ (ПО БЛЮДАМ / СЫРЬЮ)
  // ========================================================
  const [logFilter, setLogFilter] = useState('all');
  const [logViewMode, setLogViewMode] = useState('dishes');
  const [expandedDishLogs, setExpandedDishLogs] = useState({});

  const toggleDishLogExpand = (key) => {
    setExpandedDishLogs(prev => ({ ...prev, [key]: !prev[key] }));
  };

  // ========================================================
  // 4. МОДАЛКИ (ТЕХКАРТЫ, РЕВИЗИИ, СПИСАНИЕ)
  // ========================================================
  const [recipeModal, setRecipeModal] = useState({ isOpen: false, item: null, recipe: [] });
  const [recipeForm, setRecipeForm] = useState({ ingredientId: '', amount: '' });

  const [isNewIngModalOpen, setIsNewIngModalOpen] = useState(false);
  const [newIngForm, setNewIngForm] = useState({ name: '', unit: 'г', stock: '', costPerUnit: '', minAlert: 500 });

  const [isAuditModalOpen, setIsAuditModalOpen] = useState(false);
  const [auditInputs, setAuditInputs] = useState({});
  const [auditComment, setAuditComment] = useState('Плановая ревизия');
  const [viewingAudit, setViewingAudit] = useState(null);

  const [isWriteoffModalOpen, setIsWriteoffModalOpen] = useState(false);
  const [writeoffMode, setWriteoffMode] = useState('dish');
  const [selectedDishId, setSelectedDishId] = useState('');
  const [writeoffForm, setWriteoffForm] = useState({ ingredientId: '', amount: '1', reason: '💥 Брак / Испорчено', comment: '' });

  const [editingCell, setEditingCell] = useState({ id: null, field: null });
  const [editVal, setEditVal] = useState('');

  // ========================================================
  // 5. ВЫЧИСЛЕНИЯ И ЗАПРОС АНАЛИТИКИ
  // ========================================================
  const sortedIngredients = useMemo(() => {
    return [...(warehouse.ingredients || [])].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  }, [warehouse.ingredients]);

  // 🔍 Фильтрация списка для выпадающего поиска внутри модалки техкарты
  const modalFilteredIngredients = useMemo(() => {
    const q = recipeIngSearch.trim().toLowerCase();
    if (!q) return sortedIngredients;
    return sortedIngredients.filter(i => (i.name || '').toLowerCase().includes(q));
  }, [sortedIngredients, recipeIngSearch]);

  const fetchAnalysis = (ingId, period) => {
    if (!ingId) return;
    setIsLoadingAnalysis(true);
    socket.emit('get_ingredient_consumption_analysis', { ingredientId: ingId, period }, (res) => {
      setIsLoadingAnalysis(false);
      if (res?.success) {
        setAnalysisData(res);
      } else {
        alert(res?.error || 'Ошибка загрузки аналитики');
      }
    });
  };

  const handleOpenAnalysisFor = (ingId) => {
    setSelectedAnalysisIngId(ingId);
    setIsAnalyticsOpen(true);
    fetchAnalysis(ingId, analysisPeriod);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    if (isAnalyticsOpen && selectedAnalysisIngId) {
      fetchAnalysis(selectedAnalysisIngId, analysisPeriod);
    }
  }, [analysisPeriod, selectedAnalysisIngId]);

  const filteredIngredients = useMemo(() => {
    let list = warehouse.ingredients || [];
    const query = ingredientSearch.trim().toLowerCase();
    if (query) list = list.filter(i => (i.name || '').toLowerCase().includes(query));
    if (ingredientFilter === 'low') list = list.filter(i => Number(i.stock) <= Number(i.minAlert || 0));
    return list;
  }, [warehouse.ingredients, ingredientSearch, ingredientFilter]);

  const filteredMenuItems = useMemo(() => {
    let list = menuItems || [];
    const query = recipeSearch.trim().toLowerCase();
    if (query) list = list.filter(i => (i.name || '').toLowerCase().includes(query));
    if (recipeFilter === 'empty') {
      list = list.filter(item => {
        const r = warehouse.recipes && warehouse.recipes[String(item.id)];
        return !r || r.length === 0;
      });
    } else if (recipeFilter === 'configured') {
      list = list.filter(item => {
        const r = warehouse.recipes && warehouse.recipes[String(item.id)];
        return r && r.length > 0;
      });
    }
    return list;
  }, [menuItems, warehouse.recipes, recipeSearch, recipeFilter]);

  const todayUsage = useMemo(() => {
    const todayStr = new Date().toLocaleDateString('ru-RU');
    const todayOrders = (history || []).filter(o => {
      const raw = o.timestamp || o.createdAt || o.date;
      return raw && new Date(raw).toLocaleDateString('ru-RU') === todayStr;
    });

    const usageMap = {};
    todayOrders.forEach(order => {
      const items = Array.isArray(order.items) ? order.items : [];
      items.forEach(item => {
        const recipe = (warehouse.recipes && warehouse.recipes[String(item.id || item.originalId)]) || [];
        const qty = Number(item.quantity) || 1;
        recipe.forEach(r => {
          const ing = (warehouse.ingredients || []).find(i => i.id === r.ingredientId);
          if (!usageMap[r.ingredientId]) {
            usageMap[r.ingredientId] = {
              name: ing?.name || 'Неизвестный продукт',
              unit: ing?.unit || 'г',
              amount: 0,
              costPerUnit: Number(ing?.costPerUnit) || 0
            };
          }
          usageMap[r.ingredientId].amount += (Number(r.amount) * qty);
        });
      });
    });

    return Object.values(usageMap).map(u => ({
      ...u,
      amount: Number(u.amount.toFixed(2)),
      totalCost: Math.round(u.amount * u.costPerUnit)
    })).sort((a, b) => b.totalCost - a.totalCost);
  }, [history, warehouse.recipes, warehouse.ingredients]);

  const totalTodayUsageCost = useMemo(() => todayUsage.reduce((s, i) => s + i.totalCost, 0), [todayUsage]);

  const writeoffLogs = useMemo(() => {
    const raw = (warehouse.logs || []).filter(l => l.type === 'writeoff');
    if (logFilter === 'staff') return raw.filter(l => l.reason?.includes('Обед') || l.reason?.includes('персонал'));
    if (logFilter === 'promo') return raw.filter(l => l.reason?.includes('Розыгрыш') || l.reason?.includes('маркетинг'));
    if (logFilter === 'waste') return raw.filter(l => l.reason?.includes('Брак') || l.reason?.includes('Испорчено'));
    return raw;
  }, [warehouse.logs, logFilter]);

  const totalLossRub = useMemo(() => writeoffLogs.reduce((s, l) => s + (l.lossRub || 0), 0), [writeoffLogs]);

  const groupedDishLogs = useMemo(() => {
    const groups = {};
    writeoffLogs.forEach(log => {
      let dishName = 'Ручное списание сырья';
      let quantity = 1;
      const commentText = log.comment || log.details || '';
      const match1 = commentText.match(/Блюдо:\s*(.*?)(?:\s*×\s*(\d+))?$/i);
      const match2 = commentText.match(/Списание блюда «(.*?)»\s*\((\d+)\s*шт\.\)/i);

      if (match2) {
        dishName = match2[1].trim();
        quantity = Number(match2[2]) || 1;
      } else if (match1) {
        dishName = match1[1].trim();
        quantity = match1[2] ? Number(match1[2]) : 1;
      } else if (log.dishName) {
        dishName = log.dishName;
        quantity = Number(log.dishQuantity) || 1;
      }

      const timeKey = log.timestamp ? Math.floor(new Date(log.timestamp).getTime() / 15000) : log.date;
      const groupKey = `${timeKey}_${log.reason}_${dishName}`;

      if (!groups[groupKey]) {
        groups[groupKey] = {
          key: groupKey,
          timestamp: log.timestamp || log.date,
          dishName,
          quantity,
          reason: log.reason || 'Списание',
          comment: commentText,
          totalCost: 0,
          rawLogs: []
        };
      }
      groups[groupKey].totalCost += Math.abs(Number(log.lossRub || log.cost || 0));
      groups[groupKey].rawLogs.push(log);
    });
    return Object.values(groups);
  }, [writeoffLogs]);

  const chartPoints = useMemo(() => {
    if (!analysisData || !analysisData.timeline || analysisData.timeline.length === 0) return [];
    
    const pointMap = new Map();
    const isHourly = analysisPeriod === 'today' || analysisPeriod === 'yesterday';

    analysisData.timeline.forEach(log => {
      if (!log.timestamp) return;
      const d = new Date(log.timestamp);
      if (isNaN(d.getTime())) return;

      const label = isHourly 
        ? `${d.getHours().toString().padStart(2, '0')}:00` 
        : `${d.getDate().toString().padStart(2, '0')}.${(d.getMonth() + 1).toString().padStart(2, '0')}`;

      const amt = Math.abs(Number(log.amount) || 0);
      pointMap.set(label, (pointMap.get(label) || 0) + amt);
    });

    return Array.from(pointMap.entries()).map(([label, amount]) => ({
      label,
      amount: Number(amount.toFixed(2))
    })).slice(-14);
  }, [analysisData, analysisPeriod]);

  const maxChartValue = useMemo(() => {
    if (chartPoints.length === 0) return 1;
    return Math.max(...chartPoints.map(p => p.amount), 1);
  }, [chartPoints]);

  // ========================================================
  // 6. ХЕНДЛЕРЫ
  // ========================================================
  const startEdit = (ing, field, currentVal) => {
    setEditingCell({ id: ing.id, field });
    setEditVal(currentVal ?? ing[field] ?? '');
  };

  const saveEdit = (ing) => {
    if (!editingCell.id) return;
    const field = editingCell.field;
    let val = editVal;
    if (field === 'stock' || field === 'costPerUnit' || field === 'minAlert') val = Number(val) || 0;
    else if (typeof val === 'string') val = val.trim();

    socket.emit('save_ingredient', { ...ing, [field]: val });
    setEditingCell({ id: null, field: null });
    if (showSavedIndicator) showSavedIndicator();
  };

  const handleQuickRestock = (ing) => {
    const amount = prompt(`Приход "${ing.name}" (${ing.unit}):`);
    if (amount && Number(amount) > 0) {
      socket.emit('warehouse_restock', { ingredientId: ing.id, amount: Number(amount) });
      if (showSavedIndicator) showSavedIndicator();
    }
  };

  const handleQuickWriteoff = (ing) => {
    const amount = prompt(`Списать "${ing.name}" (${ing.unit}):`);
    if (amount && Number(amount) > 0) {
      const reason = prompt('Причина списания (Брак, Просыпали, Обед, Проработка):', 'Брак / Порча');
      socket.emit('warehouse_writeoff', {
        ingredientId: ing.id,
        amount: Number(amount),
        reason: reason || 'Ручной расход',
        comment: `Быстрое списание из таблицы (${amount} ${ing.unit})`,
        author: 'Персонал'
      });
      if (showSavedIndicator) showSavedIndicator();
    }
  };

  // Быстрое создание нового сырья прямо из окна техкарты
  const handleCreateAndAddInline = (e) => {
    e.preventDefault();
    if (!inlineIng.name.trim()) return alert('Введите название ингредиента!');
    if (!inlineIng.amount) return alert('Укажите расход в блюде!');

    const newId = `ing_${Date.now()}`;
    const newName = inlineIng.name.trim();
    const newUnit = inlineIng.unit || 'г';
    const newCost = Number(inlineIng.costPerUnit) || 0;
    const recipeAmount = Number(inlineIng.amount);

    socket.emit('save_ingredient', {
      id: newId,
      name: newName,
      unit: newUnit,
      stock: 0,
      costPerUnit: newCost,
      minAlert: 500
    });

    setRecipeModal(prev => ({
      ...prev,
      recipe: [
        ...prev.recipe,
        { ingredientId: newId, amount: recipeAmount, tempName: newName, tempUnit: newUnit }
      ]
    }));

    setInlineIng({ name: '', unit: 'г', costPerUnit: '', amount: '' });
    setRecipeIngSearch('');
    setIsIngSelectOpen(false);
    setIsCreatingInlineIng(false);
    if (showSavedIndicator) showSavedIndicator();
  };

  return (
    <div className="space-y-6">
      
      {/* 1. ШАПКА СКЛАДА */}
      <div className="bg-[#112A1D] border border-white/10 p-6 rounded-3xl flex justify-between items-center flex-wrap gap-4 shadow-xl">
        <div>
          <h2 className="text-xl font-black text-amber-400">📦 Складской учёт и инвентаризация</h2>
          <p className="text-xs text-white/60 mt-1">
            Кликните по названию, остатку или цене в таблице для быстрого изменения.
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <button
            onClick={() => {
              if (warehouse.ingredients && warehouse.ingredients.length > 0) {
                handleOpenAnalysisFor(warehouse.ingredients[0].id);
              } else {
                alert('Сначала добавьте сырье на склад');
              }
            }}
            className="bg-amber-400 hover:bg-amber-300 text-green-950 px-5 py-2.5 rounded-xl font-black text-xs shadow-lg active:scale-95 transition flex items-center gap-2 cursor-pointer touch-manipulation select-none"
          >
            <span>📈</span> График и аудит расхода
          </button>

          <button
            onClick={() => {
              const initial = {};
              (warehouse.ingredients || []).forEach(ing => { initial[ing.id] = ing.stock; });
              setAuditInputs(initial);
              setIsAuditModalOpen(true);
            }}
            className="bg-emerald-600 hover:bg-emerald-500 text-white px-5 py-2.5 rounded-xl font-black text-xs shadow-lg active:scale-95 transition flex items-center gap-2 cursor-pointer touch-manipulation select-none"
          >
            <span>📋</span> Провести ревизию
          </button>

          <button
            onClick={() => setIsWriteoffModalOpen(true)}
            className="bg-red-500/20 hover:bg-red-500/30 text-red-300 border border-red-500/40 px-4 py-2.5 rounded-xl font-black text-xs active:scale-95 transition cursor-pointer touch-manipulation select-none"
          >
            − Списание / Брак
          </button>

          <button
            onClick={() => setIsNewIngModalOpen(true)}
            className="bg-white/10 hover:bg-white/20 text-white px-4 py-2.5 rounded-xl font-black text-xs active:scale-95 transition cursor-pointer shadow-lg touch-manipulation select-none"
          >
            + Новый ингредиент
          </button>
        </div>
      </div>

      {/* 2. 📈 ГРАФИК И АНАЛИЗ РАСХОДА СЫРЬЯ */}
      {isAnalyticsOpen && (
        <div className="bg-[#112A1D] border-2 border-amber-400/50 rounded-3xl p-6 shadow-2xl space-y-5 animate-fadeIn">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-white/10 pb-4">
            <div>
              <div className="flex items-center gap-3">
                <span className="text-2xl">📈</span>
                <h3 className="text-xl font-black text-amber-400">
                  Анализ и график расхода сырья
                </h3>
                {isLoadingAnalysis && <span className="text-xs text-white/50 animate-pulse">Загрузка...</span>}
              </div>
              <p className="text-xs text-white/50 mt-0.5">
                Поминутное отслеживание: где, сколько и по каким чекам было списано
              </p>
            </div>

            <div className="flex items-center gap-3 flex-wrap w-full md:w-auto">
              <select
                value={selectedAnalysisIngId}
                onChange={(e) => setSelectedAnalysisIngId(e.target.value)}
                className="bg-black/60 border border-amber-400/40 text-amber-300 font-bold rounded-xl px-3 py-2 text-xs outline-none cursor-pointer"
              >
                {sortedIngredients.map(ing => (
                  <option key={ing.id} value={ing.id} className="bg-green-950 text-white">
                    {ing.name} ({ing.stock} {ing.unit})
                  </option>
                ))}
              </select>

              <div className="flex bg-black/40 p-1 rounded-xl border border-white/10">
                {[
                  { id: 'today', label: 'Сегодня' },
                  { id: 'yesterday', label: 'Вчера' },
                  { id: 'week', label: '7 дней' },
                  { id: 'all', label: 'Всё время' }
                ].map(p => (
                  <button
                    key={p.id}
                    onClick={() => setAnalysisPeriod(p.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer touch-manipulation select-none ${
                      analysisPeriod === p.id ? 'bg-amber-400 text-green-950 shadow' : 'text-white/60 hover:text-white'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <button
                onClick={() => setIsAnalyticsOpen(false)}
                className="bg-white/10 hover:bg-white/20 text-white px-3 py-2 rounded-xl text-xs font-bold cursor-pointer"
              >
                ✕ Закрыть
              </button>
            </div>
          </div>

          {analysisData && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="bg-black/40 border border-white/10 p-3.5 rounded-2xl">
                  <div className="text-[10px] text-white/50 uppercase font-bold">Списано за период</div>
                  <div className="text-xl font-black text-amber-300 font-mono mt-0.5">
                    {analysisData.totalDeducted >= 1000 && analysisData.ingredient.unit === 'г'
                      ? `${(analysisData.totalDeducted / 1000).toFixed(2)} кг`
                      : `${analysisData.totalDeducted} ${analysisData.ingredient.unit}`}
                  </div>
                </div>

                <div className="bg-black/40 border border-white/10 p-3.5 rounded-2xl">
                  <div className="text-[10px] text-white/50 uppercase font-bold">Ущерб по себестоимости</div>
                  <div className="text-xl font-black text-red-400 font-mono mt-0.5">
                    −{analysisData.totalLossRub.toLocaleString('ru-RU')} ₽
                  </div>
                </div>

                <div className="bg-black/40 border border-white/10 p-3.5 rounded-2xl">
                  <div className="text-[10px] text-white/50 uppercase font-bold">Текущий остаток</div>
                  <div className="text-xl font-black text-emerald-400 font-mono mt-0.5">
                    {analysisData.ingredient.currentStock} {analysisData.ingredient.unit}
                  </div>
                </div>

                <div className="bg-black/40 border border-white/10 p-3.5 rounded-2xl">
                  <div className="text-[10px] text-white/50 uppercase font-bold">Операций списания</div>
                  <div className="text-xl font-black text-white font-mono mt-0.5">
                    {analysisData.operationsCount} шт.
                  </div>
                </div>
              </div>

              {analysisData.anomalies && analysisData.anomalies.length > 0 && (
                <div className="bg-red-500/15 border border-red-500/40 p-4 rounded-2xl space-y-2">
                  <div className="text-xs font-black text-red-300 uppercase flex items-center gap-2">
                    <span>🚨</span> Обнаружены подозрительные списания:
                  </div>
                  {analysisData.anomalies.map((anom, aIdx) => (
                    <div key={aIdx} className="text-xs text-red-200 flex items-center justify-between">
                      <span>• {anom.text}</span>
                      <span className="text-[10px] opacity-70 font-mono">
                        {anom.timestamp ? new Date(anom.timestamp).toLocaleTimeString('ru-RU') : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Столбиковый SVG график */}
              <div className="bg-black/50 border border-white/10 p-5 rounded-2xl space-y-3">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <span>📊</span> Динамика списания ({analysisPeriod === 'today' || analysisPeriod === 'yesterday' ? 'по часам' : 'по дням'})
                  </span>
                  <span className="text-white/40 font-mono">
                    Пик: {maxChartValue} {analysisData.ingredient.unit}
                  </span>
                </div>

                {chartPoints.length === 0 ? (
                  <div className="text-center py-10 text-white/30 italic">
                    За выбранный период операций списания не зафиксировано.
                  </div>
                ) : (
                  <div className="h-44 flex items-end gap-2 pt-6 pb-2 px-2 overflow-x-auto overscroll-contain custom-scrollbar">
                    {chartPoints.map((pt, idx) => {
                      const heightPercent = Math.max(10, Math.round((pt.amount / maxChartValue) * 100));

                      return (
                        <div key={idx} className="flex-1 min-w-[36px] flex flex-col items-center gap-1 group relative">
                          <div className="absolute -top-7 bg-amber-400 text-green-950 font-mono font-black text-[10px] px-1.5 py-0.5 rounded shadow opacity-0 group-hover:opacity-100 transition pointer-events-none whitespace-nowrap z-20">
                            {pt.amount} {analysisData.ingredient.unit}
                          </div>
                          <div 
                            style={{ height: `${heightPercent}%` }}
                            className="w-full bg-gradient-to-t from-emerald-600 via-amber-400 to-yellow-300 rounded-t-lg transition-all group-hover:brightness-125"
                          />
                          <span className="text-[10px] text-white/50 font-mono mt-1">
                            {pt.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Разбивка по блюдам и каналам */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-black/40 border border-white/10 p-4 rounded-2xl space-y-3">
                  <h4 className="text-xs font-bold text-amber-400 uppercase tracking-wider">
                    🍕 Куда ушло сырье (по блюдам):
                  </h4>
                  {analysisData.byDish.length === 0 ? (
                    <div className="text-xs text-white/30 italic py-4 text-center">Нет списаний по блюдам</div>
                  ) : (
                    <div className="space-y-2 max-h-48 overflow-y-auto overscroll-contain pr-1 custom-scrollbar">
                      {analysisData.byDish.map((dish, dIdx) => {
                        const percent = analysisData.totalDeducted > 0 
                          ? Math.round((dish.amount / analysisData.totalDeducted) * 100) 
                          : 0;

                        return (
                          <div key={dIdx} className="space-y-1">
                            <div className="flex justify-between text-xs">
                              <span className="font-bold text-white truncate max-w-[180px]">
                                {dish.dishName}
                              </span>
                              <span className="font-mono text-amber-300">
                                {dish.amount} {analysisData.ingredient.unit} ({percent}%)
                              </span>
                            </div>
                            <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                              <div 
                                style={{ width: `${percent}%` }} 
                                className="h-full bg-gradient-to-r from-amber-400 to-yellow-500 rounded-full"
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="bg-black/40 border border-white/10 p-4 rounded-2xl space-y-3">
                  <h4 className="text-xs font-bold text-emerald-400 uppercase tracking-wider">
                    🚚 Источники списания (Каналы):
                  </h4>
                  {analysisData.bySource.length === 0 ? (
                    <div className="text-xs text-white/30 italic py-4 text-center">Нет данных</div>
                  ) : (
                    <div className="space-y-2 max-h-48 overflow-y-auto overscroll-contain pr-1 custom-scrollbar">
                      {analysisData.bySource.map((src, sIdx) => (
                        <div key={sIdx} className="flex justify-between items-center bg-white/5 px-3 py-2 rounded-xl text-xs">
                          <span className="font-bold text-white">{src.source}</span>
                          <span className="font-mono font-black text-amber-300">
                            {src.amount} {analysisData.ingredient.unit}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

            </div>
          )}
        </div>
      )}

      {/* 3. ТАБЛИЦА ТЕКУЩИХ ОСТАТКОВ С КНОПКОЙ «ГРАФИК» */}
      <div className="bg-[#112A1D] border border-white/10 rounded-3xl p-6 shadow-xl space-y-4">
        <div className="flex justify-between items-center flex-wrap gap-3 pb-2 border-b border-white/10">
          <div className="relative flex-1 min-w-[260px] max-w-md">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/40 text-xs">🔍</span>
            <input
              type="text"
              placeholder="Поиск ингредиента (например: Сыр, Мука, Курица)..."
              value={ingredientSearch}
              onChange={e => setIngredientSearch(e.target.value)}
              className="w-full bg-black/40 border border-white/10 focus:border-amber-400 rounded-xl pl-9 pr-8 py-2 text-base sm:text-xs text-white font-bold outline-none"
            />
            {ingredientSearch && (
              <button 
                onClick={() => setIngredientSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white text-xs cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setIngredientFilter('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer touch-manipulation select-none ${
                ingredientFilter === 'all' ? 'bg-amber-400 text-green-950 shadow-md' : 'bg-white/5 text-white/60 hover:bg-white/10'
              }`}
            >
              Все ({(warehouse.ingredients || []).length})
            </button>
            <button
              onClick={() => setIngredientFilter('low')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 touch-manipulation select-none ${
                ingredientFilter === 'low' ? 'bg-red-500 text-white shadow-md' : 'bg-white/5 text-red-300 border border-red-500/20 hover:bg-red-500/20'
              }`}
            >
              <span>⚠️</span> Мало ({(warehouse.ingredients || []).filter(i => Number(i.stock) <= Number(i.minAlert || 0)).length})
            </button>
          </div>
        </div>

        <div className="overflow-x-auto overscroll-contain">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-white/10 text-white/50 uppercase text-xs">
              <tr>
                <th className="py-3 px-3">Ингредиент</th>
                <th className="py-3 px-3">Фактический остаток</th>
                <th className="py-3 px-3">Статус</th>
                <th className="py-3 px-3">Себестоимость</th>
                <th className="py-3 px-3">Мин. порог</th>
                <th className="py-3 px-3 text-right">Операции</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filteredIngredients.length === 0 ? (
                <tr>
                  <td colSpan="6" className="text-center py-8 text-white/30 italic">
                    {ingredientSearch ? `По запросу «${ingredientSearch}» ничего не найдено.` : 'На складе нет ингредиентов.'}
                  </td>
                </tr>
              ) : (
                filteredIngredients.map(ing => {
                  const isLow = Number(ing.stock) <= Number(ing.minAlert || 0);

                  return (
                    <tr key={ing.id} className="hover:bg-white/5 transition">
                      <td className="py-3 px-3">
                        {editingCell.id === ing.id && editingCell.field === 'name' ? (
                          <input
                            autoFocus
                            type="text"
                            value={editVal}
                            onChange={e => setEditVal(e.target.value)}
                            onBlur={() => saveEdit(ing)}
                            className="bg-black/70 border border-amber-400 rounded-lg px-2 py-1 text-white font-bold outline-none text-base sm:text-sm"
                          />
                        ) : (
                          <div onClick={() => startEdit(ing, 'name', ing.name)} className="cursor-pointer group flex items-center gap-1.5 py-1">
                            <span className="font-bold text-white group-hover:text-amber-300">{ing.name}</span>
                            <span className="opacity-0 group-hover:opacity-100 text-[10px] text-amber-400">✏️</span>
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2">
                          {editingCell.id === ing.id && editingCell.field === 'stock' ? (
                            <input
                              autoFocus
                              type="number"
                              step="any"
                              value={editVal}
                              onChange={e => setEditVal(e.target.value)}
                              onBlur={() => saveEdit(ing)}
                              className="bg-black/70 border border-amber-400 rounded-lg px-2 py-1 text-amber-300 font-mono font-black outline-none w-24 text-base sm:text-sm"
                            />
                          ) : (
                            <div onClick={() => startEdit(ing, 'stock', ing.stock)} className="cursor-pointer group flex items-center gap-1 py-1">
                              <span className="font-mono font-black text-amber-300 text-base group-hover:underline">
                                {ing.unit === 'г' && ing.stock >= 1000 
                                  ? `${(ing.stock / 1000).toFixed(2)} кг (${ing.stock} г)` 
                                  : ing.stock}
                              </span>
                              <span className="opacity-0 group-hover:opacity-100 text-[10px] text-amber-400">✏️</span>
                            </div>
                          )}

                          <select
                            value={ing.unit || 'г'}
                            onChange={(e) => socket.emit('save_ingredient', { ...ing, unit: e.target.value })}
                            className="bg-black/50 border border-white/10 hover:border-amber-400 text-amber-300 font-bold text-xs rounded-lg px-1.5 py-0.5 outline-none cursor-pointer"
                          >
                            <option value="г">г</option>
                            <option value="шт">шт</option>
                            <option value="мл">мл</option>
                            <option value="кг">кг</option>
                            <option value="л">л</option>
                          </select>
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <span className={`px-2.5 py-1 rounded-lg text-xs font-bold ${isLow ? 'bg-red-500/20 text-red-300 border border-red-500/30 animate-pulse' : 'bg-emerald-500/20 text-emerald-300'}`}>
                          {isLow ? '⚠️ Мало' : 'В норме'}
                        </span>
                      </td>

                      <td className="py-3 px-3">
                        <span className="font-mono text-xs text-white/80">
                          {ing.costPerUnit} ₽ / {ing.unit}
                        </span>
                      </td>

                      <td className="py-3 px-3">
                        <span className="text-white/50 font-mono text-xs">
                          {ing.minAlert || 500} {ing.unit}
                        </span>
                      </td>

                      <td className="py-3 px-3 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          onClick={() => handleOpenAnalysisFor(ing.id)}
                          className="bg-amber-400 hover:bg-amber-300 text-green-950 px-2.5 py-1.5 rounded-lg text-xs font-black cursor-pointer transition shadow-sm touch-manipulation select-none"
                          title="Посмотреть график расхода и списаний"
                        >
                          📈 График
                        </button>

                        <button
                          onClick={() => handleQuickRestock(ing)}
                          className="bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition active:scale-95 shadow-sm touch-manipulation select-none"
                        >
                          + Приход
                        </button>

                        <button
                          onClick={() => handleQuickWriteoff(ing)}
                          className="bg-red-500/20 hover:bg-red-500/40 text-red-300 border border-red-500/30 px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition active:scale-95 touch-manipulation select-none"
                        >
                          − Расход
                        </button>

                        <button
                          onClick={() => {
                            if (window.confirm(`Удалить "${ing.name}"?`)) {
                              socket.emit('delete_ingredient', ing.id);
                              if (showSavedIndicator) showSavedIndicator();
                            }
                          }}
                          className="text-white/30 hover:text-red-400 px-2 py-1 text-sm font-bold cursor-pointer transition touch-manipulation select-none"
                        >
                          🗑
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. РАСХОД СЫРЬЯ ЗА СЕГОДНЯ */}
      <div className="bg-[#112A1D] border border-emerald-500/30 rounded-3xl p-6 shadow-xl space-y-4">
        <div className="flex justify-between items-center flex-wrap gap-2">
          <div>
            <h3 className="text-lg font-black text-amber-400 flex items-center gap-2">
              <span>📉</span> Расход сырья по продажам за сегодня
            </h3>
            <p className="text-xs text-white/50">Автоматический расчёт на основе чеков</p>
          </div>
          <span className="bg-emerald-500/20 text-emerald-300 font-bold text-xs px-3 py-1.5 rounded-xl font-mono">
            Потрачено сырья на: ~{totalTodayUsageCost.toLocaleString('ru-RU')} ₽
          </span>
        </div>

        {todayUsage.length === 0 ? (
          <div className="text-center py-6 text-white/30 italic">
            Сегодня продаж ещё не было или у проданных блюд не заданы техкарты.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 max-h-64 overflow-y-auto overscroll-contain custom-scrollbar pr-1">
            {todayUsage.map((u, idx) => (
              <div key={idx} className="bg-black/30 border border-white/5 rounded-2xl p-3 flex justify-between items-center">
                <div className="min-w-0 pr-2">
                  <div className="font-bold text-xs text-white truncate">{u.name}</div>
                  <div className="text-[10px] text-white/40">~{u.totalCost} ₽ по себестоимости</div>
                </div>
                <div className="text-right shrink-0">
                  <span className="font-mono font-black text-amber-300 text-sm">
                    {u.amount >= 1000 && u.unit === 'г' ? `${(u.amount / 1000).toFixed(2)} кг` : `${u.amount} ${u.unit}`}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 5. ЖУРНАЛ СПИСАНИЙ */}
      <div className="bg-[#112A1D] border border-white/10 rounded-3xl p-6 shadow-xl space-y-4">
        <div className="flex justify-between items-center flex-wrap gap-4">
          <div>
            <h3 className="text-lg font-black text-amber-400 flex items-center gap-2">
              <span>📋</span> Журнал списаний сырья и питания
            </h3>
            <p className="text-xs text-white/50">Фиксация обедов, розыгрышей, брака и порчи</p>
          </div>

          <div className="flex items-center gap-3">
            <div className="bg-red-500/10 border border-red-500/30 px-4 py-2 rounded-2xl text-right">
              <div className="text-[10px] text-red-300 uppercase font-bold">Ущерб по выборке</div>
              <div className="text-xl font-black text-red-400">{totalLossRub.toLocaleString('ru-RU')} ₽</div>
            </div>
          </div>
        </div>

        <div className="flex justify-between items-center flex-wrap gap-3 pt-1 border-t border-white/5">
          <div className="flex bg-black/40 p-1 rounded-2xl border border-white/10">
            <button
              onClick={() => setLogViewMode('dishes')}
              className={`px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer touch-manipulation select-none ${
                logViewMode === 'dishes' ? 'bg-amber-400 text-green-950 shadow-lg' : 'text-white/60 hover:text-white'
              }`}
            >
              🍕 По готовым блюдам
            </button>
            <button
              onClick={() => setLogViewMode('ingredients')}
              className={`px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer touch-manipulation select-none ${
                logViewMode === 'ingredients' ? 'bg-amber-400 text-green-950 shadow-lg' : 'text-white/60 hover:text-white'
              }`}
            >
              🧀 По сырью (ингредиентам)
            </button>
          </div>
        </div>

        <div className="max-h-96 overflow-y-auto overscroll-contain custom-scrollbar pr-1">
          {writeoffLogs.length === 0 ? (
            <div className="text-center py-8 text-white/30 italic">В этой категории записей нет.</div>
          ) : logViewMode === 'dishes' ? (
            <div className="space-y-2.5">
              {groupedDishLogs.map(item => {
                const isExpanded = !!expandedDishLogs[item.key];
                const dateStr = item.timestamp ? new Date(item.timestamp).toLocaleString('ru-RU', {
                  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'
                }) : '—';

                return (
                  <div key={item.key} className="bg-black/30 border border-white/10 hover:border-white/20 rounded-2xl overflow-hidden transition">
                    <div 
                      onClick={() => toggleDishLogExpand(item.key)}
                      className="p-3.5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 cursor-pointer select-none hover:bg-white/5"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-amber-400 font-bold text-xs">{isExpanded ? '▼' : '▶'}</span>
                          <span className="font-black text-sm text-white">{item.dishName}</span>
                          <span className="bg-amber-400/20 text-amber-300 font-mono font-black text-xs px-2 py-0.5 rounded-lg">
                            {item.quantity} шт.
                          </span>
                          <span className="bg-white/10 text-white/70 px-2 py-0.5 rounded text-[10px] font-bold">
                            {item.reason}
                          </span>
                        </div>
                        <div className="text-xs text-white/50 flex items-center gap-2">
                          <span>{dateStr}</span>
                          <span>•</span>
                          <span className="truncate">{item.comment}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-4 self-end sm:self-center shrink-0">
                        <span className="font-mono font-black text-base text-red-400 whitespace-nowrap">
                          −{Math.round(item.totalCost)} ₽
                        </span>
                        <span className="text-xs text-white/40 hover:text-white underline">
                          {isExpanded ? 'Скрыть сырьё' : `Состав (${item.rawLogs.length})`}
                        </span>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="bg-black/60 px-5 py-3 border-t border-white/5 space-y-1.5">
                        {item.rawLogs.map((raw, rIdx) => (
                          <div key={rIdx} className="flex justify-between items-center text-xs py-1 border-b border-white/5 last:border-none">
                            <span className="text-white/80 font-medium flex items-center gap-2">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                              {raw.ingredientName}
                            </span>
                            <div className="flex items-center gap-4 font-mono">
                              <span className="text-amber-300 font-bold">{Math.abs(raw.amount)} {raw.unit}</span>
                              <span className="text-red-400">−{raw.lossRub || 0} ₽</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 text-white/50 uppercase">
                <tr>
                  <th className="py-2.5 px-3">Дата</th>
                  <th className="py-2.5 px-3">Ингредиент</th>
                  <th className="py-2.5 px-3">Кол-во</th>
                  <th className="py-2.5 px-3">Категория</th>
                  <th className="py-2.5 px-3">Комментарий / Детали</th>
                  <th className="py-2.5 px-3 text-right">Сумма</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {writeoffLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-white/5">
                    <td className="py-2.5 px-3 text-white/60 font-mono">
                      {new Date(log.timestamp).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td className="py-2.5 px-3 font-bold text-white">{log.ingredientName}</td>
                    <td className="py-2.5 px-3 font-mono font-bold text-amber-300">{Math.abs(log.amount)} {log.unit}</td>
                    <td className="py-2.5 px-3 text-white/80">{log.reason || 'Списание'}</td>
                    <td className="py-2.5 px-3 text-white/80">{log.comment || '—'}</td>
                    <td className="py-2.5 px-3 text-right font-black text-red-400">−{log.lossRub || 0} ₽</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* 6. ТЕХКАРТЫ БЛЮД (С ПОИСКОМ БЛЮД) */}
      <div className="bg-[#112A1D] border border-white/10 rounded-3xl p-6 shadow-xl space-y-4">
        <div className="flex justify-between items-center flex-wrap gap-4 pb-2 border-b border-white/10">
          <div>
            <h3 className="text-lg font-black text-amber-400 flex items-center gap-2">
              <span>🍕</span> Техкарты блюд (Списание по рецепту)
            </h3>
            <p className="text-xs text-white/50">Граммовки сырья для каждого блюда</p>
          </div>

          <div className="relative min-w-[220px]">
            <input
              type="text"
              placeholder="Поиск блюда..."
              value={recipeSearch}
              onChange={e => setRecipeSearch(e.target.value)}
              className="bg-black/40 border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white font-bold outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredMenuItems.map(item => {
            const recipe = (warehouse.recipes && warehouse.recipes[String(item.id)]) || [];
            return (
              <div key={item.id} className="bg-black/30 p-3.5 rounded-2xl border border-white/10 flex justify-between items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-sm text-white truncate">{item.name}</div>
                  <div className="text-[10px] text-white/40 mt-0.5">{recipe.length} ингр. в рецепте</div>
                </div>
                <button
                  onClick={() => {
                    setRecipeModal({ isOpen: true, item, recipe: [...recipe] });
                    setRecipeForm({ ingredientId: '', amount: '' });
                    setRecipeIngSearch('');
                    setIsIngSelectOpen(false);
                    setIsCreatingInlineIng(false);
                  }}
                  className="bg-white/10 hover:bg-white/20 text-amber-300 px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer"
                >
                  Состав
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* ========================================================
          МОДАЛКА ТЕХКАРТЫ БЛЮДА С ЖИВЫМ ПОИСКОМ И ДОБАВЛЕНИЕМ
      ======================================================== */}
      {recipeModal.isOpen && (
        <div className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#112A1D] border border-emerald-500/40 rounded-3xl w-full max-w-lg shadow-2xl flex flex-col max-h-[90vh]">
            <div className="flex justify-between items-center p-5 border-b border-white/10 shrink-0">
              <div>
                <h3 className="text-xl font-black text-amber-400">Техкарта блюда</h3>
                <p className="text-sm text-white/70">{recipeModal.item?.name}</p>
              </div>
              <button 
                onClick={() => {
                  setRecipeModal({ isOpen: false, item: null, recipe: [] });
                  setIsCreatingInlineIng(false);
                  setIsIngSelectOpen(false);
                }} 
                className="text-white/40 hover:text-white text-2xl font-bold cursor-pointer"
              >
                &times;
              </button>
            </div>

            <div className="p-5 flex-grow overflow-y-auto overscroll-contain custom-scrollbar space-y-4">
              
              {/* Блок добавления / создания ингредиента */}
              <div className="bg-black/30 p-4 rounded-2xl border border-white/5 space-y-3">
                <div className="flex justify-between items-center">
                  <h4 className="text-xs font-bold text-emerald-400 uppercase tracking-wider">
                    {isCreatingInlineIng ? 'Создание нового ингредиента' : 'Добавить продукт в рецепт'}
                  </h4>
                  <button
                    type="button"
                    onClick={() => {
                      setIsCreatingInlineIng(!isCreatingInlineIng);
                      setIsIngSelectOpen(false);
                    }}
                    className="text-xs font-bold text-amber-300 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    {isCreatingInlineIng ? '← Выбрать из существующих' : '+ Создать новый ингредиент'}
                  </button>
                </div>

                {!isCreatingInlineIng ? (
                  <div className="flex flex-col sm:flex-row gap-2 relative">
                    
                    {/* 🔍 ПОЛЕ ЖИВОГО ПОИСКА СЫРЬЯ */}
                    <div className="relative flex-grow">
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40 text-xs">🔍</span>
                        <input
                          type="text"
                          placeholder="Начните вводить название сырья..."
                          value={recipeIngSearch}
                          onFocus={() => setIsIngSelectOpen(true)}
                          onChange={(e) => {
                            setRecipeIngSearch(e.target.value);
                            setIsIngSelectOpen(true);
                            if (!e.target.value) setRecipeForm(f => ({ ...f, ingredientId: '' }));
                          }}
                          className="w-full bg-black/50 border border-white/10 focus:border-amber-400 rounded-xl pl-8 pr-7 py-2.5 text-white font-bold outline-none text-base sm:text-xs"
                        />
                        {recipeIngSearch && (
                          <button
                            type="button"
                            onClick={() => {
                              setRecipeIngSearch('');
                              setRecipeForm(f => ({ ...f, ingredientId: '' }));
                              setIsIngSelectOpen(false);
                            }}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white text-xs cursor-pointer"
                          >
                            ✕
                          </button>
                        )}
                      </div>

                      {/* Всплывающий список совпадений */}
                      {isIngSelectOpen && (
                        <>
                          <div 
                            className="fixed inset-0 z-40" 
                            onClick={() => setIsIngSelectOpen(false)} 
                          />
                          <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-[#0A1A12] border border-amber-400/40 rounded-2xl shadow-2xl max-h-52 overflow-y-auto overscroll-contain custom-scrollbar divide-y divide-white/5">
                            {modalFilteredIngredients.length === 0 ? (
                              <div className="p-3 text-center text-xs text-white/40 italic">
                                Продукт не найден. Нажмите «+ Создать новый» выше.
                              </div>
                            ) : (
                              modalFilteredIngredients.map(ing => (
                                <div
                                  key={ing.id}
                                  onClick={() => {
                                    setRecipeForm(f => ({ ...f, ingredientId: ing.id }));
                                    setRecipeIngSearch(`${ing.name} (${ing.unit})`);
                                    setIsIngSelectOpen(false);
                                  }}
                                  className={`p-2.5 px-3 flex justify-between items-center hover:bg-amber-400/20 cursor-pointer transition text-xs ${
                                    recipeForm.ingredientId === ing.id ? 'bg-amber-400/15 font-black text-amber-300' : 'text-white'
                                  }`}
                                >
                                  <span className="font-bold">{ing.name}</span>
                                  <span className="text-[11px] text-white/50 font-mono">
                                    {ing.costPerUnit ? `${ing.costPerUnit} ₽/${ing.unit}` : ing.unit}
                                  </span>
                                </div>
                              ))
                            )}
                          </div>
                        </>
                      )}
                    </div>

                    {/* Поле расхода и кнопка добавления в рецепт */}
                    <div className="flex gap-2 shrink-0">
                      <input 
                        type="number" 
                        step="any"
                        placeholder="Кол-во"
                        value={recipeForm.amount}
                        onChange={e => setRecipeForm({ ...recipeForm, amount: e.target.value })}
                        className="w-24 bg-black/50 border border-white/10 rounded-xl px-3 py-2.5 text-white font-bold text-base sm:text-xs outline-none"
                      />
                      <button 
                        type="button"
                        onClick={() => {
                          if (!recipeForm.ingredientId || !recipeForm.amount) return alert('Укажите продукт и количество!');
                          setRecipeModal(prev => ({
                            ...prev,
                            recipe: [...prev.recipe, { ingredientId: recipeForm.ingredientId, amount: Number(recipeForm.amount) }]
                          }));
                          setRecipeForm({ ingredientId: '', amount: '' });
                          setRecipeIngSearch('');
                          setIsIngSelectOpen(false);
                        }}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2.5 rounded-xl font-bold text-xs cursor-pointer shadow-md touch-manipulation select-none"
                        title="Добавить продукт в состав"
                      >
                        +
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 bg-black/40 p-3.5 rounded-2xl border border-amber-400/30">
                    <input
                      type="text"
                      placeholder="Название нового сырья (напр. Сироп Ваниль)"
                      value={inlineIng.name}
                      onChange={e => setInlineIng({ ...inlineIng, name: e.target.value })}
                      className="w-full bg-black/60 border border-white/10 rounded-xl px-3 py-2 text-base sm:text-xs text-white font-bold outline-none focus:border-amber-400"
                    />

                    <div className="grid grid-cols-3 gap-2">
                      <select
                        value={inlineIng.unit}
                        onChange={e => setInlineIng({ ...inlineIng, unit: e.target.value })}
                        className="bg-black/60 border border-white/10 rounded-xl px-2 py-2 text-base sm:text-xs text-white outline-none"
                      >
                        <option value="г">г</option>
                        <option value="шт">шт</option>
                        <option value="мл">мл</option>
                        <option value="кг">кг</option>
                        <option value="л">л</option>
                      </select>

                      <input
                        type="number"
                        step="0.001"
                        placeholder="Закупка ₽/ед."
                        value={inlineIng.costPerUnit}
                        onChange={e => setInlineIng({ ...inlineIng, costPerUnit: e.target.value })}
                        className="bg-black/60 border border-white/10 rounded-xl px-2 py-2 text-base sm:text-xs text-amber-300 font-mono outline-none"
                      />

                      <input
                        type="number"
                        step="any"
                        placeholder="Расход в блюде"
                        value={inlineIng.amount}
                        onChange={e => setInlineIng({ ...inlineIng, amount: e.target.value })}
                        className="bg-black/60 border border-amber-400 rounded-xl px-2 py-2 text-base sm:text-xs text-white font-bold outline-none"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={handleCreateAndAddInline}
                      className="w-full py-2.5 bg-amber-400 hover:bg-amber-300 text-green-950 font-black text-xs rounded-xl transition active:scale-95 shadow-md flex items-center justify-center gap-1 cursor-pointer touch-manipulation select-none"
                    >
                      <span>✓</span> Создать и добавить в рецепт
                    </button>
                  </div>
                )}
              </div>

              {/* Текущий список ингредиентов в техкарте */}
              <div>
                <h4 className="text-xs font-bold text-white/50 uppercase tracking-wider mb-2 pl-1">Текущий состав блюда:</h4>
                {recipeModal.recipe.length === 0 ? (
                  <div className="text-center text-white/30 italic py-4 bg-white/5 rounded-2xl">Рецепт пока пуст</div>
                ) : (
                  <div className="space-y-2">
                    {recipeModal.recipe.map((r, idx) => {
                      const ing = (warehouse.ingredients || []).find(i => i.id === r.ingredientId);
                      const displayName = ing ? ing.name : (r.tempName || 'Ингредиент');
                      const displayUnit = ing ? ing.unit : (r.tempUnit || '');

                      return (
                        <div key={idx} className="flex justify-between items-center bg-white/5 border border-white/10 p-3 rounded-xl">
                          <span className="font-bold text-sm text-white">{displayName}</span>
                          <div className="flex items-center gap-3">
                            <span className="text-amber-400 font-mono font-black">{r.amount} {displayUnit}</span>
                            <button 
                              type="button"
                              onClick={() => setRecipeModal(prev => ({ ...prev, recipe: prev.recipe.filter((_, i) => i !== idx) }))}
                              className="text-red-400 hover:text-red-300 font-bold px-2 py-1 bg-red-500/10 rounded-lg text-lg leading-none cursor-pointer touch-manipulation"
                              title="Удалить из рецепта"
                            >
                              &times;
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="p-5 border-t border-white/10 shrink-0">
              <button 
                type="button"
                onClick={() => {
                  socket.emit('save_recipe', { menuItemId: recipeModal.item.id, recipe: recipeModal.recipe });
                  setRecipeModal({ isOpen: false, item: null, recipe: [] });
                  setIsCreatingInlineIng(false);
                  setIsIngSelectOpen(false);
                  if (showSavedIndicator) showSavedIndicator();
                }}
                className="w-full bg-gradient-to-r from-amber-400 to-yellow-500 text-green-950 font-black text-sm py-3.5 rounded-2xl shadow-lg active:scale-95 transition cursor-pointer touch-manipulation select-none"
              >
                💾 Сохранить техкарту
              </button>
            </div>
          </div>
        </div>
      )}

      {/* МОДАЛКА РУЧНОГО СПИСАНИЯ */}
      {isWriteoffModalOpen && (
        <div className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={(e) => {
            e.preventDefault();
            if (writeoffMode === 'dish') {
              const dish = menuItems.find(m => String(m.id) === String(selectedDishId));
              const recipe = warehouse.recipes?.[String(selectedDishId)] || [];
              if (recipe.length === 0) return alert('У блюда нет техкарты!');
              const count = Number(writeoffForm.amount) || 1;
              recipe.forEach(r => {
                socket.emit('warehouse_writeoff', {
                  ingredientId: r.ingredientId,
                  amount: Number((Number(r.amount) * count).toFixed(3)),
                  reason: writeoffForm.reason,
                  comment: `Списание блюда «${dish?.name}» (${count} шт.): ${writeoffForm.comment || writeoffForm.reason}`,
                  author: 'Персонал'
                });
              });
            } else {
              socket.emit('warehouse_writeoff', {
                ingredientId: writeoffForm.ingredientId,
                amount: Number(writeoffForm.amount),
                reason: writeoffForm.reason,
                comment: writeoffForm.comment || writeoffForm.reason,
                author: 'Персонал'
              });
            }
            setIsWriteoffModalOpen(false);
          }} className="bg-[#112A1D] border border-red-500/40 rounded-3xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <h3 className="text-lg font-black text-red-400">− Списание / Брак</h3>
            <select
              value={writeoffMode}
              onChange={e => setWriteoffMode(e.target.value)}
              className="w-full bg-black/40 border border-white/10 rounded-xl p-2.5 text-xs text-white"
            >
              <option value="dish">🍕 Готовое блюдо</option>
              <option value="ingredient">🧀 Сырьё со склада</option>
            </select>

            {writeoffMode === 'dish' ? (
              <select
                required
                value={selectedDishId}
                onChange={e => setSelectedDishId(e.target.value)}
                className="w-full bg-black/40 border border-white/10 rounded-xl p-2.5 text-xs text-white font-bold"
              >
                <option value="">Выберите блюдо...</option>
                {menuItems.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            ) : (
              <select
                required
                value={writeoffForm.ingredientId}
                onChange={e => setWriteoffForm({...writeoffForm, ingredientId: e.target.value})}
                className="w-full bg-black/40 border border-white/10 rounded-xl p-2.5 text-xs text-white font-bold"
              >
                <option value="">Выберите продукт...</option>
                {sortedIngredients.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
              </select>
            )}

            <input
              type="number"
              step="any"
              required
              placeholder="Количество"
              value={writeoffForm.amount}
              onChange={e => setWriteoffForm({...writeoffForm, amount: e.target.value})}
              className="w-full bg-black/40 border border-white/10 rounded-xl p-2.5 text-white font-bold text-base"
            />

            <div className="flex gap-2">
              <button type="submit" className="flex-1 bg-red-600 hover:bg-red-500 text-white font-black py-3 rounded-xl text-xs">
                Подтвердить списание
              </button>
              <button type="button" onClick={() => setIsWriteoffModalOpen(false)} className="bg-white/10 px-4 py-3 rounded-xl text-xs text-white">
                Отмена
              </button>
            </div>
          </form>
        </div>
      )}

      {/* МОДАЛКА НОВОГО СЫРЬЯ */}
      {isNewIngModalOpen && (
        <div className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={(e) => {
            e.preventDefault();
            socket.emit('save_ingredient', {
              id: `ing_${Date.now()}`,
              name: newIngForm.name.trim(),
              unit: newIngForm.unit || 'г',
              stock: Number(newIngForm.stock) || 0,
              costPerUnit: Number(newIngForm.costPerUnit) || 0,
              minAlert: Number(newIngForm.minAlert) || 500
            });
            setIsNewIngModalOpen(false);
            setNewIngForm({ name: '', unit: 'г', stock: '', costPerUnit: '', minAlert: 500 });
            if (showSavedIndicator) showSavedIndicator();
          }} className="bg-[#112A1D] border border-amber-400/40 rounded-3xl w-full max-w-sm p-6 shadow-2xl space-y-3">
            <h3 className="text-lg font-black text-amber-400">+ Добавить сырьё</h3>
            <input 
              type="text" required value={newIngForm.name} 
              onChange={e => setNewIngForm({ ...newIngForm, name: e.target.value })}
              placeholder="Название сырья"
              className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-white text-xs font-bold"
            />
            <div className="grid grid-cols-2 gap-2">
              <select 
                value={newIngForm.unit} 
                onChange={e => setNewIngForm({ ...newIngForm, unit: e.target.value })}
                className="bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-white text-xs"
              >
                <option value="г">г</option>
                <option value="шт">шт</option>
                <option value="мл">мл</option>
                <option value="кг">кг</option>
                <option value="л">л</option>
              </select>
              <input 
                type="number" step="0.001" required value={newIngForm.costPerUnit} 
                onChange={e => setNewIngForm({ ...newIngForm, costPerUnit: e.target.value })}
                placeholder="Цена ₽/ед"
                className="bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-amber-300 text-xs font-mono"
              />
            </div>
            <input 
              type="number" step="any" required value={newIngForm.stock} 
              onChange={e => setNewIngForm({ ...newIngForm, stock: e.target.value })}
              placeholder="Начальный остаток"
              className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-white text-xs font-mono"
            />
            <button type="submit" className="w-full bg-amber-400 text-green-950 font-black py-3 rounded-xl text-xs">
              Сохранить
            </button>
          </form>
        </div>
      )}

      {/* МОДАЛКА РЕВИЗИИ */}
      {isAuditModalOpen && (
        <div className="fixed inset-0 z-[120] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={(e) => {
            e.preventDefault();
            const items = (warehouse.ingredients || []).map(ing => ({
              ingredientId: ing.id,
              actualStock: Number(auditInputs[ing.id] ?? ing.stock)
            }));
            socket.emit('apply_warehouse_audit', { items, author: 'Владелец', comment: auditComment });
            setIsAuditModalOpen(false);
          }} className="bg-[#112A1D] border border-emerald-500/40 rounded-3xl w-full max-w-2xl p-6 shadow-2xl flex flex-col max-h-[85vh]">
            <h3 className="text-xl font-black text-amber-400 mb-2">📋 Ведомость ревизии склада</h3>
            <div className="flex-grow overflow-y-auto custom-scrollbar pr-2 space-y-2">
              {(warehouse.ingredients || []).map(ing => (
                <div key={ing.id} className="flex justify-between items-center bg-black/40 p-2.5 rounded-xl text-xs">
                  <span className="font-bold text-white">{ing.name}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-white/40">Учёт: {ing.stock} {ing.unit}</span>
                    <input
                      type="number"
                      step="any"
                      value={auditInputs[ing.id] ?? ing.stock}
                      onChange={e => setAuditInputs({ ...auditInputs, [ing.id]: e.target.value })}
                      className="w-24 bg-black/60 border border-amber-400/50 rounded-lg p-1 text-amber-300 font-mono font-bold text-xs"
                    />
                  </div>
                </div>
              ))}
            </div>
            <div className="pt-3 border-t border-white/10 flex justify-end gap-2 mt-3">
              <button type="button" onClick={() => setIsAuditModalOpen(false)} className="bg-white/10 px-4 py-2.5 rounded-xl text-xs text-white">Отмена</button>
              <button type="submit" className="bg-emerald-600 px-6 py-2.5 rounded-xl text-xs font-black text-white">Применить ревизию</button>
            </div>
          </form>
        </div>
      )}

    </div>
  );
}