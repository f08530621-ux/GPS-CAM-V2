import fs from 'node:fs';
import path from 'node:path';

// 1. Inject Camera, Location, and Storage/Photos permissions into AndroidManifest.xml
const manifestPath = path.resolve('android/app/src/main/AndroidManifest.xml');
if (!fs.existsSync(manifestPath)) {
  throw new Error(`Missing ${manifestPath}. Run "npx cap add android" first.`);
}

let xml = fs.readFileSync(manifestPath, 'utf8');
const permissionsBlock = `
    <uses-permission android:name="android.permission.CAMERA" />
    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
    <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
    <uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />
    <uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />
    <uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="32" />
    <uses-feature android:name="android.hardware.camera" android:required="false" />
`;

if (!xml.includes('android.permission.READ_MEDIA_IMAGES')) {
  xml = xml.replace('<application', `${permissionsBlock}\n    <application`);
}
if (!xml.includes('android:requestLegacyExternalStorage')) {
  xml = xml.replace('<application', '<application android:requestLegacyExternalStorage="true"');
}
fs.writeFileSync(manifestPath, xml, 'utf8');

// 2. Write official Capacitor Native Plugin: GeoStampGalleryPlugin.java
const pkgDir = path.resolve('android/app/src/main/java/com/geostamp/gpscamera');
fs.mkdirSync(pkgDir, { recursive: true });

const pluginJava = `package com.geostamp.gpscamera;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.pm.PackageManager;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.widget.Toast;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

@CapacitorPlugin(
    name = "GeoStampGallery",
    permissions = {
        @Permission(
            alias = "photos",
            strings = { Manifest.permission.READ_MEDIA_IMAGES }
        ),
        @Permission(
            alias = "storage",
            strings = {
                Manifest.permission.READ_EXTERNAL_STORAGE,
                Manifest.permission.WRITE_EXTERNAL_STORAGE
            }
        )
    }
)
public class GeoStampGalleryPlugin extends Plugin {

    private boolean hasStoragePermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return ContextCompat.checkSelfPermission(
                    getContext(),
                    Manifest.permission.READ_MEDIA_IMAGES
            ) == PackageManager.PERMISSION_GRANTED;
        }
        return ContextCompat.checkSelfPermission(
                getContext(),
                Manifest.permission.WRITE_EXTERNAL_STORAGE
        ) == PackageManager.PERMISSION_GRANTED;
    }

    @PluginMethod
    public void saveToGallery(PluginCall call) {
        if (!hasStoragePermission()) {
            String alias = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU ? "photos" : "storage";
            requestPermissionForAlias(alias, call, "saveAfterPermission");
            return;
        }
        performSave(call);
    }

    @PermissionCallback
    private void saveAfterPermission(PluginCall call) {
        // On Android 10+, MediaStore insert into DCIM works even if user grants limited access,
        // so attempt save immediately after permission dialog resolves.
        performSave(call);
    }

    private void performSave(PluginCall call) {
        final String base64Data = call.getString("base64");
        final String filename = call.getString("filename");

        if (base64Data == null || base64Data.isEmpty()) {
            call.reject("Missing base64 image data");
            return;
        }

        final String safeName = (filename == null || filename.isEmpty())
                ? ("GeoStamp_" + System.currentTimeMillis() + ".jpg")
                : filename.replaceAll("[^a-zA-Z0-9._-]", "_");

        new Thread(() -> {
            try {
                byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
                long nowMs = System.currentTimeMillis();
                long nowSec = nowMs / 1000L;
                String savedLocation;

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentResolver resolver = getContext().getContentResolver();
                    Uri uri = null;
                    String usedDir = Environment.DIRECTORY_DCIM + "/GeoStampPro";

                    for (String relDir : new String[] {
                            Environment.DIRECTORY_DCIM + "/GeoStampPro",
                            Environment.DIRECTORY_PICTURES + "/GeoStampPro"
                    }) {
                        try {
                            ContentValues values = new ContentValues();
                            values.put(MediaStore.Images.Media.DISPLAY_NAME, safeName);
                            values.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
                            values.put(MediaStore.Images.Media.RELATIVE_PATH, relDir);
                            values.put(MediaStore.Images.Media.DATE_TAKEN, nowMs);
                            values.put(MediaStore.Images.Media.DATE_ADDED, nowSec);
                            values.put(MediaStore.Images.Media.DATE_MODIFIED, nowSec);
                            values.put(MediaStore.Images.Media.IS_PENDING, 1);

                            uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                            if (uri != null) {
                                usedDir = relDir;
                                break;
                            }
                        } catch (Exception ignored) {
                            // Try next directory
                        }
                    }

                    if (uri == null) {
                        call.reject("MediaStore insert returned null");
                        return;
                    }

                    try (OutputStream out = resolver.openOutputStream(uri)) {
                        if (out == null) {
                            call.reject("Could not open MediaStore output stream");
                            return;
                        }
                        out.write(bytes);
                        out.flush();
                    }

                    ContentValues doneValues = new ContentValues();
                    doneValues.put(MediaStore.Images.Media.IS_PENDING, 0);
                    doneValues.put(MediaStore.Images.Media.DATE_MODIFIED, System.currentTimeMillis() / 1000L);
                    resolver.update(uri, doneValues, null, null);
                    savedLocation = usedDir + "/" + safeName;
                } else {
                    File dir = new File(
                            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DCIM),
                            "GeoStampPro"
                    );
                    if (!dir.exists()) dir.mkdirs();
                    File outFile = new File(dir, safeName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(bytes);
                        fos.flush();
                    }
                    MediaScannerConnection.scanFile(
                            getContext(),
                            new String[]{outFile.getAbsolutePath()},
                            new String[]{"image/jpeg"},
                            null
                    );
                    savedLocation = outFile.getAbsolutePath();
                }

                final String toastMsg = "Saved to Album: " + savedLocation;
                getActivity().runOnUiThread(() ->
                        Toast.makeText(getContext(), toastMsg, Toast.LENGTH_SHORT).show()
                );

                JSObject ret = new JSObject();
                ret.put("saved", true);
                ret.put("path", savedLocation);
                call.resolve(ret);
            } catch (Exception e) {
                final String errMsg = "Save failed: " + e.getMessage();
                getActivity().runOnUiThread(() ->
                        Toast.makeText(getContext(), errMsg, Toast.LENGTH_LONG).show()
                );
                call.reject(errMsg);
            }
        }).start();
    }
}
`;

fs.writeFileSync(path.join(pkgDir, 'GeoStampGalleryPlugin.java'), pluginJava, 'utf8');

// 3. Register GeoStampGalleryPlugin BEFORE super.onCreate() and request permissions on startup
const mainJava = `package com.geostamp.gpscamera;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import java.util.ArrayList;
import java.util.List;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(GeoStampGalleryPlugin.class);
        super.onCreate(savedInstanceState);

        List<String> perms = new ArrayList<>();
        perms.add(Manifest.permission.CAMERA);
        perms.add(Manifest.permission.ACCESS_FINE_LOCATION);
        perms.add(Manifest.permission.ACCESS_COARSE_LOCATION);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            perms.add(Manifest.permission.READ_MEDIA_IMAGES);
        } else {
            perms.add(Manifest.permission.READ_EXTERNAL_STORAGE);
            perms.add(Manifest.permission.WRITE_EXTERNAL_STORAGE);
        }

        List<String> missing = new ArrayList<>();
        for (String p : perms) {
            if (ContextCompat.checkSelfPermission(this, p) != PackageManager.PERMISSION_GRANTED) {
                missing.add(p);
            }
        }
        if (!missing.isEmpty()) {
            ActivityCompat.requestPermissions(this, missing.toArray(new String[0]), 1001);
        }
    }
}
`;

fs.writeFileSync(path.join(pkgDir, 'MainActivity.java'), mainJava, 'utf8');
console.log('Android manifest, GeoStampGalleryPlugin.java (DCIM Album + storage permission), and MainActivity.java configured.');
