package app.vr4all.quest;

import android.app.*;
import android.content.*;
import android.hardware.usb.*;
import android.os.Build;
import android.widget.*;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;
import static app.vr4all.quest.PhoneGame.Source.*;
import static app.vr4all.quest.MainActivity.*;

final class PhonePanel {
    private static final String USB="app.vr4all.quest.PHONE_PERMISSION";
    private final MainActivity app;
    private final UsbManager manager;
    private final Map<PhoneGame.Source,PhoneGame> games=new EnumMap<>(PhoneGame.Source.class);
    private volatile PhoneAdb client;
    private volatile int generation;
    private Future<?> scan;
    private UsbDevice device;
    private boolean waiting,checking;
    private String note="";
    private final BroadcastReceiver receiver=new BroadcastReceiver(){
        public void onReceive(Context c,Intent intent){
            if(device==null)return;
            if(USB.equals(intent.getAction())&&waiting)authorization();
            else if(UsbManager.ACTION_USB_DEVICE_DETACHED.equals(intent.getAction()) &&
                    device.equals(intent.getParcelableExtra(UsbManager.EXTRA_DEVICE)))fail("Phone unplugged. Reconnect to scan again.");
        }
    };
    PhonePanel(MainActivity app){
        this.app=app;manager=(UsbManager)app.getSystemService(Context.USB_SERVICE);
        IntentFilter filter=new IntentFilter(USB);filter.addAction(UsbManager.ACTION_USB_DEVICE_DETACHED);
        if(Build.VERSION.SDK_INT>=33)app.registerReceiver(receiver,filter,Context.RECEIVER_NOT_EXPORTED);
        else app.registerReceiver(receiver,filter);
    }
    void destroy(){leave();app.unregisterReceiver(receiver);}
    static void close(PhoneAdb adb){if(adb!=null)try{adb.close();}catch(IOException ignored){}}
    void leave(){
        generation++;checking=false;waiting=false;device=null;
        if(scan!=null)scan.cancel(true);
        scan=null;
        PhoneAdb old=client;client=null;
        if(old!=null)new Thread(()->close(old),"VR4ALL close phone").start();
        games.clear();note="";
    }
    private void fail(String msg){
        leave();note=msg;app.render();
    }
    private void connect(){
        leave();
        try{
            device=PhoneUsb.find(manager);
            if(manager.hasPermission(device)){authorization();return;}
            waiting=true;note="Allow VR4ALL to use the USB device on Quest.";
            app.render();
            int id=generation;
            Intent intent=new Intent(USB).setPackage(app.getPackageName());
            PendingIntent result=PendingIntent.getBroadcast(app,id,intent,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_ONE_SHOT);
            manager.requestPermission(device,result);
            app.content.postDelayed(()->{
                if(generation==id&&waiting)authorization();
            },45000);
        }catch(Exception e){fail(error(e));}
    }
    private void authorization(){
        waiting=false;
        if(device==null||!manager.hasPermission(device)){fail("USB access wasn’t granted. Scan and accept the prompt on Quest.");return;}
        int id=generation;
        UsbDevice phone=device;
        checking=true;note="Unlock your phone and approve USB debugging for this Quest.";
        app.render();
        scan=app.jobs.submit(()->{
            PhoneAdb adb=null;
            try{
                adb=new PhoneAdb(new PhoneUsb(manager,phone));
                if(id!=generation){close(adb);return;}
                client=adb;
                if(id!=generation){close(adb);return;}
                adb.authorize(PhoneUsb.identity());
                app.runOnUiThread(()->{if(id==generation){note="Checking supported games and backup folders…";app.render();}});
                Map<PhoneGame.Source,PhoneGame> found=new EnumMap<>(PhoneGame.Source.class);
                for(PhoneGame.Source src:PhoneGame.Source.values()){
                    if(id!=generation)throw new InterruptedIOException();
                    try{found.put(src,PhoneGame.probe(adb,src));}
                    catch(IOException e){
                        if(e instanceof PhoneAdb.ConnectionError || e instanceof InterruptedIOException)throw e;
                        PhoneGame missing=new PhoneGame(src);missing.message=error(e);found.put(src,missing);
                    }
                }
                app.runOnUiThread(()->{
                    if(id!=generation)return;
                    checking=false;games.putAll(found);
                    note="Phone connected. Keep it unlocked until copying finishes.";
                    app.render();
                });
            }catch(Exception e){
                close(adb);
                app.runOnUiThread(()->{if(id==generation)fail(error(e));});
            }
        });
    }
    void draw(){
        app.add(app.content,app.label("EXPERIMENTAL   ·   Some phones and game versions may not work.",15,GOLD,true),-1,-2,0,7);
        app.add(app.content,app.label("Connect an Android phone with a USB-C data cable. Enable USB debugging on the phone, scan, then approve the prompts on both devices. Use only your own games.",14,MUTED,false),-1,-2,0,6);
        if(!note.isEmpty())app.add(app.content,app.label(note,15,games.isEmpty()?GOLD:GREEN,true),-1,-2,0,10);
        boolean scanning=waiting||checking;
        Button scanButton=app.button(scanning?"Cancel scan":games.isEmpty()?"Scan phone":"Scan again",scanning?GOLD:LILAC,v->{
            if(scanning)fail("Scan stopped.");else connect();
        });
        app.add(app.content,scanButton,-1,48,0,10);
        app.section("INSTALL ON QUEST");
        row(MAX,"Max Payne Mobile 1.7 (64-bit) and its OBB. Finish the import in MP:N.","Install",false);
        row(TAXI,"Original 6.0-80 APKM in phone Download, or an already patched Crazy-Taxi-VR.apk.","Install",false);
        app.section("RESTORE A PERSONAL BUILD");
        row(RESTORED,"Copy your signed VR build’s out folder to Download/VR4ALL/RDR on the phone. A regular mobile install still needs a PC build.","Restore",false);
        app.section("PHONE EXPORT   /   FINISH ON PC");
        app.add(app.content,app.label("These copy verified inputs to Quest Download/VR4ALL. Copy the export folder to your computer for VR4ALL desktop.",14,MUTED,false),-1,-2,0,6);
        row(GTA,"One export for VR and Diorama MR. Both need the audio pack and a desktop build.","Export",false);
        row(RDR,"Version 1.58.63226194. Needs all world and sound packs and a desktop build.","Export",false);
        row(NETFLIX,"Private asset packs aren’t accessible over USB. Include your exported asset-packs folder in phone Download/VR4ALL/RDR.","Export",false);
        row(MAX,"Same Mobile 1.7 files. Only desktop can place them inside mpvr’s app folder.","Export",true);
        app.add(app.content,app.label("Only the selected game is copied. Turn off phone USB debugging when finished.",13,MUTED,false),-1,-2,0,14);
    }
    private void row(PhoneGame.Source src,String detail,String action,boolean mpvr){
        PhoneGame game=games.get(src);
        boolean found=game!=null&&game.message==null;
        boolean installed=(src==TAXI&&app.present("com.baywilly.crazytaxivr"))||
            (src==RESTORED&&(app.present(RDR.pkg)||app.present(NETFLIX.pkg)));
        String title=mpvr?"Max Payne · mpvr":src.title;
        if(src==MAX&&!mpvr&&app.present("com.MPQ.HaveliSkywalker"))action="Copy files";
        if(found)detail+="\n"+PhoneTransfer.gb(game.total)+" to copy · allow "+PhoneTransfer.gb(PhoneTransfer.requiredSpace(game,mpvr))+" free";
        else if(game!=null)detail=game.message;
        LinearLayout row=app.item(title,detail,found?GREEN:game!=null?GOLD:MUTED);
        if(installed)app.add(row,app.label("Installed",14,GREEN,true),-2,-2,0,8);
        else if(found){
            int id=generation;
            String operation=action;
            app.add(row,app.button(action,LILAC,v->{
                String msg=src==RESTORED?"Only restore APKs you built yourself. Android checks the signatures together, but VR4ALL cannot confirm who made your personal build.":
                    src.export()||mpvr?"Copy game files into Quest Download/VR4ALL for use with the desktop installer? This will not install a game.":
                    src==MAX?"Copy the APK and OBB to Quest Download and set up MP:N? The files stay there after import.":
                    "Copy Crazy Taxi and apply the creator’s patch if needed? The original phone file will stay unchanged.";
                new AlertDialog.Builder(app).setTitle(operation+" "+title+"?").setMessage(msg)
                    .setNegativeButton("Cancel",null).setPositiveButton(operation,(dialog,which)->{
                        if(id!=generation||client==null)return;
                        PhoneAdb adb=client;client=null;
                        app.startPhone(game,title,mpvr,adb);
                    }).show();
            }),-2,48,0,8);
        }
    }
}
