import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const androidRoot = path.join(projectRoot, 'android');

function fail(message) {
  throw new Error(message);
}

function findFiles(directory, targetName, results = []) {
  if (!fs.existsSync(directory)) return results;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) findFiles(fullPath, targetName, results);
    else if (entry.isFile() && entry.name === targetName) results.push(fullPath);
  }
  return results;
}

function ensurePermission(xml, permission, maxSdkVersion = null) {
  const tags = xml.match(/<uses-permission\b[^>]*\/?>/g) || [];
  const existing = tags.find((tag) =>
    tag.includes('android:name="' + permission + '"') ||
    tag.includes("android:name='" + permission + "'")
  );

  if (existing) {
    if (maxSdkVersion === null) return xml;
    const updatedTag = existing.includes('android:maxSdkVersion=')
      ? existing.replace(/android:maxSdkVersion=["'][^"']+["']/, 'android:maxSdkVersion="' + maxSdkVersion + '"')
      : existing.replace(/\s*\/?>$/, ' android:maxSdkVersion="' + maxSdkVersion + '" />');
    return xml.replace(existing, updatedTag);
  }

  const sdkAttribute = maxSdkVersion === null ? '' : ' android:maxSdkVersion="' + maxSdkVersion + '"';
  const tag = '    <uses-permission android:name="' + permission + '"' + sdkAttribute + ' />';
  const index = xml.indexOf('<application');
  if (index < 0) fail('AndroidManifest.xml has no <application> element.');
  return xml.slice(0, index) + tag + '\n' + xml.slice(index);
}

function ensureCameraFeature(xml) {
  if (xml.includes('android.hardware.camera.any')) return xml;
  const index = xml.indexOf('<application');
  if (index < 0) fail('AndroidManifest.xml has no <application> element.');
  const feature = '    <uses-feature android:name="android.hardware.camera.any" android:required="false" />\n';
  return xml.slice(0, index) + feature + xml.slice(index);
}

if (!fs.existsSync(androidRoot)) {
  fail('Missing Android platform. Run "npx cap add android" first.');
}

const manifestPath = path.join(androidRoot, 'app', 'src', 'main', 'AndroidManifest.xml');
if (!fs.existsSync(manifestPath)) fail('Missing Android manifest: ' + manifestPath);

let manifest = fs.readFileSync(manifestPath, 'utf8');
[
  'android.permission.INTERNET',
  'android.permission.ACCESS_NETWORK_STATE',
  'android.permission.CAMERA',
  'android.permission.ACCESS_FINE_LOCATION',
  'android.permission.ACCESS_COARSE_LOCATION'
].forEach((permission) => {
  manifest = ensurePermission(manifest, permission);
});

// MediaStore writes on Android 10+ need no broad storage permission.
// Keep WRITE_EXTERNAL_STORAGE only for the legacy API 28-and-below file path.
manifest = ensurePermission(manifest, 'android.permission.WRITE_EXTERNAL_STORAGE', 28);
manifest = ensureCameraFeature(manifest);
fs.writeFileSync(manifestPath, manifest, 'utf8');

const javaRoot = path.join(androidRoot, 'app', 'src', 'main', 'java');
const mainActivityFiles = findFiles(javaRoot, 'MainActivity.java');
if (mainActivityFiles.length !== 1) {
  fail('Expected exactly one generated MainActivity.java, found ' + mainActivityFiles.length + '.');
}

const mainActivityPath = mainActivityFiles[0];
let mainActivity = fs.readFileSync(mainActivityPath, 'utf8');
const packageMatch = mainActivity.match(/^\s*package\s+([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\s*;/m);
if (!packageMatch) fail('Could not determine the Java package from MainActivity.java.');

const javaPackage = packageMatch[1];
const javaDirectory = path.dirname(mainActivityPath);
const pluginPath = path.join(javaDirectory, 'GeoStampGalleryPlugin.java');

const pluginJava = [
  'package __PACKAGE_NAME__;',
  '',
  'import android.Manifest;',
  'import android.content.ContentResolver;',
  'import android.content.ContentValues;',
  'import android.content.pm.PackageManager;',
  'import android.media.MediaScannerConnection;',
  'import android.net.Uri;',
  'import android.os.Build;',
  'import android.os.Environment;',
  'import android.provider.MediaStore;',
  'import android.util.Base64;',
  'import android.widget.Toast;',
  'import androidx.core.content.ContextCompat;',
  'import com.getcapacitor.JSObject;',
  'import com.getcapacitor.Plugin;',
  'import com.getcapacitor.PluginCall;',
  'import com.getcapacitor.PluginMethod;',
  'import com.getcapacitor.annotation.CapacitorPlugin;',
  'import com.getcapacitor.annotation.Permission;',
  'import com.getcapacitor.annotation.PermissionCallback;',
  'import java.io.File;',
  'import java.io.FileOutputStream;',
  'import java.io.IOException;',
  'import java.io.OutputStream;',
  'import java.util.Locale;',
  '',
  '@CapacitorPlugin(',
  '    name = "GeoStampGallery",',
  '    permissions = {',
  '        @Permission(alias = "legacyStorage", strings = { Manifest.permission.WRITE_EXTERNAL_STORAGE })',
  '    }',
  ')',
  'public class GeoStampGalleryPlugin extends Plugin {',
  '    private boolean hasLegacyStoragePermission() {',
  '        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) return true;',
  '        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.WRITE_EXTERNAL_STORAGE)',
  '            == PackageManager.PERMISSION_GRANTED;',
  '    }',
  '',
  '    @PluginMethod',
  '    public void saveToGallery(PluginCall call) {',
  '        if (!hasLegacyStoragePermission()) {',
  '            requestPermissionForAlias("legacyStorage", call, "saveAfterPermission");',
  '            return;',
  '        }',
  '        performSave(call);',
  '    }',
  '',
  '    @PermissionCallback',
  '    private void saveAfterPermission(PluginCall call) {',
  '        if (!hasLegacyStoragePermission()) {',
  '            call.reject("Storage permission was not granted. The image was not saved.");',
  '            return;',
  '        }',
  '        performSave(call);',
  '    }',
  '',
  '    private String sanitizeFilename(String filename) {',
  '        String value = filename == null ? "" : filename.trim();',
  '        int slash = Math.max(value.lastIndexOf(\'/\'), value.lastIndexOf(\'\\\\\'));',
  '        if (slash >= 0) value = value.substring(slash + 1);',
  '        value = value.replaceAll("[^a-zA-Z0-9._-]", "_");',
  '        if (value.isEmpty() || value.equals(".") || value.equals("..")) {',
  '            value = "GeoStamp_" + System.currentTimeMillis() + ".jpg";',
  '        }',
  '        String lower = value.toLowerCase(Locale.ROOT);',
  '        if (!lower.endsWith(".jpg") && !lower.endsWith(".jpeg") && !lower.endsWith(".png")) value += ".jpg";',
  '        if (value.length() > 150) {',
  '            int dot = value.lastIndexOf(\'.\');',
  '            String ext = dot >= 0 ? value.substring(dot) : ".jpg";',
  '            value = value.substring(0, Math.max(1, 150 - ext.length())) + ext;',
  '        }',
  '        return value;',
  '    }',
  '',
  '    private String mimeTypeFor(String filename) {',
  '        return filename.toLowerCase(Locale.ROOT).endsWith(".png") ? "image/png" : "image/jpeg";',
  '    }',
  '',
  '    private void performSave(PluginCall call) {',
  '        String data = call.getString("base64");',
  '        String filename = sanitizeFilename(call.getString("filename"));',
  '        if (data == null || data.trim().isEmpty()) {',
  '            call.reject("Missing base64 image data.");',
  '            return;',
  '        }',
  '',
  '        Uri insertedUri = null;',
  '        ContentResolver resolver = getContext().getContentResolver();',
  '        String mimeType = mimeTypeFor(filename);',
  '        try {',
  '            byte[] bytes = Base64.decode(data, Base64.DEFAULT);',
  '            if (bytes.length == 0) throw new IOException("The supplied image data is empty.");',
  '            String savedPath;',
  '',
  '            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {',
  '                ContentValues values = new ContentValues();',
  '                values.put(MediaStore.Images.Media.DISPLAY_NAME, filename);',
  '                values.put(MediaStore.Images.Media.MIME_TYPE, mimeType);',
  '                values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_DCIM + "/GeoStampPro");',
  '                values.put(MediaStore.Images.Media.IS_PENDING, 1);',
  '                insertedUri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);',
  '                if (insertedUri == null) throw new IOException("MediaStore could not create the image entry.");',
  '',
  '                try (OutputStream output = resolver.openOutputStream(insertedUri, "w")) {',
  '                    if (output == null) throw new IOException("Could not open the MediaStore output stream.");',
  '                    output.write(bytes);',
  '                    output.flush();',
  '                }',
  '',
  '                ContentValues publish = new ContentValues();',
  '                publish.put(MediaStore.Images.Media.IS_PENDING, 0);',
  '                if (resolver.update(insertedUri, publish, null, null) <= 0) {',
  '                    throw new IOException("The image was written but could not be published to the gallery.");',
  '                }',
  '                savedPath = "DCIM/GeoStampPro/" + filename;',
  '            } else {',
  '                File dcim = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DCIM);',
  '                File directory = new File(dcim, "GeoStampPro");',
  '                if (!directory.exists() && !directory.mkdirs()) {',
  '                    throw new IOException("Could not create the DCIM/GeoStampPro directory.");',
  '                }',
  '                File outputFile = new File(directory, filename);',
  '                try (FileOutputStream output = new FileOutputStream(outputFile)) {',
  '                    output.write(bytes);',
  '                    output.flush();',
  '                }',
  '                MediaScannerConnection.scanFile(getContext(),',
  '                    new String[] { outputFile.getAbsolutePath() }, new String[] { mimeType }, null);',
  '                savedPath = outputFile.getAbsolutePath();',
  '            }',
  '',
  '            final String toast = "Saved to Album: " + savedPath;',
  '            if (getActivity() != null) getActivity().runOnUiThread(() ->',
  '                Toast.makeText(getContext(), toast, Toast.LENGTH_LONG).show());',
  '            JSObject result = new JSObject();',
  '            result.put("saved", true);',
  '            result.put("path", savedPath);',
  '            call.resolve(result);',
  '        } catch (Exception error) {',
  '            if (insertedUri != null) {',
  '                try { resolver.delete(insertedUri, null, null); } catch (Exception ignored) { }',
  '            }',
  '            String message = error.getMessage() == null ? "Unknown image-save error." : error.getMessage();',
  '            if (getActivity() != null) getActivity().runOnUiThread(() ->',
  '                Toast.makeText(getContext(), "Save failed: " + message, Toast.LENGTH_LONG).show());',
  '            call.reject("Save failed: " + message);',
  '        }',
  '    }',
  '}',
  ''
].join('\n').replace('__PACKAGE_NAME__', javaPackage);

fs.writeFileSync(pluginPath, pluginJava, 'utf8');

const registration = 'registerPlugin(GeoStampGalleryPlugin.class);';
if (!mainActivity.includes(registration)) {
  const superOnCreate = /super\.onCreate\(\s*savedInstanceState\s*\)\s*;/;

  if (superOnCreate.test(mainActivity)) {
    mainActivity = mainActivity.replace(
      superOnCreate,
      registration + '\n        super.onCreate(savedInstanceState);'
    );
  } else {
    // Capacitor's generated MainActivity may be an empty BridgeActivity subclass.
    if (/\bonCreate\s*\(/.test(mainActivity)) {
      fail('MainActivity.java has a custom onCreate method that could not be patched safely.');
    }

    const classDeclaration = /public\s+class\s+MainActivity\s+extends\s+BridgeActivity\s*\{/;
    if (!classDeclaration.test(mainActivity)) {
      fail('MainActivity.java does not match the expected BridgeActivity scaffold.');
    }

    if (!/import\s+android\.os\.Bundle\s*;/.test(mainActivity)) {
      mainActivity = mainActivity.replace(
        /(^package\s+[^;]+;)/m,
        '$1\n\nimport android.os.Bundle;'
      );
    }

    mainActivity = mainActivity.replace(
      classDeclaration,
      (match) => match + '\n' + [
        '    @Override',
        '    public void onCreate(Bundle savedInstanceState) {',
        '        registerPlugin(GeoStampGalleryPlugin.class);',
        '        super.onCreate(savedInstanceState);',
        '    }'
      ].join('\n')
    );
  }

  fs.writeFileSync(mainActivityPath, mainActivity, 'utf8');
}

console.log('Android manifest and GeoStampGallery native plugin configured.');
console.log('Gallery destination: DCIM/GeoStampPro/');
console.log('Android 10+: MediaStore save without broad photo/storage permission.');
console.log('Android 9 and below: WRITE_EXTERNAL_STORAGE requested only when saving.');
