package app.vr4all.quest;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import java.util.regex.*;
import javax.net.ssl.HttpsURLConnection;
import org.json.*;

// Resolve only the creator repositories and asset names compiled into the app.
// No headset identifiers or package list are sent to the release providers.
final class Releases {
    static volatile long limitedUntil;
    static class Asset {
        final String url, sha, tag, apkSha;
        final long bytes, code, date, apkBytes;
        Asset(JSONObject rule, String link, String hash, String version, long size, String published) throws Exception {
            boolean known = link.equals(rule.optString("url")) && (hash.isEmpty() || hash.equalsIgnoreCase(rule.getString("sha")));
            url=link;
            sha=known ? rule.getString("sha") : hash.toLowerCase(Locale.ROOT);
            if (!sha.matches("[a-f0-9]{64}")) throw new IOException("No verified checksum for this release. Needs PC.");
            tag=version;
            bytes=known ? rule.getLong("bytes") : size;
            code=known ? rule.optLong("code") : 0;
            String when=known ? rule.optString("published",published) : published;
            date=when.isEmpty() ? 0 : Instant.parse(when).toEpochMilli();
            apkSha=known ? rule.optString("apkSha",sha) : rule.has("zip") ? "" : sha;
            apkBytes=known ? rule.optLong("apkBytes",bytes) : rule.has("zip") ? 0 : bytes;
        }
    }
    static HttpsURLConnection open(String link) throws IOException {
        for(int i=0;i<6;i++) {
            URL url=new URL(link);
            if (!"https".equals(url.getProtocol()) || url.getUserInfo()!=null) throw new IOException("Invalid download URL");
            HttpsURLConnection c=(HttpsURLConnection)url.openConnection();
            c.setConnectTimeout(8500);
            c.setReadTimeout(22000);
            c.setInstanceFollowRedirects(false);
            c.setRequestProperty("User-Agent","VR4ALL-Quest/0.1");
            c.setRequestProperty("Accept-Encoding","identity");
            int status=c.getResponseCode();
            if (status==200) return c;
            String next=c.getHeaderField("Location");
            c.disconnect();
            if (status>=300 && status<400 && next!=null) { link=new URL(url,next).toString(); continue; }
            if ((status==403 || status==429) && url.getHost().equals("api.github.com"))
                limitedUntil=System.currentTimeMillis()+900000;
            throw new IOException("Release server returned HTTP "+status);
        }
        throw new IOException("Too many redirects");
    }
    static String page(String link) throws IOException {
        HttpsURLConnection c=open(link);
        try (InputStream in=c.getInputStream(); ByteArrayOutputStream out=new ByteArrayOutputStream()) {
            byte[] buf=new byte[16384];
            for (int n; (n=in.read(buf))!=-1;) {
                if (out.size()+n>10*1024*1024) throw new IOException("Release index too large");
                out.write(buf,0,n);
            }
            return out.toString("UTF-8");
        } finally { c.disconnect(); }
    }
    static String match(String text,String pattern) {
        Matcher m=Pattern.compile(pattern,Pattern.CASE_INSENSITIVE|Pattern.DOTALL).matcher(text);
        return m.find()?m.group(1):"";
    }
    static boolean safe(String name) {
        return !name.isEmpty() && !name.equals(".") && !name.equals("..") &&
            !name.matches("(?s).*[\\\\/\\x00-\\x1f?#%].*");
    }
    static String encode(String name) throws Exception { return URLEncoder.encode(name,"UTF-8").replace("+","%20"); }
    static String decode(String name) throws Exception { return URLDecoder.decode(name.replace("+","%2B"),"UTF-8"); }
    // Unlike the game catalog, a self update always requires a live digest
    // from this one repository. Its installed certificate is checked again
    // just before committing the Android install session.
    static JSONObject selfRule() throws JSONException {
        return new JSONObject().put("pkg","app.vr4all.quest").put("provider","github")
            .put("repo","vr4all-standalone/vr4all-quest")
            .put("pattern","^VR4ALL-Quest\\.apk$")
            .put("release","\\sv[0-9]{1,9}\\.[0-9]{1,9}\\.[0-9]{1,9}$");
    }
    static Asset latest(JSONObject rule) throws Exception {
        String provider=rule.getString("provider");
        if (provider.equals("project-honeydew-2")) {
            String body=page("https://projecthoneydew.com/");
            String version=match(body,"/downloads/ProjectHoneydew2-([0-9.]+)-quest\\.apk");
            String sha=match(body,"id=\"honeydew2-sha256-quest\"[^>]*>([a-f0-9]{64})");
            if (!version.isEmpty() && !sha.isEmpty()) {
                String link="https://projecthoneydew.com/downloads/ProjectHoneydew2-"+version+"-quest.apk";
                // The site has no publication timestamps. Compare its numbered releases.
                String when=greaterVersion(version,rule.getString("tag")) ? Instant.now().toString() : "";
                return new Asset(rule,link,sha,version,0,when);
            }
            throw new IOException("Honeydew 2 release unavailable");
        }
        String repo=rule.getString("repo");
        Pattern files=Pattern.compile(rule.getString("pattern"),Pattern.CASE_INSENSITIVE);
        Pattern releases=Pattern.compile(rule.optString("release",""),Pattern.CASE_INSENSITIVE);
        if (provider.equals("gitlab")) {
            JSONObject r=new JSONObject(page("https://gitlab.com/api/v4/projects/"+encode(repo)+"/releases/permalink/latest"));
            String tag=r.getString("tag_name");
            JSONArray links=r.getJSONObject("assets").getJSONArray("links");
            for(int i=0;i<links.length();i++){
                JSONObject a=links.getJSONObject(i);
                String name=a.getString("name"),link=a.optString("direct_asset_url");
                if (!safe(tag)||!safe(name)||!files.matcher(name).find()||
                    !link.equals("https://gitlab.com/"+repo+"/-/releases/"+tag+"/downloads/"+name)) continue;
                String sha=match(r.optString("description"),Pattern.quote(name)+"[^\\r\\n]{0,100}?\\b([a-f0-9]{64})\\b");
                return new Asset(rule,link,sha,tag,0,r.optString("released_at"));
            }
            throw new IOException("GitLab APK unavailable");
        }
        String base="https://github.com/"+repo+"/releases";
        if (System.currentTimeMillis()>=limitedUntil) {
            try {
                JSONArray list=new JSONArray(page("https://api.github.com/repos/"+repo+"/releases?per_page=100"));
                Asset newest=null;
                for(int i=0;i<list.length();i++) {
                    JSONObject r=list.getJSONObject(i);
                    String tag=r.getString("tag_name");
                    if (r.optBoolean("draft")||!safe(tag)||!releases.matcher(r.optString("name")+" "+tag).find()) continue;
                    JSONArray assets=r.getJSONArray("assets");
                    for(int j=0;j<assets.length();j++) {
                        JSONObject a=assets.getJSONObject(j);
                        String name=a.getString("name");
                        if(!safe(name)||!files.matcher(name).find())continue;
                        String hash=match(a.optString("digest"),"sha256:([a-f0-9]{64})");
                        Asset current=new Asset(rule,base+"/download/"+encode(tag)+"/"+encode(name),hash,tag,
                            a.optLong("size"),r.getString("published_at"));
                        if(newest==null || current.date>newest.date)newest=current;
                        break;
                    }
                }
                if(newest!=null)return newest;
            } catch (IOException | JSONException unavailable) { /* Public pages also work after GitHub's anonymous API limit. */ }
        }
        for(int n=1;n<=10;n++){
            String index=page(n==1 ? base : base+"?page="+n);
            if(!index.contains("id=\"release-")) index=page(base+"?expanded=true&page="+n);
            Asset hit=fromPage(rule,repo,base,files,releases,index);
            if(hit!=null)return hit;
            if(!index.contains("/releases?page="+(n+1)+"\""))break;
        }
        throw new IOException("No matching release found");
    }
    private static Asset fromPage(JSONObject rule,String repo,String base,Pattern files,Pattern releases,String index) throws Exception {
        Matcher sections=Pattern.compile("(?is)<section\\b[^>]*id=\"release-[^\"]+\"[^>]*>(.*?)</section>").matcher(index);
        while(sections.find()) {
            String section=sections.group(1);
            Matcher title=Pattern.compile("(?i)href=\"/"+Pattern.quote(repo)+"/releases/tag/([^\"]+)\"[^>]*>([^<]*)</a>").matcher(section);
            if(!title.find())continue;
            String tag=decode(title.group(1));
            if(!safe(tag)||!releases.matcher(title.group(2)+" "+tag).find())continue;
            String date=match(section,"<relative-time\\b[^>]*datetime=\"([^\"]+)\"");
            String html=page(base+"/expanded_assets/"+encode(tag));
            Matcher rows=Pattern.compile("(?is)<li\\b[^>]*class=\"[^\"]*Box-row[^\"]*\"[^>]*>(.*?)</li>").matcher(html);
            while(rows.find()) {
                String row=rows.group(1);
                String name=decode(match(row,"href=\"/"+Pattern.quote(repo+"/releases/download/"+encode(tag))+"/([^\"/]+)\""));
                if(!safe(name)||!files.matcher(name).find())continue;
                return new Asset(rule,base+"/download/"+encode(tag)+"/"+encode(name),match(row,"sha256:([a-f0-9]{64})"),tag,0,date);
            }
        }
        return null;
    }
    static boolean greaterVersion(String a,String b) {
        String[] x=a.split("\\."), y=b.split("\\.");
        for(int i=0;i<Math.max(x.length,y.length);i++){
            int cmp=Integer.compare(i<x.length?Integer.parseInt(x[i]):0,i<y.length?Integer.parseInt(y[i]):0);
            if(cmp!=0)return cmp>0;
        }
        return false;
    }
    static void download(Asset a,File dest,Policy.Progress progress) throws Exception {
        HttpsURLConnection conn=open(a.url);
        try (InputStream in=conn.getInputStream(); OutputStream out=new FileOutputStream(dest)) {
            long total=a.bytes>0?a.bytes:conn.getContentLengthLong();
            if (total>Policy.MAX || total*2>dest.getParentFile().getUsableSpace()) throw new IOException("Free up headset storage first");
            Policy.copy(in,out,total,progress);
        } finally { conn.disconnect(); }
        if(!Policy.sha(dest).equals(a.sha))throw new IOException("Checksum mismatch. Download discarded.");
    }
}
