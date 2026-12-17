export const KITCHEN_MONITORS = [
  {
    id: '1',
    title: 'Монитор 1 • Салаты и супы',
    shortTitle: 'Салаты / Супы',
    icon: '🥗',
    headerBg: 'from-orange-500/25 to-red-500/10',
    border: 'border-orange-500/40',
    badge: 'bg-orange-500 text-white'
  },
  {
    id: '2',
    title: 'Монитор 2 • Фритюр, Напитки, Десерты',
    shortTitle: 'Фритюр / Бар / Десерты',
    icon: '🍟',
    headerBg: 'from-sky-500/25 to-amber-500/10',
    border: 'border-sky-400/40',
    badge: 'bg-sky-400 text-black'
  },
  {
    id: '3',
    title: 'Монитор 3 • Вторые блюда',
    shortTitle: 'Вторые блюда',
    icon: '🍛',
    headerBg: 'from-emerald-500/25 to-teal-500/10',
    border: 'border-emerald-500/40',
    badge: 'bg-emerald-500 text-black'
  },
  {
    id: '4',
    title: 'Монитор 4 • Пицца',
    shortTitle: 'Пицца',
    icon: '🍕',
    headerBg: 'from-orange-500/30 to-rose-500/15',
    border: 'border-orange-400/50',
    badge: 'bg-orange-400 text-black'
  }
];

export function getItemMonitorId(item) {
  if (item?.kitchenZone && ['1', '2', '3', '4'].includes(String(item.kitchenZone))) {
    return String(item.kitchenZone);
  }

  const name = (item?.name || '').toLowerCase();
  const cat = (item?.category || '').toLowerCase();
  const full = `${cat} ${name}`;

  // 1. Отдельный монитор 4 — пицца всегда имеет приоритет над общей категорией.
  if (full.includes('пицц') || cat.includes('пицц')) return '4';

  // 2. Монитор 3 (Вторые блюда), чтобы "фрикадельки" и "вареники с картофелем" не ушли во фритюр.
  if (
    full.includes('вареник') ||
    full.includes('сырник') ||
    full.includes('дедабокс') ||
    full.includes('деда бокс') ||
    full.includes('деда-бокс') ||
    full.includes('шавербокс') ||
    full.includes('шаверм') ||
    full.includes('шаурм') ||
    full.includes('фрикадел') ||
    full.includes('пюре') ||
    full.includes('вок') ||
    full.includes('wok') ||
    full.includes('удон') ||
    full.includes('котлет') ||
    full.includes('блин') ||
    cat.includes('втор')
  ) {
    return '3';
  }

  // 3. Монитор 1 (Салаты и супы)
  if (
    full.includes('салат') ||
    full.includes('цезар') ||
    full.includes('суп') ||
    full.includes('борщ') ||
    full.includes('солянк') ||
    cat.includes('салат') ||
    cat.includes('суп')
  ) {
    return '1';
  }

  // 4. Монитор 2 (Фритюр, Напитки, Кофе, Мороженое, Коктейли, Десерты)
  if (
    full.includes('кофе') ||
    full.includes('американо') ||
    full.includes('капучино') ||
    full.includes('латте') ||
    full.includes('раф') ||
    full.includes('эспрессо') ||
    full.includes('чай') ||
    full.includes('сок') ||
    full.includes('морс') ||
    full.includes('лимонад') ||
    full.includes('кола') ||
    full.includes('напит') ||
    full.includes('морожен') ||
    full.includes('коктейл') ||
    full.includes('сникерс') ||
    full.includes('пирожн') ||
    full.includes('пирож') ||
    full.includes('десерт') ||
    full.includes('торт') ||
    full.includes('чизкейк') ||
    full.includes('стрипс') ||
    full.includes('наггет') ||
    full.includes('хашбраун') ||
    full.includes('палочк') ||
    full.includes('драник') ||
    full.includes('картофел') ||
    full.includes('айдахо') ||
    /\bфри\b/i.test(full) ||
    cat.includes('фритюр') ||
    cat.includes('напит') ||
    cat.includes('десерт') ||
    cat.includes('морожен')
  ) {
    return '2';
  }

  return '3';
}
