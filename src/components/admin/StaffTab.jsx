import React, { useState } from 'react';

export default function StaffTab({
  employees = [],
  setEmployees,
  socket,
  currentEmployeeName = 'Владелец',
  showSavedIndicator
}) {
  const [newEmpForm, setNewEmpForm] = useState({
    name: '',
    pin: '',
    role: 'Кассир',
    isSharedPin: false
  });
  const [editingEmpId, setEditingEmpId] = useState(null);

  // Сохранение / редактирование сотрудника
  const handleSaveEmployee = (e) => {
    e.preventDefault();
    if (!newEmpForm.name.trim() || !newEmpForm.pin.trim()) {
      return alert('Укажите имя и PIN-код!');
    }

    let updated;
    if (editingEmpId) {
      updated = employees.map((emp) =>
        emp.id === editingEmpId ? { ...emp, ...newEmpForm } : emp
      );
      setEditingEmpId(null);
    } else {
      updated = [...employees, { id: `emp_${Date.now()}`, ...newEmpForm }];
    }

    setEmployees(updated);
    socket.emit('update_employees', updated);
    setNewEmpForm({ name: '', pin: '', role: 'Кассир', isSharedPin: false });
    if (showSavedIndicator) showSavedIndicator();
  };

  // Выдача временного доступа
  const handleGrantTempAccess = (empId, minutes) => {
    socket.emit(
      'grant_temp_access',
      { employeeId: empId, durationMinutes: minutes, author: currentEmployeeName },
      (res) => {
        if (res?.success) {
          if (showSavedIndicator) showSavedIndicator();
          alert(`✅ Временный доступ на ${minutes} мин. выдан!`);
        }
      }
    );
  };

  // Отзыв доступа
  const handleRevokeTempAccess = (empId) => {
    socket.emit('revoke_temp_access', { employeeId: empId }, () => {
      if (showSavedIndicator) showSavedIndicator();
      alert('🔒 Временный доступ отозван.');
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      
      {/* Форма добавления / редактирования сотрудника */}
      <div className="bg-[#112A1D] border border-amber-400/30 p-6 rounded-3xl space-y-4 h-fit shadow-xl">
        <h3 className="text-lg font-black text-amber-400">
          {editingEmpId ? '✏️ Изменить сотрудника' : '➕ Добавить сотрудника'}
        </h3>
        <p className="text-xs text-white/50">
          Задайте персональный PIN-код для входа на кассе.
        </p>

        <form onSubmit={handleSaveEmployee} className="space-y-3 pt-2">
          <div>
            <label className="text-[11px] text-white/60 uppercase font-bold block mb-1">
              Имя
            </label>
            <input
              type="text"
              required
              placeholder="Напр.: Екатерина"
              value={newEmpForm.name}
              onChange={(e) => setNewEmpForm({ ...newEmpForm, name: e.target.value })}
              className="w-full bg-black/40 border border-white/10 rounded-xl px-3.5 py-2.5 text-base sm:text-sm font-bold text-white outline-none focus:border-amber-400"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-white/60 uppercase font-bold block mb-1">
                PIN (цифры)
              </label>
              <input
                type="text"
                required
                maxLength={8}
                placeholder="1111"
                value={newEmpForm.pin}
                onChange={(e) => setNewEmpForm({ ...newEmpForm, pin: e.target.value })}
                className="w-full bg-black/40 border border-amber-400/40 rounded-xl px-3.5 py-2.5 text-base sm:text-sm font-mono font-black text-amber-300 outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="text-[11px] text-white/60 uppercase font-bold block mb-1">
                Должность
              </label>
              <select
                value={newEmpForm.role}
                onChange={(e) => setNewEmpForm({ ...newEmpForm, role: e.target.value })}
                className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2.5 text-base sm:text-sm font-bold text-white outline-none"
              >
                <option value="Кассир">Кассир</option>
                <option value="Повар">Повар</option>
                <option value="Администратор зала">Админ зала</option>
                <option value="Общая смена">Общая смена</option>
              </select>
            </div>
          </div>

          <div className="pt-2 flex gap-2">
            <button
              type="submit"
              className="flex-1 bg-amber-400 hover:bg-amber-300 text-green-950 font-black py-3 rounded-xl text-xs transition cursor-pointer shadow-lg touch-manipulation select-none"
            >
              {editingEmpId ? '💾 Сохранить' : '+ Создать сотрудника'}
            </button>
            {editingEmpId && (
              <button
                type="button"
                onClick={() => {
                  setEditingEmpId(null);
                  setNewEmpForm({ name: '', pin: '', role: 'Кассир', isSharedPin: false });
                }}
                className="bg-white/10 hover:bg-white/20 px-4 py-3 rounded-xl text-xs font-bold text-white cursor-pointer touch-manipulation"
              >
                Отмена
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Список сотрудников и кнопки временных прав */}
      <div className="lg:col-span-2 bg-[#112A1D] border border-white/10 p-6 rounded-3xl space-y-4 shadow-xl">
        <div className="flex justify-between items-center border-b border-white/10 pb-3">
          <div>
            <h3 className="text-lg font-black text-white">Персонал и временный доступ</h3>
            <p className="text-xs text-white/50">
              Нажмите таймер, чтобы открыть сотруднику склад и редактирование меню
            </p>
          </div>
          <span className="bg-white/10 px-3 py-1 rounded-xl text-xs font-bold text-amber-300">
            Всего: {employees.length}
          </span>
        </div>

        {employees.length === 0 ? (
          <div className="text-center py-12 text-white/30 italic">
            Сотрудники еще не созданы. Добавьте первого сотрудника слева.
          </div>
        ) : (
          <div className="space-y-3">
            {employees.map((emp) => {
              const isTempActive =
                emp.tempAccessUntil && Date.now() < Number(emp.tempAccessUntil);
              const leftMins = isTempActive
                ? Math.ceil((Number(emp.tempAccessUntil) - Date.now()) / 60000)
                : 0;

              return (
                <div
                  key={emp.id}
                  className="bg-black/30 border border-white/10 p-4 rounded-2xl flex flex-col md:flex-row justify-between items-start md:items-center gap-4 hover:border-white/20 transition"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 font-black flex items-center justify-center text-sm shrink-0">
                      {emp.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-white">{emp.name}</span>
                        <span className="text-[11px] text-white/50 font-mono">
                          ({emp.role})
                        </span>
                        <span className="bg-amber-400/15 border border-amber-400/30 px-2 py-0.5 rounded text-xs font-mono font-black text-amber-300">
                          PIN: {emp.pin}
                        </span>
                      </div>

                      <div className="mt-1">
                        {isTempActive ? (
                          <span className="text-xs text-yellow-300 font-bold bg-yellow-500/10 px-2.5 py-0.5 rounded-lg border border-yellow-500/20 flex items-center gap-1 w-fit">
                            <span>⏱</span> Склад и меню открыты ({leftMins} мин.)
                          </span>
                        ) : (
                          <span className="text-xs text-white/40">Обычный доступ (склад закрыт 🔒)</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Кнопки выдачи / отзыва прав */}
                  <div className="flex items-center gap-2 flex-wrap self-end md:self-center">
                    {isTempActive ? (
                      <button
                        onClick={() => handleRevokeTempAccess(emp.id)}
                        className="bg-red-500/20 hover:bg-red-500 text-red-300 hover:text-white px-3 py-1.5 rounded-xl text-xs font-bold border border-red-500/30 transition cursor-pointer touch-manipulation select-none"
                      >
                        ✕ Отозвать доступ
                      </button>
                    ) : (
                      <>
                        <span className="text-[10px] text-white/40 uppercase font-bold mr-1">
                          Открыть:
                        </span>
                        <button
                          onClick={() => handleGrantTempAccess(emp.id, 30)}
                          className="bg-white/10 hover:bg-amber-400 hover:text-green-950 px-2.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer touch-manipulation select-none"
                        >
                          30 мин
                        </button>
                        <button
                          onClick={() => handleGrantTempAccess(emp.id, 60)}
                          className="bg-white/10 hover:bg-amber-400 hover:text-green-950 px-2.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer touch-manipulation select-none"
                        >
                          1 час
                        </button>
                        <button
                          onClick={() => handleGrantTempAccess(emp.id, 180)}
                          className="bg-white/10 hover:bg-amber-400 hover:text-green-950 px-2.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer touch-manipulation select-none"
                        >
                          3 часа
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setEditingEmpId(emp.id);
                        setNewEmpForm({
                          name: emp.name,
                          pin: emp.pin,
                          role: emp.role || 'Кассир',
                          isSharedPin: !!emp.isSharedPin
                        });
                      }}
                      className="bg-white/5 hover:bg-white/10 text-white/60 hover:text-white px-2.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer touch-manipulation"
                      title="Редактировать"
                    >
                      ✏️
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`Удалить сотрудника "${emp.name}"?`)) {
                          const updated = employees.filter((e) => e.id !== emp.id);
                          setEmployees(updated);
                          socket.emit('update_employees', updated);
                          if (showSavedIndicator) showSavedIndicator();
                        }
                      }}
                      className="text-white/30 hover:text-red-400 font-bold text-lg px-2 cursor-pointer ml-1 touch-manipulation"
                      title="Удалить"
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
  );
}