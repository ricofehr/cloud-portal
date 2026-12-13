#!/usr/bin/env bash
#
# End-to-end suite: on a kind cluster, installs an identity provider (Keycloak, over HTTPS, with
# an imported realm), cloud-in-k8s with workforce identity federation, and the portal from this
# checkout's chart and image, then drives the console with a browser (Playwright). Nothing is
# stubbed between the browser and cloud-in-k8s.
#
# Every credential is made for the run, under test/e2e/.work (ignored by git): a certificate
# authority and the identity provider's certificate, the realm's signing key, passwords.
#
# Usage: test/e2e/run.sh
#
# Environment:
#   IMAGE               Portal image to test, as <repository>:<tag>, already built. Unset: the
#                       script builds cloud-portal:e2e from this checkout.
#   KIND_CLUSTER        kind cluster to use; created when it does not exist (default:
#                       cloud-portal-e2e).
#   CLOUD_IN_K8S_REF    Commit of cloud-in-k8s whose chart is installed.
#   CLOUD_IN_K8S_IMAGE  Image of that commit, as <repository>:<tag>@<digest>; the cluster pulls it.
#   PORTAL_PORT         Local port of the portal (default: 18080).
#   KEYCLOAK_PORT       Local port of the identity provider (default: 18443).

set -euo pipefail

# The cloud-in-k8s under test: one commit, and the image built from it. Move both together,
# with the vendored API description (web/openapi/cloud-in-k8s.json).
readonly CLOUD_IN_K8S_REPOSITORY="https://github.com/ricofehr/cloud-in-k8s"
readonly CLOUD_IN_K8S_REF="${CLOUD_IN_K8S_REF:-15faabbf00d9dc30c8ff05d1ad5fbc5dbb982801}"
readonly CLOUD_IN_K8S_IMAGE="${CLOUD_IN_K8S_IMAGE:-ghcr.io/ricofehr/cloud-in-k8s:15faabbf00d9dc30c8ff05d1ad5fbc5dbb982801@sha256:ea42fd1a7ff2501b96f0d9aea13ddbc3d364303b58f74067664dba2de9e87a5e}"

readonly KIND_CLUSTER="${KIND_CLUSTER:-cloud-portal-e2e}"
readonly CONTEXT="kind-${KIND_CLUSTER}"
readonly PORTAL_PORT="${PORTAL_PORT:-18080}"
readonly KEYCLOAK_PORT="${KEYCLOAK_PORT:-18443}"

readonly IDP_NAMESPACE="e2e"
readonly PLATFORM_NAMESPACE="cloud-in-k8s"
readonly PORTAL_NAMESPACE="e2e-portal"

readonly ISSUER_HOST="idp.e2e.svc.cluster.local"
readonly ISSUER="https://${ISSUER_HOST}/realms/cloud"
readonly CLIENT_ID="cloud-portal"
readonly PORTAL_URL="http://localhost:${PORTAL_PORT}"
readonly GATEWAY_URL="http://cloud-in-k8s-gateway.${PLATFORM_NAMESPACE}.svc"
readonly POOLS="iam.googleapis.com/locations/global/workforcePools"
readonly AUDIENCE="//${POOLS}/people/providers/corp-idp"
readonly ADMINISTRATORS="principalSet://${POOLS}/people/group/admins"

SUITE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
readonly SUITE_DIR
readonly ROOT_DIR="${SUITE_DIR}/../.."
readonly WORK_DIR="${SUITE_DIR}/.work"

forward_pids=()
cluster_reached="false"

err() {
  echo "e2e: $*" >&2
}

step() {
  echo
  echo "==> $*"
}

fail() {
  err "FAILED: $*"
  exit 1
}

kube() {
  kubectl --context "${CONTEXT}" "$@"
}

#######################################
# Fails when the cloud-in-k8s commit or image is not pinned, or a tool is missing.
# Globals:
#   CLOUD_IN_K8S_REF, CLOUD_IN_K8S_IMAGE
#######################################
check_prerequisites() {
  if [[ ! "${CLOUD_IN_K8S_REF}" =~ ^[0-9a-f]{40}$ ]]; then
    fail "CLOUD_IN_K8S_REF must be a full commit id, got ${CLOUD_IN_K8S_REF}"
  fi
  if [[ "${CLOUD_IN_K8S_IMAGE}" != *:*@sha256:* ]]; then
    fail "CLOUD_IN_K8S_IMAGE must be <repository>:<tag>@sha256:<digest>, got ${CLOUD_IN_K8S_IMAGE}"
  fi
  local tool
  for tool in curl docker git helm jq kind kubectl node npm openssl; do
    command -v "${tool}" >/dev/null || fail "${tool} is required"
  done
}

#######################################
# Creates the run's certificate authority, the identity provider's certificate, the realm's
# signing key and the passwords, under WORK_DIR.
# Globals:
#   WORK_DIR, ISSUER_HOST
#######################################
generate_credentials() {
  rm -rf "${WORK_DIR}"
  mkdir -p "${WORK_DIR}"
  cat >"${WORK_DIR}/openssl.cnf" <<EOF
[req]
distinguished_name = name
prompt = no
[name]
CN = cloud-portal end-to-end suite
[authority]
basicConstraints = critical, CA:TRUE
keyUsage = critical, keyCertSign
[server]
basicConstraints = critical, CA:FALSE
extendedKeyUsage = serverAuth
subjectAltName = DNS:${ISSUER_HOST}
EOF

  openssl req -x509 -new -nodes -newkey rsa:2048 -days 7 -config "${WORK_DIR}/openssl.cnf" \
    -extensions authority -keyout "${WORK_DIR}/ca.key" -out "${WORK_DIR}/ca.crt"
  openssl req -new -nodes -newkey rsa:2048 -config "${WORK_DIR}/openssl.cnf" \
    -subj "/CN=${ISSUER_HOST}" -keyout "${WORK_DIR}/tls.key" -out "${WORK_DIR}/tls.csr"
  openssl x509 -req -days 7 -in "${WORK_DIR}/tls.csr" \
    -CA "${WORK_DIR}/ca.crt" -CAkey "${WORK_DIR}/ca.key" -CAcreateserial \
    -extfile "${WORK_DIR}/openssl.cnf" -extensions server -out "${WORK_DIR}/tls.crt"
  openssl verify -CAfile "${WORK_DIR}/ca.crt" "${WORK_DIR}/tls.crt" >/dev/null

  openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "${WORK_DIR}/realm.key"
  openssl req -x509 -new -days 7 -config "${WORK_DIR}/openssl.cnf" -subj "/CN=cloud" \
    -key "${WORK_DIR}/realm.key" -out "${WORK_DIR}/realm.crt"

  local name
  for name in alice-password carol-password client-secret; do
    openssl rand -hex 16 >"${WORK_DIR}/${name}"
  done
}

#######################################
# Writes the realm import from its template: the realm's key, the people and the portal's client.
# Globals:
#   SUITE_DIR, WORK_DIR, PORTAL_URL
#######################################
render_realm() {
  local private_key certificate
  private_key="$(openssl pkcs8 -topk8 -nocrypt -in "${WORK_DIR}/realm.key" -outform DER | openssl base64 -A)"
  certificate="$(openssl x509 -in "${WORK_DIR}/realm.crt" -outform DER | openssl base64 -A)"
  # The values travel in the environment of jq, not on a command line other users could read.
  REALM_VALUE_REALM_PRIVATE_KEY="${private_key}" \
    REALM_VALUE_REALM_CERTIFICATE="${certificate}" \
    REALM_VALUE_ALICE_PASSWORD="$(<"${WORK_DIR}/alice-password")" \
    REALM_VALUE_CAROL_PASSWORD="$(<"${WORK_DIR}/carol-password")" \
    REALM_VALUE_CLIENT_SECRET="$(<"${WORK_DIR}/client-secret")" \
    REALM_VALUE_PORTAL_URL="${PORTAL_URL}" \
    jq 'walk(if type == "string"
             then gsub("@@(?<name>[A-Z_]+)@@"; env["REALM_VALUE_" + .name] // error("no value for " + .name))
             else . end)' \
    "${SUITE_DIR}/realm.json.tmpl" >"${WORK_DIR}/realm.json"
  if grep --quiet '@@' "${WORK_DIR}/realm.json" || ! jq --exit-status . "${WORK_DIR}/realm.json" >/dev/null; then
    fail "the realm import built from realm.json.tmpl is not complete, valid JSON"
  fi
}

#######################################
# Writes the public key set of the realm's signing key, which the platform's provider carries
# inline. It names no key id: the platform tries each inline key, and the id is Keycloak's to pick.
# Globals:
#   WORK_DIR
#######################################
render_jwks() {
  node --eval '
    const { createPublicKey } = require("node:crypto");
    const { readFileSync } = require("node:fs");
    const key = createPublicKey(readFileSync(process.argv[1])).export({ format: "jwk" });
    console.log(JSON.stringify({ keys: [{ ...key, use: "sig", alg: "RS256" }] }));
  ' "${WORK_DIR}/realm.key" >"${WORK_DIR}/jwks.json"
}

#######################################
# Writes the values of the cloud-in-k8s chart: the declared pool, its provider with the realm's
# keys inline, the administrator group, and no backend.
# Globals:
#   WORK_DIR, CLOUD_IN_K8S_IMAGE, GATEWAY_URL, ISSUER, CLIENT_ID, ADMINISTRATORS
#######################################
render_platform_values() {
  jq --null-input \
    --arg repository "${CLOUD_IN_K8S_IMAGE%%:*}" \
    --arg tag "${CLOUD_IN_K8S_IMAGE#*:}" \
    --arg gateway "${GATEWAY_URL}" \
    --arg issuer "${ISSUER}" \
    --arg client "${CLIENT_ID}" \
    --arg administrators "${ADMINISTRATORS}" \
    --rawfile jwks "${WORK_DIR}/jwks.json" '{
      image: {repository: $repository, tag: $tag},
      gateway: {externalURL: $gateway, replicas: 1},
      computeBackend: {enabled: false},
      networkBackend: {enabled: false},
      federation: {
        workforcePools: [{
          id: "people", displayName: "People",
          providers: [{
            id: "corp-idp", issuerUri: $issuer, clientId: $client, jwksJson: $jwks,
            attributeMapping: {"google.subject": "assertion.sub", "google.groups": "assertion.groups"}
          }]
        }],
        administrators: [$administrators]
      }
    }' >"${WORK_DIR}/platform-values.json"
}

#######################################
# Writes the values of the portal's chart.
# Globals:
#   WORK_DIR, PORTAL_URL, GATEWAY_URL, ISSUER, CLIENT_ID, AUDIENCE
# Arguments:
#   Portal image, as <repository>:<tag>.
#######################################
render_portal_values() {
  local image="$1"
  jq --null-input \
    --arg repository "${image%:*}" \
    --arg tag "${image##*:}" \
    --arg external "${PORTAL_URL}" \
    --arg gateway "${GATEWAY_URL}" \
    --arg issuer "${ISSUER}" \
    --arg client "${CLIENT_ID}" \
    --arg audience "${AUDIENCE}" '{
      image: {repository: $repository, tag: $tag, pullPolicy: "Never"},
      externalURL: $external,
      gateway: {url: $gateway},
      oidc: {issuerURL: $issuer, clientID: $client, existingSecret: {name: "cloud-portal-oidc"}},
      federation: {audience: $audience},
      caBundle: {existingConfigMap: {name: "idp-ca", key: "ca.crt"}}
    }' >"${WORK_DIR}/portal-values.json"
}

#######################################
# Prints the portal image to test, building it from this checkout unless IMAGE names one.
# Globals:
#   IMAGE, ROOT_DIR
#######################################
portal_image() {
  local image="${IMAGE:-}"
  if [[ -z "${image}" ]]; then
    image="cloud-portal:e2e"
    docker build --tag "${image}" "${ROOT_DIR}" >&2
  fi
  [[ "${image##*/}" == *:* ]] || fail "IMAGE must be <repository>:<tag>, got ${image}"
  echo "${image}"
}

#######################################
# Creates the kind cluster unless it exists, and removes what an earlier run left in it: the
# identity provider and the portal are installed anew with the credentials of this run.
# Globals:
#   KIND_CLUSTER, IDP_NAMESPACE, PORTAL_NAMESPACE
#######################################
ensure_cluster() {
  if ! grep --quiet --line-regexp --fixed-strings "${KIND_CLUSTER}" <<<"$(kind get clusters)"; then
    kind create cluster --name "${KIND_CLUSTER}" --wait 120s
  fi
  cluster_reached="true"
  kube delete namespace "${IDP_NAMESPACE}" "${PORTAL_NAMESPACE}" --ignore-not-found --wait
}

#######################################
# Installs Keycloak with the realm of this run and waits until it serves the realm.
# Globals:
#   IDP_NAMESPACE, WORK_DIR, SUITE_DIR
#######################################
install_identity_provider() {
  kube create namespace "${IDP_NAMESPACE}"
  kube --namespace "${IDP_NAMESPACE}" create secret tls idp-tls \
    --cert "${WORK_DIR}/tls.crt" --key "${WORK_DIR}/tls.key"
  kube --namespace "${IDP_NAMESPACE}" create secret generic idp-realm \
    --from-file "realm.json=${WORK_DIR}/realm.json"
  kube apply --filename "${SUITE_DIR}/keycloak.yaml"
  kube --namespace "${IDP_NAMESPACE}" rollout status deployment/idp --timeout=600s
}

#######################################
# Installs cloud-in-k8s from its chart at the pinned commit. Helm waits for the bootstrap Job,
# which declares the pool, the provider and the administrators.
# Globals:
#   WORK_DIR, CLOUD_IN_K8S_REPOSITORY, CLOUD_IN_K8S_REF, PLATFORM_NAMESPACE, CONTEXT
#######################################
install_platform() {
  local checkout="${WORK_DIR}/cloud-in-k8s"
  git init --quiet "${checkout}"
  git -C "${checkout}" fetch --quiet --depth 1 "${CLOUD_IN_K8S_REPOSITORY}" "${CLOUD_IN_K8S_REF}"
  git -C "${checkout}" checkout --quiet FETCH_HEAD

  kube create namespace "${PLATFORM_NAMESPACE}" --dry-run=client --output yaml | kube apply --filename -
  kube label namespace "${PLATFORM_NAMESPACE}" pod-security.kubernetes.io/enforce=restricted --overwrite
  helm upgrade --install cloud-in-k8s "${checkout}/deploy/chart/cloud-in-k8s" \
    --kube-context "${CONTEXT}" --namespace "${PLATFORM_NAMESPACE}" \
    --values "${WORK_DIR}/platform-values.json" \
    --wait --timeout 10m
}

#######################################
# Installs the portal from this checkout's chart, under the restricted Pod Security Standard.
# Helm waits until it is ready, which it is once it loaded the provider's metadata over HTTPS
# with the run's certificate authority as its CA bundle.
# Globals:
#   PORTAL_NAMESPACE, WORK_DIR, ROOT_DIR, CONTEXT
#######################################
install_portal() {
  kube create namespace "${PORTAL_NAMESPACE}"
  kube label namespace "${PORTAL_NAMESPACE}" pod-security.kubernetes.io/enforce=restricted
  kube --namespace "${PORTAL_NAMESPACE}" create secret generic cloud-portal-oidc \
    --from-file "client-secret=${WORK_DIR}/client-secret"
  kube --namespace "${PORTAL_NAMESPACE}" create configmap idp-ca \
    --from-file "ca.crt=${WORK_DIR}/ca.crt"
  helm install cloud-portal "${ROOT_DIR}/deploy/chart/cloud-portal" \
    --kube-context "${CONTEXT}" --namespace "${PORTAL_NAMESPACE}" \
    --values "${WORK_DIR}/portal-values.json" \
    --wait --timeout 5m
}

#######################################
# Forwards a local port to a Service until the script exits.
# Arguments:
#   Namespace, Service, local port, Service port.
#######################################
forward() {
  local namespace="$1" service="$2" local_port="$3" service_port="$4"
  # kubectl itself goes to the background: through the kube function, the process id kept here
  # would be a subshell's, and killing it would leave the forward running.
  kubectl --context "${CONTEXT}" --namespace "${namespace}" \
    port-forward "service/${service}" "${local_port}:${service_port}" >/dev/null &
  forward_pids+=($!)
}

#######################################
# Fetches a URL of the identity provider through its port-forward, under the issuer's own name
# and verified with the run's certificate authority, as the portal does in the cluster.
# Arguments:
#   URL.
#######################################
fetch_from_identity_provider() {
  curl --fail --silent --show-error --retry 30 --retry-delay 2 --retry-all-errors \
    --cacert "${WORK_DIR}/ca.crt" --connect-to "${ISSUER_HOST}:443:127.0.0.1:${KEYCLOAK_PORT}" "$1"
}

#######################################
# Checks, before any browser runs, that the identity provider states the issuer the platform
# expects and signs with the key the platform was given.
# Globals:
#   ISSUER, WORK_DIR
#######################################
check_identity_provider() {
  local discovery stated modulus
  discovery="$(fetch_from_identity_provider "${ISSUER}/.well-known/openid-configuration")"
  stated="$(jq --raw-output .issuer <<<"${discovery}")"
  [[ "${stated}" == "${ISSUER}" ]] || fail "the identity provider states the issuer ${stated}, expected ${ISSUER}"

  modulus="$(jq --raw-output '.keys[0].n' "${WORK_DIR}/jwks.json")"
  fetch_from_identity_provider "$(jq --raw-output .jwks_uri <<<"${discovery}")" |
    jq --exit-status --arg modulus "${modulus}" '.keys | any(.use == "sig" and .n == $modulus)' >/dev/null ||
    fail "the realm does not sign with the key of this run: the platform's inline keys would not verify its tokens"
}

#######################################
# Runs the Playwright suite against the forwarded portal and identity provider.
# Globals:
#   SUITE_DIR, WORK_DIR, PORTAL_URL, ISSUER_HOST, KEYCLOAK_PORT
#######################################
run_browser() {
  npm --prefix "${SUITE_DIR}" ci
  (
    cd "${SUITE_DIR}"
    npx playwright install chromium
    E2E_PORTAL_URL="${PORTAL_URL}" \
      E2E_ISSUER_HOST="${ISSUER_HOST}" \
      E2E_KEYCLOAK_PORT="${KEYCLOAK_PORT}" \
      E2E_ALICE_PASSWORD="$(<"${WORK_DIR}/alice-password")" \
      E2E_CAROL_PASSWORD="$(<"${WORK_DIR}/carol-password")" \
      npx playwright test
  )
}

#######################################
# Prints what a failed run needs to be understood. Every command is best effort.
# Globals:
#   IDP_NAMESPACE, PLATFORM_NAMESPACE, PORTAL_NAMESPACE
#######################################
dump_state() {
  step "State of the cluster after the failure"
  kube get pods,jobs --all-namespaces --output wide || true
  kube get iamworkforcepools,iamworkforcepoolproviders --all-namespaces || true
  local namespace
  for namespace in "${IDP_NAMESPACE}" "${PLATFORM_NAMESPACE}" "${PORTAL_NAMESPACE}"; do
    step "Namespace ${namespace}"
    kube --namespace "${namespace}" describe pods || true
    kube --namespace "${namespace}" get events --sort-by=.lastTimestamp || true
    kube --namespace "${namespace}" logs --selector 'app.kubernetes.io/name in (cloud-in-k8s, cloud-portal)' \
      --all-containers --prefix --tail=300 || true
    kube --namespace "${namespace}" logs --selector app=idp --all-containers --prefix --tail=300 || true
  done
}

finish() {
  local status=$?
  if ((status != 0)) && [[ "${cluster_reached}" == "true" ]]; then
    dump_state
  fi
  if ((${#forward_pids[@]} > 0)); then
    kill "${forward_pids[@]}" 2>/dev/null || true
  fi
}

main() {
  # Keys and passwords of the run are written under the work directory: for this user only.
  umask 077
  check_prerequisites
  trap finish EXIT

  step "Credentials of the run"
  generate_credentials
  render_realm
  render_jwks
  render_platform_values

  step "Portal image"
  local image
  image="$(portal_image)"
  render_portal_values "${image}"

  step "Cluster ${KIND_CLUSTER}"
  ensure_cluster
  kind load docker-image "${image}" --name "${KIND_CLUSTER}"

  step "Identity provider"
  install_identity_provider
  step "cloud-in-k8s ${CLOUD_IN_K8S_REF}"
  install_platform
  step "Portal"
  install_portal

  forward "${IDP_NAMESPACE}" idp "${KEYCLOAK_PORT}" 443
  forward "${PORTAL_NAMESPACE}" cloud-portal "${PORTAL_PORT}" 80
  check_identity_provider
  curl --fail --silent --show-error --retry 30 --retry-delay 1 --retry-connrefused "${PORTAL_URL}/readyz"

  step "Browser"
  run_browser
  echo "the console works end to end against cloud-in-k8s ${CLOUD_IN_K8S_REF}"
}

# Sourcing the script defines its functions without running it, to inspect what it would apply.
if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
  main "$@"
fi
