# Kettlebell Studio Android v1.0.0

## Build and install on Android via GitHub Actions

1. Create a GitHub repository for Kettlebell Studio. Extract this ZIP and upload its **contents** to the root of the repository, including the hidden `.github/workflows/build-android.yml` folder. (Your GitHub uploader can upload the extracted folder.)
2. **Recommended before the first install:** create a repository Actions secret named `KETTLEBELL_SIGNING_KEY`. Use the entire single-line value from the separately delivered PRIVATE signing secret text file. In GitHub: Settings → Secrets and variables → Actions → New repository secret. **Never upload the private signing text to any repository.** Keep it somewhere private and retain it for every future build. The fixed package ID and this signing key allow later versions to install over this app with their data retained.
3. Open the repository's **Actions** tab → **Build Kettlebell Studio APK** → **Run workflow**, if the initial push hasn't already started it. If the first push built before you configured the secret, rerun after adding it.
4. When the job succeeds, download artifact **Kettlebell-Studio-Android-APK**. Extract the artifact ZIP and install **Kettlebell-Studio-Android-V1.0.0.apk** on the phone/tablet. Android may ask you to allow installation from the app used to open the APK.
5. No private signing secret? The workflow still builds a debug APK using a cached test key. Caches can expire; do not rely on this for permanent updates, particularly in a public repo. Use the private secret before your first permanent installation to avoid an uninstall later.

This project produces an actual APK from native Android Java and bundled UI assets. It is not a PWA link, browser-installed shortcut or an Android APK itself until the workflow compiles it.

## Open in Android Studio
Uses Android Gradle Plugin 8.7.3, Gradle 8.9, JDK 17, Android API 35, Build Tools 35.0.0. Open the folder as a Gradle project and use Gradle 8.9 or run the following via an installed Gradle 8.9 distribution:
`gradle :app:assembleDebug`
The GitHub workflow installs the build tools and Gradle (no wrapper JAR is needed for CI). A local Android Studio debug build may use a different key; use the same personal keystore at `~/.android/debug.keystore` if you need update compatibility. Do not replace an existing unrelated keystore blindly.

Package ID: `com.mcewen.kettlebellstudio`
Version code: 1, version name: 1.0.0. Requires Android 8.0+.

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
