# students_creator_panel Specification

## Purpose

`students_creator_panel` is the protected admin Google Apps Script web app used to process pending new-student requests submitted through `secretaria_form`.

The panel reads the shared database tables, lets an authorized admin review and correct contact data, creates the Google Workspace student user, creates the Dinantia student account, creates the permanent row in `Dades alumnes 2026-2027`, sends a completion notification, and marks the source row as managed.

## Deployment

| Field | Value |
| --- | --- |
| Apps Script project | `students_creator_panel` |
| Script ID | `15OSrsv2yUhKwO_CDV4PzdWCWUo6BE-Y4pNyIyFx9MqRMeBfNmZehRowl` |
| Deployment ID | `AKfycbzYJNtJmhqx7vNR4pU0GXQrBdCTBmg8Lvtr2JLDYecbNRNDoQYxYhf7UyHcuWerUFNEuA` |
| Web app URL | `https://script.google.com/a/macros/iernestlluch.cat/s/AKfycbzYJNtJmhqx7vNR4pU0GXQrBdCTBmg8Lvtr2JLDYecbNRNDoQYxYhf7UyHcuWerUFNEuA/exec` |
| Execute as | Deploying user |
| Access | Domain users, then server-side filtered by `access_granted` |

Future deployments must redeploy this existing deployment ID so the URL remains stable.

## Script Properties

Required Apps Script script properties:

| Property | Meaning |
| --- | --- |
| `db` | Spreadsheet ID of the shared database registry. |
| `access_granted` | Comma-separated allowed direct emails and/or càrrecs from `Càrrega lectiva -> carrecs`. |
| `dinantia_api_user` | Dinantia API user. |
| `dinantia_api_secret` | Dinantia API secret. |

Optional:

| Property | Meaning |
| --- | --- |
| `dinantia_api_base_url` | Dinantia API base URL. Defaults to `https://app.dinantia.com/api/web`. |

Secrets must not be logged, committed, or displayed.

## Shared Database Pattern

All spreadsheet access must resolve through:

```text
script property db
-> registry spreadsheet
-> tables sheet
-> logical table (`Dinantia`, `Dades alumnes`, or `Càrrega lectiva`)
-> registered spreadsheet ID
-> requested sheet tab
```

The script must not hardcode spreadsheet IDs for these logical tables.

## Database Tables

### `Dinantia -> new_student_form`

Source table for submitted student rows.

| Header | Required | Meaning |
| --- | --- | --- |
| `id` | Yes | Student identifier. Also used as Dinantia account ID. |
| `name` | Yes | Student given name. |
| `surname1` | Yes | First surname. |
| `surname2` | Yes as a header, optional value | Second surname. |
| `level` | Yes | Selected course/level. Must match `new_student_config.courses`. |
| `birthdate` | Required for processing | Student birthdate from `secretaria_form`, normally stored as `YYYY-MM-DD`. Date-valued Sheets cells and `DD/MM/YYYY` text are also normalized when read. |
| `comment` | Yes as a header, optional value | Free-text comment submitted in `secretaria_form`; displayed in the panel. |
| `managed` | Yes | Processing flag. Rows are displayed while this is not boolean/string `TRUE`. |

When the full creation flow succeeds, `managed` is set to `TRUE`. The `Arxivar` button also sets `managed` to `TRUE` without creating external accounts.

### `Dinantia -> new_student_form_contacts`

Contacts/relatives linked to students by `id`.

| Header | Required | Meaning |
| --- | --- | --- |
| `id` | Yes | Student identifier linking the contact to `new_student_form.id`. |
| `full_name` | Yes | Contact full name. Editable in the panel. |
| `email` | Yes | Contact email. Editable in the panel. |
| `phone` | Yes | Contact phone. Editable in the panel and normalized before Dinantia creation. |
| `relation` | Yes | Contact relation: `Mare`, `Pare`, or `Un altre`. |

The panel writes corrected `full_name`, `email`, and `phone` values back to this table before creating external accounts.

### `Dinantia -> new_student_config`

Course routing configuration.

| Header | Required | Meaning |
| --- | --- | --- |
| `courses` | Yes | Course/level value. Must match `new_student_form.level`. |
| `email_coord` | Yes | Coordinator notification recipient for the selected course. |
| `email_digi` | Yes | Digital coordinator notification recipient for the selected course. |
| `email_ori` | Yes as a header, optional value | Additional notification recipient for the selected course. Nonblank values must be valid email addresses; blank values are skipped. |

### `Dades alumnes -> course sheets`

Permanent student rows are written to `1r ESO`, `2n ESO`, `3r ESO`, `4t ESO`, `1r Batx`, `2n Batx`, `SMX`, `PCC`, `PFI`, or `AC`.

The exact level mapping, column mapping, formatting behavior, duplicate protection, and failure model are specified in `docs/STUDENT_REGISTRY_CREATION.md`. For `2n ESO` and `3r ESO`, recognized selected Dinantia option groups populate column P (`Optativa`). For `4t ESO`, they populate P:R (`Opt1`, `Opt2`, `Opt3`). More than one recognized group for the same option column is rejected before account creation.

## Access Control

`doGet()` and every server-side action use the shared access-control helpers in `AccessControl.js`.

Access is allowed only when:

1. The deployed web app receives a signed-in domain user.
2. `Session.getActiveUser().getEmail()` returns an email.
3. The email appears directly in `access_granted`, or belongs to a person assigned to one of the allowed càrrecs.

Role resolution:

1. Non-email entries in `access_granted` match `Càrrega lectiva -> carrecs` column A.
2. Assigned people are read from `carrecs` column D.
3. Institutional emails are resolved by matching those names against `Càrrega lectiva -> professors` column Q and reading column L.

This must remain server-side. The browser UI is not trusted for permissions.

Protected server entry points:

- `doGet()`
- `getPanelData()`
- `checkGoogleEmailAvailability(email)`
- `checkGoogleEmailPrefixMatches(prefix)`
- `checkDinantiaIdAvailability(id)`
- `createStudentAccounts(request)`
- `createGoogleStudentAccountOnly(request)`
- `createDinantiaStudentAccountOnly(request)`
- `archiveStudentRequest(request)`

Denied access behavior:

- `doGet()` renders an `Acces no autoritzat` page.
- Browser-callable server methods throw an error returned to the panel.

`grantRequiredPermissions()` touches the script properties, active user email, and the `Càrrega lectiva` lookup sheets so the deploying user can authorize the required scopes.

## Panel UI

The panel is a single-page admin table rendered by `AdminPanel.html`.

Page title:

```text
Gestió de noves incorporacions
```

Top toolbar:

- Status message
- `Actualitza` button

Table columns:

| Column | Behavior |
| --- | --- |
| `Dades de l'alumne` | Shows full student name, level, birthdate, optional comment, and contacts. Contact full name, phone, and email are editable. |
| `Usuari iernestlluch` | Shows proposed editable institutional email, `Comprova` prefix search, and `Generar només correu`. |
| `Usuari Dinantia` | Shows Dinantia ID, `Comprova`, group autocomplete with selected group chips, and `Generar només usuari dinantia`. |
| `Generar` | Starts the full external account creation flow. Also contains `Arxivar`, which only sets `managed` to `TRUE`. |

## Data Loading Flow

When the page opens:

1. Browser calls `getPanelData()`.
2. Server checks access.
3. Server reads pending student rows from `Dinantia -> new_student_form`.
4. Server reads contact rows from `Dinantia -> new_student_form_contacts`.
5. Server groups contacts by student `id`.
6. Server filters out rows where `managed` parses as `TRUE`.
7. Server fetches all Dinantia groups with pagination.
8. Browser renders rows, including birthdate and `comment` when present, and keeps the group list in memory for local autocomplete.

Pending-row rule:

```javascript
!parseBoolean_(managed)
```

This accepts both real boolean `true` and string `"TRUE"` as managed.

## Institutional Email Proposal

For each pending student, the panel proposes:

```text
normalize(name + surname1 + day_of_month) + @iernestlluch.cat
```

Example on the 9th day of the month:

```text
Marc Domingo Ruiz -> marcdomingo9@iernestlluch.cat
```

The email is editable. The final Google Workspace account uses the edited textbox value.

Email normalization for suggestions:

- Removes accents.
- Lowercases.
- Removes non-alphanumeric characters.

The `Comprova` button in `Usuari iernestlluch` uses `checkGoogleEmailPrefixMatches(prefix)` with a prefix built from `name + surname1`, without the day-of-month number. The browser displays:

```text
Correus trobats:
email1@iernestlluch.cat
email2@iernestlluch.cat
```

If no matching primary emails are found, it shows that no emails were found for that name and surname.

The edited email textbox is still validated exactly when the user clicks `Generar` or `Generar només correu`.

The `Comprova` button in `Usuari Dinantia` calls `checkDinantiaIdAvailability(id)`, which:

1. Repeats access control.
2. Requires a non-empty student ID.
3. Calls `GET /v1/accounts/view/{id}` through Dinantia.
4. Returns available/not available.

## Editable Contacts

The panel displays each contact with editable:

- `Nom complet`
- `Telèfon`
- `Correu electrònic`

`relation` is displayed but not currently editable.

When `Generar` is clicked, the browser sends the edited contact values with the request. The backend validates that each submitted contact row number belongs to the current student request before accepting changes.

Before creating external accounts, the backend writes corrected contact values back to `Dinantia -> new_student_form_contacts`.

## Phone Rules

Contact phones are normalized before Dinantia creation.

Accepted:

| Input | Normalized value |
| --- | --- |
| `666221996` | `+34666221996` |
| `34666221996` | `+34666221996` |
| `+34666221996` | `+34666221996` |

Rejected:

| Input | Reason |
| --- | --- |
| `333443333` | Spanish local number does not start with `6`, `7`, `8`, or `9`. |
| `+34333443333` | Same invalid Spanish local prefix after `+34`. |
| Any other nonmatching format | Cannot be safely normalized for Dinantia. |

## Dinantia Group Picker

Dinantia groups are fetched live on panel load from:

```http
GET /v1/groups/index?limit=100&page=N
```

Pagination continues until `pagination.has_next_page` is false.

Each group is normalized into:

```javascript
{
  id,
  name,
  tag,
  parent,
  types
}
```

The browser stores the full group list in memory and filters locally while typing. Search matches:

```text
group.id + group.name + group.tag
```

Selected groups are shown as removable chips.

At least one Dinantia group must be selected before account creation.

## Creation Flow

`Generar` calls `createStudentAccounts(request)`.

Request payload:

```javascript
{
  rowNumber,
  institutionalEmail,
  groupIds,
  contacts
}
```

Server sequence:

1. Check access.
2. Normalize and validate institutional email.
3. Normalize selected Dinantia group IDs.
4. Load the source student row by row number.
5. Reject if `managed` is already `TRUE`.
6. Sanitize submitted editable contacts.
7. Normalize contact phones.
8. Fetch current Dinantia groups.
9. Load `new_student_config` for the student's `level`.
10. Validate required student fields.
11. Check Google Workspace email availability.
12. Check Dinantia account ID availability.
13. Validate selected Dinantia group IDs against the fetched group list.
14. Validate contact names, emails, phones, and relations.
15. Resolve and validate the `Dades alumnes` destination sheet, selected class group, and option-subject groups.
16. Reject the student ID if it already exists in any supported registry sheet.
17. Write corrected contact values back to `new_student_form_contacts`.
18. Create the Google Workspace user.
19. Create the Dinantia student account.
20. Create and verify the `Dades alumnes` row, including resolved option-subject values.
21. Send completion notification email.
22. Set `new_student_form.managed` to `TRUE`.

If any step fails, the function throws an error and the row remains visible for correction/retry. `managed` is only set after all previous steps succeed.

## Partial And Archive Actions

### `Generar només correu`

The button in the `Usuari iernestlluch` column calls `createGoogleStudentAccountOnly(request)`.

Request payload:

```javascript
{
  rowNumber,
  institutionalEmail,
  contacts
}
```

Server sequence:

1. Check access.
2. Normalize and validate institutional email.
3. Load the source student row by row number.
4. Reject if `managed` is already `TRUE`.
5. Sanitize submitted editable contacts.
6. Validate required student fields and contact data.
7. Check Google Workspace email availability.
8. Write corrected contact values back to `new_student_form_contacts`.
9. Create the Google Workspace user.
10. Return success without setting `managed` to `TRUE`.

### `Generar només usuari dinantia`

The button in the `Usuari Dinantia` column calls `createDinantiaStudentAccountOnly(request)`.

Request payload:

```javascript
{
  rowNumber,
  institutionalEmail,
  groupIds,
  contacts
}
```

Server sequence:

1. Check access.
2. Normalize and validate institutional email.
3. Normalize selected Dinantia group IDs.
4. Load the source student row by row number.
5. Reject if `managed` is already `TRUE`.
6. Sanitize submitted editable contacts.
7. Normalize contact phones.
8. Fetch current Dinantia groups.
9. Validate required student fields and contact data.
10. Check Dinantia account ID availability.
11. Validate selected Dinantia group IDs against the fetched group list.
12. Require the referenced institutional Google account to exist.
13. Resolve and validate the `Dades alumnes` destination, class group, and option-subject groups.
14. Reject duplicate student IDs across all supported registry sheets.
15. Write corrected contact values back to `new_student_form_contacts`.
16. Create the Dinantia student account.
17. Create and verify the `Dades alumnes` row, including resolved option-subject values.
18. Return success without setting `managed` to `TRUE`.

### `Arxivar`

The button in the `Generar` column calls `archiveStudentRequest(request)`.

It loads the source row and sets `new_student_form.managed` to `TRUE`. It does not create Google Workspace or Dinantia accounts, does not update contacts, and does not send notification email.

## Google Workspace User Creation

The panel creates the student user with Admin Directory:

```javascript
AdminDirectory.Users.insert(payload)
```

Payload shape:

```javascript
{
  primaryEmail: institutionalEmail,
  name: {
    givenName: student.name,
    familyName: student.surname1 + optional student.surname2
  },
  password: CONFIG_.initialStudentPassword,
  changePasswordAtNextLogin: true,
  orgUnitPath: '/Alumnes',
  recoveryEmail: firstContactEmailIfPresent
}
```

The initial password is configured as `institut`. The user must change it on first login. The password is included in the completion notification email so the office team can communicate it to the student.

## Dinantia Student Creation

The panel creates a Dinantia student through:

```http
POST /v1/accounts/update
```

The integration uses the Dinantia API credentials from script properties and sends:

```javascript
{
  id: student.id,
  name: dinantiaStudentName,
  email: institutionalEmail,
  gender: 'other',
  language: 'ca_ES',
  roles: ['Student'],
  groups: {
    member: selectedGroupIds
  },
  parents: [
    {
      name: contact.fullName,
      email: contact.email,
      phone: normalizedPhone,
      role: 'Parent',
      gender: mappedGender
    }
  ],
  fields: []
}
```

`dinantiaStudentName` is built as `surname1 surname2, name`. If `surname2` is empty, it is `surname1, name`.

Parent gender mapping:

| relation | Dinantia gender |
| --- | --- |
| `Mare` | `female` |
| `Pare` | `male` |
| `Un altre` | `other` |

The contact `relation` value is not sent to Dinantia because it is not a documented parent field. It is only used locally and in notification emails.

## Notification Email

After both external accounts and the registry row are created, the panel sends a summary email to:

- `equip_directiu@iernestlluch.cat`
- `secretaria@iernestlluch.cat`
- `email_coord` for the selected level in `new_student_config`
- `email_digi` for the selected level in `new_student_config`
- `email_ori` for the selected level in `new_student_config`, when populated; validated before accounts are created
- The assigned class tutor's institutional email from `Càrrega lectiva -> professors`
- `borjadonet@iernestlluch.cat` when the selected Dinantia groups include transversal group `ACO` / `Aula d'acollida`. Match the selected group by ID/code, name, or tag (case-insensitive, accepting straight or curly apostrophes). This adds a recipient alongside the class tutor; it does not change the student's class or tutor resolution. The address is deduplicated with all other recipients.

Before writing contacts or creating accounts, the full creation flow resolves the tutor from the class already validated for the student registry. Class-to-role mappings are `1r/2n/3r/4t ESO A` → `Tutoria 1/2/3/4ESO A`, `BATX 1r/2n A` → `Tutoria 1/2BAT A`, `SMX 1r/2n` → `Tutoria SMX1/2`, `PCC 1r/2n` → `Tutoria PCC1/2`, `AC 1r/2n` → `Tutoria AACC1/2`, and `PFI` → `Tutoria PFI`. ESO and BAT mappings preserve the selected class letter.

The resolver reads `carrecs` by headers `carrec` and `asignado?`, matches the exact tutor role ignoring case, accents, and repeated spaces, and supports comma-separated assigned teachers. Assigned names are resolved through the existing `professors` lookup (Q for full name, L for institutional email). Each teacher must resolve to exactly one valid email; a missing assignment or missing/ambiguous/invalid email stops the flow before any writes or account creation. Tutor emails are added to `To` and deduplicated with the existing recipients. No email is sent during this preflight.

The email includes:

- Student identifier
- Full student name
- Name
- First surname
- Second surname
- Level
- Comment, or `-`
- Birthdate
- Generated institutional email
- Selected Dinantia group IDs and labels
- `Dades alumnes` destination sheet, row number, class, and resolved option subjects
- Every contact full name, email, phone, and relation

## Logging

The panel writes structured logs with safe operational metadata only. Logs do not contain credentials, Basic Auth headers, or initial passwords.

Important stages:

- `getPanelData:start`
- `getPanelData:success`
- `createStudentAccounts:start`
- `createStudentAccounts:contextLoaded`
- `createStudentAccounts:contactsSanitized`
- `createStudentAccounts:dinantiaGroupsLoaded`
- `createStudentAccounts:courseConfigLoaded`
- `createStudentAccounts:validated`
- `createStudentAccounts:studentRegistryPrepared`
- `createStudentAccounts:contactsUpdated`
- `createStudentAccounts:googleUserCreated`
- `createDinantiaStudent:payloadReady`
- `dinantiaFetch:start`
- `dinantiaFetch:response`
- `createStudentAccounts:dinantiaUserCreated`
- `createStudentAccounts:studentRegistryCreated`
- `createStudentAccounts:notificationSent`
- `createStudentAccounts:managedSet`
- `createStudentAccounts:failed`
- `createGoogleStudentAccountOnly:start`
- `createGoogleStudentAccountOnly:success`
- `createGoogleStudentAccountOnly:failed`
- `createDinantiaStudentAccountOnly:start`
- `createDinantiaStudentAccountOnly:success`
- `createDinantiaStudentAccountOnly:failed`
- `archiveStudentRequest:success`

Browser behavior:

- Shows row-level success/error messages.
- Re-enables the button on server failure.
- Shows a 2-minute watchdog message if the server has not responded.

## OAuth Scopes And Services

The manifest enables the Admin Directory advanced service:

```json
{
  "userSymbol": "AdminDirectory",
  "serviceId": "admin",
  "version": "directory_v1"
}
```

OAuth scopes:

| Scope | Reason |
| --- | --- |
| `userinfo.email` | Read active user email for access control. |
| `script.external_request` | Call Dinantia API with `UrlFetchApp`. |
| `script.send_mail` | Send completion notification email. |
| `spreadsheets` | Read/write shared database sheets. |
| `admin.directory.user` | Create Google Workspace users. |
| `admin.directory.user.readonly` | Read users for email availability checks. |

## Files

| File | Responsibility |
| --- | --- |
| `src/AdminPanel.html` | Admin table UI, editable contacts, group picker, row actions. |
| `src/Panel.js` | Main server-side panel actions and creation workflow. |
| `src/AccessControl.js` | Shared role/email access decision, no-access page, and permission helper. |
| `src/Workspace.js` | Google Workspace user operations and compatibility wrapper for server-side access checks. |
| `src/DinantiaClient.js` | Dinantia API client, group loading, account checks, student creation. |
| `src/StudentRegistry.js` | `Dades alumnes` placement, class and option-group mapping, schema checks, duplicate protection, row creation, and post-write verification. |
| `src/Database.js` | Shared spreadsheet registry and header helpers. |
| `src/Config.js` | Local constants: sheet names, OU paths, domains, defaults. |
| `src/Debug.js` | Safe structured logging helpers. |
| `src/appsscript.json` | Manifest, advanced service, OAuth scopes, web app settings. |

## Failure Model

The current implementation is intentionally conservative:

- If validation fails, no external accounts are created.
- If Google creation fails, Dinantia is not called.
- If Dinantia creation fails, `managed` is not set to `TRUE`.
- If the `Dades alumnes` row cannot be created or verified, `managed` is not set to `TRUE`.
- If notification email fails, `managed` is not set to `TRUE`.
- If `managed` is not `TRUE`, the row remains visible for retry.
- Partial creation actions do not set `managed` to `TRUE`.
- `Arxivar` sets `managed` to `TRUE` immediately and hides the row without creating accounts.

Known operational caveat:

- If Google Workspace user creation succeeds but Dinantia creation fails, the Google user already exists. On retry, the current flow will stop at the Google email availability check unless the admin changes the email or the code is later extended to treat an already-created matching Google user as resumable.
- If Google and Dinantia succeed but the `Dades alumnes` write fails, the external accounts remain created. The flow does not automatically delete those accounts.

## Open Decisions

- Whether `relation` should become editable in the panel.
- Whether student Dinantia group membership should use only `member` or additional scopes.
- Whether the flow should support resumable retries after Google creation succeeds but Dinantia fails.
