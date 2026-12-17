import React, { useState } from 'react';

export default function CategoriesTab({
  categories = [],
  setCategories,
  menuItems = [],
  activeCategoryFilter = 'Все',
  setActiveCategoryFilter,
  socket,
  showSavedIndicator
}) {
  const [newCatName, setNewCatName] = useState('');

  const handleAddCategory = () => {
    const trimmed = newCatName.trim();
    if (!trimmed) return;
    if (categories.includes(trimmed)) return alert('Такая категория уже есть!');

    const updated = [...categories, trimmed];
    setCategories(updated);
    socket.emit('update_categories', updated);
    setNewCatName('');
    if (showSavedIndicator) showSavedIndicator();
  };

  const handleDeleteCategory = (catName) => {
    if (menuItems.some((item) => item.category === catName)) {
      if (
        !window.confirm(
          `В категории "${catName}" есть товары! Они останутся без категории. Продолжить?`
        )
      ) {
        return;
      }
    } else {
      if (!window.confirm(`Удалить категорию "${catName}"?`)) {
        return;
      }
    }

    const updated = categories.filter((c) => c !== catName);
    setCategories(updated);
    socket.emit('update_categories', updated);
    if (activeCategoryFilter === catName && setActiveCategoryFilter) {
      setActiveCategoryFilter('Все');
    }
    if (showSavedIndicator) showSavedIndicator();
  };

  return (
    <div className="bg-[#112A1D] border border-white/10 p-6 rounded-3xl space-y-4 max-w-xl shadow-xl">
      <h2 className="text-xl font-bold text-amber-400">📁 Управление категориями</h2>
      <p className="text-xs text-white/50">
        Категории формируют вкладки меню в киоске самообслуживания и на кассе.
      </p>

      <div className="flex gap-2 pt-2">
        <input
          type="text"
          placeholder="Новая категория (напр. Напитки)..."
          value={newCatName}
          onChange={(e) => setNewCatName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleAddCategory();
          }}
          className="flex-1 bg-black/40 border border-white/10 rounded-xl px-4 py-2 text-base sm:text-sm outline-none focus:border-amber-400 text-white font-bold"
        />
        <button
          onClick={handleAddCategory}
          className="bg-amber-400 hover:bg-amber-300 text-green-950 font-black px-5 rounded-xl text-sm cursor-pointer touch-manipulation select-none transition shadow-lg"
        >
          +
        </button>
      </div>

      <div className="space-y-2 max-h-96 overflow-y-auto overscroll-contain custom-scrollbar pt-2">
        {categories.map((c) => (
          <div
            key={c}
            className="bg-white/5 hover:bg-white/10 p-3 rounded-xl flex justify-between items-center transition"
          >
            <div className="flex items-center gap-2">
              <span className="text-amber-400 text-xs">📁</span>
              <span className="font-bold text-sm text-white">{c}</span>
              <span className="text-xs text-white/40 font-mono">
                ({menuItems.filter((i) => i.category === c).length} тов.)
              </span>
            </div>
            <button
              onClick={() => handleDeleteCategory(c)}
              className="text-red-400 hover:text-red-300 font-bold text-lg px-2 cursor-pointer touch-manipulation select-none"
              title="Удалить категорию"
            >
              &times;
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}