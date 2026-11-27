// Публичные настройки CEOroom (не секреты: publishable-ключ виден любому браузеру по задумке Supabase,
// доступ к данным закрыт RLS и проверкой JWT владельца в функциях).
// 27.11.2026: свой проект Паши — ceoroom-pasza (организация Koszenia), отдельный от приватного проекта Владимира.
window.CEOROOM = {
  supabaseUrl: "https://obvzhicbiflbfqaqqpfj.supabase.co",
  publishableKey: "sb_publishable_-m22m4QYBYH93xYIey6xtw_tX_sqJ0X",
  // Основной адрес: вход держится только тут; на других адресах экран входа ведёт сюда.
  // Хостинг — GitHub Pages: репозиторий polskaflorapa-ctrl/polskaflorapa-ctrl.github.io (публичный,
  // иначе Pages на бесплатном тарифе не работает). Выкладка: node deploy.js в корне kod/main.
  // Локально та же страница — node serve.js → http://localhost:8788 (тоже разрешён в OWNER_APP_ORIGIN).
  // Внутри Supabase страницу держать нельзя: и Storage, и edge-функции отдают HTML как text/plain
  // с CSP sandbox (защита от фишинга), скрипты не выполняются.
  // При переезде поменять этот адрес И секрет OWNER_APP_ORIGIN проекта.
  appOrigin: "https://polskaflorapa-ctrl.github.io",
};
