# Интеграция оборудования

React, Spring Boot и Rust Gateway обмениваются сообщениями по hardware.v1. Gateway подключается к Arduino по COM и обращается к HTTPS backend с собственными credentials. React использует staff JWT, тот же STOMP-клиент, что и заказы, и серверные REST snapshots.

```mermaid
flowchart LR
  Arduino[Arduino Uno и L298N] <-->|Serial| Gateway[Rust Gateway]
  Gateway <-->|Device API HTTPS| Backend[Spring Boot]
  Backend <--> DB[(PostgreSQL)]
  Browser[DASTOR React] -->|Staff API HTTPS| Backend
  Backend -->|STOMP WSS| Browser
```

1. В backend задайте независимый `DEVICE_JWT_SECRET`, примените миграции до V4 включительно и настройте HTTPS/WSS. Для очереди кухни и журнала используйте backend с read endpoints из [контракта](HARDWARE_API_CONTRACT.md).
2. Войдите как ADMIN и откройте «Управление → Оборудование». Создайте одноразовый код для Gateway, затем введите его в настольном приложении. Код отображается только в открытом диалоге до регистрации или истечения срока.
3. В Gateway укажите origin HTTPS backend, выберите COM-порт Arduino и дождитесь успешного handshake. Используйте версию Gateway, которая отправляет полный heartbeat. Устройство может находиться на отдельном компьютере.
4. Приостановите приём в Gateway. В «Оборудовании» назначьте шесть станций существующим активным столикам. После осмотра оборудования снимите паузу. Frontend отображает состояние, подтверждённое сервером.
5. На кухне откройте «Конвейер», выберите Gateway и нажмите «Подключить пульт». Активная привязка появляется после STOMP receipt и загрузки снимка. Повторите для другого устройства, если рабочее место меняется.

Backend владеет механикой выдачи команд. Browser никогда не передаёт номер физической станции в команду и использует server mapping только для предварительного отображения. Управление через шесть кнопок описано в [PHYSICAL_CONTROLLER.md](PHYSICAL_CONTROLLER.md).

Rust Gateway передаёт serial connection, подтверждённый handshake, версию, capabilities, положение и готовность. Для TIMED_CONVEYOR currentPosition остаётся null, homeConfirmed отражает загрузку, estimatedPosition обозначает только расчётную станцию. Текущая версия Gateway объявляет MOVE_TO. Дополнительные STATUS/STOP на сайте доступны только для Gateway, который объявил и реализовал эти операции. Постановка заказа в очередь, подтверждение Arduino, прибытие и получение имеют разные статусы.
