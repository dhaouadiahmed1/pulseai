// Patches the generated Android project for release signing and a
// monotonically increasing versionCode, so new APKs install as updates
// over the previous one (same signing key + higher versionCode).
// Run after `npx cap add android` in CI. Signing values come from
// GitHub secrets via environment variables; nothing secret is committed.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const gradlePath = path.join(root, 'android', 'app', 'build.gradle');
let gradle = fs.readFileSync(gradlePath, 'utf8');

const versionCode = process.env.VERSION_CODE || '1';
const versionName = process.env.VERSION_NAME || '1.0.0';
gradle = gradle.replace(/versionCode \d+/, `versionCode ${versionCode}`);
gradle = gradle.replace(/versionName "[^"]*"/, `versionName "${versionName}"`);

const signingConfig = `
    signingConfigs {
        release {
            storeFile file(System.getenv("KEYSTORE_PATH"))
            storePassword System.getenv("KEYSTORE_PASSWORD")
            keyAlias System.getenv("KEY_ALIAS")
            keyPassword System.getenv("KEY_PASSWORD")
        }
    }
`;

if (!gradle.includes('signingConfigs')) {
  gradle = gradle.replace(/(\s+)buildTypes \{/, `${signingConfig}$1buildTypes {`);
  gradle = gradle.replace(
    /(buildTypes \{\s+release \{)/,
    '$1\n            signingConfig signingConfigs.release'
  );
}

fs.writeFileSync(gradlePath, gradle);
console.log(`build.gradle patched: versionCode=${versionCode} versionName=${versionName} release signing on`);
