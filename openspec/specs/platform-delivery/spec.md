# platform-delivery Specification

## Purpose
Platform delivery covers how the portal is packaged, configured and installed on a Kubernetes
cluster, and what the pipeline proves before an image is published.

## Requirements

### Requirement: Single image
The portal SHALL be delivered as one container image that serves both the console and its API,
runs as a non-root user and needs no writable root filesystem.

#### Scenario: Running the image
- **WHEN** the image starts with a valid configuration
- **THEN** one process serves the console pages and the API path on a single port

### Requirement: Configuration and secrets
The portal SHALL take its settings (public address, gateway address, identity provider issuer and
client, workforce pool provider) from configuration, SHALL read the client secret from a secret
reference rather than a plain value, and SHALL refuse to start on an incomplete or inconsistent
configuration with a message naming the setting.

#### Scenario: Missing setting
- **WHEN** the portal starts without its identity provider issuer
- **THEN** it exits with an error that names the missing setting

#### Scenario: Plain HTTP off the machine
- **WHEN** the public address uses plain HTTP and its host is not the machine itself
- **THEN** the portal exits with an error naming the setting

#### Scenario: Secret not logged
- **WHEN** the portal logs its configuration or an error
- **THEN** the client secret and any token are absent from the output

### Requirement: Installable with Helm
The repository SHALL provide a Helm chart that installs the portal with liveness and readiness
probes, optional exposure through an Ingress or a Gateway API route, and a pod security context
compatible with the restricted Pod Security Standard. An example GitOps application SHALL
accompany it, with placeholder values only.

#### Scenario: Default installation
- **WHEN** the chart is installed with the required values
- **THEN** the portal becomes ready and is reachable through its Service

#### Scenario: Readiness reflects dependencies
- **WHEN** the identity provider's metadata cannot be fetched at start
- **THEN** the portal reports not ready and does not serve sign-in

### Requirement: Pipeline gates
The pipeline SHALL lint and test the backend and the console, validate the chart (including its
admission under the restricted Pod Security Standard on a disposable cluster), build the image
and check that it starts and serves the console. It SHALL publish the image only from the default
branch and only when every gate passed.

#### Scenario: Failing gate
- **WHEN** any gate fails on a pull request
- **THEN** the pipeline fails and no image is published

#### Scenario: Image smoke test
- **WHEN** the built image runs with a read-only root filesystem and an unreachable identity
  provider
- **THEN** it answers its liveness probe, serves the console, and reports not ready

### Requirement: Generated API types stay current
The console's API types SHALL be generated from a vendored snapshot of the cloud-in-k8s API
description, and the pipeline SHALL fail when the generated types do not match the snapshot.

#### Scenario: Stale generated types
- **WHEN** the snapshot changes without regenerating the types
- **THEN** the pipeline fails and names the command that regenerates them
