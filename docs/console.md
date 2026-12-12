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
- **Operations.** Creating a project returns an operation; the console follows it and shows its
  progress and outcome as a notification, then refreshes the list.
- **Permissions.** Actions are not hidden when you lack a permission. The platform's answer is
  shown instead, naming the missing permission when the platform does, and the rest of the
  console stays usable.
- **Session.** When the session ends, the console sends you to sign-in and brings you back to the
  page you were on.

## Differences from the Google Cloud console

- No organizations or folders: Manage Resources is a flat list of projects.
- Predefined roles only: no custom roles, no IAM conditions.
- No audit logs, quotas, billing or API enablement pages.
- `allUsers` and `allAuthenticatedUsers` are displayed when a policy holds them but cannot be
  granted from the console.
