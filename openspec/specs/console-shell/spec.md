# console-shell Specification

## Purpose
The console shell is the frame every service page lives in: navigation, the selected project, and
consistent feedback on operations and errors.

## Requirements

### Requirement: Navigation limited to supported services
The console SHALL offer navigation entries only for service areas it implements, grouped as in
the Google Cloud console, and SHALL NOT show placeholders for services that are absent.

#### Scenario: Navigation contents
- **WHEN** a signed-in person opens the navigation menu
- **THEN** they see IAM and admin entries (IAM, service accounts, roles, manage resources),
  Compute Engine entries (VM instances, disks, images) and VPC network entries (VPC networks,
  firewall, Cloud NAT, IP addresses), and no entry for any other service

### Requirement: Project selection
The console SHALL let the person pick the current project among the projects the platform lists
for them, SHALL show the current project in the top bar, and SHALL scope every project-level page
to it.

#### Scenario: Switching project
- **WHEN** the person selects another project in the project picker
- **THEN** the current page reloads its data for that project

#### Scenario: Shareable address
- **WHEN** the person opens a console address that names a project
- **THEN** that project becomes the current one

#### Scenario: No project yet
- **WHEN** the person can list no project and opens a project-level page
- **THEN** the console asks them to select or create a project instead of showing an error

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

### Requirement: Platform errors are shown as they are
The console SHALL show the message of a platform error to the person, and SHALL distinguish a
permission error from other failures.

#### Scenario: Permission denied on a page
- **WHEN** the platform denies the listing a page needs
- **THEN** the page states that the person lacks the permission, names it when the platform does,
  and the rest of the console stays usable

### Requirement: Session loss during use
The console SHALL send the person to sign-in when the portal reports that the session is no
longer valid, and SHALL bring them back to the same page afterwards.

#### Scenario: Session ended in the background
- **WHEN** a console request is answered with an authentication error
- **THEN** the person is redirected to sign-in and, once signed in, lands on the page they were on
