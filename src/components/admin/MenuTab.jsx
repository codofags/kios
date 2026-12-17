import React, { useState, useEffect } from 'react';
import { compressImage } from '../../adminHelpers';

const defaultItemState = {
  name: '',
  desc: '',
  size: '',
  price: '',
  category: '',
  image: '',
  hasAddons: false,
  addons: [],
  canBuySlice: false,
  slicePrice: '',
  tags: [],
  isAvailable: true
};

export default function MenuTab({
  socket,
  menuItems = [],
  setMenuItems,
  categories = [],
  hasTempElevatedAccess = false,
  userRole = 'admin',
  showSavedIndicator
}) {
  const [activeCategoryFilter, setActiveCategoryFilter] = useState('Все');
  const [editingId, setEditingId] = useState(null);
  const [newItem, setNewItem] = useState(defaultItemState);
  const [isProcessingBulk, setIsProcessingBulk] = useState(false);

  // Синхронизируем категорию по умолчанию для нового товара
  useEffect(() => {
    if (!editingId) {
      setNewItem((prev) => ({
        ...prev,
        category:
          activeCategoryFilter === 'Все'
            ? categories[0] || ''
            : activeCategoryFilter
      }));
    }
  }, [activeCategoryFilter, categories, editingId]);

  // Фильтр списка
  const visibleItems =
    activeCategoryFilter === 'Все'
      ? menuItems
      : menuItems.filter((item) => item.category === activeCategoryFilter);

  // 1. Быстрое переключение Стоп-листа (доступно и персоналу, и админу)
  const handleToggleAvailability = (item) => {
    const newAvail = item.isAvailable === false;
    const updatedMenu = menuItems.map((i) =>
      i.id === item.id ? { ...i, isAvailable: newAvail, isHidden: !newAvail } : i
    );
    setMenuItems(updatedMenu);
    socket.emit('update_menu', updatedMenu);
    if (showSavedIndicator) showSavedIndicator();
  };

  // 2. Редактирование блюда
  const handleEditClick = (item) => {
    setEditingId(item.id);
    setNewItem({
      name: item.name || '',
      desc: item.desc || '',
      size: item.size || '',
      price: item.price || '',
      category: item.category || categories[0] || '',
      image: item.image || '',
      hasAddons: !!item.hasAddons,
      addons: item.addons || [],
      canBuySlice: !!item.canBuySlice,
      slicePrice: item.slicePrice || '',
      tags: item.tags || [],
      isAvailable: item.isAvailable !== false && !item.isHidden
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setNewItem({
      ...defaultItemState,
      category:
        activeCategoryFilter === 'Все'
          ? categories[0] || ''
          : activeCategoryFilter
      });
  };

  // 3. Сохранение нового/измененного блюда
  const handleSaveMenuItem = () => {
    if (!newItem.name.trim() || newItem.price === '') {
      return alert('Введите название и цену блюда!');
    }
    if (!newItem.category) {
      return alert('Выберите категорию!');
    }

    const itemPayload = {
      ...newItem,
      id: editingId ? editingId : Date.now(),
      price: Number(newItem.price),
      slicePrice: newItem.canBuySlice ? Number(newItem.slicePrice) : null,
      image: newItem.image || '/images/logo.png',
      tags: newItem.tags || [],
      isAvailable: newItem.isAvailable !== false,
      isHidden: !newItem.isAvailable
    };

    const updatedMenu = editingId
      ? menuItems.map((i) => (i.id === editingId ? itemPayload : i))
      : [...menuItems, itemPayload];

    setMenuItems(updatedMenu);
    socket.emit('update_menu', updatedMenu);
    setEditingId(null);
    setNewItem({
      ...defaultItemState,
      category:
        activeCategoryFilter === 'Все'
          ? categories[0] || ''
          : activeCategoryFilter
    });
    if (showSavedIndicator) showSavedIndicator();
  };

  // 4. Удаление блюда
  const handleDeleteItem = (id) => {
    if (!window.confirm('Точно удалить это блюдо из меню?')) return;
    const updatedMenu = menuItems.filter((item) => item.id !== id);
    setMenuItems(updatedMenu);
    socket.emit('update_menu', updatedMenu);
    if (editingId === id) handleCancelEdit();
    if (showSavedIndicator) showSavedIndicator();
  };

  // 5. Загрузка фото
  const handleImageUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const base64 = await compressImage(file);
    if (base64) setNewItem((prev) => ({ ...prev, image: base64 }));
  };

  // 6. Пакетная загрузка из папки
  const handleBulkUpload = async (e) => {
    const files = Array.from(e.target.files);
    if (files.length === 0) return;
    setIsProcessingBulk(true);

    const newProducts = [];
    const newCategoriesSet = new Set();

    for (const file of files) {
      if (!file.type.startsWith('image/')) continue;
      const base64 = await compressImage(file);
      if (base64) {
        const cleanName = file.name.replace(/\.[^/.]+$/, '');
        let itemCategory = 'Без категории';
        if (file.webkitRelativePath) {
          const pathParts = file.webkitRelativePath.split('/');
          if (pathParts.length > 1) itemCategory = pathParts[pathParts.length - 2];
        }
        if (!categories.includes(itemCategory)) newCategoriesSet.add(itemCategory);
        newProducts.push({
          id: Date.now() + Math.random(),
          name: cleanName,
          price: 0,
          category: itemCategory,
          image: base64,
          desc: '',
          size: '',
          hasAddons: false,
          addons: [],
          canBuySlice: false,
          slicePrice: '',
          tags: [],
          isAvailable: true,
          isHidden: false
        });
      }
    }

    if (newProducts.length > 0) {
      if (newCategoriesSet.size > 0) {
        const updatedCategories = [...categories, ...Array.from(newCategoriesSet)];
        socket.emit('update_categories', updatedCategories);
      }
      const updatedMenu = [...menuItems, ...newProducts];
      setMenuItems(updatedMenu);
      socket.emit('update_menu', updatedMenu);
      alert(`✅ Загружено товаров: ${newProducts.length}`);
    }

    setIsProcessingBulk(false);
    e.target.value = null;
  };

  return (
    <div className="space-y-6">
      
      {/* ПАНЕЛЬ КАТЕГОРИЙ И КНОПКА ИМПОРТА */}
      <div className="bg-[#112A1D] border border-emerald-500/30 rounded-[28px] p-4 flex flex-wrap justify-between items-center gap-4">
        <div className="flex gap-2 overflow-x-auto max-w-3xl py-1 custom-scrollbar overscroll-contain">
          <button
            onClick={() => setActiveCategoryFilter('Все')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer touch-manipulation select-none ${
              activeCategoryFilter === 'Все'
                ? 'bg-amber-400 text-green-950 shadow-md'
                : 'bg-white/5 border border-white/10 text-white hover:bg-white/10'
            }`}
          >
            Все ({menuItems.length})
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setActiveCategoryFilter(cat)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap touch-manipulation select-none ${
                activeCategoryFilter === cat
                  ? 'bg-amber-400 text-green-950 shadow-md'
                  : 'bg-white/5 border border-white/10 text-white hover:bg-white/10'
              }`}
            >
              {cat} ({menuItems.filter((i) => i.category === cat).length})
            </button>
          ))}
        </div>

        {hasTempElevatedAccess && (
          <div className="flex gap-3">
            <label className="cursor-pointer bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 shadow-lg transition touch-manipulation select-none">
              <span>{isProcessingBulk ? '⏳ Загрузка...' : '📁 Импорт из папки'}</span>
              <input
                type="file"
                webkitdirectory=""
                directory=""
                multiple
                disabled={isProcessingBulk}
                className="hidden"
                onChange={handleBulkUpload}
              />
            </label>
          </div>
        )}
      </div>

      {/* ФОРМА СОЗДАНИЯ / РЕДАКТИРОВАНИЯ БЛЮДА (ТОЛЬКО ЕСЛИ ЕСТЬ ДОСТУП) */}
      {hasTempElevatedAccess && (
        <div
          className={`bg-[#112A1D] border ${
            editingId ? 'border-yellow-500 shadow-xl' : 'border-emerald-500/20'
          } rounded-[28px] p-6 transition-all`}
        >
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-xl font-bold text-amber-400">
              {editingId ? '✏️ Редактирование блюда / фото' : '🍔 Создать новое блюдо'}
            </h2>
            {editingId && (
              <button
                onClick={handleCancelEdit}
                className="bg-white/10 hover:bg-white/20 px-4 py-1.5 rounded-lg text-white font-bold text-xs cursor-pointer touch-manipulation"
              >
                Отменить
              </button>
            )}
          </div>

          <div className="bg-black/20 p-5 rounded-2xl border border-white/5 space-y-4">
            <div className="flex flex-col sm:flex-row gap-6">
              
              {/* Превью и загрузка фото */}
              <div className="shrink-0 flex flex-col items-center gap-3">
                <div className="w-32 h-32 bg-black/40 border-2 border-dashed border-white/20 rounded-2xl flex items-center justify-center overflow-hidden relative">
                  {newItem.image ? (
                    <>
                      <img
                        src={newItem.image}
                        alt=""
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setNewItem({ ...newItem, image: '' })}
                        className="absolute top-1 right-1 bg-red-500 text-white rounded-full w-6 h-6 font-bold cursor-pointer touch-manipulation"
                      >
                        &times;
                      </button>
                    </>
                  ) : (
                    <span className="text-3xl opacity-30">📷</span>
                  )}
                </div>
                <label className="cursor-pointer bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg text-xs font-bold text-center touch-manipulation select-none">
                  Выбрать фото
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleImageUpload}
                  />
                </label>
              </div>

              {/* Поля названия, цены, категории */}
              <div className="flex-1 flex flex-col gap-3">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <input
                    type="text"
                    placeholder="Название блюда"
                    value={newItem.name}
                    onChange={(e) => setNewItem({ ...newItem, name: e.target.value })}
                    className="bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 text-white font-bold md:col-span-2 outline-none focus:border-amber-400 text-base sm:text-sm"
                  />
                  <input
                    type="number"
                    placeholder="Цена (₽)"
                    value={newItem.price}
                    onChange={(e) => setNewItem({ ...newItem, price: e.target.value })}
                    className="bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 text-amber-400 font-bold outline-none focus:border-amber-400 text-base sm:text-sm"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <select
                    value={newItem.category}
                    onChange={(e) => setNewItem({ ...newItem, category: e.target.value })}
                    className="bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 text-white outline-none text-base sm:text-sm"
                  >
                    {categories.map((c) => (
                      <option key={c} value={c} className="bg-green-950">
                        {c}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    placeholder="Размер/Вес (30 см, 450 г)"
                    value={newItem.size}
                    onChange={(e) => setNewItem({ ...newItem, size: e.target.value })}
                    className="bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 text-white md:col-span-2 outline-none text-base sm:text-sm"
                  />
                </div>

                <input
                  type="text"
                  placeholder="Состав и описание блюда"
                  value={newItem.desc}
                  onChange={(e) => setNewItem({ ...newItem, desc: e.target.value })}
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 text-white outline-none text-base sm:text-sm"
                />
              </div>
            </div>

            {/* Чекбокс стоп-листа при создании */}
            <div className="bg-black/30 p-4 rounded-xl border border-white/10 flex flex-wrap justify-between items-center gap-4">
              <label className="flex items-center gap-3 cursor-pointer select-none touch-manipulation">
                <input
                  type="checkbox"
                  checked={newItem.isAvailable !== false}
                  onChange={(e) => setNewItem({ ...newItem, isAvailable: e.target.checked })}
                  className="w-5 h-5 accent-emerald-500 rounded cursor-pointer"
                />
                <span
                  className={
                    newItem.isAvailable !== false
                      ? 'text-emerald-400 font-bold text-xs sm:text-sm'
                      : 'text-red-400 font-bold text-xs sm:text-sm'
                  }
                >
                  {newItem.isAvailable !== false
                    ? '🟢 В продаже (Видно в киоске)'
                    : '⛔️ В стоп-листе (Скрыто из киоска)'}
                </span>
              </label>
            </div>

            <button
              onClick={handleSaveMenuItem}
              className="w-full py-4 bg-gradient-to-r from-amber-400 to-yellow-500 text-green-950 font-black text-base rounded-2xl shadow-lg active:scale-95 transition cursor-pointer touch-manipulation select-none"
            >
              {editingId ? '💾 Сохранить изменения' : '+ Добавить блюдо в меню'}
            </button>
          </div>
        </div>
      )}

      {/* СЕТКА БЛЮД (СТОП-ЛИСТ И КАРТОЧКИ) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {visibleItems.map((item) => (
          <div
            key={item.id}
            className={`bg-[#112A1D] border p-4 rounded-2xl flex gap-3.5 items-center justify-between transition ${
              item.isAvailable === false ? 'opacity-50 border-red-500/30' : 'border-white/10'
            }`}
          >
            <img
              src={item.image || '/images/logo.png'}
              alt=""
              className="w-16 h-16 rounded-xl object-cover bg-black/20 shrink-0"
            />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <h4 className="font-bold text-base truncate">{item.name}</h4>
                {item.isAvailable === false && (
                  <span className="bg-red-500/20 text-red-400 text-[10px] px-1.5 py-0.5 rounded font-bold shrink-0">
                    СТОП
                  </span>
                )}
              </div>
              <div className="text-amber-400 font-black text-sm">{item.price} ₽</div>
              <div className="text-[11px] text-white/50 truncate">
                {item.desc || item.category}
              </div>
            </div>

            {/* Кнопки управления блюдом */}
            <div className="flex flex-col gap-1.5 shrink-0">
              <button
                onClick={() => handleToggleAvailability(item)}
                className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer touch-manipulation select-none transition ${
                  item.isAvailable === false
                    ? 'bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-white'
                    : 'bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-green-950'
                }`}
              >
                {item.isAvailable === false ? '🟢 Включить' : '⛔ В стоп'}
              </button>

              {hasTempElevatedAccess && (
                <button
                  onClick={() => handleEditClick(item)}
                  className="bg-white/10 hover:bg-white/20 active:bg-white/30 px-3 py-1 rounded-lg text-xs font-bold text-white cursor-pointer touch-manipulation select-none"
                >
                  Изменить
                </button>
              )}

              {userRole === 'admin' && (
                <button
                  onClick={() => handleDeleteItem(item.id)}
                  className="bg-red-500/20 hover:bg-red-500/40 active:bg-red-500/50 px-3 py-1 rounded-lg text-xs font-bold text-red-300 cursor-pointer touch-manipulation select-none"
                >
                  Удалить
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

    </div>
  );
}