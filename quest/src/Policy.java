package app.vr4all.quest;

import java.io.*;
import java.security.*;
import java.util.*;
import java.util.zip.*;

final class Policy {
    private Policy() {}
    static final long MAX = 4L * 1024 * 1024 * 1024;
    static boolean newAppVersion(String installed, String tag) {
        String format = "[0-9]{1,9}\\.[0-9]{1,9}\\.[0-9]{1,9}";
        if(installed==null || tag==null || !installed.matches(format) || !tag.matches("v"+format))return false;
        String[] old=installed.split("\\."), next=tag.substring(1).split("\\.");
        for(int i=0;i<3;i++){
            int delta=Integer.compare(Integer.parseInt(next[i]),Integer.parseInt(old[i]));
            if(delta!=0)return delta>0;
        }
        return false;
    }
    static boolean validSelfInstall(String installed,long oldCode,String tag,String candidate,long newCode) {
        return newCode>oldCode && newAppVersion(installed,tag) && tag.equals("v"+candidate);
    }
    static boolean newer(long installedCode, long code, long installed, long published, boolean identical) {
        // Most port APKs keep versionCode=1. A changed file alone does not prove it is newer.
        if (identical || (code > 0 && installedCode > code)) return false;
        return code > installedCode || published > installed;
    }
    // MC3's builder marks the interface between the launcher and personal disc data.
    static boolean matchesGameLibrary(File apk,String expected) throws IOException {
        if(!expected.matches("[a-f0-9]{16}"))return false;
        try(ZipFile zip=new ZipFile(apk)){
            ZipEntry entry=zip.getEntry("assets/gamelib.txt");
            if(entry==null || entry.getSize()<16 || entry.getSize()>18)return false;
            try(DataInputStream in=new DataInputStream(zip.getInputStream(entry))){
                byte[] bytes=new byte[(int)entry.getSize()];
                in.readFully(bytes);
                String value=new String(bytes,java.nio.charset.StandardCharsets.US_ASCII);
                return in.read()==-1 && (value.equals(expected) || value.equals(expected+"\n") || value.equals(expected+"\r\n"));
            }
        }
    }
    static String sha(File f) throws IOException {
        MessageDigest md;
        try { md = MessageDigest.getInstance("SHA-256"); }
        catch (NoSuchAlgorithmException impossible) { throw new AssertionError(impossible); }
        try (InputStream in = new FileInputStream(f)) {
            byte[] buf = new byte[131072];
            for (int n; (n=in.read(buf)) != -1;) md.update(buf, 0, n);
        }
        StringBuilder s = new StringBuilder();
        for (byte b:md.digest()) s.append(Integer.toHexString((b & 255) + 256).substring(1));
        return s.toString();
    }
    static boolean validPath(String raw, String pattern) {
        String name = raw.replace('\\','/');
        return !name.startsWith("/") && !name.contains(":") && !name.startsWith("__MACOSX/")
            && !Arrays.asList(name.split("/")).contains("..") && name.matches("(?i)" + pattern);
    }
    static void extract(File archive, File output, String pattern) throws IOException {
        try (ZipFile z = new ZipFile(archive)) {
            ZipEntry match = null;
            for (Enumeration<? extends ZipEntry> entries=z.entries(); entries.hasMoreElements();) {
                ZipEntry e=entries.nextElement();
                if (e.isDirectory() || !validPath(e.getName(),pattern)) continue;
                if (match != null) throw new IOException("Multiple matching APKs. Use VR4ALL on PC.");
                match=e;
            }
            if (match==null || match.getSize()<=0 || match.getSize()>MAX) throw new IOException("Missing or invalid Quest APK in archive");
            try (InputStream in=z.getInputStream(match); OutputStream out=new FileOutputStream(output)) {
                copy(in,out,match.getSize(),null);
            }
        }
    }
    interface Progress { void bytes(long count, long total); }
    static void copy(InputStream in, OutputStream out, long length, Progress progress) throws IOException {
        byte[] buf = new byte[131072];
        long count=0;
        for (int n; (n=in.read(buf))!=-1;) {
            count+=n;
            if (count>MAX || (length>0 && count>length)) throw new IOException("Download exceeds expected size");
            if (Thread.currentThread().isInterrupted()) throw new InterruptedIOException();
            out.write(buf,0,n);
            if (progress!=null) progress.bytes(count,length);
        }
        if (count==0 || (length>0 && count!=length)) throw new IOException("Incomplete download. Please retry.");
    }
}
