package app.vr4all.quest;

import android.app.PendingIntent;
import android.content.*;
import android.content.pm.*;
import android.os.Build;
import java.io.*;
import java.util.Arrays;
import org.json.JSONObject;

final class Installer {
    static PackageInfo installed(Context ctx, String pkg) {
        try { return ctx.getPackageManager().getPackageInfo(pkg,PackageManager.GET_SIGNING_CERTIFICATES); }
        catch (PackageManager.NameNotFoundException e) { return null; }
    }
    static boolean needsUpdate(Context ctx, PackageInfo app, Releases.Asset release) throws IOException {
        if(!Policy.newer(app.getLongVersionCode(),release.code,app.lastUpdateTime,release.date,false))return false;
        File f=new File(app.applicationInfo.sourceDir);
        if (release.apkSha.isEmpty() || (release.apkBytes>0 && release.apkBytes!=f.length()))return true;
        String cache="file."+app.packageName+"."+app.lastUpdateTime+"."+f.length();
        SharedPreferences prefs=ctx.getSharedPreferences("digests",Context.MODE_PRIVATE);
        String hash=prefs.getString(cache,null);
        if(hash==null) {
            hash=Policy.sha(f);
            prefs.edit().putString(cache,hash).apply();
        }
        return !release.apkSha.equals(hash);
    }
    static void checkLibrary(JSONObject rule,PackageInfo app,Releases.Asset release) throws IOException {
        if(!rule.has("gameLibrary"))return;
        if(app==null || !Policy.matchesGameLibrary(new File(app.applicationInfo.sourceDir),rule.optString("gameLibrary")))
            throw new IOException("Rebuild once on Windows with your Xbox Remix ISO. Keep the app installed to preserve saves.");
        if(!release.sha.equals(rule.optString("sha")) || release.code!=rule.optLong("code"))
            throw new IOException("Unverified launcher. Check for VR4ALL updates.");
    }
    static void submit(MainActivity ctx, JSONObject rule, Releases.Asset release, boolean update) throws Exception {
        String pkg=rule.getString("pkg");
        File source=File.createTempFile("download-",rule.has("zip")?".zip":".apk",ctx.getCacheDir());
        File apk=source;
        try {
            long[] last={0};
            Releases.download(release,source,(count,total)->{
                long now=android.os.SystemClock.uptimeMillis();
                if(now-last[0]>450) {
                    last[0]=now;
                    ctx.progress("Downloading "+(total>0 ? (count*100/total)+"%" : (count/1048576)+" MB"));
                }
            });
            if(rule.has("zip")){
                ctx.progress("Extracting Quest APK…");
                apk=File.createTempFile("quest-", ".apk",ctx.getCacheDir());
                Policy.extract(source,apk,rule.getString("zip"));
                if (!release.apkSha.isEmpty() && !Policy.sha(apk).equals(release.apkSha))
                    throw new IOException("Extracted package checksum mismatch");
            }
            PackageInfo candidate=ctx.getPackageManager().getPackageArchiveInfo(apk.getAbsolutePath(),PackageManager.GET_SIGNING_CERTIFICATES);
            if(candidate==null || !pkg.equals(candidate.packageName) || candidate.signingInfo==null)
                throw new IOException("Package identity changed. Needs PC.");
            PackageInfo current=installed(ctx,pkg);
            if(Thread.currentThread().isInterrupted() || ctx.isFinishing() || ctx.isDestroyed())throw new InterruptedIOException();
            if(update && current==null)throw new IOException("App no longer installed");
            if(!update && current!=null)throw new IOException("Already installed. Scan for updates.");
            if(rule.has("gameLibrary")){
                if(!update || current==null)throw new IOException("First install requires a Windows build.");
                checkLibrary(rule,current,release);
                if(candidate.getLongVersionCode()!=release.code || current.getLongVersionCode()>=release.code
                    || !Policy.matchesGameLibrary(apk,rule.optString("gameLibrary")))
                    throw new IOException("Launcher no longer matches. Rescan the headset.");
            }
            if(current!=null){
                if(pkg.equals(ctx.getPackageName()) && !Policy.validSelfInstall(current.versionName,current.getLongVersionCode(),
                        release.tag,candidate.versionName,candidate.getLongVersionCode()))
                    throw new IOException("VR4ALL version mismatch. Kept the installed app.");
                if(current.signingInfo==null || !Arrays.equals(candidate.signingInfo.getApkContentsSigners(),
                    current.signingInfo.getApkContentsSigners())) throw new IOException("Different signing key. Kept existing app.");
                if(candidate.getLongVersionCode()<current.getLongVersionCode())throw new IOException("Kept newer version.");
                if(candidate.getLongVersionCode()==current.getLongVersionCode() &&
                    Policy.sha(apk).equals(Policy.sha(new File(current.applicationInfo.sourceDir)))) {
                    ctx.runOnUiThread(()->ctx.finished(true,"Already up to date"));
                    return;
                }
            }
            installSet(ctx,pkg,java.util.Collections.singletonList(apk),update);
        } finally {
            source.delete();
            if(apk!=source) apk.delete();
        }
    }
    static void installSet(MainActivity ctx,String pkg,java.util.List<File> files,boolean update)throws Exception {
        // PackageInstaller validates the base and all splits in one atomic session.
            if(files.isEmpty()||files.size()>128)throw new IOException("Invalid package set");
            if(!update && installed(ctx,pkg)!=null)throw new IOException("Already installed. Kept the existing app.");
            ctx.progress("Waiting for Quest installer…");
            PackageInstaller manager=ctx.getPackageManager().getPackageInstaller();
            PackageInstaller.SessionParams p=new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            p.setAppPackageName(pkg);
            p.setSize(files.stream().mapToLong(File::length).sum());
            if(update && Build.VERSION.SDK_INT>=31)p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
            int id=manager.createSession(p);
            ctx.session=id;
            try (PackageInstaller.Session session=manager.openSession(id)) {
                for(int i=0;i<files.size();i++){
                    File apk=files.get(i);
                    String name=i==0?"base.apk":apk.getName();
                    if(!name.matches(PhoneGame.APK))throw new IOException("Unexpected split name");
                    try (InputStream in=new FileInputStream(apk); OutputStream out=session.openWrite(name,0,apk.length())) {
                        Policy.copy(in,out,apk.length(),null);
                        session.fsync(out);
                    }
                }
                Intent result=new Intent(ctx,InstallResult.class).setAction("app.vr4all.quest.RESULT."+id);
                int flags=PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT>=31?PendingIntent.FLAG_MUTABLE:0);
                if(Thread.currentThread().isInterrupted() || ctx.isFinishing() || ctx.isDestroyed())throw new InterruptedIOException();
                session.commit(PendingIntent.getBroadcast(ctx,id,result,flags).getIntentSender());
            } catch (Exception error) {
                ctx.abandon();
                throw error;
            }
    }
}
