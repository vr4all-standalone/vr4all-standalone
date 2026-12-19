package app.vr4all.quest;

import android.hardware.usb.*;
import android.security.keystore.*;
import java.io.*;
import java.security.*;

final class PhoneUsb implements PhoneAdb.Transport {
    private final UsbDeviceConnection connection;
    private final UsbInterface adb;
    private UsbEndpoint input,output;
    private volatile boolean closed;
    static UsbInterface debugging(UsbDevice device){
        for(int i=0;i<device.getInterfaceCount();i++){
            UsbInterface f=device.getInterface(i);
            if(f.getInterfaceClass()==255 && f.getInterfaceSubclass()==66 && f.getInterfaceProtocol()==1)return f;
        }
        return null;
    }
    static UsbDevice find(UsbManager manager)throws IOException {
        UsbDevice phone=null;
        if(manager==null)throw new IOException("USB host mode is unavailable on this headset.");
        for(UsbDevice device:manager.getDeviceList().values()){
            if(debugging(device)==null)continue;
            if(phone!=null)throw new IOException("Connect just one Android phone.");
            phone=device;
        }
        if(phone==null)throw new IOException("No debugging connection. Use a data cable, enable USB debugging and set USB control to the connected device on your phone.");
        return phone;
    }
    PhoneUsb(UsbManager manager,UsbDevice phone)throws IOException {
        adb=debugging(phone);
        if(adb==null || !manager.hasPermission(phone))throw new IOException("Allow USB access on Quest and retry.");
        for(int i=0;i<adb.getEndpointCount();i++){
            UsbEndpoint ep=adb.getEndpoint(i);
            if(ep.getType()!=UsbConstants.USB_ENDPOINT_XFER_BULK)continue;
            if(ep.getDirection()==UsbConstants.USB_DIR_IN)input=ep;else output=ep;
        }
        if(input==null||output==null)throw new IOException("Phone does not expose USB debugging endpoints.");
        connection=manager.openDevice(phone);
        if(connection==null)throw new IOException("Quest could not open this USB connection.");
        if(!connection.claimInterface(adb,false)){
            connection.close();
            throw new IOException("Phone interface busy. Close other USB apps and reconnect.");
        }
    }
    static KeyPair identity()throws GeneralSecurityException,IOException {
        String alias="VR4ALL.phone.adb";
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if(store.containsAlias(alias))return new KeyPair(store.getCertificate(alias).getPublicKey(),(PrivateKey)store.getKey(alias,null));
        KeyPairGenerator generator=KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_RSA,"AndroidKeyStore");
        generator.initialize(new KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_SIGN)
            .setKeySize(2048).setSignaturePaddings(KeyProperties.SIGNATURE_PADDING_RSA_PKCS1)
            .setDigests(KeyProperties.DIGEST_NONE,KeyProperties.DIGEST_SHA256).build());
        return generator.generateKeyPair();
    }
    private void check()throws IOException {
        if(closed||Thread.currentThread().isInterrupted())throw new InterruptedIOException("Phone scan or transfer stopped.");
    }
    public void read(byte[] data,int count,int timeout)throws IOException {
        int pos=0,zeros=0;
        while(pos<count){
            check();
            int n=connection.bulkTransfer(input,data,pos,count-pos,timeout);
            if(n<0 || (n==0 && ++zeros>3))throw new IOException("Phone disconnected or timed out. Unlock it, approve debugging and retry.");
            pos+=n;
        }
    }
    public void write(byte[] data)throws IOException {
        check();
        if(connection.bulkTransfer(output,data,data.length,10000)!=data.length)throw new IOException("USB connection lost. Reconnect the phone.");
    }
    public synchronized void close(){
        if(!closed){closed=true;connection.releaseInterface(adb);connection.close();}
    }
}
