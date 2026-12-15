# Запуск нагрузочных тестов

## 1. Поднять кластер:
```bash
docker compose up -d --build
```
Также можно проверить:
```bash
curl.exe http://127.0.0.1:5000/health
```

## 2. Запустить нагрузочный тест:

```bash
docker run --rm `
  --network internet-shop_default `
  -v "${PWD}:/scripts" `
  grafana/k6 run /scripts/load-test.js
  ```

## 3. Посмотреть ресурсы:

Из другого терминала запустить:
```bash
docker stats internet-shop-api internet-shop-db
```