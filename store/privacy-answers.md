# StackIt: answers for the app stores' privacy forms

These match what the app really does (checked in the code, 21 December 2026). Fill them in yourself in each store's dashboard. If the app changes what it does, these answers must change too.

Privacy policy link for both stores: `<your site>/privacy.html` (the same text is inside the app under About → Privacy policy).

---

## Apple: App Store Connect → App Privacy

**Do you or your third-party partners collect data from this app?** No.

That gives the label **"Data Not Collected"**. Why it is true:
- Every tool runs on the phone. Files, scans and results are never sent anywhere.
- No accounts, no sign-in, no analytics, no crash reporting, no ads, no tracking.
- The only network use is downloading Translate's language files from StackIt's own site. No user data goes with that request.

**Tracking (App Tracking Transparency):** the app does not track. No ATT prompt is needed.

**Permissions the app asks for** (the wording shows in the phone's permission prompt):

| Permission | When it's asked | Text shown |
|---|---|---|
| Camera | When you scan | StackIt uses the camera to scan pages. Photos stay on your phone. |
| Photos (read) | When you pick a photo | StackIt opens a photo you choose so it can scan it. Nothing is uploaded. |
| Photos (add) | When you save a scan to Photos | StackIt saves the pages you scan to your photos when you ask it to. |
| Motion | While scanning | StackIt uses motion to show a level and to take the photo when you hold still. |

No microphone, location, contacts or Bluetooth.

**Export compliance (encryption).** Answer **Yes, the app uses encryption**: Protect PDF locks a PDF with a password using standard AES, and downloads use HTTPS. Then pick the option that it uses only standard encryption algorithms. Apple's form may then ask for a yearly self-classification report to the US Bureau of Industry and Security. Check Apple's current wording when you get there; this is not legal advice.

**Age rating:** 4+. No violence, no user-generated content shared with others, no web browsing, no gambling.

---

## Google Play: Play Console → App content → Data safety

- **Does your app collect or share any of the required user data types?** No.
- **Is all of the user data collected by your app encrypted in transit?** Nothing is collected. If the form still asks, Yes: language downloads use HTTPS.
- **Do you provide a way for users to request that their data is deleted?** Not needed: nothing is collected. Everything on the phone is removed with Recents → Clear all, or by uninstalling.

That shows on the store as **"No data collected"** and **"No data shared with third parties"**.

**Android permissions in the final build:** Camera; Read media images (with the "selected photos only" option on Android 14+); storage read and write, for older Android versions only; Internet, for language downloads; Vibrate, for the small taps you feel. Microphone and "display over other apps" are removed from the build on purpose.

**Other App content forms:**
- **Ads:** No ads.
- **Target audience:** pick 13+ or 18+ (not "children"). The app isn't made for children, and choosing a children's age group brings in Google's Families rules.
- **Content rating questionnaire:** utility or productivity app. No violence, no sexual content, no user interaction or sharing between users, no location sharing. Expect "Everyone" or "PEGI 3".
- **Government apps, financial features, health, news:** No to all.
