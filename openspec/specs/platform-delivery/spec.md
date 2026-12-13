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
and check that it starts and serves the console, and run the end-to-end suite. It SHALL publish
the image and the chart only from the default branch and only when every gate passed.

#### Scenario: Failing gate
- **WHEN** any gate fails on a pull request
- **THEN** the pipeline fails and neither an image nor a chart is published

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

### Requirement: End-to-end suite against a real platform
The repository SHALL hold an end-to-end suite that installs, on a disposable cluster, a
cloud-in-k8s with identity federation, a real OpenID Connect provider and the portal from its
own chart and image, and drives the console with a browser. It SHALL run with one command.

#### Scenario: A person works through the console
- **WHEN** the suite runs
- **THEN** a browser signs in at the identity provider as a platform administrator, creates a
  project, grants a role to a group, creates a service account and a key, deletes the project
  and signs out

#### Scenario: A person without rights
- **WHEN** a person who belongs to no bound group signs in and opens a project page
- **THEN** the console shows the permission-denied state and stays usable

#### Scenario: The token exchange is the platform's
- **WHEN** the suite signs a person in
- **THEN** the platform credential comes from the platform's own token exchange, with no stub
  between the portal and the gateway

### Requirement: Chart published as an OCI artifact
The pipeline SHALL publish the chart as an OCI artifact for every commit of the default branch,
under a version derived from that commit and an application version equal to the commit, so
that installing a chart version without naming an image tag runs the image built from the same
commit.

#### Scenario: Installing a published chart
- **WHEN** the chart version of a commit is installed from the registry without an image tag
- **THEN** the portal runs the image built from that commit

#### Scenario: Chart in git
- **WHEN** the chart is installed from a checkout, as before
- **THEN** it installs as before, and the image tag has to be given

### Requirement: Private certificate authorities
The portal SHALL accept a bundle of certificate authorities, given as a file, that it trusts in
addition to the system's when it calls the identity provider and the gateway. The chart SHALL
take the bundle from an existing ConfigMap. An unreadable or empty bundle SHALL stop the portal
at start with an error naming the setting.

#### Scenario: Gateway with a private certificate
- **WHEN** the gateway is served over HTTPS with a certificate of a private authority whose
  bundle is configured
- **THEN** the portal's calls to it succeed

#### Scenario: Unreadable bundle
- **WHEN** the configured bundle file cannot be read or holds no certificate
- **THEN** the portal exits with an error naming the setting
