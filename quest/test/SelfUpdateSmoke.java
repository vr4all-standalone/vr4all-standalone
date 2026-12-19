package app.vr4all.quest;

import java.nio.file.*;
import org.json.JSONObject;

// Run with no arguments for offline tests, or --live to check the public APK.
public final class SelfUpdateSmoke {
    public static void main(String[] args) throws Exception {
        JSONObject rule=Releases.selfRule();
        String link="https://github.com/vr4all-standalone/vr4all-quest/releases/download/v0.1.1/VR4ALL-Quest.apk";
        String hash="a".repeat(64);
        Releases.Asset test=new Releases.Asset(rule,link,hash,"v0.1.1",500,"2026-01-01T00:00:00Z");
        if(!Policy.newAppVersion("0.1.0",test.tag)||Policy.newAppVersion("0.1.1",test.tag))throw new AssertionError();
        if(!"VR4ALL-Quest.apk".matches(rule.getString("pattern")) || "backup.apk".matches(rule.getString("pattern")))throw new AssertionError();
        if(!"VR4ALL Quest beta v0.1.1".matches(".*"+rule.getString("release")))throw new AssertionError();
        try {
            new Releases.Asset(rule,link,"","v0.1.1",500,"");
            throw new AssertionError("Accepted an unsigned checksum field");
        } catch (java.io.IOException expected) {}
        System.out.println("Self update rules and missing-digest rejection passed");
        if(args.length==0)return;
        if(!args[0].equals("--live"))throw new IllegalArgumentException();
        Releases.Asset release=Releases.latest(rule);
        if(!release.url.equals("https://github.com/vr4all-standalone/vr4all-quest/releases/download/"+release.tag+"/VR4ALL-Quest.apk"))throw new AssertionError("Wrong release asset");
        Path file=Files.createTempFile("vr4all-update",".apk");
        try {
            Releases.download(release,file.toFile(),null);
            System.out.println("Quest updater resolved and verified "+release.tag+" "+Policy.sha(file.toFile()));
        } finally {Files.deleteIfExists(file);}
    }
}
