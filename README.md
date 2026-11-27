# CEOroom

Личная комната Паши. Адрес: https://polskaflorapa-ctrl.github.io

Это только витрина: файлы сюда кладёт `node deploy.js` из приватного репозитория
`ceoroom-koncept` (`kod/main`). Руками тут ничего не правим — при следующей выкладке затрётся.

Данные и вход — в Supabase (проект `ceoroom-pasza`), сюда не попадают.
Ключ в `config.js` публичный по задумке Supabase: доступ закрыт RLS и проверкой владельца.
