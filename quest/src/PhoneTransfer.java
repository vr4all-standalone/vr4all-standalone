package app.vr4all.quest;

import android.content.*;
import android.content.pm.*;
import android.net.Uri;
import android.provider.MediaStore;
import java.io.*;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.util.*;
import java.util.zip.*;
import org.json.JSONObject;
import static app.vr4all.quest.PhoneGame.Source.*;

// All raw inputs stay local. Only publish verified data, never run the retail
// APK. Staging for a desktop build is a distinct action from a Quest install.
final class PhoneTransfer implements Closeable {
    private final MainActivity app;
    private final PhoneGame game;
    private final File dir;
    private final List<File> files=new ArrayList<>();
    private long tick;
    private String destination;
    private static boolean alreadySaved(ContentResolver resolver,String leaf,File original)throws Exception {
        Uri existing=null;
        try(android.database.Cursor c=resolver.query(MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                new String[]{MediaStore.MediaColumns._ID,MediaStore.MediaColumns.SIZE},
                "relative_path=? AND _display_name=?",new String[]{"Download/",leaf},null)){
            if(c!=null&&c.moveToFirst()){
                if(c.getLong(1)!=original.length())throw new IOException("Different "+leaf+" exists in Download. Move it before retrying.");
                existing=ContentUris.withAppendedId(MediaStore.Downloads.EXTERNAL_CONTENT_URI,c.getLong(0));
            }
        }
        if(existing==null)return false;
        MessageDigest digest=MessageDigest.getInstance("SHA-256");
        try(InputStream in=resolver.openInputStream(existing)){
            if(in==null)throw new IOException("Couldn’t confirm existing "+leaf);
            byte[] buf=new byte[131072];
            for(int n;(n=in.read(buf))!=-1;){
                if(Thread.currentThread().isInterrupted())throw new InterruptedIOException();
                digest.update(buf,0,n);
            }
        }
        if(!Policy.sha(original).equals(PhoneGame.hex(digest.digest())))
            throw new IOException("A different "+leaf+" already exists. Kept it unchanged.");
        return true;
    }
    PhoneTransfer(MainActivity app,PhoneGame game)throws IOException {
        this.app=app;this.game=game;
        dir=Files.createTempDirectory(app.getCacheDir().toPath(),"phone-").toFile();
    }
    public void close(){
        File[] contents=dir.listFiles();
        if(contents!=null)for(File f:contents)f.delete();
        dir.delete();
    }
    private void check()throws IOException {
        if(Thread.currentThread().isInterrupted()||app.isDestroyed()||app.isFinishing())throw new InterruptedIOException("Cancelled");
    }
    private void progress(String label,long n,long total){
        long time=android.os.SystemClock.elapsedRealtime();
        if(time-tick>350||n==total){
            app.progress(label+" · "+(n*100/total)+"%");tick=time;
        }
    }
    static long requiredSpace(PhoneGame game,boolean mpvr){
        return 2*game.total+512L*1024*1024+(game.src==MAX&&!mpvr?2400000000L:game.src==TAXI?800000000L:0);
    }
    static String gb(long bytes){return String.format(Locale.US,"%.2f GB",bytes/1e9);}
    private void read(PhoneAdb adb,boolean mpvr)throws Exception {
        long needed=requiredSpace(game,mpvr);
        if(needed>dir.getUsableSpace())throw new IOException("Free "+gb(needed)+" on your headset first.");
        long offset=0;int index=0;
        for(PhoneGame.Part p:game.parts){
            check();
            int i=++index;
            File f=new File(dir,p.name.contains("/")?"pack-"+i:p.name);
            long before=offset;
            adb.pull(p,f,(n,total)->progress(n==total?"Verifying file "+i:"Copying "+i+"/"+game.parts.size(),before+n,game.total));
            files.add(f);offset+=p.size;
        }
        game.recheck(adb);
    }
    private PackageInfo inspect(File f)throws IOException {
        PackageInfo apk=app.getPackageManager().getPackageArchiveInfo(f.getAbsolutePath(),PackageManager.GET_SIGNING_CERTIFICATES);
        if(apk==null||apk.signingInfo==null)throw new IOException("Couldn’t verify this phone APK. Use a complete, signed copy.");
        return apk;
    }
    private String validate()throws Exception {
        PackageInfo base=inspect(files.get(0));
        PhoneGame.Source src=game.src;
        boolean match=src==RESTORED?(RDR.pkg.equals(base.packageName)||NETFLIX.pkg.equals(base.packageName)):src.pkg.equals(base.packageName);
        if(!match||!src.version.equals(base.versionName)||src.code!=base.getLongVersionCode())
            throw new IOException("The APK identity or version differs from the selected game.");
        if(src==GTA){
            String signer=PhoneGame.hex(MessageDigest.getInstance("SHA-256").digest(base.signingInfo.getApkContentsSigners()[0].toByteArray()));
            if(!signer.equals("ff5b7b6a083fe5994e3306b30ae19d311951d019a8de7c3e6914f0e06d130a13"))
                throw new IOException("GTA SA requires the original Google Play signature.");
        }
        List<String> packs=new ArrayList<>();
        for(PhoneGame.Part p:game.parts)if(p.remote.startsWith(PhoneGame.PACKS))packs.add(p.remote.substring(PhoneGame.PACKS.length()));
        PhoneGame.verify(src,files,packs);
        return base.packageName;
    }
    private File taxi()throws Exception {
        File original=files.get(0);
        if(Policy.sha(original).equals(PhoneGame.TAXI_HASH)){
            File ready=new File(dir,"verified.apk");
            Files.move(original.toPath(),ready.toPath());
            return ready;
        }
        try(ZipFile archive=new ZipFile(original)){
            ZipEntry meta=archive.getEntry("info.json");
            if(meta==null||meta.getSize()<1||meta.getSize()>1048576||archive.getEntry("base.apk")==null)
                throw new IOException("Use the original Crazy Taxi 6.0-80 APKM or the author’s patched VR APK.");
            ByteArrayOutputStream raw=new ByteArrayOutputStream();
            try(InputStream in=archive.getInputStream(meta)){Policy.copy(in,raw,meta.getSize(),null);}
            JSONObject info=new JSONObject(raw.toString("UTF-8"));
            if(!TAXI.pkg.equals(info.optString("pname")) || !info.optString("release_version").matches("6\\.0(?:-80)?(?:\\s.*)?") ||
               info.optInt("versioncode",80)!=80)throw new IOException("Wrong APKM. Crazy Taxi needs version 6.0-80.");
        }
        File patch=new File(dir,"patch.xdelta"),output=new File(dir,"taxi.apk");
        JSONObject rule=new JSONObject().put("url",TaxiPatch.URL).put("bytes",TaxiPatch.BYTES).put("sha",TaxiPatch.SHA);
        Releases.Asset asset=new Releases.Asset(rule,TaxiPatch.URL,TaxiPatch.SHA,"v0.1-beta",TaxiPatch.BYTES,"");
        app.progress("Downloading the creator’s patch…");
        Releases.download(asset,patch,(n,t)->progress("Downloading patch",n,t));
        check();
        TaxiPatch.apply(original,patch,output,(n,t)->progress("Patching Crazy Taxi",n,t));
        return output;
    }
    // MediaStore cannot silently replace another app’s file. Reject automatic
    // suffixes ("file (1).apk") because the launchers expect exact names.
    private void publish(boolean nightmare)throws Exception {
        ContentResolver resolver=app.getContentResolver();
        List<Uri> created=new ArrayList<>();
        boolean done=false;
        try{
            String root=nightmare?"Download/":"Download/VR4ALL/"+(game.src==MAX?"MaxPayne":game.src==GTA?"GTA-SA":"RDR")+"-"+System.currentTimeMillis()+"/";
            destination=root;
            for(int i=0;i<files.size();i++){
                check();
                String name=(game.src==MAX&&i==0)?PhoneGame.MAX_APK:game.parts.get(i).name;
                File f=files.get(i);
                int slash=name.lastIndexOf('/');
                String folder=root+name.substring(0,slash+1),leaf=name.substring(slash+1);
                if(nightmare&&alreadySaved(resolver,leaf,f))continue;
                ContentValues fields=new ContentValues();
                fields.put(MediaStore.MediaColumns.DISPLAY_NAME,leaf);
                fields.put(MediaStore.MediaColumns.RELATIVE_PATH,folder);
                fields.put(MediaStore.MediaColumns.MIME_TYPE,name.endsWith(".apk")?"application/vnd.android.package-archive":"application/octet-stream");
                fields.put(MediaStore.MediaColumns.IS_PENDING,1);
                Uri uri=resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,fields);
                if(uri==null)throw new IOException("Couldn’t create "+leaf+" in Quest Download.");
                created.add(uri);
                if(!leaf.equals(displayName(resolver,uri)))throw new IOException("Name conflict in Quest Download. Check "+leaf+" before retrying.");
                try(InputStream in=new FileInputStream(f);OutputStream out=resolver.openOutputStream(uri,"w")){
                    if(out==null)throw new IOException("Quest Download is not writable.");
                    Policy.copy(in,out,f.length(),(n,total)->progress("Saving "+leaf,n,total));
                }
            }
            check();
            for(int i=0;i<created.size();i++){
                Uri uri=created.get(i);
                String expected=displayName(resolver,uri);
                ContentValues ready=new ContentValues();
                ready.put(MediaStore.MediaColumns.IS_PENDING,0);
                if(resolver.update(uri,ready,null,null)!=1 || !expected.equals(displayName(resolver,uri)))
                    throw new IOException("Couldn’t publish "+expected+" under its original name. Check Quest Download.");
            }
            done=true;
        }finally{
            if(!done)for(Uri uri:created)try{resolver.delete(uri,null,null);}catch(Exception ignored){}
        }
    }
    private static String displayName(ContentResolver resolver,Uri uri)throws IOException {
        try(android.database.Cursor c=resolver.query(uri,new String[]{MediaStore.MediaColumns.DISPLAY_NAME},null,null,null)){
            if(c==null||!c.moveToFirst())throw new IOException("Cannot verify the saved file.");
            return c.getString(0);
        }
    }
    void run(MainActivity.Task t)throws Exception {
        try(PhoneAdb adb=t.phone){
            read(adb,t.mpvr);
        }
        app.progress("Checking the transferred files…");
        check();
        if(game.src==TAXI){
            File result=taxi();
            String pkg=t.rule.getString("pkg");
            if(!pkg.equals(inspect(result).packageName))throw new IOException("Patched APK failed identity check.");
            Installer.installSet(app,pkg,Collections.singletonList(result),false);
            return;
        }
        String pkg=validate();
        check();
        if(game.src==RESTORED){
            // Android verifies all splits belong to the same package and signer
            // atomically. Never replace an existing installation from a backup.
            t.rule.put("pkg",pkg);
            Installer.installSet(app,pkg,files,false);
        }else if(game.src.export()||t.mpvr){
            publish(false);
            String note="Files verified in "+destination+" on Quest. Finish with VR4ALL desktop.";
            app.runOnUiThread(()->app.finished(true,note));
        }else{
            if(Installer.installed(app,t.rule.getString("pkg"))==null)t.asset=Releases.latest(t.rule);
            publish(true);
            t.hint="Open MP:N and choose Install selected. The APK and OBB are in Download.";
            if(Installer.installed(app,t.rule.getString("pkg"))!=null){
                app.runOnUiThread(()->app.finished(true,"Game files copied"));
            }else{
                if(t.asset==null)t.asset=Releases.latest(t.rule);
                Installer.submit(app,t.rule,t.asset,false);
            }
        }
    }
}
