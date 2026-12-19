package app.vr4all.quest;

import java.io.*;
import java.util.*;
import java.util.zip.Adler32;
import org.tukaani.xz.SingleXZInputStream;

// Decoder for the *pinned* Baywilly v0.1-beta patch only. RFC 3284 default code
// table, xdelta Adler checks and three continuous XZ streams split across windows.
final class TaxiPatch {
    static final String URL="https://github.com/Baywilly/Crazy-Taxi-VR-Standalone/releases/download/v0.1-beta/crazywilly.xdelta";
    static final String SHA="414518a5ff8e1103488ffba0c74a80807df1d61329e5f628a09dcd3d8a8b0025";
    static final int BYTES=251970957;
    private static void require(boolean ok)throws IOException {
        if(!ok)throw new IOException("Crazy Taxi patch mismatch. Use the exact original 6.0-80 APKM.");
    }
    private static int number(DataInput in)throws IOException {
        long value=0;
        for(int i=0;i<5;i++){
            int b=in.readUnsignedByte();
            value=value*128+(b&127);
            require(value<=Integer.MAX_VALUE);
            if(b<128)return (int)value;
        }
        throw new IOException("Invalid patch number.");
    }
    private static final class Window {
        int base,source,length,checksum;
        final int[] start=new int[3],packed=new int[3],size=new int[3];
        Window(RandomAccessFile f)throws IOException {
            int flags=f.readUnsignedByte();
            require(flags==4||flags==5);
            if(flags==5){source=number(f);base=number(f);}
            long end=number(f)+f.getFilePointer();
            length=number(f);
            require(length>0&&length<=8388608&&f.readUnsignedByte()==7);
            for(int k=0;k<3;k++)packed[k]=number(f);
            checksum=f.readInt();
            for(int k=0;k<3;k++){
                long next=f.getFilePointer()+packed[k];
                size[k]=number(f);
                start[k]=(int)f.getFilePointer();
                packed[k]=(int)next-start[k];
                require(size[k]<=8388608&&packed[k]>0&&next<=end);
                f.seek(next);
            }
            require(end==f.getFilePointer()&&end<=f.length());
        }
    }
    private static final class Sections extends InputStream {
        final RandomAccessFile patch;
        final List<Window> windows;
        final int kind;
        int index,offset;
        Sections(RandomAccessFile f,List<Window> list,int k){patch=f;windows=list;kind=k;}
        public int read(byte[] dest,int begin,int count)throws IOException {
            if(count==0)return 0;
            if(index==windows.size())return -1;
            Window w=windows.get(index);
            patch.seek(w.start[kind]+offset);
            int n=Math.min(count,w.packed[kind]-offset);
            patch.readFully(dest,begin,n);
            if((offset+=n)==w.packed[kind]){index++;offset=0;}
            return n;
        }
        public int read()throws IOException {byte[] b=new byte[1];return read(b,0,1)==1?b[0]&255:-1;}
    }
    static void apply(File original,File patch,File result,Policy.Progress progress)throws Exception {
        try(RandomAccessFile src=new RandomAccessFile(original,"r");FileOutputStream out=new FileOutputStream(result)){
            decodePatch(new Source(src),patch,out,progress);
        }
        require(PhoneGame.TAXI_HASH.equals(Policy.sha(result)));
    }
    static void decodePatch(Source source,File patch,OutputStream out,Policy.Progress progress)throws Exception {
        if(patch.length()!=BYTES||!Policy.sha(patch).equals(SHA))throw new IOException("Unknown Crazy Taxi patch.");
        try(RandomAccessFile f=new RandomAccessFile(patch,"r")){
            f.seek(34);
            List<Window> windows=new ArrayList<>();
            while(f.getFilePointer()<f.length())windows.add(new Window(f));
            require(windows.size()==42);
            DataInputStream[] streams=new DataInputStream[3];
            try {
                for(int k=0;k<3;k++)streams[k]=new DataInputStream(new SingleXZInputStream(new BufferedInputStream(new Sections(f,windows,k),65536),16384));
                int i=0;
                for(Window w:windows){
                    if(Thread.currentThread().isInterrupted())throw new InterruptedIOException();
                    byte[][] data=new byte[3][];
                    for(int k=0;k<3;k++){data[k]=new byte[w.size[k]];streams[k].readFully(data[k]);}
                    byte[] target=decode(source,w.base,w.source,w.length,data);
                    Adler32 check=new Adler32();
                    check.update(target);require((int)check.getValue()==w.checksum);
                    out.write(target);
                    if(progress!=null)progress.bytes(++i,windows.size());
                }
            }finally{for(DataInputStream s:streams)if(s!=null)s.close();}
        }
    }
    static class Source {
        private final RandomAccessFile file;
        private final byte[] cache=new byte[1048576];
        private long first=-1,last=-1;
        Source(RandomAccessFile source){file=source;}
        void copy(long pos,byte[] dest,int at,int length)throws IOException {
            while(length>0){
                if(pos<first||pos>=last){
                    file.seek(pos);first=pos;last=pos+file.read(cache);
                    require(last>first);
                }
                int n=(int)Math.min(length,last-pos);
                System.arraycopy(cache,(int)(pos-first),dest,at,n);
                length-=n;pos+=n;at+=n;
            }
        }
    }
    static byte[] decode(Source src,int base,int source,int size,byte[][] sections)throws IOException {
        byte[] out=new byte[size];
        DataInputStream data=new DataInputStream(new ByteArrayInputStream(sections[0]));
        DataInputStream op=new DataInputStream(new ByteArrayInputStream(sections[1]));
        DataInputStream addr=new DataInputStream(new ByteArrayInputStream(sections[2]));
        int[] near=new int[4],same=new int[768];int here=0,slot=0;
        while(op.available()>0){
            int code=op.readUnsignedByte();
            int add=0,copy=0,mode=-1;
            if(code==0){
                int run=number(op);
                require(run>0 && run<=size-here);
                Arrays.fill(out,here,here+run,data.readByte());here+=run;continue;
            }else if(code<=18)add=code==1?number(op):code-1;
            else if(code<=162){
                mode=(code-19)/16;int n=(code-19)%16;
                copy=n==0?number(op):n+3;
            }else if(code<=234){
                mode=(code-163)/12;add=(code-163)%12/3+1;copy=4+(code-163)%3;
            }else if(code<=246){
                mode=6+(code-235)/4;add=(code-235)%4+1;copy=4;
            }else{mode=code-247;copy=4;}
            require(add<=size-here && copy<=size-here-add);
            if(add>0){data.readFully(out,here,add);here+=add;}
            if(mode<0)continue;
            int value=mode>=6?same[(mode-6)*256+addr.readUnsignedByte()]:number(addr);
            int pos=mode==1?source+here-value:mode>=2&&mode<6?near[mode-2]+value:value;
            require(pos>=0&&pos<source+here);
            near[slot++%4]=pos;same[pos%768]=pos;
            if(pos<source){
                require(copy<=source-pos);src.copy((long)base+pos,out,here,copy);
            }else{
                int start=pos-source;
                if(start+copy<=here)System.arraycopy(out,start,out,here,copy);
                else for(int j=0;j<copy;j++)out[here+j]=out[start+j];
            }
            here+=copy;
            if(code>=247){require(here<size);out[here++]=data.readByte();}
        }
        require(here==size&&addr.available()==0&&data.available()==0);
        return out;
    }
}
