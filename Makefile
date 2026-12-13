SHELL := /usr/bin/env bash
.DEFAULT_GOAL := build

IMAGE ?= cloud-portal:dev
# The Go packages are named explicitly so that ./... never walks web/node_modules.
GO_PACKAGES := ./cmd/... ./internal/... ./web
CHART := deploy/chart/cloud-portal
GATEWAY_URL ?=
# The commit a packaged chart is the version of.
COMMIT ?= $(shell git rev-parse HEAD)

.PHONY: build
build: web ## Build the console, then the portal binary embedding it
	go build -trimpath -o bin/portal ./cmd/portal

.PHONY: web
web: ## Build the console into web/dist
	npm --prefix web ci
	npm --prefix web run build

.PHONY: test
test: test-go test-web ## Run every unit test

.PHONY: test-go
test-go:
	go test -race $(GO_PACKAGES)

.PHONY: test-web
test-web:
	npm --prefix web test

.PHONY: lint
lint: lint-go lint-web ## Run every linter

.PHONY: lint-go
lint-go:
	golangci-lint fmt --diff
	golangci-lint run $(GO_PACKAGES)

.PHONY: lint-web
lint-web:
	npm --prefix web run lint

.PHONY: api-types
api-types: ## Regenerate the console's API types from the vendored API description
	npm --prefix web run api-types

.PHONY: api-snapshot
api-snapshot: ## Refresh the vendored API description: make api-snapshot GATEWAY_URL=https://cloud.example.com
	@test -n "$(GATEWAY_URL)" || { echo "GATEWAY_URL is required" >&2; exit 2; }
	curl --fail --silent --show-error "$(GATEWAY_URL)/openapi.json" \
		| python3 -c 'import json,sys; json.dump(json.load(sys.stdin), sys.stdout, indent=2, sort_keys=True); print()' \
		> web/openapi/cloud-in-k8s.json
	$(MAKE) api-types

.PHONY: chart-lint
chart-lint: ## Lint the chart and validate what it renders, for each exposure type
	helm lint $(CHART) --values $(CHART)/ci/default-values.yaml
	@for values in $(CHART)/ci/*-values.yaml; do \
		echo "== $$values"; \
		helm template cloud-portal $(CHART) --values "$$values" \
			| kubeconform -strict -summary -ignore-missing-schemas || exit 1; \
	done

.PHONY: chart-package
chart-package: ## Package the chart as version 0.0.0-g<commit>, which runs the image of that commit
	helm package $(CHART) --version 0.0.0-g$(COMMIT) --app-version $(COMMIT) --destination bin

.PHONY: image
image: ## Build the container image
	docker build --tag $(IMAGE) .

.PHONY: e2e-local
e2e-local: image ## Drive the console with a browser against cloud-in-k8s and Keycloak on a kind cluster
	IMAGE=$(IMAGE) test/e2e/run.sh

.PHONY: help
help:
	@grep -E '^[a-zA-Z_-]+:.*## ' $(MAKEFILE_LIST) | awk -F ':.*## ' '{printf "%-14s %s\n", $$1, $$2}'
