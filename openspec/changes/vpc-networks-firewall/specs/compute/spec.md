# Spec Delta

## MODIFIED Requirements

### Requirement: VM instance creation
The console SHALL create an instance from a name, a zone, a machine type of that zone, one boot
disk, one network or subnetwork of the zone's region, and optional network tags, labels and
metadata, SHALL validate the name before submitting, and SHALL follow the resulting operation.

#### Scenario: Create from an image family
- **WHEN** the person names the instance `web-1`, picks a zone, a machine type and the family
  `debian-12` of image project `debian-cloud` with a 20 GB disk, and submits
- **THEN** the instance is created with a new boot disk from that family, the operation is shown
  until done, and `web-1` appears in the list

#### Scenario: Create from an existing disk
- **WHEN** the person chooses an existing unattached disk of the selected zone as boot disk
- **THEN** the instance boots from that disk and no new disk is created

#### Scenario: Choices follow the zone
- **WHEN** the person changes the zone in the form
- **THEN** the machine types, existing disks and subnetworks offered are those of the new zone or
  its region

#### Scenario: Invalid name
- **WHEN** the person types a name that breaks the resource name rules (lowercase letter first,
  then up to 62 lowercase letters, digits or hyphens, not ending with a hyphen)
- **THEN** the form explains the rule and does not submit

#### Scenario: Platform refuses the creation
- **WHEN** the platform answers the creation with an error
- **THEN** the form stays open with the person's input and shows the platform's message

#### Scenario: No subnetwork in the region
- **WHEN** the region of the selected zone has no subnetwork
- **THEN** the form says so, links to the VPC networks page of the current project, and does not
  submit

### Requirement: VM instance details
The console SHALL show the details of an instance: status, zone, machine type, internal IP
address, network and subnetwork, boot and data disks, network tags, labels, metadata keys and
creation time.

#### Scenario: Opening an instance
- **WHEN** the person selects an instance in the list
- **THEN** its detail page opens at an address naming its project, zone and name

#### Scenario: Instance that no longer exists
- **WHEN** the person opens the address of an instance that was deleted
- **THEN** the page states that the instance was not found

#### Scenario: Network link
- **WHEN** the person looks at the network of an instance
- **THEN** the network's name links to its page in the VPC networks area
