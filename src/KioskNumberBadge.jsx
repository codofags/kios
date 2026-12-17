import React, { useState, useRef } from 'react';

export default function KioskNumberBadge({ kioskId }) {
  const [showPicker, setShowPicker] = useState(false);
  const tapCountRef = useRef(0);
  const resetTimerRef = useRef(null);

  const currentId = String(kioskId || '1');

  const handleTap = (e) => {
    e.stopPropagation();
    tapCountRef.current += 1;
    if (resetTimerRef.current) clearTimeout(resetTimerRef.current);

    if (tapCountRef.current >= 5) {
      tapCountRef.current = 0;
      setShowPicker(true);
    } else {
      resetTimerRef.current = setTimeout(() => {
        tapCountRef.current = 0;
      }, 2500);
    }
  };

  const selectPin = (num) => {
    localStorage.setItem('KIOSK_ID', String(num));
    const url = new URL(window.location.href);
    url.searchParams.set('pin', String(num));
    window.location.href = url.toString();
  };

  return (
    <>
      <div
        onClick={handleTap}
        className="fixed top-3 left-3 z-[9990] bg-black/75 backdrop-blur-md border-2 border-[#DFB972] text-[#DFB972] px-4 py-1.5 rounded-full text-sm sm:text-base font-black tracking-wider shadow-lg cursor-pointer select-none"
      >
        🖥️ КИОСК #{currentId}
      </div>

      {showPicker && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="fixed inset-0 z-[9999] bg-black/85 backdrop-blur-md flex items-center justify-center p-6"
        >
          <div className="bg-[#FAF6E8] text-[#132B25] rounded-[36px] p-8 max-w-md w-full shadow-2xl text-center border-2 border-[#DFB972]">
            <h3 className="text-2xl font-black mb-2">⚙️ Привязка киоска</h3>
            <p className="text-sm text-[#5F736E] mb-6">
              Сейчас этот экран работает как: <b className="text-[#1E5343]">Киоск / Пин-пад #{currentId}</b>
            </p>
            <div className="grid grid-cols-3 gap-3 mb-6">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <button
                  key={n}
                  onClick={() => selectPin(n)}
                  className={`py-4 rounded-2xl text-xl font-black border-2 transition active:scale-95 ${
                    currentId === String(n)
                      ? 'bg-[#1E5343] text-white border-[#DFB972]'
                      : 'bg-white text-[#132B25] border-[#DFB972]/40'
                  }`}
                >
                  #{n}
                </button>
              ))}
            </div>
            <button
              onClick={() => setShowPicker(false)}
              className="w-full py-3.5 rounded-2xl bg-black/10 font-bold text-[#132B25]"
            >
              Закрыть
            </button>
          </div>
        </div>
      )}
    </>
  );
}
