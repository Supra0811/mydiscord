package com.meudiscord.app;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.util.Base64;
import android.util.DisplayMetrics;
import android.view.WindowManager;
import android.webkit.WebView;
import java.io.ByteArrayOutputStream;
import java.lang.ref.WeakReference;
import java.nio.ByteBuffer;
import java.util.concurrent.atomic.AtomicBoolean;

public class ScreenCaptureService extends Service {
    public static final String ACTION_START = "ACTION_START_CAPTURE";
    public static final String ACTION_STOP = "ACTION_STOP_CAPTURE";
    public static final String EXTRA_RESULT_CODE = "EXTRA_RESULT_CODE";
    public static final String EXTRA_RESULT_DATA = "EXTRA_RESULT_DATA";

    private static final String CHANNEL_ID = "screen_share_channel";
    private static final int NOTIFICATION_ID = 4091;
    private static final long MIN_FRAME_INTERVAL_MS = 80L;

    private static WeakReference<WebView> webViewRef = new WeakReference<>(null);

    private MediaProjection mediaProjection;
    private VirtualDisplay virtualDisplay;
    private ImageReader imageReader;
    private HandlerThread captureThread;
    private Handler captureHandler;
    private long lastFrameTime = 0L;
    private final AtomicBoolean isFramePending = new AtomicBoolean(false);

    public static void setWebView(WebView webView) {
        webViewRef = new WeakReference<>(webView);
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void emitStatus(String status) {
        WebView webView = webViewRef.get();
        if (webView != null) {
            String safe = status.replace("'", "\\'");
            webView.post(() -> webView.evaluateJavascript(
                "window.__onAndroidScreenStatus && window.__onAndroidScreenStatus('" + safe + "');",
                null
            ));
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || ACTION_STOP.equals(intent.getAction())) {
            stopCaptureAndSelf(false);
            return START_NOT_STICKY;
        }

        if (ACTION_START.equals(intent.getAction())) {
            int resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, Activity.RESULT_CANCELED);
            Intent resultData = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                ? intent.getParcelableExtra(EXTRA_RESULT_DATA, Intent.class)
                : intent.getParcelableExtra(EXTRA_RESULT_DATA);

            if (resultCode != Activity.RESULT_OK || resultData == null) {
                emitStatus("error:intent_invalido");
                stopSelf();
                return START_NOT_STICKY;
            }

            startForegroundNotification();
            startProjection(resultCode, resultData);
        }

        return START_NOT_STICKY;
    }

    private void startForegroundNotification() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Partilha de ecrã",
                NotificationManager.IMPORTANCE_LOW
            );
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(this, CHANNEL_ID)
            : new Notification.Builder(this);

        Notification notification = builder
            .setContentTitle("Meu Discord")
            .setContentText("A transmitir o teu ecrã na chamada")
            .setSmallIcon(android.R.drawable.presence_video_online)
            .setOngoing(true)
            .build();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
            );
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    private void startProjection(int resultCode, Intent resultData) {
        try {
            MediaProjectionManager manager =
                (MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE);
            if (manager == null) {
                emitStatus("error:projection_manager_null");
                stopCaptureAndSelf(true);
                return;
            }

            mediaProjection = manager.getMediaProjection(resultCode, resultData);
            if (mediaProjection == null) {
                emitStatus("error:media_projection_null");
                stopCaptureAndSelf(true);
                return;
            }

            captureThread = new HandlerThread("ScreenCaptureThread");
            captureThread.start();
            captureHandler = new Handler(captureThread.getLooper());

            mediaProjection.registerCallback(new MediaProjection.Callback() {
                @Override
                public void onStop() {
                    emitStatus("stopped_by_system");
                    stopCaptureAndSelf(true);
                }
            }, captureHandler);

            int rawWidth = 720;
            int rawHeight = 1280;
            int density = getResources().getDisplayMetrics().densityDpi;

            WindowManager wm = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
            if (wm != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    Rect bounds = wm.getCurrentWindowMetrics().getBounds();
                    if (bounds.width() > 0 && bounds.height() > 0) {
                        rawWidth = bounds.width();
                        rawHeight = bounds.height();
                    }
                } else {
                    DisplayMetrics metrics = new DisplayMetrics();
                    @SuppressWarnings("deprecation")
                    android.view.Display display = wm.getDefaultDisplay();
                    if (display != null) {
                        display.getRealMetrics(metrics);
                        if (metrics.widthPixels > 0 && metrics.heightPixels > 0) {
                            rawWidth = metrics.widthPixels;
                            rawHeight = metrics.heightPixels;
                        }
                    }
                }
            }

            float scale = rawWidth > 480 ? 480f / rawWidth : 1f;
            final int width = Math.max(16, (Math.round(rawWidth * scale) / 16) * 16);
            final int height = Math.max(16, (Math.round(rawHeight * scale) / 16) * 16);

            imageReader = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 2);
            imageReader.setOnImageAvailableListener(reader -> {
                Image image = null;
                try {
                    image = reader.acquireLatestImage();
                    if (image == null) return;

                    long now = System.currentTimeMillis();
                    if (now - lastFrameTime < MIN_FRAME_INTERVAL_MS || isFramePending.get()) {
                        return;
                    }
                    lastFrameTime = now;

                    Image.Plane[] planes = image.getPlanes();
                    ByteBuffer buffer = planes[0].getBuffer();
                    int pixelStride = planes[0].getPixelStride();
                    int rowStride = planes[0].getRowStride();
                    int rowPadding = rowStride - pixelStride * width;

                    Bitmap paddedBitmap = Bitmap.createBitmap(
                        width + rowPadding / pixelStride,
                        height,
                        Bitmap.Config.ARGB_8888
                    );
                    paddedBitmap.copyPixelsFromBuffer(buffer);

                    Bitmap cleanBitmap = Bitmap.createBitmap(paddedBitmap, 0, 0, width, height);
                    paddedBitmap.recycle();

                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    cleanBitmap.compress(Bitmap.CompressFormat.JPEG, 55, out);
                    cleanBitmap.recycle();

                    String base64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
                    String dataUrl = "data:image/jpeg;base64," + base64;

                    WebView webView = webViewRef.get();
                    if (webView != null) {
                        isFramePending.set(true);
                        webView.post(() -> {
                            try {
                                webView.evaluateJavascript(
                                    "window.__onAndroidScreenFrame && window.__onAndroidScreenFrame('" + dataUrl + "');",
                                    value -> isFramePending.set(false)
                                );
                            } catch (Exception e) {
                                isFramePending.set(false);
                            }
                        });
                    }
                } catch (Exception e) {
                    isFramePending.set(false);
                    emitStatus("error:frame_" + e.getMessage());
                } finally {
                    if (image != null) {
                        image.close();
                    }
                }
            }, captureHandler);

            virtualDisplay = mediaProjection.createVirtualDisplay(
                "MeuDiscordScreenShare",
                width,
                height,
                density > 0 ? density : DisplayMetrics.DENSITY_DEFAULT,
                DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
                imageReader.getSurface(),
                null,
                captureHandler
            );

            emitStatus("projection_started:" + width + "x" + height);
        } catch (Exception e) {
            emitStatus("error:start_" + e.getMessage());
            stopCaptureAndSelf(true);
        }
    }

    @SuppressWarnings("deprecation")
    private void stopCaptureAndSelf(boolean notifyJs) {
        isFramePending.set(false);
        if (virtualDisplay != null) {
            virtualDisplay.release();
            virtualDisplay = null;
        }
        if (imageReader != null) {
            imageReader.close();
            imageReader = null;
        }
        if (mediaProjection != null) {
            try {
                mediaProjection.stop();
            } catch (Exception ignored) {
            }
            mediaProjection = null;
        }
        if (captureThread != null) {
            captureThread.quitSafely();
            captureThread = null;
        }

        if (notifyJs) {
            WebView webView = webViewRef.get();
            if (webView != null) {
                webView.post(() -> webView.evaluateJavascript(
                    "window.dispatchEvent(new Event('android-screen-share-stopped'));",
                    null
                ));
            }
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } else {
            stopForeground(true);
        }
        stopSelf();
    }

    @Override
    public void onDestroy() {
        stopCaptureAndSelf(false);
        super.onDestroy();
    }
}
