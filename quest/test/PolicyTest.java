package app.vr4all.quest;
import java.io.*;
import java.util.zip.*;
public final class PolicyTest {
    static void check(boolean b) { if (!b) throw new AssertionError(); }
    static void zip(File f, String... names) throws Exception {
        try (ZipOutputStream out = new ZipOutputStream(new FileOutputStream(f))) {
            for (String name:names) {
                out.putNextEntry(new ZipEntry(name));
                out.write(42);
                out.closeEntry();
            }
        }
    }
    public static void main(String[] args) throws Exception {
        check(Policy.newAppVersion("0.1.1","v0.1.2"));
        check(Policy.newAppVersion("0.1.9","v0.1.10"));
        check(Policy.newAppVersion("0.9.9","v1.0.0"));
        check(!Policy.newAppVersion("0.1.1","v0.1.1"));
        check(!Policy.newAppVersion("0.2.1","v0.1.9"));
        check(!Policy.newAppVersion("0.1.1","v1.0.0-other"));
        check(!Policy.newAppVersion("0.1.1","v2.0"));
        check(Policy.validSelfInstall("0.1.1",2,"v0.1.2","0.1.2",3));
        check(!Policy.validSelfInstall("0.1.1",2,"v0.1.2","0.1.2",2));
        check(!Policy.validSelfInstall("0.1.1",2,"v0.1.2","0.1.3",4));
        check(!Policy.validSelfInstall("0.1.1",2,"v0.1.0","0.1.0",4));
        check(Policy.newer(7, 8, 500, 400, false));
        check(!Policy.newer(7, 6, 400, 500, false));
        check(!Policy.newer(7, 7, 400, 500, true));
        check(!Policy.newer(7, 7, 500, 400, false));
        check(Policy.newer(7, 7, 400, 500, false));
        check(!Policy.newer(7, 0, 400, 0, false));
        check(Policy.newer(7, 0, 400, 500, false));
        check(Policy.validPath("files\\DescentVR.apk", "(?:.*/)?files/DescentVR\\.apk"));
        check(!Policy.validPath("../game.apk", ".+\\.apk"));
        check(!Policy.validPath("other/game.apk", "game\\.apk"));
        File z = File.createTempFile("quest", ".zip");
        File a = File.createTempFile("quest", ".apk");
        try {
            zip(z, "PC/setup.exe","files\\DescentVR.apk");
            check(!Policy.matchesGameLibrary(z,"110c8bc5b2f577b1"));
            try(ZipOutputStream out=new ZipOutputStream(new FileOutputStream(a))){
                out.putNextEntry(new ZipEntry("assets/gamelib.txt"));
                out.write("110c8bc5b2f577b1\n".getBytes("US-ASCII"));
                out.closeEntry();
            }
            check(Policy.matchesGameLibrary(a,"110c8bc5b2f577b1"));
            check(!Policy.matchesGameLibrary(a,"3bf7479ccea8b9bb"));
            Policy.extract(z,a,"files/DescentVR\\.apk");
            check(a.length()==1 && Policy.sha(a).equals("684888c0ebb17f374298b65ee2807526c066094c701bcc7ebbe1c1095f494fc1"));
            for (String[] invalid : new String[][]{{"../a.apk"},{"one.apk","two.apk"},{"readme.txt"}}) {
                zip(z,invalid);
                try { Policy.extract(z,a,".+\\.apk"); throw new AssertionError(); } catch (IOException ok) {}
            }
        } finally { z.delete(); a.delete(); }
        System.out.println("Version, integrity and archive checks passed");
    }
}
