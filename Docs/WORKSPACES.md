# Workspaces in Kiorly for Business (Mobile Super Apps waves 2, 5, 6)

Labels: FIXTURE_TESTED = Jest with a faked API, plus a web build against a mock platform for the screens marked (web). Nothing was run against a real backend or a device.

| Workspace | State | Backend it uses | What is missing |
|---|---|---|---|
| Sign-in for professional, hospital, travel and driver work | FIXTURE_TESTED (web); a platform-only account gets the tabs, with no safety-alert card or product inbox | Passport | real Passport run; the platform address is set for local and test only, pilot and production say "not available" |
| Workspace switching | FIXTURE_TESTED (web) | `/professional/me/roles`, `/professional/organizations`, `/medical-travel/agencies` | branch level switching inside a product |
| Add a new business | not available in the app | web onboarding only | an API this app's account may call |
| Professional home, tasks, money | FIXTURE_TESTED (web) | `/professional/me/{home,finance,notifications}` | |
| Practitioner calendar, personal blocks | FIXTURE_TESTED (web) | `/professional/me/calendar` | working hours editing, external calendars (web) |
| Surgeon | FIXTURE_TESTED | `/professional/me/surgeon` | clinical actions stay in the web surgical workspace |
| Organisation owner | FIXTURE_TESTED | `/professional/organizations/legal/:id` | member and entitlement changes (web) |
| Hospital partner | FIXTURE_TESTED, read only | `/professional/organizations/:ref[/finance]`, `/surgical-care/partners/hospital/:ref/cases` | approvals, privileges, booking decisions, theatre holds (web) |
| Travel company owner and coordinator | FIXTURE_TESTED (web) | `/revenue-assurance/agency/:ref/*`, `/medical-travel/agencies/:ref/{workspace,trips}` | CRM, quotations, packages, fleet editing (web) |
| Driver | FIXTURE_TESTED | `/medical-travel/agencies/:ref/my-tasks` | task acceptance and an approved contact channel have no endpoint |
| Action Center | travel company only | revenue assurance actions | no action API for clinic, pharmacy, lab, radiology, dental, nursing or hospital |
| Business Digital Twin | travel company only | revenue assurance twin | no twin API for other products |
| AI Business Advisor | not built, no tile | none for providers (`/revenue-assurance/advisor/*` is for Kiorly operators) | a provider-scoped advisor API |
| Clinic, dental, nurse, pharmacy, lab, radiology | existing screens, unchanged (IMPLEMENTED_UNVERIFIED) | each product API | owner analytics from programme parts 29-34 that products do not expose to mobile |
| Staff and workforce management | not built | none for mobile | roster and shift API |

Platform reads are never written to disk, and switching workspace drops them.

## Provider origin (AH-C2.b S8)

`EXPO_PUBLIC_PROVIDER_API` is optional. The TEST profiles (`preview`, `kx-test`, `kx-test-simulator`) set it to `https://api.test.kiorly.com/api/v1` (W484): on TEST the edge routes the provider-owned paths of that host, `/professional/*` among them, to the independent Provider Services container, so the workspace works with the Marketplace container stopped. There is no separate provider host in the repos; pilot and production set neither origin. The committed `config/env/test.env` is the effective source for the line: the workspace URL-registry emitter has no provider origin yet and already emits the pre-rename Marketplace host for `EXPO_PUBLIC_PLATFORM_API`, so a regeneration needs the registry owner (request sent, W484). When set, Business paths (`/professional/*`) go to Provider Services; Marketplace-only paths (`/medical-travel`, `/revenue-assurance`, `/surgical`) still use `EXPO_PUBLIC_PLATFORM_API` and are never sent to the provider origin. With only the provider origin set, workspace discovery lists roles and organisations and does not request agencies. No env profile sets it yet: adding it to `config/` and `eas.json` is a separate step after the provider API has a Business service id (BUILT, FIXTURE_TESTED, not DEPLOYED).
