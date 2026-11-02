# Admin two-factor authentication UI preview

This is a local extension of the existing admin interface. Firebase authentication
is not connected; completing a preview does not enable 2FA or protect sign-ins.

## Access

- In Admin Settings, open **Security & Access → Preview 2FA setup**.
  It links to `/admin/profile#two-factor`, alongside the existing profile panels.
- Admin Profile also has a **Preview setup** shortcut in the account summary.
- Open **Preview sign-in challenge**, or visit `/2fa`, for the code challenge.
  This route requires recognized admin credentials or a restored admin token.
  Signed-out visitors go to `/login`; other roles go to `/planner`.
  After admin login, the same screen now serves as a mandatory **demo navigation
  gate**. Admin routes redirect here until the sample code is entered; planners
  continue directly to their workspace. Sign out cancels the pending login.
  Completion is kept in memory for the current page session. Reloading the app
  requires the demo check again; refreshing the profile within the same verified
  session does not. This is not server-enforced MFA.

## Preview flows

- Setup: overview → choose a method → connect a device → check a code → complete.
- Methods: authenticator app (sample QR and setup key), or text message (phone
  entry with country code). No SMS is sent.
- Enter **637284** to complete either setup or the standalone challenge preview.
- Validation covers missing/incomplete codes, incorrect codes, and invalid phone
  numbers. **Preview an expired code** exposes expiry; **Reset preview code**
  makes the same demo code available again. Expiry is manually simulated.
- Profile setup previews use component state only. The mandatory login demo
  marks the current Redux session complete and opens `/admin`; it never changes
  `User_2FAEnabled` or enrolls a factor. The demo code is not a real second factor.
- Back, cancel, completion, and retry controls in profile setup operate locally.
  A page reload/remount resets the preview.
- QR preparation/failure and clipboard success/failure have local feedback.

The QR encodes a plain preview notice, not an `otpauth` enrollment URI.
`VENFLO-DEMO-NOT-ENROLLABLE` is a sample key; it cannot generate authentication
codes. Neither asset can enroll an authenticator. Copying the key uses the local
clipboard only.

## Implementation boundaries

- `venflo-web/src/features/admin/AdminTwoFactor.jsx` owns the local state machine;
  its `challenge` prop starts directly at code verification.
- `adminTwoFactor.css` scopes the preview styles. `auth/TwoFA.jsx` reads the
  existing auth state for route access and renders the same component.
- The profile setup preview makes no auth Redux changes, persists no account/enrollment data,
  sends no network verification or delivery requests, and changes no auth policy.
  Existing profile editing remains a separate feature.

For future Firebase integration, replace demo verification with real enrollment
and challenge results; obtain authentic QR/secret material from the provider;
implement phone delivery, provider expiry/retry errors, and enrollment status.
Integrate the challenge into the actual authentication lifecycle before granting
an authenticated session. Enforcement, reauthentication, factor management, and
recovery must follow that lifecycle rather than treating preview completion as
proof of identity. Remove the fixed demo code and sample assets from that flow.

## Inherited visual behavior

The preview reuses VenFlo navy/theme tokens, white surfaces, neutral borders,
12px panel radii, Inter body text, Space Grotesk headings, and IBM Plex Mono codes.
At 767px and below, columns stack and setup steps become a horizontal row;
actions wrap and QR/key content reflows. Controls use visible keyboard focus,
44px minimum action heights, labeled fields, and announced errors/statuses.
