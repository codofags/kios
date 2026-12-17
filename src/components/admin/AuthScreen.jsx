import React, { useState, useRef } from 'react';
import { SERVER_URL, BASE_PATH, socket } from '../../adminHelpers';

export default function AuthScreen({ onLoginSuccess }) {
  const [passInput, setPassInput] = useState('');
  const [authError, setAuthError] = useState(null);

  // Скрытая смена пароля владельца
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [pwdForm, setPwdForm] = useState({ oldPassword: '', newPassword: '' });
  const [pwdMessage, setPwdMessage] = useState(null);

  const logoClicksRef = useRef(0);
  const logoTimerRef = useRef(null);

  const handleSecretLogoClick = () => {
    logoClicksRef.current += 1;
    if (logoTimerRef.current) clearTimeout(logoTimerRef.current);

    if (logoClicksRef.current >= 5) {
      logoClicksRef.current = 0;
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate([40, 60, 40]);
      }
      setIsPasswordModalOpen(true);
    } else {
      logoTimerRef.current = setTimeout(() => {
        logoClicksRef.current = 0;
      }, 1500);
    }
  };

  const handleLogin = (e) => {
    e.preventDefault();
    fetch(`${SERVER_URL}${BASE_PATH}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: passInput })
    })
      .then((r) => r.json())
      .then((res) => {
        if (res && res.success) {
          const role = res.role || 'admin';
          const empName = res.employeeName || (role === 'admin' ? 'Владелец' : 'Кассир');
          const empId = res.employeeId || '';
          const tempUntil = res.tempAccessUntil || null;

          sessionStorage.setItem('dp_admin_auth', 'true');
          sessionStorage.setItem('dp_user_role', role);
          sessionStorage.setItem('dp_user_name', empName);
          sessionStorage.setItem('dp_user_id', empId);
          if (tempUntil) sessionStorage.setItem('dp_temp_until', String(tempUntil));

          onLoginSuccess({ role, empName, empId, tempUntil });
        } else {
          setAuthError(res?.error || 'Неверный пароль или PIN-код');
        }
      })
      .catch(() => setAuthError('Ошибка связи с сервером'));
  };

  const handleChangePasswordSubmit = (e) => {
    e.preventDefault();
    setPwdMessage(null);
    socket.emit('change_admin_password', pwdForm, (res) => {
      if (res && res.success) {
        setPwdMessage({ type: 'success', text: '✅ Пароль владельца успешно изменен!' });
        setTimeout(() => {
          setIsPasswordModalOpen(false);
          setPwdForm({ oldPassword: '', newPassword: '' });
          setPwdMessage(null);
        }, 1500);
      } else {
        setPwdMessage({ type: 'error', text: res?.error || 'Неверный текущий пароль' });
      }
    });
  };

  return (
    <div className="min-h-screen bg-[#0A1A12] text-white flex items-center justify-center p-4 select-none">
      <form
        onSubmit={handleLogin}
        className="bg-[#112A1D] border border-emerald-500/30 p-8 rounded-3xl max-w-sm w-full shadow-2xl space-y-5"
      >
        <div className="text-center space-y-1">
          <div
            onClick={handleSecretLogoClick}
            className="w-16 h-16 bg-amber-400 text-green-950 font-black text-2xl rounded-full flex items-center justify-center mx-auto shadow-lg mb-3 cursor-pointer select-none active:scale-90 transition transform"
            title="Деда Пицца"
          >
            ДП
          </div>
          <h2 className="text-2xl font-black text-white">Вход в систему</h2>
          <p className="text-xs text-white/50">
            Введите пароль владельца или PIN сотрудника
          </p>
        </div>

        {authError && (
          <div className="bg-red-500/20 border border-red-500/30 text-red-300 px-4 py-2.5 rounded-xl text-xs font-bold text-center">
            {authError}
          </div>
        )}

        <div>
          <label className="text-xs text-white/50 uppercase font-bold block mb-1 pl-1">
            Код доступа / PIN
          </label>
          <input
            type="password"
            value={passInput}
            onChange={(e) => setPassInput(e.target.value)}
            placeholder="••••"
            className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-white outline-none focus:border-amber-400 font-bold text-center tracking-widest text-xl text-base"
            autoFocus
          />
        </div>

        <button
          type="submit"
          className="w-full py-4 bg-gradient-to-r from-amber-400 to-yellow-500 text-green-950 font-black text-base rounded-2xl shadow-lg active:scale-95 transition cursor-pointer touch-manipulation select-none"
        >
          Войти на смену
        </button>
      </form>

      {/* Модалка смены пароля владельца */}
      {isPasswordModalOpen && (
        <div className="fixed inset-0 z-[150] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleChangePasswordSubmit}
            className="bg-[#112A1D] border border-amber-400/50 rounded-3xl w-full max-w-sm p-6 shadow-2xl space-y-4"
          >
            <div className="flex justify-between items-center border-b border-white/10 pb-3">
              <h3 className="text-lg font-black text-amber-400 flex items-center gap-2">
                <span>🔒</span> Скрытая смена пароля
              </h3>
              <button
                type="button"
                onClick={() => {
                  setIsPasswordModalOpen(false);
                  setPwdMessage(null);
                }}
                className="text-white/40 hover:text-white text-2xl font-bold cursor-pointer"
              >
                &times;
              </button>
            </div>

            {pwdMessage && (
              <div
                className={`p-3 rounded-xl text-xs font-bold text-center ${
                  pwdMessage.type === 'success'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : 'bg-red-500/20 text-red-300 border border-red-500/30'
                }`}
              >
                {pwdMessage.text}
              </div>
            )}

            <div>
              <label className="text-xs text-white/60 uppercase font-bold block mb-1">
                Текущий пароль владельца
              </label>
              <input
                type="password"
                required
                value={pwdForm.oldPassword}
                onChange={(e) => setPwdForm({ ...pwdForm, oldPassword: e.target.value })}
                placeholder="••••"
                className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 text-white font-bold outline-none focus:border-amber-400 text-base sm:text-sm"
                autoFocus
              />
            </div>

            <div>
              <label className="text-xs text-white/60 uppercase font-bold block mb-1">
                Новый пароль владельца
              </label>
              <input
                type="password"
                required
                value={pwdForm.newPassword}
                onChange={(e) => setPwdForm({ ...pwdForm, newPassword: e.target.value })}
                placeholder="Минимум 4 символа"
                className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 text-white font-bold outline-none focus:border-amber-400 text-base sm:text-sm"
              />
            </div>

            <button
              type="submit"
              className="w-full bg-gradient-to-r from-amber-400 to-yellow-500 text-green-950 font-black py-3.5 rounded-2xl text-sm transition active:scale-95 shadow-lg mt-2 cursor-pointer touch-manipulation select-none"
            >
              Сохранить новый пароль
            </button>
          </form>
        </div>
      )}
    </div>
  );
}