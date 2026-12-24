# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: Network pages are project-scoped
The VPC networks, firewall, Cloud NAT and IP addresses pages SHALL be scoped to the current
project and SHALL reload their data when the person switches project.

#### Scenario: Switching project
- **WHEN** the person switches project while on the firewall page
- **THEN** the page lists the rules of the new project

#### Scenario: Switching project on the Cloud NAT and IP addresses pages
- **WHEN** the person switches project while on the Cloud NAT or IP addresses page
- **THEN** the page lists the NATs or addresses of the new project
