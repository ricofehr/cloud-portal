# Spec Delta

## MODIFIED Requirements

### Requirement: Navigation limited to supported services
The console SHALL offer navigation entries only for service areas it implements, grouped as in
the Google Cloud console, and SHALL NOT show placeholders for services that are absent.

#### Scenario: Navigation contents
- **WHEN** a signed-in person opens the navigation menu
- **THEN** they see IAM and admin entries (IAM, service accounts, roles, manage resources) and
  Compute Engine entries (VM instances, disks, images), and no entry for any other service

### Requirement: Feedback on long-running operations
The console SHALL follow every operation the platform returns until it is done, whatever its
scope (a Resource Manager operation, or a zonal, regional or global Compute operation), SHALL
show its progress and outcome as a notification, and SHALL refresh the affected list when it
succeeds.

#### Scenario: Operation succeeds
- **WHEN** the person creates a resource and the platform returns an operation
- **THEN** the console shows the operation as in progress, then as succeeded, and the resource
  appears in its list without a manual reload

#### Scenario: Operation fails
- **WHEN** an operation finishes with an error
- **THEN** the notification shows the platform's error message

#### Scenario: Zonal operation
- **WHEN** the platform returns an operation of zone `us-central1-a` for an instance creation
- **THEN** the console follows it in that zone until it is done
