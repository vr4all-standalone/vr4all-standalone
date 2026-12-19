package app.vr4all.quest;
import java.io.*;
import java.util.*;

// Opt-in. Reads user-selected desktop exports only, never writes to them.
public final class PhoneSmoke {
    public static void main(String[] args)throws Exception {
        File dir=new File(args[1]);
        PhoneGame.Source src=PhoneGame.Source.valueOf(args[0]);
        if(src==PhoneGame.Source.TAXI){
            if(!Policy.sha(dir).equals(PhoneGame.TAXI_HASH))throw new IOException("Expected a patched VR APK");
            System.out.println("Already patched Crazy Taxi VR verified");return;
        }
        File[] apks=dir.listFiles(f->f.getName().matches(PhoneGame.APK));
        if(apks==null||apks.length==0)throw new IOException("No exported APKs");
        List<String> extra=new ArrayList<>();
        File packs=new File(dir,"asset-packs");
        if(packs.isDirectory()){
            try(java.util.stream.Stream<java.nio.file.Path> files=java.nio.file.Files.walk(packs.toPath())){
                files.filter(p->p.toFile().isFile()&&p.toFile().length()>0)
                    .forEach(p->extra.add(packs.toPath().relativize(p).toString().replace('\\','/')));
            }
            for(String path:extra)PhoneGame.checkPath(PhoneGame.PACKS+path);
        }
        PhoneGame.verify(src,Arrays.asList(apks),extra);
        System.out.println(extra.size()+" public asset files");
        System.out.println(src+" verified "+apks.length+" APKs");
    }
}
