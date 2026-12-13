# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
