# Kettlebell Studio Android v1.1.0

## Build and install on Android via GitHub Actions

**V1.1.0 upgrade:** Upload the extracted contents over your existing kettlebell-apk repository. Keep the existing KETTLEBELL_SIGNING_KEY secret. The package ID is unchanged and version code is raised, so a correctly signed APK installs over the current app.

## AI Programme generator

Open the AI Programme tab. Enter free-text instructions, class length, level, kit, exercise preferences, format and up to 12 sessions across 1–6 weeks. Preview the sessions, open any in the existing editable class planner or save all to your saved classes. The generator uses catalogue IDs and validates equipment, levels, movement exclusions and exact timer durations. It does not invent new undocumented exercises.

- **Generate with AI:** Connect Google Gemini (default gemini-flash-latest, editable) or OpenAI (default gpt-6-luna, editable). Enter your own API key in AI connection settings. A cloud generation request sends the programme instructions, configuration and the eligible catalogue to that provider only after confirmation. Keys are encrypted using Android Keystore and saved in the app's no-backup directory. Provider charges or quotas may apply; the ChatGPT subscription does not include API credits. Credentials are not in the ZIP, saved class exports, GitHub or browser storage.
- **Generate offline:** Free local rule-based planning that interprets common instructions (duration, level, equipment, focus and exclusions). This is not a cloud AI model and needs no key.
- **Use ChatGPT manually:** Copy the catalogue-grounded prompt into your ChatGPT chat, then paste the JSON reply into the app to create editable classes. This requires no provider API key in the app.

A live API generation was not tested with actual credentials in the build workspace. Offline programme generation and mocked AI output validation passed. Review all exercise plans and coaching notes before teaching. The app uses internet permission for the optional native AI calls; normal class planning and timer remain offline.

1. Create a GitHub repository for Kettlebell Studio. Extract this ZIP and upload its **contents** to the root of the repository, including the hidden `.github/workflows/build-android.yml` folder. (Your GitHub uploader can upload the extracted folder.)
2. **Recommended before the first install:** create a repository Actions secret named `KETTLEBELL_SIGNING_KEY`. Use the entire single-line value from the separately delivered PRIVATE signing secret text file. In GitHub: Settings → Secrets and variables → Actions → New repository secret. **Never upload the private signing text to any repository.** Keep it somewhere private and retain it for every future build. The fixed package ID and this signing key allow later versions to install over this app with their data retained.
3. Open the repository's **Actions** tab → **Build Kettlebell Studio APK** → **Run workflow**, if the initial push hasn't already started it. If the first push built before you configured the secret, rerun after adding it.
4. When the job succeeds, download artifact **Kettlebell-Studio-Android-APK**. Extract the artifact ZIP and install **Kettlebell-Studio-Android-V1.1.0.apk** on the phone/tablet. Android may ask you to allow installation from the app used to open the APK.
5. The workflow requires the existing private signing secret. This prevents an accidental build with the wrong key. No need to add a new secret when updating an existing repository.

This project produces an actual APK from native Android Java and bundled UI assets. It is not a PWA link, browser-installed shortcut or an Android APK itself until the workflow compiles it.

## Open in Android Studio
Uses Android Gradle Plugin 8.7.3, Gradle 8.9, JDK 17, Android API 35, Build Tools 35.0.0. Open the folder as a Gradle project and use Gradle 8.9 or run the following via an installed Gradle 8.9 distribution:
`gradle :app:assembleDebug`
The GitHub workflow installs the build tools and Gradle (no wrapper JAR is needed for CI). A local Android Studio debug build may use a different key; use the same personal keystore at `~/.android/debug.keystore` if you need update compatibility. Do not replace an existing unrelated keystore blindly.

Package ID: `com.mcewen.kettlebellstudio`
Version code: 3, version name: 1.1.0. Requires Android 8.0+.

## Included
- 315 movements and sequences: all 258 entries from the supplied collection, 50 added combinations/complexes/flows and seven unweighted warm-up or cooldown movements.
- Offline exercise catalogue, filters and favourites; class generator and fully editable plans; custom sequence builder, saved routines, append/copy, class history.
- Android launcher icon, native back navigation, responsive phone/tablet interface with rotation handling.
- Full-screen instructor timer with native text-to-speech and sound cues, screen-awake during class, automatic pause on leaving the app.
- Android file picker to export client-class HTML or JSON backups and import existing backups; Android system printing or Save as PDF.
- Device-local data retained between normal close/reopen and compatible updates. Export a backup before uninstalling or clearing app data. No login or cloud sync. Video search opens outside the app.

**First device test:** build and install APK, generate class, save it, reopen app to confirm persistence, check timer voice and beep with media volume up, rotate tablet, export and reimport a backup, and print a plan. Android text-to-speech availability depends on your installed engine/voices.
The source has been checked locally, but building and physical Android installation need the GitHub runner/device. There is no local Android SDK available in this workspace.

Exercise thumbnails are the supplied family diagrams. Check technique and suitability before teaching. Reps are suggested and editable; you can park a kettlebell and rest as needed.
