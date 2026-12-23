# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
