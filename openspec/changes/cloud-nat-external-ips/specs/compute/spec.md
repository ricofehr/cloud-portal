# Spec Delta

## ADDED Requirements

### Requirement: External IP of an instance
The console SHALL let the person give an instance without external IP an ephemeral or a reserved
static address of its region, and take the external IP of an instance away after confirmation,
whether the instance is running or not, and SHALL follow the resulting operation.

#### Scenario: Add an ephemeral external IP
- **WHEN** the person adds an ephemeral external IP to an instance without one
- **THEN** once the operation is done the instance page shows the address the platform allocated

#### Scenario: Add a static external IP
- **WHEN** the person adds reserved address `web-ip` of the instance's region
- **THEN** once the operation is done the instance page shows that address and the IP addresses
  page lists `web-ip` as in use by the instance

#### Scenario: Remove the external IP
- **WHEN** the person removes the external IP of an instance and confirms
- **THEN** once the operation is done the instance page shows no external IP, and a static address
  it used is listed as reserved again

#### Scenario: Platform refuses
- **WHEN** the platform refuses the address, for example because the project holds its quota of
  addresses in use
- **THEN** the console shows the platform's message and the instance keeps its state

## MODIFIED Requirements

### Requirement: VM instance list
The console SHALL list the VM instances of the current project across all zones, with their name,
zone, status, machine type, internal and external IP addresses and labels.

#### Scenario: Listing across zones
- **WHEN** the person opens the VM instances page of a project holding instances in two zones
- **THEN** every instance of both zones is listed, across all result pages

#### Scenario: Empty project
- **WHEN** the project holds no instance
- **THEN** the page says so and offers to create one

### Requirement: VM instance creation
The console SHALL create an instance from a name, a zone, a machine type of that zone, one boot
disk, one network or subnetwork of the zone's region, an optional external IP
(ephemeral, or a reserved static address of the zone's region), and optional network tags, labels and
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

#### Scenario: Ephemeral external IP
- **WHEN** the person creates an instance with an ephemeral external IP
- **THEN** the instance is created with one access configuration that names no address, and the
  platform allocates one

#### Scenario: Static external IP
- **WHEN** the person chooses a static address for the instance
- **THEN** the form offers the reserved addresses of the zone's region, not those in use or of
  another region, and the instance is created with that address

#### Scenario: No external IP by default
- **WHEN** the person leaves the external IP choice as it is
- **THEN** the instance is created without access configuration

### Requirement: VM instance details
The console SHALL show the details of an instance: status, zone, machine type, internal IP
address, external IP address, network and subnetwork, boot and data disks, network tags, labels, metadata keys and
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
