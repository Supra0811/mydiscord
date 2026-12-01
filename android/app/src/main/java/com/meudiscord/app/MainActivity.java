package com.meudiscord.app;

import android.app.Activity;
import android.app.PictureInPictureParams;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Bundle;
import android.util.Rational;
import android.webkit.JavascriptInterface;
import com.getcapacitor.BridgeActivity;

import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final int REQUEST_CODE_SCREEN_CAPTURE = 9412;
    private boolean isCallActive = false;
    private boolean isRequestingPermission = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (this.bridge != null && this.bridge.getWebView() != null) {
            ScreenCaptureService.setWebView(this.bridge.getWebView());

            this.bridge.getWebView().addJavascriptInterface(new Object() {
                @JavascriptInterface
                public void setCallActive(boolean active) {
                    isCallActive = active;
                }
            }, "AndroidCallBridge");

            this.bridge.getWebView().addJavascriptInterface(new Object() {
                @JavascriptInterface
                @SuppressWarnings("deprecation")
                public void requestScreenShare() {
                    runOnUiThread(() -> {
                        MediaProjectionManager mgr =
                            (MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE);
                        if (mgr != null) {
                            isRequestingPermission = true;
                            startActivityForResult(
                                mgr.createScreenCaptureIntent(),
                                REQUEST_CODE_SCREEN_CAPTURE
                            );
                        } else {
                            notifyScreenShareResult(false, "MediaProjectionManager indisponível");
                        }
                    });
                }

                @JavascriptInterface
                public void stopScreenShare() {
                    Intent stopIntent = new Intent(MainActivity.this, ScreenCaptureService.class);
                    stopIntent.setAction(ScreenCaptureService.ACTION_STOP);
                    startService(stopIntent);
                }
            }, "AndroidScreenBridge");
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQUEST_CODE_SCREEN_CAPTURE) {
            isRequestingPermission = false;
            boolean granted = resultCode == Activity.RESULT_OK && data != null;
            if (granted) {
                Intent serviceIntent = new Intent(this, ScreenCaptureService.class);
                serviceIntent.setAction(ScreenCaptureService.ACTION_START);
                serviceIntent.putExtra(ScreenCaptureService.EXTRA_RESULT_CODE, resultCode);
                serviceIntent.putExtra(ScreenCaptureService.EXTRA_RESULT_DATA, data);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    startForegroundService(serviceIntent);
                } else {
                    startService(serviceIntent);
                }
                notifyScreenShareResult(true, "Permissão concedida");
            } else {
                notifyScreenShareResult(false, "Permissão negada (code=" + resultCode + ")");
            }
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        isRequestingPermission = false;
    }

    private void notifyScreenShareResult(boolean granted, String reason) {
        if (this.bridge != null && this.bridge.getWebView() != null) {
            String quotedReason = JSONObject.quote(reason);
            String js = "window.dispatchEvent(new CustomEvent('android-screen-share-result', { detail: { granted: "
                + granted + ", reason: " + quotedReason + " } }));";
            this.bridge.getWebView().post(() -> this.bridge.getWebView().evaluateJavascript(js, null));
        }
    }

    @Override
    public void onUserLeaveHint() {
        super.onUserLeaveHint();
        if (isCallActive && !isRequestingPermission && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                PictureInPictureParams params = new PictureInPictureParams.Builder()
                    .setAspectRatio(new Rational(16, 9))
                    .build();
                enterPictureInPictureMode(params);
            } catch (Exception ignored) {
            }
        }
    }

    @Override
    public void onPictureInPictureModeChanged(
        boolean isInPictureInPictureMode,
        Configuration newConfig
    ) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig);
        if (this.bridge != null && this.bridge.getWebView() != null) {
            String js = "window.dispatchEvent(new CustomEvent('android-pip-change', { detail: "
                + isInPictureInPictureMode + " }));";
            this.bridge.getWebView().evaluateJavascript(js, null);
        }
    }
}
