# The console, page by page

The console follows the Google Cloud console: a top bar with the project picker and the signed-in
identity, a navigation drawer, and one page per resource kind. It shows only what cloud-in-k8s
implements; there are no placeholders for other services.

Project-level pages work on the **current project**, chosen in the project picker and carried in
the address (`?project=<id>`), so a link opens the same project for someone else. The last choice
is remembered in the browser.

## IAM & Admin

| Page | Address | Scope | What it does |
|---|---|---|---|
| IAM | `/iam-admin/iam` | project | Shows the project's access policy by principal or by role. Grants one or more predefined roles to a principal; removes a role from a principal. |
| Service Accounts | `/iam-admin/serviceaccounts` | project | Lists the service accounts. Creates one; edits its display name and description; disables, enables and deletes it. |
| Service account | `/iam-admin/serviceaccounts/<email>` | project | Lists the account's keys. Creates a key and deletes one. |
| Roles | `/iam-admin/roles` | platform | Lists the predefined roles, searchable by title and name. |
| Role | `/iam-admin/roles/<role>` | platform | Shows a role's title, name, description and permissions. |
| Manage Resources | `/cloud-resource-manager` | platform | Lists the projects the platform returns for you. Creates a project; edits its display name and labels; deletes it. |

## Compute Engine

| Page | Address | Scope | What it does |
|---|---|---|---|
| VM instances | `/compute/instances` | project | Lists the instances of every zone. Creates an instance. |
| VM instance | `/compute/instances/<zone>/<name>` | project | Shows an instance. Starts, stops, resets and deletes it; attaches and detaches data disks; edits its labels, network tags and metadata; adds or removes its external IP; shows its serial port output. |
| Disks | `/compute/disks` | project | Lists the disks of every zone. Creates a disk, blank or from an image; grows it; edits its labels; deletes an unused disk. |
| Images | `/compute/images` | platform | Lists the public images of the image projects the portal is configured with. |

- **Creating an instance.** Pick the zone first: the machine types, disk types, existing disks
  and subnetworks offered follow it. The boot disk is either a new disk from an image or an image
  family (a family resolves to its newest ready image), or an existing unattached disk of the
  zone. The instance gets one network interface, on a subnetwork of the zone's region. A new
  project has no network: when the region has none, the form links to the VPC networks page.
- **External IP.** An instance has no external IP unless you ask for one: an ephemeral address the
  platform allocates, or a static address reserved in the zone's region. On the instance page the
  external IP can be added or removed, running or not; to change it, remove it and add another.
  Without an external IP, an instance reaches outside addresses only through a Cloud NAT covering
  its subnetwork.
- **Guest configuration.** SSH keys, a startup script and cloud-init user data are stored as the
  metadata keys `ssh-keys`, `startup-script` and `user-data`. A metadata change on a running
  instance applies at its next boot.
- **Power actions.** Only the actions that apply to the instance's status are offered. Reset
  restarts the guest at once, without shutting it down, and asks for confirmation; deleting an
  instance asks you to type its name. A boot disk created with the instance is deleted with it.
- **Disks.** Disks only grow. A disk used by an instance cannot be deleted; the page names the
  instance using it. Only data disks can be detached, never the boot disk.
- **Concurrent changes.** Labels, network tags and metadata are written with the fingerprint the
  page read. If the resource changed meanwhile, the console says so, reloads it and keeps your
  edit so you can save again.
- **Serial port output.** Read when the page opens; Refresh appends what the guest wrote since.
  The platform limits concurrent reads per person, so the console never polls on its own.
- **Images.** The platform cannot list its image projects, so the portal is told which ones to
  show (`imageProjects`, see [configuration](configuration.md)). A configured project the
  platform does not know shows an error, the others still show.

## VPC network

| Page | Address | Scope | What it does |
|---|---|---|---|
| VPC networks | `/networking/networks` | project | Lists the networks with their subnet mode, subnetworks and regions. Creates a network. |
| VPC network | `/networking/networks/<name>` | project | Shows a network, its subnetworks and its firewall rules. Adds and deletes subnetworks; deletes the network. |
| Firewall | `/networking/firewalls` | project | Lists the firewall rules. Creates, edits, enables, disables and deletes a rule. |
| Cloud NAT | `/networking/nats` | project | Lists the NATs of every region with their address. Creates a NAT, changes what it covers, deletes it. |
| IP addresses | `/networking/addresses` | project | Lists the static external addresses and the instance using each. Reserves an address, edits its labels, releases it. |

- **Subnet mode.** An auto mode network gets one subnetwork per region, named after the network.
  A custom mode network starts empty: add its subnetworks on the network's page. Routing is
  regional and the MTU 1460, as the platform sets them.
- **Subnetwork ranges.** One IPv4 range from `/8` to `/29`, written at its network address. The
  console checks the notation; the platform refuses overlapping and reserved ranges, and the
  console shows its message.
- **Deleting a network** asks you to type its name. The platform refuses while firewall rules,
  routers or subnetworks you added still use it; the console shows which.
- **Firewall rules.** Protocols are entered one per line, `tcp` and `udp` with optional ports
  (`tcp:22,8000-8080`), or all protocols at once. An ingress rule without source ranges or tags
  matches every address; an egress rule has destination ranges instead. A rule without target
  tags applies to every instance of its network.
- **Editing a rule** replaces it with what the form holds. Name, network and direction cannot
  change. Rules carry no fingerprint, so the last save wins; the form loads the rule fresh when it
  opens. Enable and disable change only that flag.
- **Cloud NAT.** A network has at most one NAT; its addresses are allocated automatically and
  shown once the platform holds them. A NAT covers every subnetwork of its region, or the ones you
  choose. It lives on a router: pick a router of the network and region that has no NAT, or let
  the console create one. Routers have no page of their own, so deleting a NAT deletes its router
  too when the router holds nothing else; a router with BGP settings keeps them.
- **IP addresses.** Static external IPv4 addresses, one region each. An address used by an
  instance names it and cannot be released until the instance lets it go. Labels are written with
  the fingerprint the page read, as for disks.

## Behaviour worth knowing

- **Principals.** The grant dialog accepts `serviceAccount:`, `user:`, `group:` and `domain:`
  members, and federated identities: `principal://iam.googleapis.com/locations/global/workforcePools/<pool>/subject/<subject>`
  and `principalSet://…/workforcePools/<pool>/group/<group>`.
- **Concurrent policy changes.** Access is written with the policy's `etag`. If someone changed
  the policy meanwhile, the console reloads it, re-applies your change and saves once more; if
  that fails too, it reports the conflict. Other bindings are never overwritten.
- **Service account keys.** The key file is downloaded once, when the key is created. The portal
  does not keep it and it cannot be downloaded again.
- **Deleting a project** asks you to type its id and deletes everything the project owns. The
  project stays listed as being deleted until the platform has removed it, and cannot be edited
  or selected meanwhile.
- **Operations.** Creating a project, and every Compute change, returns an operation; the console
  follows it and shows its progress and outcome as a notification, then refreshes the list.
- **Permissions.** Actions are not hidden when you lack a permission. The platform's answer is
  shown instead, naming the missing permission when the platform does, and the rest of the
  console stays usable.
- **Session.** When the session ends, the console sends you to sign-in and brings you back to the
  page you were on.

## Differences from the Google Cloud console

- No organizations or folders: Manage Resources is a flat list of projects.
- Predefined roles only: no custom roles, no IAM conditions.
- No audit logs, quotas, billing or API enablement pages.
- Compute Engine has VM instances, disks and images only: no SSH in the browser, no instance
  templates, snapshots or custom images.
- VPC networks offer what the platform serves: regional routing, one IPv4 range per subnetwork,
  firewall rules on network tags. No IPv6, secondary ranges, Private Google Access, flow logs,
  service-account targets or firewall logging. Cloud NAT allocates its addresses automatically:
  no manual NAT addresses, NAT rules or logging. No network tiers, internal or global addresses.
- Cloud SQL and Pub/Sub are not offered because cloud-in-k8s does not serve them.
- `allUsers` and `allAuthenticatedUsers` are displayed when a policy holds them but cannot be
  granted from the console.
