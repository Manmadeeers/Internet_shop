import http from "k6/http";
import { check } from "k6";

export const options = {
  vus: 100,
  duration: "30s",
};

export default function () {
  const response = http.get("http://api:8080/api/products");

  check(response, {
    "status is 200": (r) => r.status === 200,
  });
}