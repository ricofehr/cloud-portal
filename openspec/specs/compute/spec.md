# compute Specification

## Purpose
The Compute Engine areas of the console: creating, running and inspecting virtual machines, the
disks they use and the public images they boot from, on the platform's Compute API.

## Requirements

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

### Requirement: Guest configuration at creation
The creation form SHALL let the person enter SSH keys, a startup script and cloud-init user data,
and SHALL send them as the metadata keys `ssh-keys`, `startup-script` and `user-data`.

#### Scenario: Startup script
- **WHEN** the person enters a startup script and creates the instance
- **THEN** the instance's metadata holds the script under `startup-script`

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

### Requirement: Power actions
The console SHALL let the person start a stopped instance, stop or reset a running one, offering
only the actions that apply to its current status, and SHALL follow each operation and refresh
the status when it is done.

#### Scenario: Stop
- **WHEN** the person stops a running instance and confirms
- **THEN** the operation is followed and the instance shows `TERMINATED` once it is done

#### Scenario: Reset needs confirmation
- **WHEN** the person asks to reset a running instance
- **THEN** the console asks for confirmation, warning that the guest restarts without shutting
  down

### Requirement: VM instance deletion
The console SHALL delete an instance only after the person confirms by typing its name, and SHALL
follow the operation and remove the instance from the list once it is done.

#### Scenario: Delete
- **WHEN** the person types the instance's name in the confirmation and confirms
- **THEN** the instance is deleted and no longer listed

### Requirement: Data disk attachment
The console SHALL let the person attach an existing unattached disk of the instance's zone and
detach a data disk, never offering to detach the boot disk.

#### Scenario: Attach a disk
- **WHEN** the person attaches disk `data-1` to an instance
- **THEN** once the operation is done, `data-1` is listed among the instance's disks and reports
  the instance among its users

#### Scenario: Boot disk stays
- **WHEN** the person looks at the boot disk of an instance
- **THEN** no detach action is offered for it

### Requirement: Instance settings editing
The console SHALL let the person replace the labels, the network tags and the metadata of an
instance, sending the fingerprint it last read, and SHALL show the platform's message when that
fingerprint is no longer current.

#### Scenario: Changing tags
- **WHEN** the person adds the network tag `http` and saves
- **THEN** the instance shows the tag once the operation is done

#### Scenario: Concurrent change
- **WHEN** the instance was changed elsewhere since the page read it and the person saves labels
- **THEN** the console shows that the instance changed meanwhile, reloads it, and keeps the
  person's edit open

#### Scenario: Metadata takes effect at next boot
- **WHEN** the person saves changed metadata on a running instance
- **THEN** the console states that the change applies at the next boot

### Requirement: Serial port output
The console SHALL show the serial port output of an instance and SHALL let the person fetch what
was written since the last read without reloading what is already shown.

#### Scenario: Refresh the output
- **WHEN** the person refreshes the serial port output
- **THEN** only the text written since the previous read is appended

#### Scenario: Too many reads
- **WHEN** the platform answers a read with HTTP 429
- **THEN** the console asks the person to retry shortly and keeps the text already shown

### Requirement: Disk list
The console SHALL list the disks of the current project across all zones, with their name, zone,
size, type, status, source image, labels and the instances using them.

#### Scenario: Listing
- **WHEN** the person opens the disks page
- **THEN** every disk of every zone is listed, across all result pages

### Requirement: Disk creation
The console SHALL create a disk from a name, a zone, a disk type, a size and optional labels,
either blank or from an image or an image family, and SHALL follow the resulting operation.

#### Scenario: Blank disk
- **WHEN** the person creates a blank 50 GB disk of type `pd-ssd`
- **THEN** the disk is created and listed with that size and type

#### Scenario: Size below the image
- **WHEN** the person asks for a disk from an image with a size smaller than the image's
- **THEN** the form explains the minimum and does not submit

### Requirement: Disk resize
The console SHALL let the person grow a disk and SHALL refuse a size that is not larger than the
current one before submitting.

#### Scenario: Grow a disk
- **WHEN** the person sets a 10 GB disk to 20 GB
- **THEN** the disk shows 20 GB once the operation is done

#### Scenario: Shrink attempt
- **WHEN** the person enters a size not larger than the current one
- **THEN** the form explains that disks can only grow and does not submit

### Requirement: Disk labels and deletion
The console SHALL let the person replace the labels of a disk with the fingerprint it last read,
and SHALL delete a disk after confirmation only when no instance uses it.

#### Scenario: Disk in use
- **WHEN** the person looks at a disk that an instance uses
- **THEN** the delete action is disabled and names the instance using it

#### Scenario: Delete an unused disk
- **WHEN** the person deletes an unused disk and confirms
- **THEN** the disk is deleted and no longer listed

### Requirement: Image catalogue
The console SHALL list, read-only, the images of every image project the portal is configured
with, showing project, name, family, description, architecture, size and status, and SHALL offer
the same images and families in every boot disk and disk creation choice.

#### Scenario: Configured projects
- **WHEN** the portal is configured with image projects `debian-cloud` and `ubuntu-os-cloud`
- **THEN** the images page lists the images of both, grouped by project

#### Scenario: Unavailable project
- **WHEN** listing one configured image project fails
- **THEN** the images of the other projects are still shown, with an error naming the failed
  project

#### Scenario: Image not ready
- **WHEN** an image of the catalogue is not `READY`
- **THEN** it is listed with its status and is not offered as a boot disk source

### Requirement: Compute pages are project-scoped
The VM instances and disks pages SHALL be scoped to the current project and SHALL reload their
data when the person switches project.

#### Scenario: Switching project on the instance list
- **WHEN** the person switches project while on the VM instances page
- **THEN** the page lists the instances of the new project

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
