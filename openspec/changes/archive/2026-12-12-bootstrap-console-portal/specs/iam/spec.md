# Spec Delta

## Purpose

Identity and access management in the console: who has which role on a project, the project's
service accounts and their keys, and the roles the platform defines.

## ADDED Requirements

### Requirement: Project access view
The console SHALL show the access policy of the current project both by principal (each principal
with its roles) and by role (each role with its principals).

#### Scenario: Viewing by principal
- **WHEN** the person opens the IAM page of a project
- **THEN** they see every principal of the policy with the roles it holds, and its kind (service
  account, federated identity, federated group, or other)

### Requirement: Granting and revoking access
The console SHALL let the person grant one or more predefined roles to a principal and remove a
role from a principal, and SHALL write the policy so that concurrent changes by someone else are
never silently overwritten.

#### Scenario: Granting a role
- **WHEN** the person grants a role to a principal and saves
- **THEN** the policy holds that binding and every other binding is unchanged

#### Scenario: Revoking the last role
- **WHEN** the person removes the only role a principal holds
- **THEN** the principal no longer appears in the policy

#### Scenario: Concurrent change
- **WHEN** the policy changed on the platform between the person reading and saving it
- **THEN** the console reloads the policy, applies the person's change on top of it and saves
  again, or reports the conflict if it cannot

#### Scenario: Malformed principal
- **WHEN** the person types a principal the platform would not accept
- **THEN** the form explains the accepted forms and does not submit

### Requirement: Service account list and lifecycle
The console SHALL list the service accounts of the current project and let the person create one,
change its display name and description, disable it, enable it and delete it.

#### Scenario: Creation
- **WHEN** the person submits a valid account id
- **THEN** the service account appears in the list with its email

#### Scenario: Disabling
- **WHEN** the person disables a service account
- **THEN** the list shows it as disabled and offers to enable it

#### Scenario: Deletion
- **WHEN** the person confirms the deletion of a service account
- **THEN** it leaves the list, and the confirmation had warned that its keys stop working

### Requirement: Service account keys
The console SHALL list the keys of a service account, create a key and delete a key. The key file
SHALL be offered for download exactly once, at creation, and SHALL NOT be kept by the portal.

#### Scenario: Key creation
- **WHEN** the person creates a key
- **THEN** the browser downloads the key file, the console states that it cannot be downloaded
  again, and the key appears in the list without private material

#### Scenario: Key deletion
- **WHEN** the person confirms the deletion of a key
- **THEN** the key leaves the list

### Requirement: Predefined roles
The console SHALL list the roles the platform defines, searchable by title and name, and SHALL
show the permissions of a role.

#### Scenario: Role details
- **WHEN** the person opens a role
- **THEN** they see its title, name, description and permissions
