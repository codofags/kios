import React, { useState, useRef, useEffect } from 'react';
import { SERVER_URL, BASE_PATH } from '../../adminHelpers';

export default function HardwareTab({
  socket,
  agentLogs = [],
  setAgentLogs,
  currentEmployeeName = 'Владелец',
  userRole = 'admin'
}) {
  const [isSettling, setIsSettling] = useState(false);
  const logsEndRef = useRef(null);

  useEffect(() => {
    if (logsEndRef.current) {
      logsEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [agentLogs]);

  const handleSberSettlement = (kioskId = '1') => {
    if (
      !window.confirm(
        `Выполнить закрытие смены Сбербанка для Терминала #${kioskId}?`
      )
    ) {
      return;
    }

    setIsSettling(true);
    socket.emit('do_sber_settlement', { kioskId: String(kioskId) }, (res) => {
      setIsSettling(false);
      if (res?.success) {
        alert(`✅ Сверка Терминала #${kioskId} успешно выполнена!`);
      } else {
        alert(
          `❌ Ошибка сверки Терминала #${kioskId}:\n` +
            (res?.error || res?.message || 'Сбой связи')
        );
      }
    });
  };

  const handlePrintTestReceipt = () => {
    fetch(`${SERVER_URL}${BASE_PATH}/api/atol/print`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        uuid: `test_admin_${Date.now()}`,
        request: [
          {
            type: 'sell',
            taxationType: 'usnIncome',
            operator: { name: currentEmployeeName },
            items: [
              {
                type: 'position',
                name: 'Тест связи',
                price: 1,
                quantity: 1,
                amount: 1,
                department: 1,
                paymentMethod: 'fullPayment',
                paymentObject: 'commodity',
                tax: { type: 'none' },
                measurementUnit: 'piece'
              }
            ],
            payments: [{ type: 'electronically', sum: 1 }],
            total: 1
          }
        ]
      })
    })
      .then((r) => r.json())
      .then((res) => {
        if (res.success) {
          alert('✅ Тестовый чек напечатан!');
        } else {
          alert(`🚨 Ошибка кассы: ${res.error || 'Сбой печати'}`);
        }
      })
      .catch(() => alert('🚨 Нет связи с кассовым сервером'));
  };

  return (
    <div className="space-y-6">
      
      {/* Терминалы Сбера и Касса АТОЛ */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        
        {/* Блок закрытия смены Сбера */}
        <div className="bg-[#112A1D] border border-white/10 p-6 rounded-3xl space-y-4 shadow-xl">
          <h3 className="text-xl font-bold text-yellow-500 flex items-center gap-2">
            <span>💳</span> Сверка терминалов Сбербанка
          </h3>
          <p className="text-xs text-white/60">
            Закрыть банковский день на платёжных пин-падах:
          </p>
          <div className="flex gap-2">
            {['1', '2', '3'].map((kId) => (
              <button
                key={kId}
                onClick={() => handleSberSettlement(kId)}
                disabled={isSettling}
                className="flex-1 bg-yellow-600 hover:bg-yellow-500 active:bg-yellow-700 disabled:opacity-50 text-white font-black py-3 rounded-xl text-xs uppercase cursor-pointer transition touch-manipulation select-none"
              >
                {isSettling ? '...' : `Сверка #${kId}`}
              </button>
            ))}
          </div>
        </div>

        {/* Блок печати тестового чека */}
        <div className="bg-[#112A1D] border border-white/10 p-6 rounded-3xl space-y-4 shadow-xl">
          <h3 className="text-xl font-bold text-amber-400 flex items-center gap-2">
            <span>🖨</span> Фискальный регистратор АТОЛ
          </h3>
          <p className="text-xs text-white/60">
            Проверить связь с кассой и напечатать тестовый чек:
          </p>
          <button
            onClick={handlePrintTestReceipt}
            className="w-full bg-gradient-to-r from-amber-400 to-yellow-500 text-green-950 font-black py-3 rounded-xl text-xs uppercase cursor-pointer active:scale-95 transition shadow-lg touch-manipulation select-none"
          >
            Напечатать тестовый чек
          </button>
        </div>
      </div>

      {/* Живые логи кассового агента (только для владельца) */}
      {userRole === 'admin' && (
        <div className="bg-black/80 border border-white/10 rounded-3xl p-5 shadow-2xl flex flex-col h-[320px]">
          <div className="flex justify-between items-center mb-3">
            <span className="text-xs font-black text-amber-400 uppercase tracking-widest flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
              Живые логи кассового Агента
            </span>
            <button
              onClick={() => setAgentLogs([])}
              className="text-white/40 hover:text-white text-xs cursor-pointer touch-manipulation select-none"
            >
              Очистить
            </button>
          </div>
          
          <div className="flex-grow overflow-y-auto overscroll-contain font-mono text-[11px] bg-black rounded-xl p-3 border border-white/5 custom-scrollbar">
            {agentLogs.length === 0 ? (
              <div className="text-white/30 italic text-center py-10">
                Ожидание событий от кассы...
              </div>
            ) : (
              agentLogs.map((log, i) => (
                <div
                  key={i}
                  className={`mb-1 ${
                    log.level === 'error'
                      ? 'text-red-400 font-bold'
                      : log.level === 'warn'
                      ? 'text-yellow-400'
                      : 'text-emerald-400'
                  }`}
                >
                  <span className="text-white/30 mr-2">[{log.time}]</span>
                  <span>{log.text}</span>
                </div>
              ))
            )}
            <div ref={logsEndRef} />
          </div>
        </div>
      )}

    </div>
  );
}