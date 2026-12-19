package app.vr4all.quest;

import java.io.*;
import java.security.*;
import java.util.*;
import java.util.regex.*;
import java.util.zip.*;

final class PhoneGame {
    static final String OBB_DIR="/sdcard/Android/obb/com.rockstar.maxpayne/";
    static final String PACKS="/sdcard/Download/VR4ALL/RDR/asset-packs/";
    static final String RESTORE="/sdcard/Download/VR4ALL/RDR/out/";
    static final String DOWNLOAD="/sdcard/Download/";
    static final String ARCHIVE="com.sega.CrazyTaxiplayhaven_6.0-80_2arch_7dpi_24lang_1feat_017e8b1c582569ff9682193551b7e22c_apkmirror.com.apkm";
    static final String TAXI_APK="Crazy-Taxi-VR.apk";
    static final String MAX_APK="maxpayne-1.7.apk";
    static final String ASSET="game[0-9]{1,2}/assets/(?:game|data)/(?:[A-Za-z0-9_-]+/){0,5}[A-Za-z0-9_-]+\\.(?:bk2|rpf)";
    static final String OBB="main\\.[0-9]{1,10}\\.com\\.rockstar\\.maxpayne\\.obb";
    static final String APK="(?:base|split_[a-zA-Z0-9_.-]{1,130})\\.apk";
    static final String TAXI_HASH="27bc3012022cc16e9accf82962cd8258cebee3ff5f1f4f8408f005be26ec2441";
    static final String GTA_HASH="4c6a7445e30b27afdda781302e4db9bac89c28fc1181b68b1eef16f84d6a282e";
    static final String RDR_ONE="3f80845edec32a663c42a8570e3131446813e695076c4bc96e2142c190bc22f3";
    static final String RDR_TWO="0f288e2f9255d04277190bb5ffca742ec395d33a47fb305ddb22b9f0e904ef72";
    enum Source {
        MAX("Max Payne · Nightmare Edition","com.rockstar.maxpayne","1.7",14,"libMaxPayne.so"),
        TAXI("Crazy Taxi","com.sega.CrazyTaxiplayhaven","6.0",80,""),
        GTA("GTA San Andreas · VR and MR","com.rockstargames.gtasa","2.11.311",4234641,"libGame.so"),
        RDR("Red Dead Redemption · Google Play","com.rockstargames.rdr","1.58.63226194",63226194,"librdr.so"),
        NETFLIX("Red Dead Redemption · Netflix","com.netflix.NGP.Kamo","1.58.63226194",63226194,"librdr.so"),
        RESTORED("Red Dead Redemption · Personal VR build","","1.58.63226194",63226194,"librdr.so");
        final String title,pkg,version,engine;
        final int code;
        Source(String title,String pkg,String version,int code,String lib){
            this.title=title;this.pkg=pkg;this.version=version;this.code=code;engine="lib/arm64-v8a/"+lib;
        }
        boolean rdr(){return this==RDR||this==NETFLIX||this==RESTORED;}
        boolean export(){return this==GTA||this==RDR||this==NETFLIX;}
    }
    static final class Part {
        final String remote,name;
        final long size;
        Part(String path,long size)throws IOException {
            checkPath(path);
            if(size<=0||size>=Policy.MAX)throw new IOException("File unavailable or too large. Check the game on your phone.");
            remote=path;this.size=size;
            name=path.startsWith(PACKS)?"asset-packs/"+path.substring(PACKS.length()):path.substring(path.lastIndexOf('/')+1);
        }
    }
    final Source src;
    final List<Part> parts=new ArrayList<>();
    long total;
    String message;
    PhoneGame(Source src){this.src=src;}
    static void checkPath(String path)throws IOException {
        if(path==null || path.contains("..") || path.length()>512 ||
           !(path.matches("/data/app/(?:[a-zA-Z0-9_.=+~-]+/){1,4}"+APK) ||
             path.startsWith(OBB_DIR)&&path.substring(OBB_DIR.length()).matches(OBB) ||
             path.startsWith(PACKS)&&path.substring(PACKS.length()).matches(ASSET) ||
             path.equals(DOWNLOAD+ARCHIVE)||path.equals(DOWNLOAD+TAXI_APK) ||
             path.startsWith(RESTORE)&&path.substring(RESTORE.length()).matches(APK)))
            throw new IOException("Unexpected phone file path. Transfer stopped.");
    }
    static String hex(byte[] hash){
        StringBuilder sb=new StringBuilder();
        for(byte b:hash)sb.append(Integer.toHexString((b&255)+256).substring(1));
        return sb.toString();
    }
    static String field(String dump,String key){
        Matcher m=Pattern.compile("(?m)^\\s*"+key+"=(\\S+)").matcher(dump);
        return m.find()?m.group(1):"";
    }
    static void version(Source src,String dump)throws IOException {
        String version=field(dump,"versionName");
        if(!src.version.equals(version)||!Integer.toString(src.code).equals(field(dump,"versionCode")))
            throw new IOException("Requires "+src.version+" ("+src.code+"). "+(version.isEmpty()?"Couldn’t verify the phone version.":"Found "+version+"."));
    }
    static List<String> apkPaths(Source src,String listing)throws IOException {
        List<String> files=new ArrayList<>();
        Set<String> names=new HashSet<>();
        boolean backup=src==Source.RESTORED;
        for(String line:listing.split("\\r?\\n")){
            if(backup && !line.endsWith(".apk"))continue;
            if(!backup&&!line.startsWith("package:"))throw new IOException("Cannot read installed files for this game.");
            String path=backup?RESTORE+line:line.substring(8);
            checkPath(path);
            String name=path.substring(path.lastIndexOf('/')+1);
            if(!backup && (!path.startsWith("/data/app/")||!path.contains("/"+src.pkg+"-")))throw new IOException("Unexpected Android game path.");
            if(!names.add(name.toLowerCase(Locale.ROOT))||names.size()>128)throw new IOException("Duplicate or excessive APK splits.");
            if(name.equals("base.apk"))files.add(0,path);else files.add(path);
        }
        if(!names.contains("base.apk"))throw new IOException(backup?"Put your own complete VR build’s out folder in Download/VR4ALL/RDR on your phone.":"Missing base APK.");
        if(src==Source.MAX&&files.size()!=1)throw new IOException("Requires the single 64-bit Max Payne Mobile 1.7 APK and OBB.");
        if(src==Source.GTA&&!names.contains("split_data_main.apk"))throw new IOException("GTA data_main missing. Finish downloading the game on your phone.");
        return files;
    }
    static String obb(String listing)throws IOException {
        String found=null;
        for(String name:listing.split("\\r?\\n"))if(name.matches(OBB)){
            if(found!=null)throw new IOException("Multiple Max Payne OBBs. Keep only the matching one or use desktop.");
            found=OBB_DIR+name;
        }
        if(found==null)throw new IOException("OBB not accessible. Finish downloading Max Payne on the phone or use desktop.");
        return found;
    }
    static PhoneGame probe(PhoneAdb adb,Source src)throws IOException {
        PhoneGame g=new PhoneGame(src);
        List<String> files=new ArrayList<>();
        if(src==Source.TAXI){
            for(String path:new String[]{DOWNLOAD+TAXI_APK,DOWNLOAD+ARCHIVE}){
                long n=adb.size(path);
                if(n>0){g.add(path,n);return g;}
            }
            if(adb.paths(src).startsWith("package:"))throw new IOException("Mobile app found. The patch needs the original 6.0-80 APKM in Download, not installed splits.");
            throw new IOException("Put the original 6.0-80 APKM or Crazy-Taxi-VR.apk in phone Download.");
        }
        if(src==Source.RESTORED)files=apkPaths(src,adb.restoreFiles());
        else {
            String paths=adb.paths(src);
            if(!paths.startsWith("package:"))throw new IOException("Not detected · requires "+src.version);
            version(src,adb.version(src));
            files=apkPaths(src,paths);
            if(src==Source.MAX)files.add(obb(adb.obbs()));
            if(src.rdr()) {
                Set<String> seen=new HashSet<>();
                for(String path:adb.publicPacks().split("\\r?\\n"))if(path.startsWith(PACKS)){
                    checkPath(path);
                    if(!seen.add(path)||seen.size()>512)throw new IOException("Check the RDR backup folder.");
                    String pack=path.substring(PACKS.length()).split("/")[0];
                    if(files.stream().noneMatch(p->p.endsWith("/split_"+pack+".apk")))files.add(path);
                }
            }
        }
        for(String path:files)g.add(path,adb.size(path));
        return g;
    }
    private void add(String path,long size)throws IOException {
        Part p=new Part(path,size);
        if((total+=size)>32L*1024*1024*1024)throw new IOException("Unexpected game size");
        parts.add(p);
    }
    void recheck(PhoneAdb adb)throws IOException {
        PhoneGame current=probe(adb,src);
        if(parts.size()!=current.parts.size())throw new IOException("Phone files changed. Scan again.");
        for(int i=0;i<parts.size();i++){
            Part a=parts.get(i),b=current.parts.get(i);
            if(a.size!=b.size || !a.remote.equals(b.remote))throw new IOException("Phone files changed. Scan again.");
        }
    }
    static Set<String> required(Source src) {
        Set<String> files=new LinkedHashSet<>();
        if(src==Source.GTA)Collections.addAll(files,"assets/data/gta.dat","assets/anim/anim.img","assets/texdb/gta3.img");
        if(src.rdr()){
            for(String s:"act animationres camera flash fonts fragments gringores mapres naturalmotion navres shaders strings terrainboundres terrainlodres textures treeres tune vfx vgd".split(" "))
                files.add("assets/data/"+s+"_android.rpf");
            for(String s:"content cutscene grassres psocache audio audio2 base/content".split(" "))files.add("assets/game/"+s+"_android.rpf");
            if(src==Source.RESTORED)Collections.addAll(files,"assets/rdrvr/build.json","lib/arm64-v8a/librdrvr.so","lib/arm64-v8a/libopenxr_loader.so","lib/arm64-v8a/libVkLayer_RDR2_raw_worker28.so");
        }
        return files;
    }
    static String hash(ZipFile z,ZipEntry e)throws Exception {
        if(e.getSize()<=0||e.getSize()>1400000000L)throw new IOException("Unexpected game engine size.");
        MessageDigest md=MessageDigest.getInstance("SHA-256");
        try(InputStream in=z.getInputStream(e)){
            byte[] b=new byte[131072];long got=0;
            for(int n;(n=in.read(b))!=-1;){
                if(Thread.interrupted())throw new InterruptedIOException("Cancelled");
                if((got+=n)>e.getSize())throw new IOException("Invalid engine length.");
                md.update(b,0,n);
            }
            if(got!=e.getSize())throw new IOException("Incomplete game engine.");
        }
        return hex(md.digest());
    }
    static void verify(Source src,List<File> files)throws Exception {
        verify(src,files,Collections.emptyList());
    }
    static void verify(Source src,List<File> files,Collection<String> extra)throws Exception {
        Set<String> missing=required(src);
        if(src==Source.RDR||src==Source.NETFLIX)
            for(String path:extra)if(path.matches(ASSET))missing.remove(path.substring(path.indexOf('/')+1));
        int engines=0;
        for(File file:files){
            if(!file.getName().endsWith(".apk"))continue;
            try(ZipFile z=new ZipFile(file)){
                if(z.getEntry("AndroidManifest.xml")==null)throw new IOException("Invalid Android package.");
                missing.removeIf(name->{ZipEntry e=z.getEntry(name);return e!=null&&e.getSize()>0;});
                ZipEntry lib=z.getEntry(src.engine);
                if(lib==null||lib.getSize()<=0)continue;
                engines++;
                if(src==Source.MAX)continue;
                String digest=hash(z,lib);
                if(src==Source.GTA?!digest.equals(GTA_HASH):!(digest.equals(RDR_ONE)||digest.equals(RDR_TWO)))
                    throw new IOException("Unrecognized "+src.title+" engine. This edition is unsupported.");
            }
        }
        if(engines!=1)throw new IOException("Expected one ARM64 game engine. Check the phone edition.");
        if(!missing.isEmpty())throw new IOException(src.rdr()?
            "Incomplete RDR set ("+missing.size()+" missing). Use a complete export. For private world/audio data, supply your own asset-packs folder in phone Download/VR4ALL/RDR or use desktop.":
            "GTA data incomplete. Finish all phone downloads before retrying.");
    }
}
