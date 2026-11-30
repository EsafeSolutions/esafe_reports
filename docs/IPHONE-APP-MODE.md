# iPhone Home Screen app mode — 30 November 2026

The mobile route now requires iPhone/iPad users to open ESAFE as a Home Screen
web app. In a regular iOS browser it shows the installation screen instead of the
business-data screens. Installed Home Screen apps and the optional native iOS
wrapper open normally; Android and desktop keep their existing behavior.

## One-time setup on the iPhone

1. Open the mobile site in Safari and sign in if asked.
2. Tap **Share** (open **More** first if Share is hidden).
3. Choose **Add to Home Screen**, using **View More** if needed.
4. Turn **Open as Web App** on if that option is shown, then tap **Add**.
5. Leave Safari, return to the Home Screen and tap **Esafe BLABS**.

Opening the ordinary Safari URL continues to show the guide, including after the
icon has been added. To use the app, open the Home Screen icon. If an old icon
opens Safari, remove that shortcut and add it again with Open as Web App enabled.
Other iOS browsers receive Safari-opening guidance and a copyable same-site link.

Apple controls installation and launching. A site cannot silently install itself
or programmatically force an already installed Home Screen app to open. In Safari
26 and later the user can explicitly choose a browser bookmark instead of a web
app, even if a manifest requests standalone mode. See
[Apple's setup guide](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios)
and [WebKit's platform explanation](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/#every-site-can-be-a-web-app-on-ios-and-ipados).

## Implementation

- `MobileAppEntry.vue` checks actual standalone/native signals before mounting
  `MobilePOS.vue`. A remembered installed flag or an `appinstalled` event cannot
  bypass the iPhone browser guide.
- Browser data screens, their socket subscriptions and their mobile API requests
  begin only when the iPhone app-mode condition is met. The app's existing general
  licence notice and normal Frappe login may still load.
- Page-show, display-mode and visibility changes recheck the mode, including back
  navigation and reopening the app. The optional native wrapper is detected using
  its existing `EsafeNative/` user agent.
- The supplied site already has `display: standalone`, Apple web-app metadata and
  a touch icon. These remain in place. Service-worker scope remains `/esafe-report/`.
- Existing Frappe authentication and record permissions continue to protect data.
  No profile, MDM enrolment, new account or Apple Developer membership is added.

## Release

Build/deploy the updated frontend through the existing reports-app release
workflow. The production assets have been rebuilt in this checkout. The optional
`downloads/Esafe-BLABS-iPhone-App-Mode-Source-Update.zip` contains the changed source
and tests for applying to the existing checkout; build its frontend after applying
it. No database migration or Android APK reinstall is needed.

No live Osaka deployment or physical iPhone installation was performed here.
After deployment, confirm installation and login on a real iPhone, close/reopen
the Home Screen icon and verify the business screens open without Safari chrome.

## Verification

The helper tests cover iPhone/iPad detection, actual app mode, native/Android
access and iOS-browser guidance. `iphone-install-browser.mjs` uses the production
bundle with isolated fixtures and emulated iOS signals. It checks that regular
iPhone browser visits show the guide and make no mobile business-data requests,
that a fake installed event does not unlock it, and that real-mode signals allow
the app. Copy-link success/failure, canonical alias links, 320/390/510px layouts,
Arabic/dark, existing standalone apps and native/Android access are also checked.
This does not automate the native iOS Add to Home Screen confirmation.

Browser/IAB timed out on Windows loopback, so local Chrome through Playwright
provided browser verification. Captures are inspected with `view_image`:
[Safari guide](design/iphone-install-safari.png),
[other iOS browser](design/iphone-install-chrome.png) and
[Arabic/dark](design/iphone-install-arabic-dark.png).

The screen uses the existing white/navy/teal palette, Jakarta Sans, brand mark,
outline icons, touch controls and spacing. It adds a three-step installation list,
the Home Screen launch instruction, copy-link fallback and mode recheck. It
contains no simulated iOS installation button or automatic-launch claim.
