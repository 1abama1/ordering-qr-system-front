---
name: Ordering QR System
description: Гостевое меню, рабочие экраны ресторана и управление оборудованием
colors:
  background: "#f5f3ed"
  surface: "#fffefa"
  surface-muted: "#eeece4"
  surface-hover: "#e8ebe2"
  text: "#202821"
  muted: "#586459"
  border: "#d8dcd1"
  control-border: "#818d80"
  brand: "#244638"
  brand-hover: "#19362a"
  brand-ink: "#f7faf5"
  nav: "#203b30"
  nav-active: "#39574a"
  nav-muted: "#c8d6cd"
  focus: "#9a4527"
  selection: "#dce9da"
  success: "#28573e"
  success-bg: "#e4efe4"
  warning: "#79451d"
  warning-bg: "#f7ead4"
  danger: "#922e23"
  danger-hover: "#73251d"
  danger-bg: "#f8e7e1"
  hardware-dark-background: "#15221c"
  hardware-dark-surface: "#1d2d25"
  hardware-dark-text: "#f0f5ee"
  hardware-dark-brand: "#a7d3b6"
typography:
  body:
    fontFamily: "'Segoe UI', system-ui, -apple-system, Arial, sans-serif"
    fontSize: "15px"
    lineHeight: 1.5
  headline:
    fontSize: "clamp(1.75rem, 1.35rem + 1.1vw, 2.48rem)"
    fontWeight: 690
    lineHeight: 1.16
    letterSpacing: "-0.026em"
  section-title:
    fontSize: "1.3rem"
    fontWeight: 690
    lineHeight: 1.16
    letterSpacing: "-0.013em"
  item-title:
    fontSize: "1.06rem"
    fontWeight: 690
    lineHeight: 1.16
  small:
    fontSize: "0.84rem"
  button:
    fontSize: "0.9rem"
    fontWeight: 660
    lineHeight: 1.25
rounded:
  status: "4px"
  control: "8px"
  panel: "12px"
spacing:
  space-1: "4px"
  space-2: "8px"
  space-3: "12px"
  space-4: "16px"
  space-5: "24px"
  space-6: "32px"
  space-7: "48px"
  gutter: "clamp(16px, 3.15vw, 52px)"
  touch: "44px"
components:
  button-primary:
    backgroundColor: "{colors.brand}"
    textColor: "{colors.brand-ink}"
    typography: "{typography.button}"
    rounded: "{rounded.control}"
    padding: "8px 14px"
  button-primary-hover:
    backgroundColor: "{colors.brand-hover}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.button}"
    rounded: "{rounded.control}"
    padding: "8px 14px"
  button-secondary-hover:
    backgroundColor: "{colors.surface-hover}"
  button-ghost:
    typography: "{typography.button}"
    rounded: "{rounded.control}"
    padding: "8px 14px"
  button-ghost-hover:
    backgroundColor: "{colors.surface-hover}"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "#fff"
    typography: "{typography.button}"
    rounded: "{rounded.control}"
    padding: "8px 14px"
  button-danger-hover:
    backgroundColor: "{colors.danger-hover}"
  search:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.muted}"
    rounded: "{rounded.control}"
  staff-nav:
    backgroundColor: "{colors.nav}"
    textColor: "{colors.nav-muted}"
  staff-nav-current:
    backgroundColor: "{colors.nav-active}"
    textColor: "{colors.brand-ink}"
    rounded: "{rounded.control}"
    padding: "7px 11px"
  badge:
    backgroundColor: "{colors.surface-muted}"
    textColor: "{colors.muted}"
    rounded: "{rounded.status}"
    padding: "3px 8px"
  badge-available:
    backgroundColor: "{colors.success-bg}"
    textColor: "{colors.success}"
  badge-stopped:
    backgroundColor: "{colors.warning-bg}"
    textColor: "{colors.warning}"
  menu-card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.panel}"
    padding: "{spacing.space-4}"
  menu-card-unavailable:
    backgroundColor: "{colors.surface-muted}"
  order-card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.control}"
    padding: "{spacing.space-3}"
  station:
    backgroundColor: "{colors.background}"
    rounded: "{rounded.status}"
    padding: "7px 8px"
  station-current:
    backgroundColor: "{colors.success-bg}"
---

# Design System: Ordering QR System

## Overview

**Creative North Star** — Рабочие данные в первом экране

Все экраны работают в режиме Operate. Гость читает меню как список блюд. Кухня работает с двумя очередями. Администратор видит данные строками. Оператор сверяет состояние оборудования и шесть пронумерованных станций.

Тёплый фон объединяет экраны. На рабочих поверхностях тонкие линии отделяют позиции, а цвет показывает статус, выбранный раздел или доступное действие рядом с данными.

**Key Characteristics**

- Поиск, категории и блюда в начале меню.
- Номер столика и действия в карточке кухонного заказа.
- Строки с данными и действиями в управлении рестораном.
- Состояние оборудования и схема станций в начале экрана конвейера.

### Direction contract

- **THESIS** Меню и очередь заказов помещают рабочие данные в первый экран.
- **OWN-WORLD** Тёплый фон, светлые рабочие поверхности, тёмно-зелёная навигация, тонкие границы и локальные цвета состояний.
- **STORY** Гость выбирает блюдо и проверяет итог. Кухня принимает заказ по номеру столика. Оператор видит подтверждённую позицию. Администратор открывает нужный раздел из обзора.
- **FIRST VIEWPORT** Меню начинается с поиска, категорий и блюд, кухня с заказов, конвейер с состояния оборудования и схемы станций. Действия соседствуют с объектом.
- **FORM** Структура определена сценарием каждой роли. seed: none (unavailable).
- **FINISH** “unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance”

## Colors

- `background` задаёт тёплую основу, `surface` выделяет рабочие блоки, `surface-muted` отделяет вторичные области. `border` делит строки, `control-border` очерчивает интерактивные поля.
- `brand` и `brand-ink` образуют пару для основного действия и выбранной категории. `nav`, `nav-active` и `nav-muted` поддерживают навигацию персонала и шапку гостя.
- `success`, `warning` и `danger` работают с соответствующими фонами. Зелёный сопровождает готовность, янтарный выделяет предупреждения, красный обозначает ошибку, просрочку или опасное действие.
- Тёмный режим кухни использует `hardware-dark-background`, `hardware-dark-surface`, `hardware-dark-text` и `hardware-dark-brand`. Повышенная контрастность на экране конвейера усиливает границы и задаёт синий контур фокуса в светлой теме и жёлтый в тёмной.

## Typography

Segoe UI с системными шрифтами в запасе применяется в интерфейсе. Основной текст использует 15 px и межстрочный интервал 1,5. Заголовки страницы и раздела используют вес 690, в карточке блюда название набрано с весом 700. Вторичные подписи используют меньший размер и приглушённый цвет. Табличные цифры помогают сравнивать цены, количество, время и номера.

## Layout

Шкала отступов идёт от 4 до 48 px. Боковые поля меняются от 16 до 52 px. Гостевой контейнер ограничен 1460 px, корзина 1050 px, рабочие области персонала 1580 px. Меню сочетает список категорий шириной 155–212 px и сетку карточек с целевой минимальной шириной 335 px. На широком экране боковая навигация администратора занимает 228 px.

| Условие | Изменение |
| --- | --- |
| Окно ≤ 1023 px | Навигация администратора перемещается наверх, кухонная навигация занимает отдельную строку. |
| Окно ≤ 767 px | Категории меню доступны в нативном списке с подписью, корзина становится одноколоночной. Администратор раскрывает разделы кнопкой, записи меню показывают подписи полей внутри строк. |
| Окно ≤ 640 px | Панель подсказок пульта возвращается в обычный поток. |
| Окно ≤ 599 px | Кухонные очереди и обзор администратора выстраиваются вертикально. Пункты кухонной навигации переносятся, а над очередями закрепляются ссылки со счётчиками. |
| Окно ≤ 479 px | Поиск в меню занимает всю ширину, корзина скрывает миниатюры, двухколоночные поля формы переходят в один столбец. |
| Контейнер оборудования ≤ 980 px и ≤ 640 px | Верхние панели переходят с трёх колонок на две, затем на одну. |
| Контейнер карточки заказа ≥ 310 px | Два действия встают рядом, одиночное занимает всю строку. |

## Elevation & Depth

Рабочие слои различаются тоном и границей в 1 px. Модальное окно приподнято тенью `0 18px 54px #121e1738` над затемнением. У текущего пункта навигации внутренняя обводка `inset 0 0 0 1px #8aa796`. При системном запросе уменьшенного движения анимации и переходы сокращаются до `0.01ms`.

## Shapes

Скругление 4 px применяется на статусах и ячейках станций, 8 px на кнопках, полях, карточках заказов и фото, 12 px на панелях. Интерактивные элементы получают видимый контур при клавиатурном фокусе. Основной контур и выделение пультом имеют толщину 3 px и отступ 2 px. Увеличенный контур оборудования имеет толщину 5 px.

## Components

- **Кнопка.** Минимальная высота составляет 44 px, в карточке заказа 46 px. Пиктограммные варианты имеют ширину 44 px. Основная кнопка залита зелёным, вторичная имеет обводку, контекстная сохраняет цвет окружения, опасная залита красным. Наведение меняет фон. Недоступные кнопки имеют непрозрачность 0,58.
- **Поиск и поля.** Поиск объединяет значок, поле и при необходимости кнопку очистки. Контур поиска при фокусе имеет толщину 2 px. Обычные поля занимают доступную ширину, используют минимальную высоту 44 px и границу 1 px. Ошибка поля меняет цвет границы и сопровождается текстом.
- **Навигация и статусы.** Текущий раздел персонала получает заливку и обводку, выбранная категория меню получает основной зелёный цвет. Компактные метки сохраняют короткое текстовое состояние рядом с данными.
- **Блюдо и корзина.** Название и описание слева, изображение из каталога справа, цена и количество внизу. Недоступное блюдо получает приглушённую поверхность и текстовую метку. Если корзина заполнена, итог и переход к заказу остаются в закреплённой снизу ссылке меню.
- **Карточка заказа.** Номер столика расположен рядом с таймером, позиции разделены линиями сверху и снизу, действия находятся под заказом. Новая карточка выделяется зелёной границей, таймер меняется по срочности.
- **Станции доставки.** Шесть ячеек в три колонки. Текущая позиция обозначена зелёной заливкой и сплошной рамкой, цель — пунктирной рамкой. Состояния подписаны в ячейках и легенде.

## Do's and Don'ts

### Do

- **Do** Располагать действие рядом с блюдом, заказом или строкой оборудования.
- **Do** Использовать табличные цифры для цен, количества и таймеров.

### Don't

- **Don't** Передавать состояние только цветом. Сохранять текстовые метки статусов и подписи позиций конвейера.
