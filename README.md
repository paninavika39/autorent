# Поворот — прокат автомобилей

Сайт проката с каталогом, подбором по датам, бронированием и личным кабинетом. Приложение на Django хранит данные в SQLite при локальном запуске и использует PostgreSQL при развёртывании. В комплекте конфигурация Docker Compose с Gunicorn и Caddy для автоматического HTTPS.

## Как работает сайт

| Роль | Возможности |
| --- | --- |
| Гость | Смотреть каталог и условия аренды, подбирать свободный автомобиль по датам и классу, звонить по номеру в шапке сайта. |
| Клиент | Зарегистрироваться с именем, электронной почтой и телефоном, войти по почте и паролю, отправить заявку, просматривать свои бронирования и отменять их до даты получения. |
| Администратор | Войти в `/admin/`, управлять каталогом и пользователями, просматривать заявки и менять их статус. |

Автопарк доступен на главной и на отдельной странице `/catalog/`. При переключении класса выбранные даты сохраняются. Быстрый подбор на сегодня показывает машины на период с текущей даты до завтра по часовому поясу проката.

Заявка получает статус ожидания. Статусы ожидания и подтверждения занимают автомобиль на выбранный период. Дата возврата исключается из периода, поэтому аренды с возвратом и выдачей в один день могут соседствовать. Например, бронирование с 10-го по 12-е число длится двое суток. Сайт сохраняет тариф, залог и итоговую стоимость на момент оформления. Менеджер уточняет способ и срок оплаты при согласовании выдачи. Расчёты проходят вне сайта.

Администратор подтверждает заявки через список бронирований. После возврата подтверждённую бронь можно завершить. Отмена освобождает даты в каталоге. Для снятия автомобиля с витрины используйте поле активности в его карточке в админке, чтобы сохранить историю бронирований.

## Локальный запуск

Потребуется Python 3.12 или новее. Команды ниже рассчитаны на Linux и macOS. В Windows используйте `.venv\Scripts\python.exe` вместо `.venv/bin/python`.

Чтобы получить исходники с Git-историей, выполните команды из каталога, в котором сохранён `povorot.bundle`.

```bash
git clone povorot.bundle autorent
cd autorent
```

Исходники также доступны как ZIP. При работе с ZIP распакуйте архив и перейдите в каталог с `manage.py`. Для локального запуска с SQLite достаточно настроек по умолчанию.

```bash
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python manage.py migrate
.venv/bin/python manage.py seed_demo
.venv/bin/python manage.py createsuperuser
.venv/bin/python manage.py runserver
```

- Лендинг доступен по адресу `http://127.0.0.1:8000/`, каталог — по адресу `http://127.0.0.1:8000/catalog/`.
- Панель администратора доступна по адресу `http://127.0.0.1:8000/admin/`.
- Проверка доступности приложения и БД доступна на `/healthz/`.

`seed_demo` добавляет демонстрационные автомобили. Изображения автомобилей в комплекте сгенерированы для примера. Команду можно выполнить повторно, она сохраняет существующие карточки. `createsuperuser` интерактивно запрашивает почту, имя, телефон и пароль. После запуска можно зарегистрировать клиента обычным способом и пройти весь сценарий бронирования.

## Развёртывание на VPS с Docker Compose

### 1. Подготовьте сервер и домен

- Установите Docker Engine и Docker Compose v2. Проверьте `docker --version` и `docker compose version`.
- Укажите публичный IPv4 сервера в DNS-записи `A` для домена или поддомена сайта. Добавьте `AAAA`, если настроен публичный IPv6. Проверьте, что существующая запись `AAAA` указывает на этот сервер.
- Разрешите входящие TCP-подключения на порты `80` и `443` в файрволе сервера и в панели хостинга. Для HTTP/3 можно дополнительно открыть UDP `443`. Стандартный Compose публикует эти веб-порты через Caddy. Если они заняты действующим reverse proxy, используйте вариант развёртывания с существующим прокси ниже.
- Загрузите репозиторий на сервер и перейдите в каталог с `compose.yaml`. Все команды Compose выполняйте из этого каталога.

### 2. Настройте `.env`

```bash
cp .env.example .env
chmod 600 .env
openssl rand -hex 32
openssl rand -hex 32
```

Впишите один сгенерированный секрет в `DJANGO_SECRET_KEY`, второй в `POSTGRES_PASSWORD`. Укажите домен без `https://` и пути. Сохраните `.env` вне истории Git и ограничьте доступ владельцем файла.

| Переменная | Значение |
| --- | --- |
| `DOMAIN` | Домен сайта, например `rent.example.com`. |
| `ACME_EMAIL` | Рабочая почта администратора для Caddy и удостоверяющего центра. |
| `DJANGO_SECRET_KEY` | Постоянный случайный секрет Django. |
| `POSTGRES_DB`, `POSTGRES_USER` | Имя базы и пользователь, создаваемые PostgreSQL при первом запуске. |
| `POSTGRES_PASSWORD` | Отдельный случайный пароль PostgreSQL. |
| `DJANGO_TIME_ZONE` | Часовой пояс точки проката в формате IANA, например `Asia/Tomsk` или `Europe/Moscow`. По нему определяются текущая дата и правила отмены. |
| `DJANGO_HSTS_SECONDS` | Срок сохранения браузером требования HTTPS. Значение по умолчанию составляет 31 536 000 секунд, или один год. |
| `RENTAL_NAME` | Название проката. |
| `RENTAL_PHONE`, `RENTAL_PHONE_DISPLAY` | Номер для звонка в международном формате, например `+73822000000`, и необязательный отображаемый вариант, например `+7 (3822) 00-00-00`. При смене номера обновите или оставьте пустым `RENTAL_PHONE_DISPLAY`. |
| `RENTAL_EMAIL`, `RENTAL_CITY`, `RENTAL_ADDRESS`, `RENTAL_HOURS` | Почта проката, город, адрес точки выдачи и часы работы. |
| `RENTAL_MAPS_URL` | Необязательная HTTPS-ссылка на точку выдачи на карте. |
| `RENTAL_PRIVACY_URL` | Необязательная HTTPS-ссылка на опубликованную политику обработки персональных данных. По умолчанию используется встроенная страница `/privacy/`. |
| `WEB_CONCURRENCY` | Число процессов Gunicorn в Docker. По умолчанию два. |

Compose устанавливает `DJANGO_ALLOWED_HOSTS` из `DOMAIN`, задаёт HTTPS-источник для CSRF, включает защищённые cookies и HTTPS-редирект и подключает Django к сервису PostgreSQL `db`. Для собственного прокси эти значения задаются явно.

До открытия сайта клиентам замените демонстрационные контакты своими, опубликуйте свои условия аренды и проверьте политику обработки имени, телефона, почты и данных бронирования. Тексты витрины находятся в `templates/rental/home.html`, политика открывается по `/privacy/`. Администратор может указать в карточке автомобиля HTTPS-ссылку на свою фотографию. Локальные изображения поставляются вместе с кодом.

### 3. Запустите приложение и заведите администратора

```bash
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
docker compose exec app python manage.py createsuperuser
```

Приложение выполняет миграции и собирает статику при старте. Compose ждёт готовности PostgreSQL, запускает приложение и затем Caddy. Caddy получает сертификат и перенаправляет HTTP на HTTPS. Выдача сертификата зависит от доступности DNS и веб-портов. Проверить ответ можно командой ниже, подставив свой домен.

```bash
curl --fail --show-error https://rent.example.com/healthz/
```

При необходимости добавьте демонстрационный автопарк отдельной командой.

```bash
docker compose exec app python manage.py seed_demo
```

Откройте `https://rent.example.com/admin/` со своими учётными данными и заполните автопарк. Проверьте телефон, форму регистрации и бронь на будущем интервале под отдельной клиентской учётной записью. Подтвердите эту бронь в админке и убедитесь, что её статус изменился в кабинете клиента.

## Развёртывание с существующим reverse proxy

Для этого варианта хост должен предоставлять Python 3.12+, PostgreSQL и возможность постоянно держать запущенным WSGI-процесс. Подходит VPS с Nginx/Caddy и Python-хостинг с поддержкой WSGI и базы данных. Для тарифа, который отдаёт только статические файлы, потребуется отдельный сервер приложений с PostgreSQL.

Создайте PostgreSQL-базу и отдельного пользователя для приложения с правами на её схему. Задайте те же публичные контакты и секрет в проектном `.env`, а также настройте домен, безопасные cookies и подключение к БД. Ниже пример для reverse proxy на той же машине. Подставьте свои значения `POSTGRES_*` и `DJANGO_SECRET_KEY`.

```dotenv
DJANGO_DEBUG=0
DJANGO_SECRET_KEY=replace-with-a-random-secret
DJANGO_ALLOWED_HOSTS=rent.example.com
DJANGO_CSRF_TRUSTED_ORIGINS=https://rent.example.com
DJANGO_SECURE_COOKIES=1
DJANGO_SECURE_SSL_REDIRECT=1
DJANGO_TRUST_PROXY=1
POSTGRES_DB=autorent
POSTGRES_USER=autorent
POSTGRES_PASSWORD=replace-with-a-database-password
POSTGRES_HOST=127.0.0.1
POSTGRES_PORT=5432
```

Если поставщик PostgreSQL требует шифрование соединения, укажите `POSTGRES_SSLMODE` по его инструкции, например `require`.

Выполните подготовку из каталога репозитория от имени системного пользователя приложения, которому принадлежит файл `.env`.

```bash
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python manage.py migrate --noinput
.venv/bin/python manage.py collectstatic --noinput
.venv/bin/python manage.py createsuperuser
.venv/bin/gunicorn config.wsgi:application --bind 127.0.0.1:8000 --workers 2
```

После проверки остановите пробный процесс Gunicorn клавишами `Ctrl+C`, чтобы освободить порт `8000`. В эксплуатации запускайте Gunicorn через диспетчер процессов или WSGI-панель хостинга. Точка входа для панели `config.wsgi:application`. Для Linux с systemd подходит файл `/etc/systemd/system/autorent.service`. Он предполагает созданного системного пользователя `autorent` и каталог `/srv/autorent`, в котором этот пользователь может читать код и `.env`.

```ini
[Unit]
Description=Autorent Django application
After=network.target

[Service]
User=autorent
Group=autorent
WorkingDirectory=/srv/autorent
ExecStart=/srv/autorent/.venv/bin/gunicorn config.wsgi:application --bind 127.0.0.1:8000 --workers 2
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

После сохранения сервиса выполните `sudo systemctl daemon-reload` и `sudo systemctl enable --now autorent`. В уже настроенном HTTPS-сервере Nginx добавьте следующий блок. Статику отдаёт само приложение через WhiteNoise.

```nginx
location / {
    proxy_pass http://127.0.0.1:8000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
```

Оставьте порт Gunicorn доступным только reverse proxy. `DJANGO_TRUST_PROXY=1` предполагает, что reverse proxy сам устанавливает `X-Forwarded-Proto`. Для HTTP настройте перенаправление на HTTPS в прокси. После проверки конфигурации Nginx с `sudo nginx -t` примените её через `sudo systemctl reload nginx` и проверьте `/healthz/` по HTTPS. При обновлении кода повторите установку зависимостей, миграции и сборку статики, затем перезапустите сервис.

## Обновление и резервные копии

### Обновление версии на VPS

Сделайте копию БД. Обновите исходники из репозитория или перенесите новый релиз поверх текущего кода, сохранив `.env`. Выполните следующие команды. Конфигурация рассчитана на один экземпляр сервиса `app`; при его пересоздании возможен короткий перерыв. Тома Compose сохраняются между обновлениями контейнеров.

```bash
docker compose up -d --build --wait
docker compose ps
docker compose logs --tail=80 app
```

### Копирование PostgreSQL

```bash
mkdir -p backups
chmod 700 backups
umask 077
backup="backups/autorent-$(date -u +%Y%m%dT%H%M%SZ).dump"
docker compose exec -T db sh -c 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$backup"
docker compose exec -T db pg_restore --list < "$backup"
```

Храните проверенную копию вне VPS с ограничением доступа к персональным данным. Приватную копию `.env` храните отдельно. Проверяйте восстановление в отдельной базе. Для хостинга со своим PostgreSQL тот же формат поддерживают `pg_dump -Fc` и `pg_restore` при подключении по реквизитам хостинга.

### Восстановление в отдельную базу

Укажите сохранённый архив как `backup`, запустите команды из каталога проекта и запишите имя новой базы из команды `printf`.

```bash
backup=backups/autorent-YYYYMMDDTHHMMSSZ.dump
restore_db="autorent_restore_$(date -u +%Y%m%d%H%M%S)"
docker compose exec -T db sh -c 'exec createdb -U "$POSTGRES_USER" "$1"' sh "$restore_db"
docker compose exec -T db sh -c 'exec pg_restore -U "$POSTGRES_USER" -d "$1" --no-owner --exit-on-error --single-transaction' sh "$restore_db" < "$backup"
printf '%s\n' "$restore_db"
```

Для переключения работающего сайта на восстановленные данные остановите веб-сервисы командой `docker compose stop proxy app`, укажите эту базу в `POSTGRES_DB` и выполните `docker compose up -d --wait`. Выберите архив с учётом момента создания копии, потому что изменения после него останутся в прежней базе. Проверьте сайт, доступ администратора и брони после переключения. Для отката можно вернуть прежнее значение `POSTGRES_DB` и пересоздать сервисы той же командой. Тома `db_data`, `caddy_data` и `caddy_config` содержат БД, TLS-данные и конфигурацию прокси. Команда `docker compose down --volumes` удаляет эти тома.

## Диагностика

```bash
docker compose ps
docker compose logs --tail=100 db app proxy
docker compose exec app python manage.py showmigrations
docker compose exec app python manage.py check --deploy
```

Предупреждения Django `security.W005` и `security.W021` связаны с настройками HSTS. В базовой конфигурации HSTS распространяется на текущий домен. Расширение на поддомены и включение в список предзагрузки браузеров зависят от настройки доменов вашей компании.

| Симптом | Что проверить |
| --- | --- |
| Caddy не выдаёт сертификат | DNS `A`/`AAAA`, доступность TCP `80` и `443`, наличие другого процесса на этих портах, логи `proxy`. |
| Ошибка Django `DisallowedHost` | `DOMAIN` без схемы и порта, `DJANGO_ALLOWED_HOSTS` в самостоятельной установке, заголовок `Host` от прокси. |
| `403` при отправке формы или повторный HTTPS-редирект | Публичный HTTPS-адрес, `DJANGO_CSRF_TRUSTED_ORIGINS`, `DJANGO_TRUST_PROXY` и заголовок `X-Forwarded-Proto` от прокси. |
| `502` или `/healthz/` возвращает `503` | Логи `app` и `db`, пароль, имя базы и состояние PostgreSQL. Изменение `POSTGRES_PASSWORD` в `.env` для уже созданного тома требует сменить пароль роли в самой БД. |
| Локально открывается пустой каталог | Выполните `seed_demo` или добавьте активный автомобиль через админку. |
| Админка или сайт открываются без оформления | Результат `collectstatic`, логи приложения и доступ к `/static/` через прокси. |

## Код и Git

`config/` содержит настройки Django, `rental/` — модели, формы, бронирование и администрирование, `templates/` — HTML, `static/` — стили и локальные изображения. Конфигурация VPS находится в `compose.yaml`, `Dockerfile` и `deploy/`.

Чтобы обновить свою Git-копию из более нового `povorot.bundle`, сохраните файл и выполните из папки проекта следующие команды. Укажите фактический путь к скачанному файлу.

```bash
git fetch /path/to/povorot.bundle main
git merge --ff-only FETCH_HEAD
```

Для публикации исходников создайте пустой приватный репозиторий на выбранном Git-сервисе. После клонирования из `povorot.bundle` задайте новый адрес `origin` и отправьте ветку `main`, подставив свой SSH-адрес.

```bash
git remote set-url origin git@github.com:YOUR_ACCOUNT/autorent.git
git push -u origin main
```

Если вы распаковали ZIP, создайте первый коммит и добавьте `origin` перед отправкой.

```bash
git init -b main
git add .
git commit -m "Initial commit"
git remote add origin git@github.com:YOUR_ACCOUNT/autorent.git
git push -u origin main
```
