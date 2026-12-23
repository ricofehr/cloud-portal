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
| VM instance | `/compute/instances/<zone>/<name>` | project | Shows an instance. Starts, stops, resets and deletes it; attaches and detaches data disks; edits its labels, network tags and metadata; shows its serial port output. |
| Disks | `/compute/disks` | project | Lists the disks of every zone. Creates a disk, blank or from an image; grows it; edits its labels; deletes an unused disk. |
| Images | `/compute/images` | platform | Lists the public images of the image projects the portal is configured with. |

- **Creating an instance.** Pick the zone first: the machine types, disk types, existing disks
  and subnetworks offered follow it. The boot disk is either a new disk from an image or an image
  family (a family resolves to its newest ready image), or an existing unattached disk of the
  zone. The instance gets one network interface, on a subnetwork of the zone's region; networks
  and subnetworks are managed with `gcloud` or Terraform for now.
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
- Compute Engine has VM instances, disks and images only: no networks, firewall, NAT or address
  pages yet, no SSH in the browser, no instance templates, snapshots or custom images. Cloud SQL
  and Pub/Sub are not offered because cloud-in-k8s does not serve them.
- `allUsers` and `allAuthenticatedUsers` are displayed when a policy holds them but cannot be
  granted from the console.
