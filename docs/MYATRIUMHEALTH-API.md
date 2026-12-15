# MyAtriumHealth (Epic MyChart) — internal web API

Captured live 2026-09-03 against `my.atriumhealth.org` (Epic **February 2026** build)
while signed in. Request shapes below were exercised end-to-end unless marked otherwise.
**No credentials, cookies, tokens or patient data are recorded in this file.**

## Transport

Base: `https://my.atriumhealth.org/myatriumhealth`

Two generations of endpoint coexist:

| Style | Example | Body |
|---|---|---|
| Modern | `POST api/<area>/<Action>` | JSON (`{}` for most) |
| Legacy MVC | `POST <Area>/<Controller>/<Action>?ComponentNumber=N&noCache=<rand>` | form-encoded, empty |

All return `application/json`. All require the ASP.NET antiforgery token.

### Auth

Every cookie is **HttpOnly** (`document.cookie` is empty), so the session cannot be
read from page JS. Cookies set by the server:

- `_Host-MyChart_Session` — the session (note: single leading underscore, *not* `__Host-`)
- `__RequestVerificationToken_L215YXRyaXVtaGVhbHRo0` — antiforgery cookie
- `_Host-MyChartLocale`, `MYCPERS`, `p-MYC-LBPersistence`

Requests need the antiforgery token as a **header** `__RequestVerificationToken`, whose
value is the 172-char hidden input on any signed-in page:

    <input name="__RequestVerificationToken" value="...">

Headers the app itself sends (captured): `__requestverificationtoken`, `accept:
application/json`, `content-type: application/json`. It does **not** send
`X-Requested-With`.

### Session expiry is a 200, not a 401

An expired session returns **HTTP 200 whose body is the login page HTML**, and the
JSON endpoints then return `{}` / `""` rather than an error. Detect by checking the
fetched HTML for `<title>MyAtriumHealth - Login Page</title>` — never by status code.
Sessions are short-lived; assume re-login between uses.

An **empty** body is a different failure with the same surface symptom: fetchproxy runs
requests inside a tab on the target host, so with no my.atriumhealth.org tab open it
relays nothing. Empty text contains no login marker, so a login-page check alone reports
"signed in" for a response that never happened — test for emptiness FIRST.

### PageNonce (needed by a minority of endpoints)

From the shipped bundle (`bundles/core-1-post`):

    $$WPUtil.GetPageNonce = function () {
      var t = document.getElementById("cspScripts");
      return t ? (t.nonce || t.getAttribute("nonce")) : "";
    }

It is the page's **CSP script nonce** — a 32-char hex value delivered in the HTML as
`<script id='cspScripts' nonce='...'>` (**single quotes** — a double-quote-only regex
misses it). Note browsers hide `nonce` from DOM serialization, so it is invisible to
`outerHTML`/`getAttribute` in a live page but present in the raw server response.
Only the `/app/*` SPA pages carry one; `/Home` and `/Messaging` do not.

## Endpoints verified working (empty `{}` body, no nonce)

| Endpoint | Response top-level keys |
|---|---|
| `api/test-results/GetList` | `newResults`, `newResultGroups`, `newComments`, `groupBy`, `organizationLoadMoreInfo`, `areResultsFullyLoaded` |
| `api/medications/LoadMedicationsPage` | `communityMembers`, `medSettings`, `medicationsUrl`, `isProxyView`, `getPatientFirstName` |
| `api/allergies/LoadAllergies` | `dataList`, `dateOfBirth`, `allergiesStatus`, `hasUpdateSecurity` |
| `api/immunizations/LoadImmunizations` | `organizationImmunizationList`, `showPersonalNotes`, `immunizationsUrl` |
| `api/HealthIssues/LoadHealthIssuesData` | `dataList`, `hasUpdateSecurity`, `alwaysShowSearchMore` |
| `api/health-summary/FetchHealthSummary` | `header`, `actionPlans`, `patientFirstName`, `isPatientAdmitted` |
| `api/goals/LoadPatientGoals` | `patientGoals`, `hasChartGraphSecurity`, `quickLinkDictionary` |
| `api/conversations/GetFoldersList` | `folders[] {tag, badgeCount, totalCount}` |
| `api/search/LoadMenuInfo` | `submenus[]`, `shortcuts[]`, `menuItemDictionary` — currently answers 302 to `Home/FiveHundred`, so no tool wraps it |
| `api/test-results/GetWidgetList`, `GetResultsReleasePreferences`, `GetCommunityInfo` | — |
| `api/immunizations/…`, `api/wound/GetWounds`, `api/education/GetPatEducationTitles` | — |

Legacy visit endpoints (form-encoded, empty body):

- `Visits/VisitsList/LoadUpcoming?timeZone=<TZ>&ComponentNumber=5`
  → `{LaterVisitsList, NextNDaysVisits, InProgressVisits, HighlightDays, HasPVG}`
- `Visits/VisitsList/LoadPast?loadpast=1&searchString=&oldestRenderedDate=<ISO>&ComponentNumber=7`
  → `{List: {<orgHandle>: {Organization{…}, List[] {Csn, PrimaryDate, PastVisitBucket,
     IsNotViewed, ShowVisitDetails, …}, ListSize, HasMoreData}}, SerializedIndex}`
- `Visits/VisitsList/LoadAppointmentRequest`, `VisitsHeaderOptions`, `GetHomeOrganizationIdAndName`

`api/conversations/GetOrganizations` returns the "Oops!" error page for `{}` — it needs
parameters that have not been captured.

## Message list — working

`POST api/conversations/GetConversationList` needs a five-key body (captured live from
the app, then reproduced from the shell and the MCP):

    {"tag":1,
     "localLoadParams":{"loadStartInstantISO":"","loadEndInstantISO":"","pagingInfo":1},
     "externalLoadParams":{"<external org handle>":{"communicationCenter":{…same three…}}},
     "searchQuery":"",
     "PageNonce":"<32-hex CSP nonce from an /app/* page>"}

`tag` selects the folder, from `GetFoldersList`: 1 = Conversations/inbox, 2 = Archive,
3, 6, 7 = Bookmarked / Appointments / Automated (exact mapping unconfirmed).

**The organization handles were the hard part.** `externalLoadParams` takes the
NON-LOCAL organizations only. Get them from `api/conversations/GetOrganizations` — which
DOES accept `{}` (an earlier note here said otherwise; that failure was a stale session,
not a missing parameter) — and filter on the explicit `isLocal` flag. Passing the local
organization, or the handles from the visits response (which include it), returns
HTTP 500. Each org also carries `hasCommunicationCenter`, `hasInbox`, `hasOutbox`,
`hasDrafts`, `organizationName`.

Response: `{conversations[], users, viewers, localSummary, externalSummaries,
legacyXUnreadCount}`. A conversation has `subject`, `previewText`, `messageType`,
`hasAttachments`, `hasUrgentMsgs`, `hasTasks`, `organizationId`, `userKeys`, `tags` and
`messages[]` → `{author, body, deliveryInstantISO, isUnread, attachments,
suggestedActions, tasks, wmgId}`.

Verified: inbox (tag 1) returned 18 conversations and Archive (tag 2) returned 1,
matching the `totalCount` values `GetFoldersList` reports for those tags.

Do NOT try to satisfy the nonce by generating values — it is an anti-CSRF control;
read the one the server sent.

`api/item-feed/FetchItemFeed` still needs parameters that have not been captured.

## Replying to a conversation — working

Captured live 2026-09-21 by replying in the web app (account holder, local
organization). The conversation list's thread id is `hthId`; its `messages[]` are
**oldest first**.

Opening a thread: `POST api/conversations/GetConversationDetails`
`{id: <hthId>, messageId: "", organizationId: "", PageNonce}` →
`{hthId, subject, replyFlags{canReply, cannotReplyReason}, viewers{<wprId>: {wprId, name,
isSelf, isShown, isSelected}}, viewerKeys, userKeys, users, messages[], organizationId, …}`.
A message's `author.wprKey` equals the self viewer's `wprId` when you wrote it — it does
not resolve against `users`, which holds the staff.

Pressing Reply, then Send, issues:

1. `api/conversations/GetComposeSettings` `{organizationId}` → `{maxMessageLength: 500,
   attachmentSettings{canAttach, maxNumberOfAttachments: 3, docAndImageSettings{maxFileSize:
   10240 (KB), allowedFileExtensions}, videoSettings{maxFileSize: 65536, …}}, …}`
2. `api/conversations/GetComposeId` `{}` → a bare JSON string (the compose id).
3. `api/conversations/SaveReplyDraft` and then `api/conversations/SendReply`, same body:

       {"conversationId":"<hthId>","organizationId":"",
        "viewers":[{"wprId":"<the viewer with isSelf>"}],
        "messageBody":["<one string per line>"],
        "documentIds":[],"includeOtherViewers":false,"composeId":"<id>"}

   SaveReplyDraft → `{conversationId, error: 0}`. SendReply → a bare JSON string, the
   `hthId` — **no message id**; the app treats any non-empty answer as success.
4. `api/conversations/RemoveComposeId` `{composeId}` → `""`.

`messageBody` is the text split on `/\r\n|[\r\n]/` (message-composer bundle). The stored
body comes back as HTML: a `<style>` block, then one `div[data-paragraph=N]` per line,
whose text equals what was sent.

**Attachments.** `POST DocumentUpload/UploadFile` (no `api/` prefix), multipart:
`__file__[]` (the file), `AddDCSToCache=true`, `IsPending=true`, `DCSSource=820`,
`OrganizationId`, `EncryptDCSOnRemote=""`, `__RequestVerificationToken` (also sent as a
header) → `{Success, Data[{DocumentId, FileDisplayName, FileExtension: ".png", …}]}`.
`DocumentId` goes in `documentIds`. The upload is pending and reaches nobody until a send
names it; `POST DocumentUpload/DeleteFile` (JSON) `{DocumentId, ContextData{isPending:
true, addDCSToCache: true, dcsSource: "820", organizationId}, FileDisplayName,
FileExtension: "png", FileReference: "", AllowPreview: false}` → `{Success: true}`
discards it. Both verified live with a probe file that was deleted, never sent.

Not observed: replies in an external organization's thread, or as a proxy subject.

## Starting a medical question — working

Captured live 2026-12-14 by walking the web app's Send a message → Ask a medical
question composer up to, **not including**, Send (the draft was then discarded).
All `POST` JSON, `organizationId: ""` for the local organization.

1. `api/conversations/GetMessageMenuSettings` → `{topicList[{menuItemId, displayName,
   subtext, type, iconPath, link, value}], organizationId}` — the "What would you like to
   do?" menu (billing, scheduling, medical question, customer service, …).
2. `api/conversations/GetDisclaimer` `{organizationId, messageType: 11, PageNonce}` →
   `{title, text}`. 11 is the medical-advice-request message type.
3. `api/medicaladvicerequests/GetSubtopics` → `{topicList[{displayName, value}]}`, e.g.
   General Medical Question `"6"`, Test Results Question `"3"`, Visit Follow-Up Question
   `"1"`, Referral Request `"5"`.
4. `api/medicaladvicerequests/GetMedicalAdviceRequestRecipients` → `[{recipientType,
   pcpTypeDisplayName, displayName, specialty, userId, departmentId, poolId, oocContext,
   photoUrl, photoBlobFileName, providerId, organizationId}]`. `recipientType` follows the
   app's enum: PCP 1, CareTeam 2, UpcomingAppointment 3, PastVisit 4, Other 99. The ids were
   identical across two calls.
5. `api/medicaladvicerequests/GetConversationsToContinue` `{recipient, topic,
   organizationId}` → open threads the app offers to continue instead (empty when observed).
6. `api/medicaladvicerequests/GetViewers` → `{viewers[{wprId, name, isSelf, isShown,
   isSelected}], showOtherViewersOption, isOtherViewersSelected}`.
7. `api/conversations/GetComposeId` and `GetComposeSettings`, as for a reply;
   `maxSubjectLength` is 254.
8. `api/medicaladvicerequests/SaveMedicalAdviceRequestDraft` (autosave while typing):

       {"recipient":{"displayName","userId","poolId","providerId","departmentId"},
        "topic":{"title","value"},"conversationId":"",  // the returned id on later saves
        "organizationId":"","viewers":[{"wprId":"<self>"}],
        "messageBody":["<one string per line>"],"messageSubject":"<subject>",
        "documentIds":[],"includeOtherViewers":false,"composeId":"<id>"}

   → `{conversationId, error: 0}`. The draft is server-side: the web app then shows
   "Continue message…".
9. Discarding: `api/conversations/RemoveComposeId`, then
   `api/medicaladvicerequests/DeleteMedicalAdviceRequestDraft` `{conversationId,
   organizationId}` → `{conversationId, isSuccess}`.

**Send** — request read from the shipped bundle
`epic.px.client.medical-advice-request.js`, then confirmed by one real send:
`api/medicaladvicerequests/SendMedicalAdviceRequest` with the same body the
draft save builds (the composer's one formatter) plus `composeId`, carrying the draft's
`conversationId`. The app treats any non-empty answer as success and checks nothing
else. Observed live 2026-12-14 on one real send: the answer is a bare JSON string equal
to the draft's `conversationId`, which is the new conversation's id. No `PageNonce` on save or send (only
`LoadMedicalAdviceRequestDraft` sends one).

Also in the bundle, not used here: `GetDefaultData {dcsId, serId, organizationId}`,
`LoadMedicalAdviceRequestDraft {conversationId, organizationId}`,
`LogConversationToContinueSelected`.

Not observed: attachments on a new message, proxy subjects,
external organizations.

## Insurance (legacy, form-encoded)

`POST Insurance/Coverages/GetCoverages` with the form body `isStandAlone=true`
→ `{ActiveCoverages[], CoveragesPendingSubmission[], CoveragesPendingDeletion[],
CoveragesInReview[], CoveragesInVerification[], IsProxyContext, HasExistingCoveragesInRTE,
Settings{IsStandAlone, CanUpdate, CanViewDetails, CanPayPremium, CanViewInsHub, IsInsHubOn}}`.

Parameters were read from the shipped bundle (`bundles/insurance-controllers`):

    $.post({url: P, data: {isStandAlone, encounterCsn, encounterDepartmentId, encounterDTE}})

An empty body returns the "Oops!" error page. Supplying `encounterCsn=0` narrows the
result (219 bytes vs 1189), so the encounter fields really do filter — `isStandAlone=true`
alone is the standalone-page call.

Coverage items were observed via `CoveragesInReview` (the account has zero *active*
coverages but one in review — an earlier note here wrongly concluded the item shape was
uncapturable, having only checked `ActiveCoverages`). Fields:

    BackDocument, Comments, CoverageFHIRId, CoverageId, CoverageName, CoverageType,
    CvgCoveredStatus, CvgReason, FormattedEffectiveDate, FormattedEndDate, FrontDocument,
    Future, GroupNumber, Index, IsCoverageDocumentFromPayer, MemberDateOfBirth,
    MemberFirstName, MemberId, MemberLastName, MemberName, OrganizationId,
    PatientIsSubscriber, PayorId, PayorName, PbiId, PlanName, Status,
    SubscriberDateOfBirth, SubscriberFirstName, SubscriberId, SubscriberIsSelf,
    SubscriberLastName, SubscriberName, SuspendedText, Termed

`POST Insurance/Coverages/GetPayors` (empty body) → `{Payors}`, a reference list of
insurers.

## Care team (legacy)

`POST Clinical/CareTeam/Load?hfrId=&sources=&actions=&isPrimaryStandalone=true&ComponentNumber=2`
and `POST Clinical/CareTeam/LoadExternal?hfrId=&sources=&actions=&ComponentNumber=2`
→ `{ProvidersList[], DescriptiveTitle, TabColorClass, IsCustomApptReqEnabled,
CustomRequestAppointmentLink}`.

The page issues BOTH and shows the union, so a client must too; de-duplicate on `ID`.
Provider fields: `Name`, `Specialty`, `Relation`, `IsExternal`, `CareTeamStatus`,
`NationalProviderID`, `Organizations`, `Photo`, `WebPageUrl`, `CanMessage`,
`CanDirectSchedule`, `CanRequestAppointment`, `SchedulableVisitTypes`, `AboutMeBlurb`.

> An earlier revision of this file claimed Care Team had no data endpoint. That was
> wrong — an artifact of reading a network log that truncated at 200 entries with
> CareTeam loaded last. When ruling an endpoint out, clear the log and load that page
> alone.

## Billing — server-rendered, no data endpoint

`Billing/Summary` issues no XHR at all (only its own page and two template/controller
bundles), so the accounts are rendered into the HTML and must be parsed. Confirmed by
clearing the network log and loading the page alone.

Account cards live in three containers, which is the bucket:

| Container id | Meaning |
|---|---|
| `ba_accountList` | outstanding |
| `ba_zeroAccountList` | zero balance |
| `ba_authAccountList` | guarantor-authorized |

Each `.ba_card` carries `.ba_card_header_saLabel_saName` (account name),
`.ba_card_header_account_idAndType`, `.ba_card_header_account_billsys`,
`.ba_card_header_account_patients`, `.ba_card_status_due_label` and
`.ba_card_status_due_amount`. `billingSystem` is empty on some accounts, so treat every
field as optional. See `src/parse.ts`.

## Message bodies, images, attachments, letters, documents

Live, read-only, 2026-11-23 (bridge-less session): message bodies, inline images,
attachment downloads, the Letters list and Document Center (list + download) were all
exercised through this server. Request shapes were first read off the portal's own public app bundles
(`/myatriumhealth/scripts/lib/pxbuild/epic.px.client.<feature>.js` — `conversations`,
`communication-center`, `attachments`, `document-viewer`, `document-center`, `letters`;
served without a session), not guessed. Except where marked **verified live**, they
have not yet been exercised against a signed-in session — confirm each before relying
on it and update this section.

**Message bodies** (verified live, read-only, from `GetConversationList`): Epic
"fmtConv" HTML — `<div id="fmtConvN" class="fmtConv">`, a `<style nonce>` block keyed to
that id, then one `div[data-paragraph=N]` per paragraph of styled `<span>`s, `<ul>/<li>`
lists, and inline images as
`<img class="iK_N" src="/myatriumhealth/Image/Load?fileName=<guid>" alt width height>`.
An empty paragraph is a spacer. One body ran to ~9 KB, mostly styling.

**Message authors** (verified live): staff messages carry `author.empKey`, which DOES
resolve against the response's `users` (and the thread's `userOverrideNames`); the
patient's own messages carry `author.wprKey` instead. `displayName` was empty on every
message seen.

**Attachments** (shape verified live): `messages[].attachments[]` →
`{type, dcsId, etxId, fileExtension, name, organizationId, legacyUrlForCommunityJump}`.
`type` is the app's enum `ETX=1, DCS=2, DCS_HNO=3`. To open one the app calls
`POST api/documents/viewer/GetDocumentDetails`
`{dcsId, fileExtension, organizationId, useOldMobileLink: false}` →
`{downloadUrl, previewUrl, mimeType, allowPreview, displayName,
userFriendlyDisplayName, fileDescription, legacyEncryption, …}` and downloads
`downloadUrl` (an empty `downloadUrl` means view-only). **Verified live:** the answer
also carries `dcsId, token, orgId`; `downloadUrl` is app-relative WITH a leading slash,
`/Documents/ViewDocument/DownloadOrStream?dcsid=…&displayName=…&dcsExt=PDF&org=…` (the
app prefixes `/myatriumhealth`), fetched with a plain GET. For attachments on an
EXTERNAL organization's thread that URL answered **200 with an empty body** every time
(with or without the org, browser headers, the antiforgery token or a delay), while
`POST api/documents/viewer/GetDocumentDetailsLegacy` — same body — names
`/Documents/ViewDocument/Download?dcsid=…&dcsExt=…&org=…`, which served the file (a PDF
and two TIFFs). The client tries DownloadOrStream first and falls back to the legacy
details on an empty answer. A TIFF's `previewUrl` (`GetTiffPreview`) is an HTML page,
not the image.

**Inline images:** `GET Image/Load?fileName=<guid>`, with the session cookie.

**Marking read:** the app updates its own state when a thread is opened, and its
explicit bulk action is `POST api/conversations/BulkConversationAction`
`{Conversations: [{conversationId, organizationId}], actionType: "BulkRead"}`
(`BulkUnread`, `BulkBookmark`, … likewise). Which thread-opening call
(`GetConversationDetails`, `GetConversationMessages` — the latter takes
`{id, organizationId, startInstantISO, maxReadMessages, PageNonce}`) the server treats
as "read" is not established, so `mah_get_message` reads from `GetConversationList`.

**Letters** (list verified live; details not opened — both letters were unread and
opening may mark one viewed): `POST api/letters/GetLettersList` `{}` →
`{letters[{hnoId, csn, dateISO, reason, viewed, empId, depId}], users, departments}`
(sender = `departments[depId]`, else `users[empId]`).
`POST api/letters/GetLetterDetails` `{hnoId, csn, PageNonce}` → `{bodyHTML, …}`. Verified live 2026-11-23:
it returns the letter (readable text, inline images as `Image/Load` references), and an unread letter reads as
viewed afterwards (GetLettersList's `viewed` flips to true).

**Document Center ("My Documents")** (verified live: 12 documents, TIF and HTML; items
also carry `docID, blobCat, dateRaw, downloadOnly, isExpired, onlyAllowedPreview`.
Opening an already-viewed document changed no `new` flag; whether opening a NEW one
marks it was not tested): `POST api/documents/viewer/LoadOtherDocuments`
`{isInitialLoad: true}` returns the first 25 `documents[{dcsID, docExt, docType,
docDesc, date, new, pendingApprovalStatus, visit{csn, …}, …}]`; `isInitialLoad: false`
returns the next 25 (the server holds the cursor); fewer than 25 means the end. A
document opens like an attachment, via `GetDocumentDetails` with
`useOldMobileLink: true`; an `HTML` document (an e-signed form) downloads as
`text/html`, which the server returns as text plus the saved file. `LoadDocumentsToSign` lists e-signature documents (not read
by this server).

## Patient switching (proxy access)

The portal lets one login open several charts — the account holder's, plus anyone who
has granted them proxy access. Captured from a live signed-in session.

**Discovery has no endpoint.** The switcher's own list is embedded in any signed-in page
as repeated calls to
`EpicPx.ReactContext.personalizations.proxySubjects.push({ proxyColor, displayName,
photoMagicId, ids: [{type, value}, …] })`. `displayName` is a FIRST NAME only. The
account holder is the one subject carrying a `MYCHARTLOGIN` id.

**Switching** is `GET ProxySwitch/SwitchContext?eaccountid=<id>&redirecturl=<path>`,
found in the `react-core` bundle, which builds it as
`{ eaccountid, redirecturl }` whenever a link carries an `eaccountid`.

> **Only `WPRINTERNAL` is accepted, measured rather than assumed.** Each subject
> publishes seventeen id types — `C`, `CEID`, `CHS`, `E`, `EPI`, `EXTERNAL`, `FHIR`,
> `IDX`, `IDXUNPAD`, `INTERNAL`, `K`, `M`, `MYCHARTLOGIN`, `R`, `S`, `STAR`,
> `WPRINTERNAL`. All seventeen were tried against a real proxy subject. Sixteen return
> **HTTP 302 and silently leave the context unchanged**; only `WPRINTERNAL` switches.
> Nothing in the response distinguishes the two outcomes, so an id chosen by plausibility
> yields a switch that reports success and then serves the wrong patient's chart.

**Confirming a switch.** `POST api/health-summary/FetchHealthSummary` returns
`patientFirstName` and `header.patientAge` for whoever is currently being served — the
only cheap way to ask the portal who it thinks you are. Both fields are needed: the
first name alone cannot separate two subjects sharing one.

**The context lives in the session cookie.** A switch rotates
`_Host-MyChartNetAuthenticationTicket4myatriumhealth`, so it is carried by the stored
jar and survives a restart — and a fresh sign-in silently returns to the account holder.

**Ordinary reads rotate nothing.** A session polled every three minutes for 208 minutes
changed no cookie value; only a context switch did.

**Observed effect.** With the account holder selected, `conversations/GetConversationList`
returned 14 threads; with a proxy subject selected, 3 — none of which appeared in the
account holder's list. Switching back returned exactly the original 14.

## Test result details

`mah_get_test_result` uses the requests that public Epic MyChart clients send from the
React `/app/test-results` activity (read from their published code).

**Verified live 2026-11-26** on my.atriumhealth.org (owner-approved, bridge-less session;
one LAB, one PROCEDURE and one IMAGING result opened):
- `GetDetails` takes the key `mah_list_test_results` now gives (the order group's key),
  and accepts an empty `PageNonce`; every result answered `available`.
- A lab's components came back with value, units, range and history (3 earlier values per
  component from `GetMultipleHistoricalResultComponents`); only 1 of 10 carried a flag.
- The procedure and imaging reports came back as clean text (`studyResult`), no HTML or
  RTF left.
- The imaging result listed 22 `scans[]` as `{dcsId, fileExtension}` (pdf, png, jpg).
  `mah_get_document` with that `documentId` **and its `fileExtension`** downloads the scan
  (a 14.8 MB PDF). Without the extension `GetDocumentDetails` does not answer JSON here,
  so this portal does not ignore it the way other MyChart clients report.
- `orderMetadata.read` reads `Read` / `New` per result (in `GetList` and `GetDetails`).
- **Opening a result marks it read.** A result `GetList` showed `New` answered `GetDetails`
  with `read: "New"` (the state before the call), and the next `GetList` showed it `Read`.

Still unverified (none of the three results had them): provider comments (all
`providerComments: []`, `hasComment: false`), component comments (all empty), the
rendered report (`reportDetails.reportID` was empty on all three, so `LoadReportContent`
was never called), linked results and the not-released wording.

**Which key.** `GetList` answers `newResultGroups[] {key, resultList[], organizationID,
…}` and `newResults{<handle>: {key, name, orderMetadata, …}}`. Grouped by order
(`groupBy: "ORDER"`), a group's `key` is the ORDER key and its `resultList` names the
result keys in it; other clients pass the group key to `GetDetails`. `mah_list_test_results`
therefore gives each result the key of the group listing it, else the result's own `key`.
This portal takes the group key (verified live 2026-11-26).

`POST api/test-results/GetDetails` `{orderKey, organizationID: "", PageNonce: ""}` →
`{orderName, key, results[]}`. Each result: `name, key, isAbnormal, showDetails,
warningType, warningMessage, hasComment`, `orderMetadata {resultType, resultStatus,
orderProviderName, authorizingProviderName, readingProviderName, resultTimestampDisplay,
prioritizedInstantISO, prioritizedInstantDisplay, latestUpdateInstantISO,
collectionTimestampsDisplay, specimensDisplay, resultingLab{name, …}, read}`,
`resultComponents[] {componentInfo{componentID, name, commonName, units},
componentResultInfo{value, isValueRtf, numericValue, referenceRange{formattedReferenceRange,
low, high, …}, abnormalFlagCategoryValue}, componentComments{contentAsString,
contentAsHtml, isRTF}}`, `studyResult {narrative, impression, addenda[],
combinedRTFNarrativeImpression}` (each `{contentAsString, contentAsHtml, isRTF,
signingInstantTimestamp}`), `resultNote`, `resultLetter`, `providerComments[]
{commentText, providerName, commentDate}`, `reportDetails {reportID, reportVars{ordId,
ordDat}, isDownloadablePDFReport}`, `scans[]`, `imageStudies[]`, `fdiLink`. Other clients
report `abnormalFlagCategoryValue` as the literal `"Unknown"` on every component they
saw, so the reference range is often the only abnormality signal. An unknown `orderKey`
answers 200 with an EMPTY envelope (blank `orderName`, one nameless result), never an
error: the tool reports that as `status: "not-found"`.

`POST api/past-results/GetMultipleHistoricalResultComponents` `{orderID: <orderKey>,
selectedComponentIDs: [], isInitialLoad: true, startTime: "", endTime: "",
organizationID: "", isCustomFilterEnabled: false, PageNonce: ""}` →
`{historicalResults{<componentID>: {historicalResultData[{dateISO, value,
referenceRange}]}}}`, the trend. Best effort.

`POST api/report-content/LoadReportContent` `{reportID, assumedVariables{ordId, ordDat},
isFullReportPage: false, uniqueClass: "EID-4", nonce: ""}` → `{reportContent (HTML),
reportCss, …}`, the rendered report. `reportID` names a report TEMPLATE shared by every
result of a kind; `ordId` / `ordDat` pick the report. Best effort.

Not established, and parsed loosely (absent, never a throw):

- **Provider comments by reference.** The list's `providerComments` can hold only a
  `wmgId`; the tool looks that id up in `GetList`'s `newComments` map (value shape
  unknown: `commentText`, `content`, `contentAsString` or a bare string are read).
- **Scans.** Verified live: `{dcsId, fileExtension}`, listed as `documentId` /
  `fileExtension` for `mah_get_document`, which needs both. Viewer URLs (single-use,
  credential-like) are never returned.
- **Linked results (pathology).** Read from `linkedResults`, `relatedResults`,
  `linkedOrders`, `pathologyResults` or `associatedResults`, whichever exists.
- **Not released.** Read from `warningMessage` / `warningType` (release wording) or
  `showDetails: false` with no content; the real wording is unknown.
- **Marking read.** `GetDetails` marks the result read (verified live 2026-11-26); no
  request is known that opens it without doing so, so the tool cannot avoid or control it.
