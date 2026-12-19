package app.vr4all.quest;

import java.io.*;
import java.nio.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import java.util.zip.*;
import static app.vr4all.quest.PhoneGame.Source.*;

public final class PhoneTest {
    interface Checked { void run()throws Exception; }
    static void ok(boolean b){if(!b)throw new AssertionError();}
    static void fails(Checked task)throws Exception {
        try {task.run();throw new AssertionError("Unexpected success");}catch(IOException expected){}
    }
    static final class Cable implements PhoneAdb.Transport {
        ArrayDeque<byte[]> packets=new ArrayDeque<>();
        List<byte[]> sent=new ArrayList<>();
        void add(String type,int a,int b,byte[] data){
            int sum=0;for(byte x:data)sum+=x&255;
            int op=ByteBuffer.wrap(type.getBytes(StandardCharsets.UTF_8)).order(ByteOrder.LITTLE_ENDIAN).getInt();
            packets.add(ByteBuffer.allocate(24).order(ByteOrder.LITTLE_ENDIAN).putInt(op).putInt(a).putInt(b)
                .putInt(data.length).putInt(sum).putInt(~op).array());
            if(data.length>0)packets.add(data);
        }
        void stream(int seq,byte[] b){
            add("OKAY",99,seq,new byte[0]);
            for(int i=0;i<b.length;i+=7)add("WRTE",99,seq,Arrays.copyOfRange(b,i,Math.min(b.length,i+7)));
            add("CLSE",99,seq,new byte[0]);
        }
        public void read(byte[] b,int n,int time)throws IOException {
            if(packets.isEmpty())throw new EOFException();
            byte[] got=packets.remove();ok(n==got.length);System.arraycopy(got,0,b,0,n);
        }
        public void write(byte[] b){sent.add(b);}
        public void close(){}
    }
    static void discovery(PhoneGame.Source src,String[] splitNames)throws Exception {
        Cable cable=new Cable();int seq=0;
        StringBuilder paths=new StringBuilder();
        for(String name:splitNames)paths.append(src==RESTORED?"":"package:/data/app/~~x==/"+src.pkg+"-id=/").append(name).append('\n');
        if(src==TAXI){
            cable.stream(++seq,"stat: not found".getBytes());cable.stream(++seq,"349991434".getBytes());
        }else{
            cable.stream(++seq,paths.toString().getBytes());
            if(src!=RESTORED)cable.stream(++seq,("versionCode="+src.code+" minSdk=29\nversionName="+src.version).getBytes());
            if(src==MAX)cable.stream(++seq,"main.3.com.rockstar.maxpayne.obb".getBytes());
            if(src==RDR||src==NETFLIX)cable.stream(++seq,(PhoneGame.PACKS+"game3/assets/game/base/content_android.rpf").getBytes());
            for(int i=0;i<splitNames.length+(src==MAX||src==RDR||src==NETFLIX?1:0);i++)cable.stream(++seq,"1234".getBytes());
        }
        PhoneGame found=PhoneGame.probe(new PhoneAdb(cable),src);
        ok(cable.packets.isEmpty()&&found.total>0);
        ok(src==TAXI?found.parts.get(0).name.equals(PhoneGame.ARCHIVE):found.parts.get(0).name.equals("base.apk"));
        if(src==NETFLIX)ok(found.parts.get(2).name.equals("asset-packs/game3/assets/game/base/content_android.rpf"));
        for(byte[] message:cable.sent)if(new String(message).startsWith("exec:"))
            ok(new String(message).matches("exec:(pm path|dumpsys package|ls -1|find|stat -c %s) [^;\\n]+"));
    }
    public static void main(String[] args)throws Exception {
        discovery(MAX,new String[]{"base.apk"});
        discovery(TAXI,new String[0]);
        discovery(GTA,new String[]{"split_data_main.apk","base.apk","split_config.arm64_v8a.apk"});
        discovery(RDR,new String[]{"base.apk","split_data0.apk"});
        discovery(NETFLIX,new String[]{"base.apk","split_data1.apk"});
        discovery(RESTORED,new String[]{"base.apk","split_game0.apk"});
        fails(()->PhoneGame.checkPath(PhoneGame.PACKS+"game0/assets/game/../../p.rpf"));
        fails(()->PhoneGame.checkPath(PhoneGame.PACKS+"game0/assets/game/saves.bin"));
        String apk="/data/app/~~4z1==/com.rockstar.maxpayne-N5Q7_X+/base.apk";
        String obb="main.3.com.rockstar.maxpayne.obb";
        PhoneGame.version(MAX,"versionName=1.7\nversionCode=14 minSdk=29");
        fails(()->PhoneGame.version(MAX,"versionName=1.7\nversionCode=1400"));
        ok(PhoneGame.obb(obb).equals(PhoneGame.OBB_DIR+obb));
        fails(()->PhoneGame.obb(obb+"\nmain.8.com.rockstar.maxpayne.obb"));
        fails(()->PhoneGame.obb("ls: Permission denied"));
        fails(()->PhoneGame.apkPaths(MAX,"package:"+apk+"\npackage:"+apk));
        fails(()->PhoneGame.apkPaths(GTA,"package:"+apk));
        fails(()->PhoneGame.apkPaths(RESTORED,"base.apk\n../evil.apk"));
        fails(()->PhoneGame.checkPath("/data/app/fake/test'/base.apk"));
        fails(()->PhoneGame.checkPath("/data/data/com.netflix.NGP.Kamo/base.apk"));
        fails(()->PhoneGame.checkPath(PhoneGame.DOWNLOAD+"other.apk"));
        ok(PhoneGame.apkPaths(MAX,"package:"+apk).get(0).equals(apk));
        ok(PhoneGame.required(RDR).size()==26 && PhoneGame.required(RESTORED).size()==30);
        ok(PhoneGame.TAXI_HASH.length()==64);
        Cable wire=new Cable();
        byte[] token=new byte[20];Arrays.fill(token,(byte)3);
        wire.add("AUTH",1,0,token);wire.add("AUTH",1,0,token);
        wire.add("CNXN",0x01000000,65536,"device::ro.product.model=Phone;".getBytes());
        KeyPairGenerator keys=KeyPairGenerator.getInstance("RSA");keys.initialize(2048);KeyPair pair=keys.generateKeyPair();
        PhoneAdb client=new PhoneAdb(wire);
        client.authorize(pair);
        ok(wire.sent.get(3).length==256);
        ok(Base64.getDecoder().decode(new String(wire.sent.get(5)).split(" ")[0]).length==524);
        byte[] test="two packet test\n\u0000binary".getBytes(StandardCharsets.UTF_8);
        String sha=PhoneGame.hex(MessageDigest.getInstance("SHA-256").digest(test));
        File f=File.createTempFile("phone-test",".apk");
        try{
            wire.stream(1,test);wire.stream(2,(sha+"  "+apk+"\n").getBytes());
            client.pull(new PhoneGame.Part(apk,test.length),f,null);
            ok(Policy.sha(f).equals(sha));
            wire.stream(3,test);wire.stream(4,("0".repeat(64)+"  "+apk+"\n").getBytes());
            fails(()->client.pull(new PhoneGame.Part(apk,test.length),f,null));
            wire.stream(5,test);fails(()->client.pull(new PhoneGame.Part(apk,test.length+1),f,null));
            try(ZipOutputStream z=new ZipOutputStream(new FileOutputStream(f))){
                for(String name:new String[]{"AndroidManifest.xml",MAX.engine}){
                    z.putNextEntry(new ZipEntry(name));z.write(test);z.closeEntry();
                }
            }
            PhoneGame.verify(MAX,Collections.singletonList(f));
            fails(()->PhoneGame.verify(MAX,Arrays.asList(f,f)));
            fails(()->PhoneGame.verify(GTA,Collections.singletonList(f)));
            try(RandomAccessFile input=new RandomAccessFile(f,"rw")){
                input.write("abcde".getBytes());
                TaxiPatch.Source src=new TaxiPatch.Source(input);
                ok(Arrays.equals(TaxiPatch.decode(src,0,5,14,new byte[][]{"xy".getBytes(),{20,3,19,8},{0,5}}),"abcdxyabcdxyab".getBytes()));
                fails(()->TaxiPatch.decode(src,0,5,4,new byte[][]{{},{20},{9}}));
            }
        } finally{f.delete();}
        System.out.println("Phone authorization, read-only transfer, checksums, game profiles and patch tests passed");
    }
}
