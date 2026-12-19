package app.vr4all.quest;

import android.content.*;
import android.content.pm.PackageInstaller;
import java.lang.ref.WeakReference;

// Explicit non-exported receiver. Never advance a batch on a pending prompt.
public final class InstallResult extends BroadcastReceiver {
    static WeakReference<MainActivity> owner = new WeakReference<>(null);
    @Override public void onReceive(Context context, Intent intent) {
        MainActivity app=owner.get();
        if (app==null || app.isDestroyed() || app.session<0 ||
            intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID,-1)!=app.session) return;
        int result=intent.getIntExtra(PackageInstaller.EXTRA_STATUS,PackageInstaller.STATUS_FAILURE);
        if (result==PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent prompt=intent.getParcelableExtra(Intent.EXTRA_INTENT);
            try {
                if (prompt==null) throw new IllegalStateException();
                app.startActivity(prompt);
                app.progress("Confirm the installation in your headset.");
            } catch (RuntimeException e) {
                app.abandon();
                app.finished(false,"Quest could not open the install prompt. Use VR4ALL on PC.");
            }
            return;
        }
        boolean ok=result==PackageInstaller.STATUS_SUCCESS;
        app.finished(ok,ok?"Installed":result==PackageInstaller.STATUS_FAILURE_ABORTED?"Cancelled":
            intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
    }
}
