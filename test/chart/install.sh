#!/usr/bin/env bash
#
# Installs the chart on the current kind cluster, in a namespace that enforces the restricted
# Pod Security Standard, and checks the portal becomes ready and answers through its Service.
#
# Usage: test/chart/install.sh <image-repository> <image-tag>
# The image must already be loaded into the cluster (kind load docker-image).

set -euo pipefail

readonly NAMESPACE="cloud-portal"
readonly LOCAL_PORT="${LOCAL_PORT:-18081}"
forward_pid=""

main() {
  local repository="$1" tag="$2"
  local root
  root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

  kubectl apply --filename "${root}/test/chart/idp.yaml"
  kubectl --namespace idp rollout status deployment/idp --timeout=180s

  kubectl create namespace "${NAMESPACE}"
  kubectl label namespace "${NAMESPACE}" pod-security.kubernetes.io/enforce=restricted
  kubectl --namespace "${NAMESPACE}" create secret generic cloud-portal-oidc \
    --from-literal=client-secret=placeholder

  helm install cloud-portal "${root}/deploy/chart/cloud-portal" \
    --namespace "${NAMESPACE}" \
    --set "image.repository=${repository}" \
    --set "image.tag=${tag}" \
    --set image.pullPolicy=Never \
    --set "externalURL=http://127.0.0.1:${LOCAL_PORT}" \
    --set gateway.url=http://gateway.invalid \
    --set oidc.issuerURL=http://idp.idp.svc/realms/cloud \
    --set oidc.clientID=cloud-portal \
    --set oidc.existingSecret.name=cloud-portal-oidc \
    --set federation.audience=//iam.googleapis.com/locations/global/workforcePools/people/providers/corp-idp \
    --wait --timeout 180s

  kubectl --namespace "${NAMESPACE}" port-forward service/cloud-portal "${LOCAL_PORT}:80" >/dev/null &
  forward_pid=$!
  trap stop_forward EXIT

  local base="http://127.0.0.1:${LOCAL_PORT}"
  curl --fail --silent --retry 10 --retry-connrefused --retry-delay 1 "${base}/readyz"
  expect_status 200 "${base}/iam-admin/iam"
  expect_status 401 "${base}/auth/me"
  expect_status 401 "${base}/api/iam/v1/roles"
  expect_status 404 "${base}/api/token"
  expect_status 302 "${base}/auth/login"
  echo "the chart installs, the portal is ready and answers through its Service"
}

stop_forward() {
  kill "${forward_pid}" 2>/dev/null || true
}

expect_status() {
  local expected="$1" url="$2" actual
  actual="$(curl --silent --output /dev/null --write-out '%{http_code}' "${url}")"
  if [[ "${actual}" != "${expected}" ]]; then
    echo "${url} answered ${actual}, expected ${expected}" >&2
    return 1
  fi
}

main "$@"
