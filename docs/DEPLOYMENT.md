# Railway: облачная демоверсия

Проект: crm-builders. GitHub: bruhpolist/crm_builders, ветка main. Web: https://web-production-55196d41.up.railway.app . В Railway используются отдельные сервисы web и Postgres; volume web монтируется в /app/uploads. Регион и ресурсы — стандартные настройки проекта, GPU/модель не разворачиваются.

## Запуск

Корневой Dockerfile собирает React/Vite и TypeScript, затем запускает Fastify со статическим интерфейсом на одном домене. .railway/railway.ts задаёт проверку /api/health и pre-deploy `npm run db:prepare:demo --workspace server`: миграции, затем идемпотентный seed, включая историю 2025. Обе стадии объединены внутри npm-скрипта, поскольку pre-deploy Railway не следует считать интерактивным shell. Данные облака созданы заново из моков; локальные записи, файлы, cookie и пароли не переносились. Последующие seed не переписывают пользовательские записи.

Production требует NODE_ENV=production, SERVE_CLIENT=true, PORT=3001, API_HOST=0.0.0.0, UPLOAD_DIR=/app/uploads, APP_ORIGIN с точным HTTPS-origin без завершающего слеша и DATABASE_URL через ссылку на Postgres.DATABASE_URL. Постоянный том обязателен для файлов. Pre-deploy не использует volume: [ограничение Railway](https://docs.railway.com/deployments/pre-deploy-command).

## Доступ

Имена аккаунтов admin, logist, financier; пароли задаются отдельными Railway Variables ADMIN_PASSWORD, LOGIST_PASSWORD, FINANCIER_PASSWORD (минимум 16 символов). Слабые локальные пароли в production не включаются. При изменении переменной пароля и перезапуске сервер обновляет пароль соответствующего аккаунта и отзывает его старые сессии. Cookie HttpOnly/SameSite=Strict/Secure; браузерные изменения принимаются только с APP_ORIGIN. PostgreSQL подключается через приватный адрес Railway.

Фактические сгенерированные пароли находятся только в Railway Variables и локальном .local/RAILWAY_ACCESS.md с правами 0600. Не переносить этот файл в Git/документацию. .env, .local, дампы и вложения исключены из Git и Docker-контекста.

## ИИ

ASSISTANT_ENABLED=false: пункт помощника скрыт, API возвращает понятное сообщение об отключении. Для подключения позже нужен доступный из Railway Ollama endpoint, переменные OLLAMA_BASE_URL/OLLAMA_MODEL и ASSISTANT_ENABLED=true. localhost компьютера разработчика из облака недоступен; GPU и платные LLM API этим деплоем не создаются.

## Проверки и обновления

npm run build, npm test, npm run test:finance, npm run test:production. Последние два сценария создают временные базы, не меняя рабочие данные. Production smoke проверяет статический клиент/JS, защиту API, отказ локальному паролю, Secure cookie, Origin и выключенный ИИ. GitHub Actions повторяет проверки с PostgreSQL 17.

Схему меняют только новые миграции. Перед разрушительными изменениями — резервная копия БД и volume. Не использовать пересоздание базы/volume для обычного обновления. Миграции 009 и последующие сохраняют одну организацию; банковские счета и их старые ID остаются прежними. Промышленная налоговая политика, окончательная матрица ролей, мониторинг и согласованные процедуры резервирования остаются отдельными задачами.

## Актуальный формат Railway IaC

Конфигурация сервиса перенесена в `.railway/railway.ts` с partial web. Старый railway.json удалён: Railway сообщил о завершении поддержки этого формата с 01.12.2026. Перед изменением инфраструктуры выполнять `npx @railway/cli config plan`, проверять отсутствие удалений PostgreSQL/volume и лишь затем `npx @railway/cli config apply --yes`. Модель явно сохраняет существующий web-volume; переменные unmanaged, секреты не выгружаются в файл. Изменения кода из main запускают GitHub autodeploy, изменения IaC применяются отдельно через CLI. Описание формата: [Railway IaC](https://docs.railway.com/infrastructure-as-code).
