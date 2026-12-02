# Building, releasing and installing

## How builds work

`.github/workflows/android.yml` runs on GitHub's servers, so your computer isn't needed:

| Trigger | What happens |
|---|---|
| Any push | Typecheck, unit tests, build the APK, attach it to the workflow run (**Actions → run → Artifacts**). |
| Tag `vX.Y.Z` | Same as above, then a **GitHub Release** is created with `haasewald-movies-X.Y.Z.apk` attached. |
| Manual | **Actions → Android APK → Run workflow** |

The version name comes from the tag. The Android `versionCode` is `X*10000 + Y*100 + Z`, so `v1.2.3` becomes `10203`. Always tag a higher version than the last one.

## One-time setup: the signing key (important)

Android only installs an update over an existing app when **both APKs are signed with the same key**. If the key changes, you have to uninstall first, and uninstalling **erases your ratings and lists** unless you've exported a backup.

1. Create the key. This was already done for you once (the files `haasewald-release.jks` and `signing-secrets.txt` were sent to you). To make a new one yourself, run `scripts/create-signing-key.sh` on any machine with a JDK.
2. In GitHub, go to **Settings → Secrets and variables → Actions → New repository secret** and add four secrets, using the values from `signing-secrets.txt`:
   - `ANDROID_KEYSTORE_BASE64`
   - `ANDROID_KEYSTORE_PASSWORD`
   - `ANDROID_KEY_ALIAS`
   - `ANDROID_KEY_PASSWORD`
3. Store `haasewald-release.jks` and `signing-secrets.txt` in a password manager or another safe place, then delete the loose copies. **Never commit them to the repository.**

Without the secrets, branch builds still work but produce a `-TEST.apk` signed with a throwaway key. That build can be installed for testing, but a real release cannot update it. Tag builds refuse to run without the secrets.

## Publishing a release

```bash
git tag v1.0.0
git push origin v1.0.0
```

After about 15–25 minutes, the release appears under **Releases** with the APK attached.

## Installing on your phone

1. On the phone, open the GitHub Release page. The repository is private, so sign in to GitHub in the browser or the GitHub app.
2. Download `haasewald-movies-X.Y.Z.apk`.
3. Open it. Android asks you to allow installs from that source (Chrome or Files). Allow it, then tap **Install**.
4. On first launch, enter your TMDB key and pick your streaming services.

## Updating

Download the newer APK from Releases and install it. It replaces the app in place, and all your data stays. This only works if both APKs were signed with the same key (see above).

To be extra safe before an update, export a backup from **Settings → Backup & Restore**.

## Building locally (optional)

You need Node 22, JDK 17 and the Android SDK (Android Studio).

```bash
npm ci
npx expo prebuild --platform android --clean
cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
# APK: android/app/build/outputs/apk/release/app-release.apk (debug-signed; re-sign with apksigner)
```

For development with live reload: `npx expo run:android` with a phone connected over USB.
