# vpc-network Specification

## Purpose
The VPC network areas of the console: the networks of a project, their subnetworks and the
firewall rules that govern what reaches the workloads attached to them.

## Requirements

### Requirement: Network list
The console SHALL list the VPC networks of the current project with their name, subnet mode
(auto or custom), number of subnetworks, the regions they cover and creation time.

#### Scenario: Listing
- **WHEN** the person opens the VPC networks page of a project holding two networks
- **THEN** both are listed, across all result pages

#### Scenario: Project without network
- **WHEN** the project holds no network
- **THEN** the page says that the project has no network yet, that VMs need one, and offers to
  create one

### Requirement: Network creation
The console SHALL create a network from a name, an optional description and a subnet mode, SHALL
validate the name before submitting, and SHALL follow the resulting operation.

#### Scenario: Auto mode network
- **WHEN** the person creates network `net-auto` in auto subnet mode
- **THEN** once the operation is done, `net-auto` is listed with one subnetwork per region of the
  installation

#### Scenario: Custom mode network
- **WHEN** the person creates network `net-a` in custom subnet mode
- **THEN** `net-a` is listed with no subnetwork, and the console says subnetworks are added on
  the network's page

#### Scenario: Invalid name
- **WHEN** the person types a name that breaks the resource name rules
- **THEN** the form explains the rule and does not submit

#### Scenario: Platform refuses the creation
- **WHEN** the platform answers the creation with an error
- **THEN** the form stays open with the person's input and shows the platform's message

### Requirement: Network details
The console SHALL show a network's subnet mode, routing mode, MTU, its subnetworks with their
region, range and gateway address, and the firewall rules that belong to it, at an address naming
the project and the network.

#### Scenario: Opening a network
- **WHEN** the person selects a network in the list
- **THEN** its page opens and lists its subnetworks and its firewall rules, each rule linking to
  the firewall page

#### Scenario: Network that no longer exists
- **WHEN** the person opens the address of a network that was deleted
- **THEN** the page states that the network was not found

### Requirement: Subnetwork creation
The console SHALL add a subnetwork to a custom or auto mode network from a name, a region and an
IPv4 range, SHALL check before submitting that the range is a CIDR block between `/8` and `/29`
written at its network address, and SHALL follow the resulting operation.

#### Scenario: Add a subnetwork
- **WHEN** the person adds subnetwork `sub-a` in region `us-central1` with range `10.30.0.0/24`
- **THEN** once the operation is done, `sub-a` is listed on the network's page with its gateway
  address

#### Scenario: Malformed range
- **WHEN** the person types `10.30.0.1/24`, `10.30.0.0/30` or `fd00::/64`
- **THEN** the form explains the range rule and does not submit

#### Scenario: Overlapping range
- **WHEN** the platform refuses the range because it overlaps another subnetwork or a reserved
  range
- **THEN** the form stays open with the person's input and shows the platform's message

### Requirement: Subnetwork deletion
The console SHALL delete a subnetwork after confirmation and SHALL show the platform's message
when the subnetwork is still in use.

#### Scenario: Delete an unused subnetwork
- **WHEN** the person deletes an unused subnetwork and confirms
- **THEN** once the operation is done the subnetwork is no longer listed

#### Scenario: Subnetwork in use
- **WHEN** the platform refuses the deletion because workloads are attached
- **THEN** the console shows the platform's message and the subnetwork stays listed

### Requirement: Network deletion
The console SHALL delete a network only after the person confirms by typing its name, and SHALL
show the platform's message when firewall rules, routers or subnetworks it did not create still
depend on it.

#### Scenario: Delete a network
- **WHEN** the person types the network's name and confirms
- **THEN** once the operation is done the network is no longer listed and the console returns to
  the network list

#### Scenario: Network still in use
- **WHEN** the platform refuses because a firewall rule belongs to the network
- **THEN** the confirmation stays open with the platform's message and the network remains

### Requirement: Firewall rule list
The console SHALL list the firewall rules of the current project with their name, network,
direction, priority, action, targets, sources or destinations, protocols and ports, and whether
they are enabled.

#### Scenario: Listing
- **WHEN** the person opens the firewall page
- **THEN** every rule is listed, across all result pages, with `all instances` as targets for a
  rule without target tags

### Requirement: Firewall rule creation
The console SHALL create a rule from a name, a network, a direction, a priority, an action (allow
or deny), protocols with optional ports, target tags, and source ranges and source tags for
ingress or destination ranges for egress, and SHALL follow the resulting operation.

#### Scenario: Allow SSH from a range
- **WHEN** the person creates an ingress rule allowing `tcp:22` from `10.30.0.0/24` to target tag
  `ssh` on network `net-a`
- **THEN** once the operation is done the rule is listed with those values

#### Scenario: Defaults
- **WHEN** the person opens the creation form
- **THEN** the direction is ingress, the priority 1000 and the action allow, and leaving sources
  empty on ingress is explained as matching every address

#### Scenario: Ports only on tcp and udp
- **WHEN** the person enters ports for `icmp` or `all`
- **THEN** the form explains that ports apply to tcp and udp only and does not submit

#### Scenario: Invalid values
- **WHEN** the person enters a priority outside 0 to 65535, a range that is not an IPv4 CIDR
  block, a port that is neither a number nor a `low-high` range, or a tag that breaks the
  resource name rules
- **THEN** the form explains the rule broken and does not submit

#### Scenario: Direction-specific fields
- **WHEN** the person switches the direction to egress
- **THEN** source fields are no longer offered and destination ranges are

### Requirement: Firewall rule editing
The console SHALL let the person change every field of a rule except its name, network and
direction, replacing the rule as a whole, and SHALL follow the resulting operation.

#### Scenario: Remove a target tag
- **WHEN** the person removes the only target tag of a rule and saves
- **THEN** once the operation is done the rule applies to all instances of its network

### Requirement: Firewall rule enabling and deletion
The console SHALL let the person disable and enable a rule without opening the editor, and SHALL
delete a rule after confirmation.

#### Scenario: Disable a rule
- **WHEN** the person disables an enabled rule
- **THEN** once the operation is done the rule is listed as disabled and its other fields are
  unchanged

#### Scenario: Delete a rule
- **WHEN** the person deletes a rule and confirms
- **THEN** once the operation is done the rule is no longer listed

### Requirement: Network pages are project-scoped
The VPC networks, firewall, Cloud NAT and IP addresses pages SHALL be scoped to the current
project and SHALL reload their data when the person switches project.

#### Scenario: Switching project
- **WHEN** the person switches project while on the firewall page
- **THEN** the page lists the rules of the new project

#### Scenario: Switching project on the Cloud NAT and IP addresses pages
- **WHEN** the person switches project while on the Cloud NAT or IP addresses page
- **THEN** the page lists the NATs or addresses of the new project

### Requirement: Cloud NAT list
The console SHALL list the NATs of the current project across every region, with their name,
network, region, router, coverage (all subnetworks of the region, or the subnetworks listed) and
the address their connections leave from once the platform has allocated it.

#### Scenario: Listing across regions
- **WHEN** the person opens the Cloud NAT page of a project with a NAT in `us-central1` and one in
  `europe-west1`
- **THEN** both are listed, across all result pages, each with its network, region and router

#### Scenario: Address not allocated yet
- **WHEN** the platform has not allocated a NAT's address yet
- **THEN** the NAT is listed with its address shown as being allocated

#### Scenario: Routers without NAT
- **WHEN** a region holds a router without NAT
- **THEN** that router is not listed

#### Scenario: Project without NAT
- **WHEN** the project holds no NAT
- **THEN** the page says that instances without an external IP reach no outside address until a
  NAT covers their subnetwork, and offers to create one

### Requirement: Cloud NAT creation
The console SHALL create a NAT from a name, a network, a region, a coverage and a router: either
an existing router of that network and region that holds no NAT, or a new router whose name the
person gives. It SHALL validate the names before submitting, allocate addresses automatically,
and follow the resulting operation.

#### Scenario: NAT on a new router
- **WHEN** the person creates NAT `nat-a` on network `net-a` in `us-central1`, covering all
  subnetworks, on a new router `router-a`
- **THEN** the console creates `router-a` holding `nat-a`, and once the operation is done `nat-a`
  is listed with router `router-a`

#### Scenario: NAT on an existing router
- **WHEN** network `net-a` has router `router-b` without NAT in `us-central1` and the person
  chooses it
- **THEN** the console adds the NAT to `router-b` and leaves its other settings as they were

#### Scenario: Chosen subnetworks
- **WHEN** the person chooses to cover listed subnetworks
- **THEN** the form offers the subnetworks of the chosen network in the chosen region, needs at
  least one, and the NAT covers only those

#### Scenario: Network that already has a NAT
- **WHEN** the platform refuses the NAT because the network already has one
- **THEN** the form stays open with the person's input and shows the platform's message

#### Scenario: Invalid name
- **WHEN** the NAT or new router name breaks the resource name rules
- **THEN** the form explains the rule and does not submit

### Requirement: Cloud NAT coverage editing
The console SHALL let the person change which subnetworks a NAT covers, keeping its other
settings, and SHALL follow the resulting operation.

#### Scenario: From all subnetworks to one
- **WHEN** the person changes a NAT covering all subnetworks to cover only `sub-a`
- **THEN** once the operation is done the NAT is listed covering `sub-a`

### Requirement: Cloud NAT deletion
The console SHALL delete a NAT after confirmation. When its router holds nothing but the NAT, the
console SHALL delete the router with it; otherwise it SHALL remove only the NAT from the router.

#### Scenario: Router holding only the NAT
- **WHEN** the person deletes a NAT whose router holds no other setting, and confirms
- **THEN** the router is deleted, and once the operation is done the NAT is no longer listed

#### Scenario: Router holding other settings
- **WHEN** the person deletes a NAT whose router also holds BGP settings, and confirms
- **THEN** only the NAT is removed, the router keeps its other settings, and the NAT is no longer
  listed

### Requirement: IP address list
The console SHALL list the static external addresses of the current project across every region,
with their name, address, region, status (reserving, reserved, in use), the instance using them
and their labels.

#### Scenario: Listing across regions
- **WHEN** the person opens the IP addresses page of a project with addresses in two regions
- **THEN** every address is listed, across all result pages

#### Scenario: Address in use
- **WHEN** an instance uses an address
- **THEN** the address is listed as in use, naming the instance with a link to its page

#### Scenario: Project without address
- **WHEN** the project holds no static address
- **THEN** the page says so and offers to reserve one

### Requirement: IP address reservation
The console SHALL reserve a static external address from a name, a region, an optional
description and labels, SHALL validate the name before submitting, and SHALL follow the resulting
operation.

#### Scenario: Reserve an address
- **WHEN** the person reserves address `web-ip` in `us-central1`
- **THEN** once the operation is done `web-ip` is listed with the address the platform holds

#### Scenario: Platform refuses the reservation
- **WHEN** the platform refuses the reservation, for example because the project holds its quota
  of addresses
- **THEN** the form stays open with the person's input and shows the platform's message

### Requirement: IP address labels and release
The console SHALL edit the labels of an address with the fingerprint it read, and SHALL release an
address after confirmation, showing the platform's message when an instance still uses it.

#### Scenario: Edit labels
- **WHEN** the person changes the labels of an address and saves
- **THEN** once the operation is done the address is listed with the new labels

#### Scenario: Concurrent label change
- **WHEN** the labels changed since the console read them
- **THEN** the console says so, reloads the address and keeps the person's edit

#### Scenario: Release an unused address
- **WHEN** the person releases an address no instance uses, and confirms
- **THEN** once the operation is done the address is no longer listed

#### Scenario: Release an address in use
- **WHEN** the platform refuses the release because an instance uses the address
- **THEN** the console shows the platform's message and the address stays listed
