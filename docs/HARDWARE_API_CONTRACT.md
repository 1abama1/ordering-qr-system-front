# Контракт hardware.v1 для React

HTTP hardware endpoints требуют staff JWT. TypeScript types выведены из Zod в `src/features/hardware/schemas.ts`. Авторизация устройства и serial bridge реализованы в Gateway. Backend Problem Details используется для ошибок. Состояния заказов остаются PENDING, COOKING и COMPLETED.

| Метод и путь после /api/hardware | Назначение |
|---|---|
| GET /devices, /devices/{id} | список и снимок Gateway |
| GET /devices/{id}/diagnostics | ADMIN, живая привязка `{controllerStaff,controllerExpiresAt}` и последние 50 audit rows |
| POST /pairings | ADMIN, `{name}` → `{pairingId,pairingCode,expiresAt}` |
| GET /pairings/{id} | ADMIN-владелец, `{deviceId,expiresAt,completed}`, без повторной выдачи кода |
| POST /devices/{id}/revoke | ADMIN, отзыв |
| PUT /devices/{id}/mappings | ADMIN, `{mappings:[{tableNumber,station},...]}` |
| POST /devices/{id}/inspection | ADMIN, `{confirmed:true}` после проверки |
| POST /control-sessions | `{deviceId,browserClientInstanceId}` → control session |
| PUT /control-sessions/{id}/lease | продление текущей подписки |
| DELETE /control-sessions/{id} | освобождение |
| GET /deliveries/eligible | завершённые заказы, доступные для новой попытки |
| GET /deliveries/board?view=ACTIVE | очередь, движение, TIMED_DONE и незавершённая проверка, также поддерживаются ARRIVED, HISTORY, READY |
| GET /deliveries?orderId=… | предыдущие попытки заказа |
| POST /deliveries/{id}/arrival | `{confirmed:true}` после TIMED_DONE и визуальной проверки у столика |
| POST /deliveries/{id}/pickup | `{confirmed:true}` после ARRIVED |
| POST /commands | `{action,orderId?,deviceId,idempotencyKey}` |
| GET /commands?deviceId=…&limit=30, GET /commands/{id} | снимки команд |
| POST /commands/{id}/cancel | отмена до выдачи команды |

Строка delivery board имеет поля `{orderId,tableNumber,completedAt,delivery}`. `delivery` содержит последний DeliveryView либо null. Список отсортирован по убыванию orderId. Следующая страница принимает `before=<последний orderId>` и `limit` от 1 до 50. Eligible может содержать завершённый заказ без mapping выбранного Gateway. UI объясняет ограничение, окончательную проверку выполняет POST команд. Endpoints доставки, pairing progress и диагностики добавлены в соседний backend. Старый релиз возвращает HTTP-ошибку, UI показывает состояние недоступности.

STOMP статус подписан на `/topic/hardware/status`. DEVICE_STATUS собирает fresh device observations, COMMAND_STATUS обновляет очередь и историю через REST. Кнопки приходят на `/topic/hardware/control/{controlSessionId}` как BUTTON_INPUT с `protocolVersion:1`, `eventId`, `deviceId`, `occurredAt` и payload `{controlSessionId,serialEpoch,seq,button,edge,expiresAt}`. Локальный курсор пропускает дубли и просроченные сообщения. Сервер проверяет подписку на inbound/outbound, а изменения выполняются REST.
