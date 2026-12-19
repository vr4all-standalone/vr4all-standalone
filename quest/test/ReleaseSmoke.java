package app.vr4all.quest;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;

// Run explicitly with a desktop org.json on the test classpath, never in builds.
public class ReleaseSmoke {
    public static void main(String[] args) throws Exception {
        JSONArray cards = new JSONArray(Files.readString(Paths.get(args[0])));
        List<String> sample = Arrays.asList(args).subList(1,args.length);
        ExecutorService pool=Executors.newFixedThreadPool(3);
        Set<String> errors=ConcurrentHashMap.newKeySet();
        for(int i=0;i<cards.length();i++) {
            JSONArray sources = cards.getJSONObject(i).getJSONArray("updates");
            for(int j=0;j<sources.length();j++) {
                JSONObject rule=sources.getJSONObject(j);
                String id=rule.getString("id");
                if(!sample.isEmpty() && !sample.contains(id))continue;
                pool.submit(()->{
                    try {
                        Releases.Asset asset=Releases.latest(rule);
                        if(!asset.sha.equals(rule.getString("sha")))System.out.println("Changed "+id+" "+asset.tag);
                        if(id.equals("star-wars-arcade-vr")) {
                            Path file=Files.createTempFile("quest-release-test",".apk");
                            try {Releases.download(asset,file.toFile(),null);} finally {Files.deleteIfExists(file);}
                        }
                        System.out.println("OK "+id);
                    } catch(Throwable e) {errors.add(id);System.out.println("FAIL "+id+" "+e);}
                });
            }
        }
        pool.shutdown();pool.awaitTermination(15,TimeUnit.MINUTES);
        if(!errors.isEmpty())throw new AssertionError(errors.size()+" checks failed");
    }
}
