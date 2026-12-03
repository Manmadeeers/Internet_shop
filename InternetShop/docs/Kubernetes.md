# Kubernetes setup

This guide deploys the InternetShop API in the Docker Desktop Kubernetes
cluster. PostgreSQL, message brokers, subscribers, and consensus nodes continue
to run through Docker Compose. Only the API is moved to Kubernetes so that it
can be scaled and its recovery behavior can be demonstrated.

Run the commands from the `InternetShop` directory unless a step says
otherwise. Docker commands use the `desktop-linux` context because the project
uses Docker Desktop on Linux.

## 1. Build and verify the API before Kubernetes

Build the API image:

```bash
docker --context desktop-linux compose build api
```

Start the complete Compose application:

```bash
docker --context desktop-linux compose up -d
docker --context desktop-linux compose ps
```

Verify the Compose API before moving it to Kubernetes:

```bash
curl -i http://localhost:5000/health
curl -i http://localhost:5000/api/time
curl -i http://localhost:5000/api/products
```

## 2. Create the Kubernetes image tag

Tag the image built by Compose:

```bash
docker --context desktop-linux tag \
  internetshop-api:latest \
  internetshop-api:lab9
```

Verify that the tag exists in Docker Desktop's image store:

```bash
docker --context desktop-linux image ls internetshop-api

docker --context desktop-linux image inspect \
  internetshop-api:lab9
```

The Deployment uses `imagePullPolicy: IfNotPresent`, which allows the Docker
Desktop Kind cluster to use the locally built image through the containerd
image store.

## 3. Keep the dependencies running and stop the Compose API

All Compose dependencies must remain running. Stop only the API because its
replacement will run in Kubernetes:

```bash
docker --context desktop-linux compose stop api
docker --context desktop-linux compose ps
```

The following host ports are used by the Kubernetes API:

| Dependency | Host port |
| --- | ---: |
| PostgreSQL primary | 5434 |
| PostgreSQL replica | 5435 |
| Message broker 1 | 5090 |
| Message broker 2 | 5091 |
| Consensus nodes | 5201-5205 |

## 4. Verify the Kubernetes cluster

Select the Docker Desktop context and check the cluster:

```bash
kubectl config use-context docker-desktop
kubectl cluster-info
kubectl get nodes -o wide
```

The `docker-desktop` node must show `Ready` before continuing.

## 5. Create the Kubernetes Secret

Database credentials are not stored in the repository manifests. Create the
Secret from the credentials and published ports in `docker-compose.yaml`:

```bash
kubectl create secret generic internetshop-secrets \
  --from-literal='ConnectionStrings__InternetShopDb=Host=host.docker.internal;Port=5434;Database=internet_shop_db;Username=shop_user;Password=shop_password' \
  --from-literal='ConnectionStrings__InternetShopReplicaDb=Host=host.docker.internal;Port=5435;Database=internet_shop_db;Username=shop_user;Password=shop_password'
```

Verify that the Secret exists without printing its values:

```bash
kubectl get secret internetshop-secrets
```

If the Secret already exists and must be updated, generate its YAML on standard
output and apply it without writing the credentials to a file:

```bash
kubectl create secret generic internetshop-secrets \
  --from-literal='ConnectionStrings__InternetShopDb=Host=host.docker.internal;Port=5434;Database=internet_shop_db;Username=shop_user;Password=shop_password' \
  --from-literal='ConnectionStrings__InternetShopReplicaDb=Host=host.docker.internal;Port=5435;Database=internet_shop_db;Username=shop_user;Password=shop_password' \
  --dry-run=client -o yaml | kubectl apply -f -
```

## 6. Apply the manifests

Apply the ConfigMap, Deployment, and Service:

```bash
kubectl apply -f k8s/configmap.yaml
kubectl apply -f k8s/deployment.yaml
kubectl apply -f k8s/service.yaml
```

Check the created objects:

```bash
kubectl get configmaps
kubectl get deployments
kubectl get pods
kubectl get services
```

Wait for the API Deployment:

```bash
kubectl rollout status deployment/internetshop-api --timeout=180s
kubectl get pods -l app=internetshop-api -o wide
```

The Pod should reach `Running` and show `1/1` containers ready.

## 7. Diagnose a Pod that does not become ready

List the matching Pods:

```bash
kubectl get pods -l app=internetshop-api
```

Use the real Pod name in the following commands:

```bash
kubectl describe pod <pod-name>
kubectl logs <pod-name>
kubectl get events --sort-by=.metadata.creationTimestamp
```

Common causes are:

- `ErrImagePull` or `ImagePullBackOff`: the `internetshop-api:lab9` tag is
  missing from Docker Desktop's image store;
- `CreateContainerConfigError`: `internetshop-config` or
  `internetshop-secrets` is missing;
- readiness probe failure: the API cannot connect to PostgreSQL on ports 5434
  and 5435;
- `CrashLoopBackOff`: inspect the application log and the Pod's last exit
  reason.

## 8. Access the API through the Service

Forward local port 8081 to the Service in a separate terminal and leave the
command running:

```bash
kubectl port-forward service/internetshop-api 8081:8080
```

Use another terminal to test the application:

```bash
curl -i http://localhost:8081/health
curl -i http://localhost:8081/api/time
curl -i http://localhost:8081/api/products
curl -i http://localhost:8081/api/replication/status
```

Swagger is available at:

```text
http://localhost:8081/swagger
```

Use Swagger or the existing client to perform and record at least three domain
operations, for example retrieving products, creating an order, and retrieving
the resulting order. Observe the application log while testing:

```bash
kubectl logs -f deployment/internetshop-api
```

## 9. Scale from one to three instances

```bash
kubectl scale deployment internetshop-api --replicas=3
kubectl rollout status deployment/internetshop-api
kubectl get deployment internetshop-api
kubectl get pods -l app=internetshop-api -o wide
```

There should be three Running Pods. Verify that the Service remains available:

```bash
curl -i http://localhost:8081/health
```

All replicas use the same PostgreSQL databases and Compose-hosted supporting
services. Scaling the API does not create independent copies of those
dependencies.

## 10. Reduce the number of instances

```bash
kubectl scale deployment internetshop-api --replicas=2
kubectl rollout status deployment/internetshop-api
kubectl get pods -l app=internetshop-api
```

There should now be two Pods.

## 11. Test automatic recovery

List the Pods and choose one name:

```bash
kubectl get pods -l app=internetshop-api
```

Delete the selected Pod:

```bash
kubectl delete pod <pod-name>
```

Watch Kubernetes create its replacement:

```bash
kubectl get pods -l app=internetshop-api -w
```

Press `Ctrl+C` after the replacement reaches `Running`, then verify the desired
and actual replica counts:

```bash
kubectl get deployment internetshop-api
kubectl get pods -l app=internetshop-api
```

If port-forward stopped because its selected Pod was deleted, start it again:

```bash
kubectl port-forward service/internetshop-api 8081:8080
```

Confirm that the API recovered:

```bash
curl -i http://localhost:8081/health
```

## 12. Verify and change ConfigMap values

The ConfigMap supplies both a lab identifier and settings that the application
actually binds through its `Lab` options:

```bash
kubectl exec deployment/internetshop-api -- printenv APP_MODE
kubectl exec deployment/internetshop-api -- printenv Lab__RaceDelaySeconds
```

Edit `k8s/configmap.yaml`, for example changing:

```yaml
Lab__RaceDelaySeconds: "1"
```

to:

```yaml
Lab__RaceDelaySeconds: "3"
```

Apply the change and restart the Pods because environment variables in existing
Pods are not updated automatically:

```bash
kubectl apply -f k8s/configmap.yaml
kubectl rollout restart deployment/internetshop-api
kubectl rollout status deployment/internetshop-api
kubectl exec deployment/internetshop-api -- printenv Lab__RaceDelaySeconds
```

## 13. Introduce and diagnose an intentional error

Set an image tag that does not exist:

```bash
kubectl set image deployment/internetshop-api \
  internetshop-api=internetshop-api:missing-lab-image
```

Diagnose the resulting rollout failure:

```bash
kubectl rollout status deployment/internetshop-api --timeout=60s
kubectl get pods
kubectl describe pod <failing-pod-name>
kubectl get events --sort-by=.metadata.creationTimestamp
```

Restore the correct image and verify recovery:

```bash
kubectl set image deployment/internetshop-api \
  internetshop-api=internetshop-api:lab9
kubectl rollout status deployment/internetshop-api --timeout=180s
kubectl get pods -l app=internetshop-api
```

## 14. Results to record

Save the important command output or screenshots for the report:

```bash
kubectl cluster-info
kubectl get nodes -o wide
kubectl get deployments
kubectl get pods -o wide
kubectl get services
kubectl get configmaps
kubectl logs deployment/internetshop-api --tail=100
```

The report should show:

- the ready local cluster and node;
- the initial one-Pod Deployment;
- matching Deployment labels and Service selector;
- successful access through port-forward;
- at least three successful domain operations;
- scaling from one to three Pods and then down to two;
- deletion and automatic replacement of a managed Pod;
- the ConfigMap value before and after modification;
- the intentional deployment error, its diagnosis, and the repaired rollout.

## 15. Optional cleanup after completing the report

Do not run cleanup until all required evidence has been collected.

```bash
kubectl delete -f k8s/service.yaml
kubectl delete -f k8s/deployment.yaml
kubectl delete -f k8s/configmap.yaml
kubectl delete secret internetshop-secrets
```

The Compose dependencies can then be stopped separately:

```bash
docker --context desktop-linux compose down
```
