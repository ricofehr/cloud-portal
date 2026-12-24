# Spec Delta

## MODIFIED Requirements

### Requirement: Navigation limited to supported services
The console SHALL offer navigation entries only for service areas it implements, grouped as in
the Google Cloud console, and SHALL NOT show placeholders for services that are absent.

#### Scenario: Navigation contents
- **WHEN** a signed-in person opens the navigation menu
- **THEN** they see IAM and admin entries (IAM, service accounts, roles, manage resources),
  Compute Engine entries (VM instances, disks, images) and VPC network entries (VPC networks,
  firewall, Cloud NAT, IP addresses), and no entry for any other service
