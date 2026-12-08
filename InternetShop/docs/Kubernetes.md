1. Запустить контейнеры:

```bash
docker compose up -d 
```

2. Остановить контейнер, который будем использовать в Kebernetes:

```bash
docker compose stop api
```

3. Зайти в Docker и нажать следующее:

Kubernetes->Create cluster

Выбрать:

Provisioning method: kind

4. Создать секреты:

```bash
kubectl create secret generic internetshop-secrets --from-literal="ConnectionStrings__InternetShopDb=Host=host.docker.internal;Port=5434;Database=internet_shop_db;Username=shop_user;Password=shop_password" --from-literal="ConnectionStrings__InternetShopReplicaDb=Host=host.docker.internal;Port=5435;Database=internet_shop_db;Username=shop_user;Password=shop_password" --dry-run=client -o yaml | kubectl apply -f -
```

5. Применить манифесты:

```bash
kubectl apply -f k8s/configmap.yaml
kubectl apply -f k8s/deployment.yaml
kubectl apply -f k8s/service.yaml
```

Немного подожжать и выполнить:
```bash
kubectl rollout status deployment/internetshop-api --timeout=180s
kubectl get pods -l app=internetshop-api -o wide
```

6. Открыть отдельный терминал и в нем:

```bash
kubectl port-forward service/internetshop-api 8081:8080
```

В отдельном терминале проверить доступность кластера:
```bash
curl.exe -i "http://localhost:8081/health"
curl.exe -i "http://localhost:8081/api/time"
curl.exe -i "http://localhost:8081/api/products"
curl.exe -i "http://localhost:8081/api/replication/status"
```

7. Масштабирование с 1 до 3 подов:

```bash
kubectl scale deployment internetshop-api --replicas=3
kubectl rollout status deployment/internetshop-api
kubectl get deployment internetshop-api
kubectl get pods -l app=internetshop-api -o wide
```

8. Масштабирование с 3 до 2 подов:
```bash
kubectl scale deployment internetshop-api --replicas=2
kubectl rollout status deployment/internetshop-api
kubectl get pods -l app=internetshop-api
```

9. Симулировать отказ одного пода(сработает автовосстановелние):

Чтобы получить все доступные поды:
```bash
kubectl get pods -l app=internetshop-api
```

Чтобы повалить конкретный под по имени:
```bash
kubectl delete pod <pod-name>
```

