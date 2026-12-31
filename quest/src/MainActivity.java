package app.vr4all.quest;

import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.text.*;
import android.view.*;
import android.widget.*;
import org.json.*;
import java.io.*;
import java.lang.ref.WeakReference;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

public final class MainActivity extends Activity {
    static final int BG=0xff101216, PANEL=0xff1d2028, TEXT=0xfff5f5fa, MUTED=0xffb2b7c8,
        LILAC=0xffc6adff, GREEN=0xff99e2ba, GOLD=0xffffcf82, BLUE=0xff92cfff;
    private final ExecutorService network=Executors.newFixedThreadPool(4);
    final ExecutorService jobs=Executors.newSingleThreadExecutor();
    private final List<JSONObject> cards=new ArrayList<>();
    private final List<Task> pending=new ArrayList<>();
    private final List<String> issues=new ArrayList<>(), results=new ArrayList<>();
    private final Set<String> installed=new HashSet<>();
    private final ArrayDeque<Task> queue=new ArrayDeque<>();
    private Task active;
    volatile int session=-1;
    private boolean scanning, browsing, pc, waiting, busy;
    private String filter="";
    private TextView caption, status, storage;
    LinearLayout main, content, actions;
    private PhonePanel phones;
    private boolean phoneTab;
    private Button tabPhone;
    private EditText search;
    private ScrollView scroll;
    private Button update, install, tabReady, tabPc;
    private ProgressBar bar;

    static final class Task {
        final JSONObject rule;
        final String title, card;
        final boolean update;
        Releases.Asset asset;
        PhoneAdb phone;
        PhoneGame game;
        boolean mpvr;
        String hint="";
        boolean exportOnly(){return game!=null&&(game.src.export()||mpvr);}
        Task(JSONObject c,JSONObject r,boolean update) {
            card=c.optString("id");
            rule=r;
            title=c.optString("name")+(r.optBoolean("companion")?" · Companion":"");
            this.update=update;
        }
    }
    int dp(int n) { return Math.round(n*getResources().getDisplayMetrics().density); }
    LinearLayout line(boolean column) {
        LinearLayout l=new LinearLayout(this);
        l.setOrientation(column ? LinearLayout.VERTICAL : LinearLayout.HORIZONTAL);
        l.setGravity(Gravity.CENTER_VERTICAL);
        return l;
    }
    GradientDrawable box(int color) {
        GradientDrawable b=new GradientDrawable();
        b.setColor(color); b.setCornerRadius(dp(14));
        return b;
    }
    TextView label(String msg,int size,int color,boolean bold) {
        TextView v=new TextView(this); v.setText(msg); v.setTextColor(color); v.setTextSize(size);
        if(bold)v.setTypeface(Typeface.DEFAULT_BOLD);
        return v;
    }
    void add(LinearLayout parent,View v,int w,int h,float weight,int gap) {
        LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(w<0?w:dp(w),h<0?h:dp(h),weight);
        if(parent.getOrientation()==LinearLayout.HORIZONTAL)p.leftMargin=dp(gap);else p.topMargin=dp(gap);
        parent.addView(v,p);
    }
    Button button(String text,int bg,View.OnClickListener click) {
        Button b=new Button(this);
        b.setAllCaps(false); b.setText(text); b.setTextSize(16); b.setTypeface(Typeface.DEFAULT_BOLD);
        b.setTextColor(bg==PANEL ? TEXT : BG);
        b.setBackground(new android.graphics.drawable.RippleDrawable(android.content.res.ColorStateList.valueOf(0x44ffffff),box(bg),null));
        b.setPadding(dp(14),dp(4),dp(14),dp(4)); b.setOnClickListener(click);
        return b;
    }
    void enabled(Button b,boolean yes) { b.setEnabled(yes); b.setAlpha(yes?1f:.43f); }
    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        InstallResult.owner=new WeakReference<>(this);
        try (InputStream in=getAssets().open("catalog.json"); ByteArrayOutputStream out=new ByteArrayOutputStream()) {
            Policy.copy(in,out,0,null);
            JSONArray data=new JSONArray(out.toString("UTF-8"));
            for(int i=0;i<data.length();i++)cards.add(data.getJSONObject(i));
        } catch(Exception e) { setContentView(label("Unable to read the VR4ALL library.",18,GOLD,true));return; }
        main=line(true); main.setBackgroundColor(BG); main.setPadding(dp(22),dp(16),dp(22),dp(10));
        LinearLayout row=line(false);
        ImageView logo=new ImageView(this);logo.setImageResource(R.drawable.headset);
        add(row,logo,48,48,0,0);
        LinearLayout brand=line(true);
        add(brand,label("VR4ALL",24,TEXT,true),-2,-2,0,0);
        appVersion=Installer.installed(this,getPackageName()).versionName;
        add(brand,label("QUEST   /   "+appVersion,11,LILAC,true),-2,-2,0,0);
        add(row,brand,0,-2,1,10);
        storage=label("",13,MUTED,false);
        add(row,storage,-2,-2,0,8);
        add(main,row,-1,-2,0,0);
        actions=line(true);add(main,actions,-1,-2,0,14);
        status=label("",15,TEXT,true);add(main,status,-1,-2,0,12);
        bar=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);
        bar.setProgressTintList(android.content.res.ColorStateList.valueOf(LILAC));
        add(main,bar,-1,8,0,5);
        scroll=new ScrollView(this);
        content=line(true);
        scroll.addView(content,new ScrollView.LayoutParams(-1,-2));
        add(main,scroll,-1,0,1,5);
        setContentView(main);
        phones=new PhonePanel(this);
        home();scan();
    }
    private void space() {
        storage.setText(String.format(Locale.US,"%.1f GB free",getFilesDir().getUsableSpace()/1e9));
    }
    private void home() {
        if(phoneTab){phones.leave();phoneTab=false;}
        browsing=false; actions.removeAllViews();
        LinearLayout controls=line(false);
        install=button("Install games",PANEL,v->browse());
        update=button("Update all",LILAC,v->begin(new ArrayList<>(pending)));
        add(controls,install,0,64,1,0);add(controls,update,0,64,1,10);
        add(actions,controls,-1,-2,0,0);
        caption=label("",14,MUTED,false);
        add(actions,caption,-1,-2,0,10);
        render();scroll.scrollTo(0,0);
        if(!busy&&selfUpdate!=null)applySelfUpdate();
    }
    private void chooseTab(boolean computer,boolean phone){
        if(phoneTab&&!phone)phones.leave();
        pc=computer;phoneTab=phone;
        search.setVisibility(phone?View.GONE:View.VISIBLE);
        render();scroll.scrollTo(0,0);
        if(!phoneTab)applySelfUpdate();
    }
    private void browse() {
        browsing=true;pc=false;filter="";
        actions.removeAllViews();
        LinearLayout tabs=line(false);
        add(tabs,button("‹ Back",PANEL,v->home()),-2,52,0,0);
        tabReady=button("Ready to install",PANEL,v->chooseTab(false,false));
        tabPc=button("Needs PC",PANEL,v->chooseTab(true,false));
        add(tabs,tabReady,0,52,1.25f,8);
        add(tabs,tabPc,0,52,1,8);
        add(actions,tabs,-1,-2,0,0);
        tabPhone=button("Install from phone   ·   Experimental",PANEL,v->chooseTab(false,true));
        add(actions,tabPhone,-1,48,0,6);
        search=new EditText(this);
        search.setSingleLine();search.setHint("Search games and tools");search.setTextSize(16);
        search.setHintTextColor(MUTED);search.setTextColor(TEXT);
        search.addTextChangedListener(new TextWatcher() {
            public void afterTextChanged(Editable e){filter=e.toString().trim().toLowerCase(Locale.ROOT);render();scroll.scrollTo(0,0);}
            public void beforeTextChanged(CharSequence s,int st,int count,int after){}
            public void onTextChanged(CharSequence s,int st,int before,int count){}
        });
        add(actions,search,-1,48,0,4);
        render();scroll.scrollTo(0,0);
    }
    LinearLayout item(String name,String detail,int color) {
        LinearLayout row=line(false);
        row.setPadding(dp(15),dp(12),dp(15),dp(12));row.setBackground(box(PANEL));
        LinearLayout info=line(true);
        add(info,label(name,17,TEXT,true),-1,-2,0,0);
        add(info,label(detail,14,color,false),-1,-2,0,4);
        add(row,info,0,-2,1,0);
        add(content,row,-1,-2,0,8);
        return row;
    }
    void section(String text) { add(content,label(text,13,BLUE,true),-1,-2,0,14); }
    private boolean has(JSONObject c) {
        JSONArray a=c.optJSONArray("updates"), other=c.optJSONArray("pc");
        for(int i=0;i<a.length();i++)if(!a.optJSONObject(i).optBoolean("companion")&&installed.contains(a.optJSONObject(i).optString("pkg")))return true;
        for(int i=0;i<other.length();i++)if(installed.contains(other.optString(i)))return true;
        return false;
    }
    boolean present(String pkg){return installed.contains(pkg)||Installer.installed(this,pkg)!=null;}
    void render() {
        content.removeAllViews();space();
        bar.setVisibility(scanning||busy?View.VISIBLE:View.GONE);
        if(browsing) {
            tabReady.setTextColor(pc||phoneTab?MUTED:LILAC);tabPc.setTextColor(pc?LILAC:MUTED);
            tabPhone.setTextColor(phoneTab?GOLD:TEXT);
            if(phoneTab){phones.draw();return;}
            section(pc?"NEEDS PC   /   DESKTOP INSTALLS AND CREATOR LINKS":"READY TO INSTALL   /   NO EXTRA FILES");
            int count=0;boolean tools=false;
            for(JSONObject c:cards) {
                if(pc==c.has("install") || !c.optString("name").toLowerCase(Locale.ROOT).contains(filter))continue;
                if(!tools && c.optBoolean("tool")){section("EMULATORS & TOOLS");tools=true;}
                count++;
                if(c.has("purchaseUrl")){
                    LinearLayout row=item(c.optString("name"),"Purchase required",GOLD);
                    Button link=button("Open on Patreon",LILAC,v->{
                        try { startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(c.optString("purchaseUrl")))); }
                        catch(ActivityNotFoundException e){ Toast.makeText(this,"Open Patreon in your browser.",Toast.LENGTH_LONG).show(); }
                    });
                    add(row,link,-2,49,0,8);
                    continue;
                }
                boolean present=has(c);
                String detail=pc?(c.optJSONArray("updates").length()==0 ? "Needs PC for installs and updates" :
                    "Set up on PC first · Quest updates supported"):c.optString("note");
                if(c.optString("id").equals("midnight-club-3-remix-vr"))
                    detail="Build on Windows with an Xbox Remix ISO first. Rebuild v1.1.0 or earlier once before Quest updates.";
                if(c.optString("id").equals("gta4-quest"))
                    detail+="\nBased on GTA IV VR for Quest by Yevhen Dubrovskyi - https://github.com/dubrovskiy-yevhen-stakelogic/gta4-quest";
                if(pc&&(c.optString("id").equals("max-payne-nightmare-vr")||c.optString("id").equals("crazy-taxi-vr")))
                    detail="Also available from phone · Experimental";
                LinearLayout row=item(c.optString("name"),detail,pc?MUTED:BLUE);
                if(present)add(row,label("Installed",14,GREEN,true),-2,-2,0,8);
                else if(!pc){
                    JSONArray options=c.optJSONArray("updates");
                    for(int i=0;i<options.length();i++){
                        JSONObject option=options.optJSONObject(i);
                        if(!c.optString("install").equals(option.optString("id")))continue;
                        Button get=button("Install",LILAC,v->begin(Collections.singletonList(new Task(c,option,false))));
                        enabled(get,!busy);
                        add(row,get,-2,49,0,8);
                    }
                }
            }
            if(count==0)section("No matches");
            return;
        }
        int n=(int)pending.stream().map(t->t.card).distinct().count();
        enabled(update,!scanning && !busy && n>0);
        enabled(install,!busy);
        update.setText(busy?"Installing…":scanning?"Update all":n==0?(issues.isEmpty()?"No updates":"No verified updates"):n==1?"Update 1 game":"Update "+n+" games");
        caption.setText(selfStatus.isEmpty() ? "Install without extra files or update games already on your Quest." : selfStatus);
        if(!results.isEmpty()){
            section("ACTIVITY");
            for(String message:results)add(content,label(message,15,TEXT,false),-1,-2,0,6);
        }
        if(busy) {
            if(active!=null&&active.exportOnly())update.setText("Exporting…");
            if(active!=null)item(active.title,active.game==null?queue.size()+" more in the queue":"Experimental phone transfer · Keep both devices awake.",LILAC);
            if(active!=null&&active.game!=null&&session<0)add(content,button("Cancel transfer",PANEL,v->{
                if(session<0&&active!=null&&active.game!=null)stopPhone();
            }),-1,48,0,8);
            if(!queue.isEmpty())add(content,button("Stop after this app",PANEL,v->{queue.clear();render();}),-1,50,0,10);
            return;
        }
        if(scanning)return;
        if(n>0) {
            section("UPDATES AVAILABLE");
            for(Task t:pending){
                LinearLayout row=item(t.title,t.asset.tag,GREEN);
                add(row,button("Update",LILAC,v->begin(Collections.singletonList(t))),-2,46,0,8);
            }
        }
        if(!issues.isEmpty()){
            section("COULDN’T CHECK");
            for(String issue:issues)add(content,label(issue,14,GOLD,false),-1,-2,0,6);
        }
        add(content,button("Scan again",PANEL,v->scan()),-1,48,0,14);
        section("ON THIS HEADSET");
        for(JSONObject c:cards)if(has(c)){
            boolean direct=false;
            JSONArray arr=c.optJSONArray("updates");
            for(int i=0;i<arr.length();i++)if(installed.contains(arr.optJSONObject(i).optString("pkg")))direct=true;
            item(c.optString("name"),direct?"Quest updates":"Needs PC",direct?BLUE:GOLD);
        }
    }
    private String appVersion, selfStatus="";
    private boolean checkingSelf, foreground;
    private Task selfUpdate;
    private void checkSelf() {
        if(main==null || busy || checkingSelf || selfUpdate!=null)return;
        checkingSelf=true;
        selfStatus="Checking for VR4ALL updates…";
        caption.setText(selfStatus);
        network.execute(()->{
            try {
                JSONObject rule=Releases.selfRule();
                Releases.Asset release=Releases.latest(rule);
                boolean newer=Policy.newAppVersion(appVersion,release.tag);
                JSONObject card=new JSONObject().put("name","VR4ALL Quest "+release.tag).put("id","vr4all-quest");
                Task task=new Task(card,rule,true);
                task.asset=release;
                runOnUiThread(()->{
                    if(isDestroyed()||isFinishing())return;
                    checkingSelf=false;
                    selfStatus="";
                    if(newer)selfUpdate=task;
                    if(!busy && !browsing)render();
                    applySelfUpdate();
                });
            } catch(Exception e) {
                runOnUiThread(()->{
                    if(isDestroyed()||isFinishing())return;
                    checkingSelf=false;
                    selfStatus="Couldn’t check VR4ALL itself. Will retry next time you open it.";
                    if(!busy && !browsing)caption.setText(selfStatus);
                });
            }
        });
    }
    private void applySelfUpdate(){
        // Never replace the process during a game install or a permission dialog.
        if(!foreground || busy || phoneTab || selfUpdate==null || isFinishing() || isDestroyed())return;
        Task task=selfUpdate;
        selfUpdate=null;
        selfStatus="Updating "+task.title+". If Quest closes VR4ALL, open it again from Unknown Sources.";
        begin(Collections.singletonList(task));
    }
    @Override protected void onResume(){
        super.onResume();
        foreground=true;
        applySelfUpdate();
    }
    @Override protected void onPause(){
        foreground=false;
        super.onPause();
    }
    @Override protected void onNewIntent(Intent intent){
        super.onNewIntent(intent);
        if(Intent.ACTION_MAIN.equals(intent.getAction()))checkSelf();
    }
    // Refresh when the user returns to VR4ALL after a game or PC-side install.
    private long backgroundAt;
    @Override protected void onStop(){
        backgroundAt=SystemClock.elapsedRealtime();
        super.onStop();
    }
    @Override protected void onStart(){
        super.onStart();
        checkSelf();
        if(main!=null && backgroundAt!=0 && !busy && !scanning &&
            SystemClock.elapsedRealtime()-backgroundAt>30000)scan();
    }
    private void scan() {
        if(scanning||busy)return;
        rescan=false;
        scanning=true;installed.clear();issues.clear();pending.clear();
        Map<String,Task> todo=new LinkedHashMap<>();
        Set<String> seen=new HashSet<>();
        for(JSONObject c:cards) {
            JSONArray updates=c.optJSONArray("updates"),others=c.optJSONArray("pc");
            for(int i=0;i<updates.length();i++) {
                JSONObject rule=updates.optJSONObject(i);
                String pkg=rule.optString("pkg");
                if(seen.add(pkg)&&Installer.installed(this,pkg)!=null){
                    installed.add(pkg);todo.put(pkg,new Task(c,rule,true));
                }
            }
            for(int i=0;i<others.length();i++){
                String pkg=others.optString(i);
                if(Installer.installed(this,pkg)!=null)installed.add(pkg);
            }
        }
        bar.setIndeterminate(false);bar.setMax(Math.max(1,todo.size()));bar.setProgress(0);
        status.setText("Checking installed apps…");
        render();
        if(todo.isEmpty()){completeScan(0);return;}
        AtomicInteger done=new AtomicInteger();
        for(Task task:todo.values())network.execute(()->{
            boolean newer=false;
            String problem=null;
            try {
                task.asset=Releases.latest(task.rule);
                PackageInfo app=Installer.installed(this,task.rule.optString("pkg"));
                if(app!=null && Installer.needsUpdate(this,app,task.asset)){
                    Installer.checkLibrary(task.rule,app,task.asset);
                    newer=true;
                }
            } catch(Exception e) { problem=error(e); }
            final String issue=problem; final boolean show=newer;
            runOnUiThread(()->{
                if(isDestroyed())return;
                if(issue!=null)issues.add(task.title+" · "+issue);
                if(show)pending.add(task);
                int i=done.incrementAndGet(); bar.setProgress(i);
                if(!busy)status.setText("Checking updates   "+i+" / "+todo.size());
                if(i==todo.size())completeScan(i);
            });
        });
    }
    private void completeScan(int count) {
        scanning=false;
        pending.sort(Comparator.comparing(t->t.title));
        if(!busy)status.setText(count==0?"No apps to check yet. Choose Install games to start.":
            (count-issues.size())+" checked"+(issues.isEmpty()?(pending.isEmpty()?" · Up to date":""):" · "+issues.size()+" couldn’t be checked"));
        render();
        if(rescan && !busy){rescan=false;scan();}
    }
    private boolean rescan;
    private Future<?> phoneWork;
    private void stopPhone(){
        if(active!=null&&active.phone!=null){
            Task stopping=active;
            new Thread(()->PhonePanel.close(stopping.phone),"VR4ALL cancel phone").start();
            if(phoneWork!=null)phoneWork.cancel(true);
            if(!isFinishing()&&!isDestroyed())jobs.execute(()->runOnUiThread(()->{
                if(active==stopping&&session<0)finished(false,"Transfer stopped");
            }));
        }
    }
    void startPhone(PhoneGame game,String title,boolean mpvr,PhoneAdb adb){
        try{
            if(busy||!phoneTab)throw new IOException("Finish the active operation first.");
            JSONObject card=new JSONObject().put("name",title).put("id","phone-"+game.src);
            JSONObject rule=new JSONObject();
            if(game.src==PhoneGame.Source.MAX&&!mpvr){
                for(JSONObject c:cards)if(c.optString("id").equals("max-payne-nightmare-vr")){
                    JSONArray routes=c.getJSONArray("updates");
                    for(int i=0;i<routes.length();i++)if(routes.getJSONObject(i).getString("id").equals("max-payne-nightmare-vr"))rule=routes.getJSONObject(i);
                }
                if(!rule.has("pkg"))throw new IOException("Missing Max Payne release.");
            }else if(game.src==PhoneGame.Source.TAXI)rule.put("pkg","com.baywilly.crazytaxivr");
            Task task=new Task(card,rule,false);
            task.phone=adb;task.game=game;task.mpvr=mpvr;
            begin(Collections.singletonList(task));
        }catch(Exception e){PhonePanel.close(adb);results.clear();results.add(error(e));home();}
    }
    private void begin(List<Task> tasks) {
        if(busy || tasks.isEmpty())return;
        queue.addAll(tasks);busy=true;
        if(!tasks.get(0).card.equals("vr4all-quest"))results.clear();
        home();
        Task first=tasks.get(0);
        boolean onlyFiles=first.exportOnly()||(first.game!=null&&first.game.src==PhoneGame.Source.MAX&&present(first.rule.optString("pkg")));
        if(!onlyFiles&&!getPackageManager().canRequestPackageInstalls()){
            waiting=true;
            status.setText("Allow VR4ALL to install apps, then return here.");
            try {
                startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+getPackageName())),42);
                return;
            } catch(ActivityNotFoundException | SecurityException e){
                // Some Quest builds expose approval only through the system installer.
                waiting=false;
            }
        }
        next();
    }
    @Override protected void onActivityResult(int request,int result,Intent data) {
        super.onActivityResult(request,result,data);
        if(request==42&&waiting){
            waiting=false;
            if(getPackageManager().canRequestPackageInstalls())next();
            else {for(Task t:queue)PhonePanel.close(t.phone);queue.clear();results.add("Install permission wasn’t granted. Use VR4ALL on PC if Quest settings don’t offer it.");next();}
        }
    }
    private void next(){
        active=queue.poll();
        if(active==null){
            busy=false;
            selfStatus="";
            applySelfUpdate();
            if(busy)return;
            if(scanning){rescan=true;status.setText("Finishing scan…");render();} else scan();
            return;
        }
        Task task=active;
        bar.setIndeterminate(true);
        status.setText("Preparing "+task.title+"…");render();
        if(task.game!=null){
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            phoneWork=jobs.submit(()->{
                try(PhoneAdb phone=task.phone;PhoneTransfer transfer=new PhoneTransfer(this,task.game)){
                    transfer.run(task);
                }catch(Exception e){runOnUiThread(()->{if(active==task)finished(false,error(e));});}
            });
            return;
        }
        jobs.execute(()->{
            try {
                if(task.asset==null)task.asset=Releases.latest(task.rule);
                Installer.submit(this,task.rule,task.asset,task.update);
            }catch(Exception e){runOnUiThread(()->finished(false,error(e)));}
        });
    }
    void progress(String msg){runOnUiThread(()->{if(busy)status.setText(msg);});}
    static String error(Exception e){return e.getMessage()==null?e.getClass().getSimpleName():e.getMessage();}
    void finished(boolean ok,String message) {
        if(active==null||isDestroyed())return;
        session=-1;
        results.add((ok?"✓ ":"• ")+active.title+" · "+(message==null?"Installation failed":message));
        if(active.game!=null){
            phoneWork=null;
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            if(!active.hint.isEmpty())results.add(ok?active.hint:"Game files remain in Download. Retry the MP:N installation.");
        }
        if(ok&&active.rule.has("pkg"))installed.add(active.rule.optString("pkg"));
        if("Cancelled".equals(message))queue.clear();
        next();
    }
    void abandon(){
        if(session>=0)try {getPackageManager().getPackageInstaller().abandonSession(session);}catch(Exception ignored){}
        session=-1;
    }
    @Override public void onBackPressed() {
        if(browsing)home();
        else if(busy)new AlertDialog.Builder(this).setTitle("Stop installing?")
            .setMessage("Any completed updates will stay on your headset.")
            .setPositiveButton("Stop and close",(d,i)->{queue.clear();abandon();finish();})
            .setNegativeButton("Keep installing",null).show();
        else super.onBackPressed();
    }
    @Override protected void onDestroy(){
        if(phones!=null)phones.destroy();
        if(active!=null&&active.phone!=null){PhoneAdb current=active.phone;new Thread(()->PhonePanel.close(current),"VR4ALL close active phone").start();}
        for(Task t:queue)PhonePanel.close(t.phone);
        network.shutdownNow(); jobs.shutdownNow();
        if(InstallResult.owner.get()==this)InstallResult.owner.clear();
        super.onDestroy();
    }
}
