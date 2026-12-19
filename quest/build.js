// No Gradle. Cache the pinned XZ jar once for offline builds. Requires JDK 17 and Android SDK build tools.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const sdk=process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
if(!sdk || !process.env.JAVA_HOME) throw Error('Set ANDROID_HOME and JAVA_HOME');
const which=process.platform==='win32'?'.exe':'';
const java=name=>path.join(process.env.JAVA_HOME,'bin',name+which);
const tools=path.join(sdk,'build-tools',process.env.BUILD_TOOLS||'36.0.0');
const android=path.join(sdk,'platforms',process.env.ANDROID_PLATFORM||'android-36.1','android.jar');
const dir=path.join(root,'.cache','quest-build');
fs.mkdirSync(dir,{recursive:true});
const xz=path.join(dir,'xz-1.10.jar');
const digest='95c63c1a55b22dd6453890a419cc1a640f790bbf7d8ae82db1e30aefefb08888';
if(!fs.existsSync(xz)) {
  execFileSync(process.execPath,[path.join(__dirname,'fetch-xz.js'),xz,digest],{stdio:'inherit'});
}
if(crypto.createHash('sha256').update(fs.readFileSync(xz)).digest('hex')!==digest)throw Error('Invalid XZ library');
const out=fs.mkdtempSync(path.join(dir,'work-'));
function run(exe,...args) { execFileSync(exe,args,{cwd:out,stdio:'inherit',windowsHide:true}); }
run(process.execPath,path.join(__dirname,'catalog.js'),out);
fs.mkdirSync(path.join(out,'res/drawable-nodpi'),{recursive:true});
fs.copyFileSync(path.join(root,'desktop/icon.png'),path.join(out,'res/drawable-nodpi/headset.png'));
const aapt=path.join(tools,'aapt2'+which);
run(aapt,'compile','--dir','res','-o','res.zip');
run(aapt,'link','-o','raw.apk','-I',android,'--manifest','AndroidManifest.xml','-A','assets','--java','gen','res.zip');
const sources=fs.readdirSync(path.join(__dirname,'src')).filter(f=>f.endsWith('.java')).map(f=>path.join(__dirname,'src',f));
run(java('javac'),'-encoding','UTF-8','--release','11','-classpath',[android,xz].join(path.delimiter),'-d','classes',...sources,'gen/app/vr4all/quest/R.java');
run(java('javac'),'-encoding','UTF-8','--release','11','-classpath',['classes',xz].join(path.delimiter),'-d','checks',path.join(__dirname,'test/PolicyTest.java'),path.join(__dirname,'test/PhoneTest.java'));
run(java('java'),'-cp',['classes','checks'].join(path.delimiter),'app.vr4all.quest.PolicyTest');
run(java('java'),'-cp',['classes','checks',xz].join(path.delimiter),'app.vr4all.quest.PhoneTest');
run(java('jar'),'cf','classes.jar','-C','classes','.');
run(java('java'),'-cp',path.join(tools,'lib/d8.jar'),'com.android.tools.r8.D8','--min-api','29','--lib',android,'--output',out,'classes.jar',xz);
run(java('jar'),'uf','raw.apk','classes.dex');
run(path.join(tools,'zipalign'+which),'-f','4','raw.apk','aligned.apk');
const signing=path.join(root,'.questdesk','quest-signing');
fs.mkdirSync(signing,{recursive:true,mode:0o700});
const key=path.join(signing,'quest.p12'),pass=path.join(signing,'password');
if(!fs.existsSync(key)){
  if(!process.argv.includes('--create-key'))throw Error('Missing Quest signing identity. Restore it, or use --create-key on the first build only.');
  fs.writeFileSync(pass,crypto.randomBytes(32).toString('hex'),{mode:0o600,flag:'wx'});
  run(java('keytool'),'-genkeypair','-keystore',key,'-storepass:file',pass,'-alias','vr4all','-keyalg','RSA',
    '-keysize','3072','-validity','10950','-dname','CN=VR4ALL Quest');
}
const publish=path.join(root,'dist','quest');
fs.mkdirSync(publish,{recursive:true});
const apk=path.join(publish,'VR4ALL-Quest.apk');
const signer=path.join(tools,'lib/apksigner.jar');
run(java('java'),'-jar',signer,'sign','--ks',key,'--ks-pass','file:'+pass,'--v4-signing-enabled','false','--out',apk,'aligned.apk');
run(java('java'),'-jar',signer,'verify','--verbose','--print-certs',apk);
const sha256=crypto.createHash('sha256').update(fs.readFileSync(apk)).digest('hex');
fs.writeFileSync(path.join(publish,'SHA256SUMS.txt'),sha256+'  VR4ALL-Quest.apk\n');
console.log(apk,sha256);
if(process.argv.includes('--desktop')){
  const version=fs.readFileSync(path.join(out,'AndroidManifest.xml'),'utf8').match(/android:versionName="([0-9.]+)"/)[1];
  fs.writeFileSync(path.join(root,'src/quest-app.json'),JSON.stringify({version,sha256},null,2)+'\n');
  fs.copyFileSync(apk,path.join(root,'src/quest-app.apk'));
}
