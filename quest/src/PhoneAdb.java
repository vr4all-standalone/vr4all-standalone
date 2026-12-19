package app.vr4all.quest;

import java.io.*;
import java.nio.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.interfaces.RSAPublicKey;
import java.math.BigInteger;
import java.util.*;

// One USB device, one read-only stream at a time. No TCP listener, interactive shell
// or user-supplied commands. The device decides which files its adb user can read.
final class PhoneAdb implements Closeable {
    static final class ConnectionError extends IOException {
        ConnectionError(IOException cause){super(cause.getMessage(),cause);}
    }
    interface Transport extends Closeable {
        void read(byte[] data,int count,int timeout) throws IOException;
        void write(byte[] data) throws IOException;
    }
    private final Transport usb;
    private final byte[] payload=new byte[65536];
    private int seq;
    private static final int CNXN=0x4e584e43,AUTH=0x48545541,OPEN=0x4e45504f,
        OKAY=0x59414b4f,WRTE=0x45545257,CLSE=0x45534c43;
    private int cmd,arg,peer,length;
    private static ByteBuffer little(int size){return ByteBuffer.allocate(size).order(ByteOrder.LITTLE_ENDIAN);}
    private static int sum(byte[] b,int n){int total=0;for(int i=0;i<n;i++)total+=b[i]&255;return total;}
    private static byte[] bytes(String s){return (s+'\0').getBytes(StandardCharsets.UTF_8);}
    PhoneAdb(Transport t){usb=t;}
    public void close()throws IOException{usb.close();}
    private void send(int type,int a,int b,byte[] data)throws IOException {
        int n=data==null?0:data.length;
        usb.write(little(24).putInt(type).putInt(a).putInt(b).putInt(n)
            .putInt(sum(data,n)).putInt(~type).array());
        if(n!=0)usb.write(data);
    }
    private void receive(int timeout)throws IOException {
        if(Thread.currentThread().isInterrupted())throw new InterruptedIOException("Cancelled");
        ByteBuffer header=little(24);
        usb.read(header.array(),24,timeout);
        cmd=header.getInt();arg=header.getInt();peer=header.getInt();length=header.getInt();
        int check=header.getInt();
        if(header.getInt()!=~cmd || length<0 || length>payload.length)
            throw new IOException("Invalid phone response. Reconnect the USB cable.");
        if(length>0)usb.read(payload,length,15000);
        if(check!=sum(payload,length))throw new IOException("USB transfer checksum failed. Reconnect.");
    }
    // AOSP android_pubkey wire encoding of a standard JCA-generated public key.
    static byte[] publicKey(RSAPublicKey key)throws IOException {
        BigInteger n=key.getModulus();
        if(n.bitLength()!=2048)throw new IOException("Invalid USB identity");
        ByteBuffer record=little(524);
        record.putInt(64).putInt(n.modInverse(BigInteger.ONE.shiftLeft(32)).negate().intValue());
        for(BigInteger field:new BigInteger[]{n,BigInteger.ONE.shiftLeft(4096).mod(n)}){
            byte[] big=field.toByteArray();
            for(int i=0;i<256;i++)record.put(i<big.length?big[big.length-1-i]:0);
        }
        record.putInt(key.getPublicExponent().intValueExact());
        return bytes(Base64.getEncoder().encodeToString(record.array())+" VR4ALL@Quest");
    }
    void authorize(KeyPair key)throws Exception {
        send(CNXN,0x01000000,payload.length,bytes("host::features="));
        for(int attempt=0;attempt<3;attempt++){
            receive(attempt==2?60000:12000);
            if(cmd==CNXN){
                String banner=new String(payload,0,length,StandardCharsets.UTF_8);
                if(!banner.startsWith("device:")||banner.matches("(?is).*ro.product.model=[^;]*(quest|oculus).*"))
                    throw new IOException("Connect an unlocked Android phone.");
                return;
            }
            if(cmd!=AUTH||arg!=1||length!=20)break;
            if(attempt==0){
                // adbd supplies an already-digested SHA-1 challenge. No raw private key export.
                Signature sig=Signature.getInstance("NONEwithRSA");
                sig.initSign(key.getPrivate());
                sig.update(new byte[]{48,33,48,9,6,5,43,14,3,2,26,5,0,4,20});
                sig.update(payload,0,length);
                send(AUTH,2,0,sig.sign());
            }else if(attempt==1)send(AUTH,3,0,publicKey((RSAPublicKey)key.getPublic()));
        }
        throw new IOException("Unlock your phone, approve USB debugging and scan again.");
    }
    private long stream(String command,OutputStream out,long limit,Policy.Progress progress)throws IOException {
        int local=++seq;
        send(OPEN,local,0,bytes("exec:"+command));
        receive(120000);
        if(cmd!=OKAY||peer!=local||arg==0)throw new IOException("Phone refused access. Reconnect and approve USB debugging.");
        int remote=arg;
        long total=0;
        while(true){
            receive(120000);
            if(peer!=local || arg!=remote)throw new IOException("Phone connection changed. Scan again.");
            if(cmd==CLSE){send(CLSE,local,remote,null);return total;}
            if(cmd!=WRTE||length==0||(total+=length)>limit)throw new IOException("Unexpected data from the phone. Scan again.");
            out.write(payload,0,length);
            send(OKAY,local,remote,null);
            if(progress!=null)progress.bytes(total,limit);
        }
    }
    private String text(String command)throws IOException {
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        try{stream(command,out,1024*1024,null);}catch(IOException failure){throw new ConnectionError(failure);}
        return out.toString("UTF-8").trim();
    }
    String paths(PhoneGame.Source src)throws IOException {return text("pm path "+src.pkg);}
    String version(PhoneGame.Source src)throws IOException {return text("dumpsys package "+src.pkg);}
    String obbs()throws IOException {return text("ls -1 "+PhoneGame.OBB_DIR);}
    String publicPacks()throws IOException {return text("find "+PhoneGame.PACKS+" -type f");}
    String restoreFiles()throws IOException {return text("ls -1 "+PhoneGame.RESTORE);}
    long size(String path)throws IOException {
        PhoneGame.checkPath(path);
        String s=text("stat -c %s '"+path+"'");
        return s.matches("[0-9]{1,11}")?Long.parseLong(s):0;
    }
    void pull(PhoneGame.Part part,File dest,Policy.Progress update)throws Exception {
        PhoneGame.checkPath(part.remote);
        if(part.size<1||part.size>=Policy.MAX)throw new IOException("Unsupported phone file size");
        MessageDigest digest=MessageDigest.getInstance("SHA-256");
        try(OutputStream out=new DigestOutputStream(new BufferedOutputStream(new FileOutputStream(dest),131072),digest)){
            if(stream("cat '"+part.remote+"'",out,part.size,update)!=part.size)
                throw new IOException("Incomplete transfer of "+part.name+". Reconnect and retry.");
        }
        String s=text("sha256sum '"+part.remote+"'");
        if(!s.matches("[a-fA-F0-9]{64}\\s+.*")||!s.substring(0,64).equalsIgnoreCase(PhoneGame.hex(digest.digest())))
            throw new IOException(part.name+" failed verification. Keep the phone awake and retry.");
    }
}
