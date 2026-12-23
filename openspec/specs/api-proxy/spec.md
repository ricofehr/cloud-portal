# api-proxy Specification

## Purpose
The API proxy lets the console call the cloud-in-k8s API from the browser, same-origin, with the
signed-in person's platform credential attached on the server side.

## Requirements

### Requirement: Forwarding on behalf of the signed-in person
The portal SHALL forward requests under its API path to the cloud-in-k8s gateway with the session's
platform access token as bearer credential, and SHALL return the gateway's status and body
unchanged.

#### Scenario: Authorized call
- **WHEN** a signed-in person's console lists the projects
- **THEN** the gateway receives the request authenticated as that person and the console receives
  the gateway's answer

#### Scenario: Platform denies the call
- **WHEN** the gateway answers a forwarded request with a permission error
- **THEN** the console receives that same status and error body

### Requirement: No session, no forwarding
The portal SHALL answer an API request that has no valid session with an authentication error
that is distinguishable from an authentication error of the platform, and SHALL NOT contact the
gateway for it.

#### Scenario: Expired session
- **WHEN** an API request arrives with a missing, unknown or expired session cookie
- **THEN** the portal answers 401 and the gateway receives nothing

### Requirement: Only supported services are reachable
The portal SHALL forward only the service paths the console uses, and SHALL answer any other path
under its API path with not found. The gateway's token endpoints SHALL NOT be reachable through
the proxy.

#### Scenario: Token endpoint through the proxy
- **WHEN** a signed-in person requests the gateway's token endpoint through the portal's API path
- **THEN** the portal answers 404 and the gateway receives nothing

#### Scenario: Compute is forwarded
- **WHEN** a signed-in person lists the instances of a project through the portal's API path
- **THEN** the request reaches the gateway's Compute service with the session's credential

#### Scenario: Service the console does not use
- **WHEN** a signed-in person requests a path of a service the console has no page for
- **THEN** the portal answers 404 and the gateway receives nothing

### Requirement: Browser-supplied credentials are discarded
The portal SHALL drop any `Authorization` header and any cookie sent by the browser before
forwarding, so that the gateway only ever sees the session's own credential, and SHALL forward
only the request headers the API needs.

#### Scenario: Forged authorization header
- **WHEN** a console request carries its own `Authorization` header
- **THEN** the gateway receives the session's credential instead and never the supplied one

### Requirement: Platform authentication errors do not end the session
The portal SHALL return an authentication error of the gateway as it is, without marking it as a
lost session.

#### Scenario: Gateway rejects the credential
- **WHEN** the gateway answers a forwarded request with an authentication error
- **THEN** the console receives it as an error to show, is not sent to sign-in, and the session
  stays

### Requirement: Protection against cross-site requests
The portal SHALL reject a state-changing API request that does not prove it comes from the
console itself.

#### Scenario: Request from another site
- **WHEN** a page of another origin makes the person's browser send a state-changing request to
  the portal's API path
- **THEN** the portal answers 403 and the gateway receives nothing

### Requirement: Gateway unavailable
The portal SHALL answer with a gateway error, without leaking internal addresses, when the
gateway cannot be reached or does not answer in time.

#### Scenario: Gateway down
- **WHEN** a signed-in person's request is forwarded while the gateway is unreachable
- **THEN** the portal answers 502 with a generic message

### Requirement: Console configuration
The portal SHALL serve the console's configuration, the image projects it is configured with, in
their configured order, to a signed-in person only, and SHALL answer a request without a valid
session with the portal's own authentication error.

#### Scenario: Configured image projects
- **WHEN** the portal is configured with image projects `debian-cloud,ubuntu-os-cloud` and a
  signed-in person requests the console configuration
- **THEN** the answer lists `debian-cloud` then `ubuntu-os-cloud`

#### Scenario: Default image projects
- **WHEN** the image projects setting is not set
- **THEN** the console configuration lists `debian-cloud` and `ubuntu-os-cloud`

#### Scenario: Without a session
- **WHEN** a request for the console configuration carries no valid session
- **THEN** the portal answers with its authentication error marked as requiring sign-in

#### Scenario: Invalid setting
- **WHEN** the image projects setting holds an entry that is not a valid project id
- **THEN** the portal refuses to start and names the setting
