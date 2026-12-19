package app.vr4all.quest;

import java.io.*;
import java.security.*;

// Opt-in known-output test. For COPY-from-original only, substitute the
// corresponding bytes of a previously patched local VR APK. This tests the
// official patch's XZ sections, command decoding, target copies and all window
// checksums without retaining either input. It does not test the retail APKM.
public final class TaxiSmoke {
    public static void main(String[] args)throws Exception {
        File ready=new File(args[1]);
        if(!Policy.sha(ready).equals(PhoneGame.TAXI_HASH))throw new IOException("Expected the already patched VR APK");
        try(RandomAccessFile reference=new RandomAccessFile(ready,"r")){
            MessageDigest sha=MessageDigest.getInstance("SHA-256");
            long[] window={0};
            byte[] buf=new byte[8388608];reference.readFully(buf);
            TaxiPatch.Source sample=new TaxiPatch.Source(reference){
                @Override void copy(long pos,byte[] dest,int at,int count){
                    System.arraycopy(buf,at,dest,at,count);
                }
            };
            TaxiPatch.decodePatch(sample,new File(args[0]),new DigestOutputStream(OutputStream.nullOutputStream(),sha),(n,t)->{
                window[0]=n;
                try{
                    if(n<t)reference.readFully(buf,0,(int)Math.min(buf.length,reference.length()-reference.getFilePointer()));
                }catch(IOException e){throw new UncheckedIOException(e);}
            });
            if(!PhoneGame.hex(sha.digest()).equals(PhoneGame.TAXI_HASH))throw new AssertionError();
            System.out.println("Known target matched for "+window[0]+" official patch windows");
        }
    }
}
