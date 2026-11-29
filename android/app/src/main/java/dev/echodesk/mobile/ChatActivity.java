package dev.echodesk.mobile;

import android.app.Activity;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.widget.*;
import org.json.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class ChatActivity extends Activity {
    private static final String BASE = "http://127.0.0.1:4321";
    private static final String[] NAMES = {"ChatGPT","Claude","Grok","Gemini"};
    private final ExecutorService pool = Executors.newFixedThreadPool(3);
    private final Map<String,JSONArray> chats = new HashMap<>();
    private final Map<String,String> drafts = new HashMap<>();
    private final Map<String,String> images=new HashMap<>();
    private final Map<String,JSONObject> files=new HashMap<>();
    private static final String[] MODES={"chat","search","research","generate"};
    private Spinner modePicker;
    private LinearLayout conversation;
    private Button attach,historyButton;
    private final Map<String,String> sessions=new HashMap<>(), restoredModels=new HashMap<>();
    private final List<String> models = new ArrayList<>();
    private Spinner provider, model;
    private TextView quota, notice, transcript;
    private ScrollView scroll;
    private EditText draft;
    private Button send, refresh, terminal, clear;
    private String service="chatgpt";
    private boolean busy;
    private int version;
    private int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    private TextView label(String s,int size){
        TextView t=new TextView(this);t.setText(s);t.setTextSize(size);t.setTextColor(Color.rgb(32,62,49));return t;
    }
    private Button button(String s){Button b=new Button(this);b.setText(s);b.setAllCaps(false);return b;}
    private ArrayAdapter<String> options(List<String> values){
        ArrayAdapter<String> a=new ArrayAdapter<>(this,android.R.layout.simple_spinner_item,values);
        a.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);return a;
    }
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        LinearLayout root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(248,249,242));root.setPadding(dp(16),dp(12),dp(16),dp(12));setContentView(root);
        root.setOnApplyWindowInsetsListener((v,i)->{
            int bottom=i.getSystemWindowInsetBottom(),top=i.getSystemWindowInsetTop();
            if(android.os.Build.VERSION.SDK_INT>=30){
                bottom=i.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.ime()).bottom;
                top=i.getInsets(WindowInsets.Type.systemBars()).top;
            }
            v.setPadding(dp(16),dp(12)+top,dp(16),dp(12)+bottom);return i;
        });
        LinearLayout heading=new LinearLayout(this);heading.setGravity(android.view.Gravity.CENTER_VERTICAL);root.addView(heading);
        historyButton=button("歷史對話");heading.addView(historyButton);historyButton.setOnClickListener(v->openHistory());
        TextView title=label("Echo Desk",27);title.setTypeface(null,Typeface.BOLD);heading.addView(title);
        provider=new Spinner(this);provider.setContentDescription("服務供應商");provider.setAdapter(options(Arrays.asList(NAMES)));root.addView(provider);
        model=new Spinner(this);model.setContentDescription("目前模型");root.addView(model);
        HorizontalScrollView toolbar=new HorizontalScrollView(this);root.addView(toolbar);LinearLayout actions=new LinearLayout(this);toolbar.addView(actions);
        refresh=button("更新模型與額度");clear=button("新對話");terminal=button("官方終端");actions.addView(refresh);actions.addView(clear);actions.addView(terminal);
        quota=label("",13);notice=label("",14);root.addView(quota);root.addView(notice);
        scroll=new ScrollView(this);conversation=new LinearLayout(this);conversation.setOrientation(LinearLayout.VERTICAL);scroll.addView(conversation);
        root.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
        modePicker=new Spinner(this);modePicker.setContentDescription("回覆模式");modePicker.setAdapter(options(Arrays.asList("一般對話","網頁搜尋","深度研究","製作圖片")));root.addView(modePicker);
        attach=button("附加檔案");root.addView(attach);attach.setOnClickListener(v->{
            if(files.containsKey(service)||images.containsKey(service)){files.remove(service);images.remove(service);updateAttachment();return;}
            Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
            intent.putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"image/jpeg","image/png","image/webp","application/pdf","text/plain","text/markdown","video/mp4"});startActivityForResult(intent,17);
        });
        draft=new EditText(this);draft.setHint("輸入訊息…");draft.setMaxLines(8);draft.setMinLines(6);root.addView(draft);
        send=button("送出訊息");send.setTextColor(Color.WHITE);send.setBackgroundTintList(ColorStateList.valueOf(Color.rgb(42,89,65)));root.addView(send);
        provider.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener(){
            public void onNothingSelected(AdapterView<?> parent){}
            public void onItemSelected(AdapterView<?> parent,View view,int pos,long row){
                drafts.put(service,draft.getText().toString());service=NAMES[pos].toLowerCase(Locale.ROOT);
                draft.setText(drafts.getOrDefault(service,""));notice.setText("");models.clear();model.setAdapter(options(new ArrayList<>()));render();load(false);
            }
        });
        refresh.setOnClickListener(v->load(true));clear.setOnClickListener(v->{sessions.remove(service);chats.remove(service);render();notice.setText("");});
        send.setOnClickListener(v->sendMessage());
        terminal.setOnClickListener(v->{
            try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(BASE+"/?terminal="+service)));}
            catch(android.content.ActivityNotFoundException e){notice.setText("請以瀏覽器開啟 "+BASE+"/?terminal="+service);}
        });
    }
    private void openHistory(){
        final String historyProvider=service;
        if(historyProvider.equals("claude")){
            try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(BASE+"/?terminal=claude&resume=1")));}
            catch(android.content.ActivityNotFoundException e){notice.setText("請在 Claude Code 終端輸入 /resume。");}
            return;
        }
        LinearLayout panel=new LinearLayout(this);panel.setOrientation(LinearLayout.VERTICAL);panel.setPadding(dp(12),0,dp(12),0);
        EditText term=new EditText(this);term.setSingleLine();term.setHint("搜尋訊息、標題或模型");panel.addView(term);
        LinearLayout controls=new LinearLayout(this);panel.addView(controls);
        Button search=button("搜尋"),previous=button("上一頁"),next=button("下一頁");controls.addView(search);controls.addView(previous);controls.addView(next);
        TextView status=label("",13);panel.addView(status);
        ListView list=new ListView(this);panel.addView(list,new LinearLayout.LayoutParams(-1,0,1));
        android.app.AlertDialog dialog=new android.app.AlertDialog.Builder(this).setTitle(NAMES[provider.getSelectedItemPosition()]+" 歷史對話").setView(panel).setNegativeButton("關閉",null).create();
        class Results {
            int offset,generation;String query="";JSONArray rows=new JSONArray();
            void searchPage(int start){
                int token=++generation;offset=start;previous.setEnabled(false);next.setEnabled(false);list.setEnabled(false);status.setText("讀取中…");
                final String path="/api/sessions?provider="+Uri.encode(historyProvider)+"&q="+Uri.encode(query)+"&offset="+start;
                pool.execute(()->{try{
                    JSONObject data=api(path,null);JSONArray items=data.getJSONArray("items");ArrayList<String> labels=new ArrayList<>();
                    for(int i=0;i<items.length();i++){JSONObject s=items.getJSONObject(i);labels.add(s.getString("title")+"\n"+s.getString("provider")+" · "+s.getString("model")+(s.has("messageCount")?" · "+s.optInt("messageCount")+" 則訊息":""));}
                    runOnUiThread(()->{if(token!=generation||!dialog.isShowing())return;rows=items;list.setAdapter(new ArrayAdapter<>(ChatActivity.this,android.R.layout.simple_list_item_1,labels));list.setEnabled(true);status.setText(items.length()==0?"找不到對話。":"");previous.setEnabled(start>0);next.setEnabled(!data.isNull("next"));});
                }catch(Exception e){runOnUiThread(()->{if(token==generation)status.setText(e.getMessage());});}});
            }
            void open(int index){
                String sid=rows.optJSONObject(index).optString("id");list.setEnabled(false);
                pool.execute(()->{try{
                    JSONObject s=api("/api/sessions/"+sid,null);String key=s.getString("provider");JSONArray messages=s.getJSONArray("messages");
                    runOnUiThread(()->{if(!dialog.isShowing())return;dialog.dismiss();chats.put(key,messages);sessions.put(key,sid);restoredModels.put(key,s.optString("model"));drafts.remove(key);images.remove(key);files.remove(key);
                        if(key.equals(service)){draft.setText("");render();load(false);}else for(int i=0;i<NAMES.length;i++)if(NAMES[i].equalsIgnoreCase(key)){provider.setSelection(i);break;}
                    });
                }catch(Exception e){runOnUiThread(()->{list.setEnabled(true);status.setText(e.getMessage());});}});
            }
        }
        Results results=new Results();
        search.setOnClickListener(v->{results.query=term.getText().toString();results.searchPage(0);});
        previous.setOnClickListener(v->results.searchPage(results.offset-30));next.setOnClickListener(v->results.searchPage(results.offset+30));
        list.setOnItemClickListener((p,v,i,row)->results.open(i));dialog.show();
        android.view.Window window=dialog.getWindow();
        window.setGravity(android.view.Gravity.START);
        window.setLayout(Math.min(dp(360),getResources().getDisplayMetrics().widthPixels),android.view.ViewGroup.LayoutParams.MATCH_PARENT);
        results.searchPage(0);
    }
    private void updateAttachment(){attach.setText(files.containsKey(service)?files.get(service).optString("name")+" · 移除":images.containsKey(service)?"已選圖片 · 移除":"附加檔案");}
    @Override protected void onActivityResult(int request,int result,Intent intent){
        super.onActivityResult(request,result,intent);
        if(request!=17||result!=RESULT_OK||intent==null||intent.getData()==null)return;
        Uri uri=intent.getData();String key=service;
        attach.setEnabled(false);send.setEnabled(false);
        pool.execute(()->{
            try(InputStream in=getContentResolver().openInputStream(uri);ByteArrayOutputStream out=new ByteArrayOutputStream()){
                String type=getContentResolver().getType(uri);
                if(!Arrays.asList("image/jpeg","image/png","image/webp").contains(type)){
                    String name="";
                    try(android.database.Cursor cursor=getContentResolver().query(uri,new String[]{android.provider.OpenableColumns.DISPLAY_NAME},null,null,null)){if(cursor!=null&&cursor.moveToFirst())name=cursor.getString(0);}
                    if(!name.toLowerCase(Locale.ROOT).matches(".+\\.(pdf|txt|md|mp4)"))throw new IOException("支援 PDF、TXT、MD 與 MP4。");
                    JSONObject file=upload(name,in);
                    runOnUiThread(()->{files.put(key,file);images.remove(key);updateAttachment();});
                    return;
                }
                byte[] buf=new byte[8192];int n;
                while((n=in.read(buf))!=-1){if(out.size()+n>4*1024*1024)throw new IOException("每張圖片上限 4 MiB。");out.write(buf,0,n);}
                String image="data:"+type+";base64,"+android.util.Base64.encodeToString(out.toByteArray(),android.util.Base64.NO_WRAP);
                runOnUiThread(()->{files.remove(key);images.put(key,image);updateAttachment();});
            }catch(Exception e){runOnUiThread(()->notice.setText(e.getMessage()));}
            finally{runOnUiThread(()->{attach.setEnabled(!busy);send.setEnabled(!busy&&!models.isEmpty());});}
        });
    }
    private JSONObject upload(String name,InputStream in)throws Exception{
        HttpURLConnection c=(HttpURLConnection)new URL(BASE+"/api/files?name="+Uri.encode(name)).openConnection();
        try{
            c.setRequestMethod("POST");c.setDoOutput(true);c.setConnectTimeout(5000);c.setReadTimeout(90000);
            c.setChunkedStreamingMode(65536);c.setRequestProperty("Content-Type","application/octet-stream");
            long limit=(name.toLowerCase(Locale.ROOT).endsWith(".mp4")?64L:16L)*1024*1024,total=0;
            try(OutputStream out=c.getOutputStream()){byte[] buf=new byte[65536];int n;while((n=in.read(buf))!=-1){total+=n;if(total>limit)throw new IOException("檔案超過大小上限。");out.write(buf,0,n);}}
            int status=c.getResponseCode();try(BufferedReader reader=new BufferedReader(new InputStreamReader(status>=400?c.getErrorStream():c.getInputStream(),StandardCharsets.UTF_8))){
                JSONObject data=new JSONObject(reader.readLine());if(status>=400)throw new IOException(data.optString("error"));return data;
            }
        }finally{c.disconnect();}
    }
    private void addChatImage(String image,String name){
        ImageView thumbnail=new ImageView(this);
        thumbnail.setAdjustViewBounds(true);thumbnail.setMaxHeight(dp(220));
        thumbnail.setContentDescription("放大預覽："+name);thumbnail.setFocusable(true);
        conversation.addView(thumbnail);
        pool.execute(()->{
            try{
                byte[] bytes;
                if(image.startsWith("data:image/")){
                    bytes=android.util.Base64.decode(image.substring(image.indexOf(',')+1),android.util.Base64.DEFAULT);
                }else{
                    try(InputStream in=new URL(image).openStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                        byte[] chunk=new byte[8192];int n;
                        while((n=in.read(chunk))!=-1)out.write(chunk,0,n);
                        bytes=out.toByteArray();
                    }
                }
                android.graphics.BitmapFactory.Options opts=new android.graphics.BitmapFactory.Options();
                opts.inJustDecodeBounds=true;
                android.graphics.BitmapFactory.decodeByteArray(bytes,0,bytes.length,opts);
                opts.inSampleSize=1;
                while(Math.max(opts.outWidth,opts.outHeight)/opts.inSampleSize>2048)opts.inSampleSize*=2;
                opts.inJustDecodeBounds=false;
                android.graphics.Bitmap bitmap=android.graphics.BitmapFactory.decodeByteArray(bytes,0,bytes.length,opts);
                if(bitmap==null)return;
                runOnUiThread(()->{
                    thumbnail.setImageBitmap(bitmap);
                    thumbnail.setOnClickListener(v->{
                        ImageView full=new ImageView(this);full.setImageBitmap(bitmap);
                        full.setScaleType(ImageView.ScaleType.FIT_CENTER);full.setContentDescription(name);
                        android.app.AlertDialog viewer=new android.app.AlertDialog.Builder(this).setTitle(name)
                            .setView(full).setPositiveButton("關閉",null).show();
                        viewer.getWindow().setLayout(-1,-1);
                    });
                });
            }catch(IOException|IllegalArgumentException ignored){}
        });
    }
    private void render(){
        updateAttachment();
        JSONArray chat=chats.get(service);conversation.removeAllViews();
        if(chat!=null)for(int i=0;i<chat.length();i++){
            JSONObject m=chat.optJSONObject(i);
            StringBuilder text=new StringBuilder();text.append("user".equals(m.optString("role"))?"你":provider.getSelectedItem()).append("\n").append(m.optString("content")).append("\n\n");
            JSONArray sources=m.optJSONArray("sources");
            if(sources!=null)for(int j=0;j<sources.length();j++){JSONObject source=sources.optJSONObject(j);if(source!=null)text.append(source.optString("title")).append("\n").append(source.optString("url")).append("\n");}
            TextView bubble=label(text.toString(),16);bubble.setTextIsSelectable(true);android.text.util.Linkify.addLinks(bubble,android.text.util.Linkify.WEB_URLS);conversation.addView(bubble);
            if(!m.isNull("image"))addChatImage(m.optString("image"),"已送出的圖片");
            JSONObject f=m.optJSONObject("file");if(f!=null){
                String link=BASE+"/api/files/"+Uri.encode(f.optString("id"));
                if(f.optString("id").endsWith(".png"))addChatImage(link,f.optString("name"));
                Button fileButton=button("開啟 "+f.optString("name"));fileButton.setOnClickListener(v->startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(link))));conversation.addView(fileButton);
            }
        }
        scroll.post(()->scroll.fullScroll(View.FOCUS_DOWN));
    }
    private JSONObject api(String path,JSONObject body)throws Exception{
        HttpURLConnection c=(HttpURLConnection)new URL(BASE+path).openConnection();
        try{
            c.setConnectTimeout(5000);c.setReadTimeout(2000000);
            if(body!=null){
                c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");
                try(OutputStream out=c.getOutputStream()){out.write(body.toString().getBytes(StandardCharsets.UTF_8));}
            }
            int code=c.getResponseCode();
            try(BufferedReader r=new BufferedReader(new InputStreamReader(code>=400?c.getErrorStream():c.getInputStream(),StandardCharsets.UTF_8))){
                StringBuilder s=new StringBuilder();String line;while((line=r.readLine())!=null)s.append(line);
                JSONObject result=new JSONObject(s.toString());if(code>=400)throw new IOException(result.optString("error","請求失敗"));return result;
            }
        }catch(ConnectException e){throw new IOException("無法連線。請啟動電腦後端，並執行 adb reverse tcp:4321 tcp:4321。");}
        finally{c.disconnect();}
    }
    private void load(boolean force){
        final int rev=++version;final String key=service;
        boolean claude=key.equals("claude");modePicker.setVisibility(key.equals("chatgpt")?View.VISIBLE:View.GONE);
        terminal.setVisibility(claude||key.equals("grok")?View.VISIBLE:View.GONE);terminal.setText(claude?"Claude Code":"查額度");
        for(View v:new View[]{model,draft,send,attach})v.setVisibility(claude?View.GONE:View.VISIBLE);
        refresh.setEnabled(false);send.setEnabled(false);quota.setText("正在讀取訂閱資料…");
        int pos=model.getSelectedItemPosition();
        String previous=restoredModels.containsKey(key)?restoredModels.remove(key):pos>=0&&pos<models.size()?models.get(pos):"";
        pool.execute(()->{
            try{
                JSONObject data=api("/api/providers/"+key+(force?"?refresh=1":""),null);
                JSONArray entries=data.getJSONArray("models"),limits=data.getJSONArray("quotas");
                ArrayList<String> ids=new ArrayList<>(),labels=new ArrayList<>();
                for(int i=0;i<entries.length();i++){JSONObject m=entries.getJSONObject(i);ids.add(m.getString("id"));labels.add(m.getString("label"));}
                StringJoiner usage=new StringJoiner("\n");
                for(int i=0;i<limits.length();i++){
                    JSONObject q=limits.getJSONObject(i);String reset=q.optString("reset","");
                    String t="";if(!reset.isEmpty()&&!reset.equals("null"))t=" · "+DateTimeFormatter.ofPattern("MM/dd HH:mm").withZone(ZoneId.systemDefault()).format(Instant.parse(reset))+" 重置";
                    usage.add(q.getString("label")+" 剩餘 "+q.getString("remaining")+"%"+t);
                }
                String description=limits.length()>0?usage.toString():data.optString("detail");
                if(!data.optBoolean("ready"))description+="\n主機登入指令　"+data.optString("login");
                final String display=description;
                runOnUiThread(()->{if(rev!=version||isDestroyed())return;
                    models.clear();models.addAll(ids);model.setAdapter(options(labels));model.setSelection(Math.max(0,ids.indexOf(previous)));
                    quota.setText(display);refresh.setEnabled(!busy);send.setEnabled(!busy&&!ids.isEmpty());
                });
            }catch(Exception e){runOnUiThread(()->{if(rev==version&&!isDestroyed()){quota.setText(e.getMessage());refresh.setEnabled(!busy);send.setEnabled(false);}});}
        });
    }
    private void sendMessage(){
        int pos=model.getSelectedItemPosition();String text=draft.getText().toString().trim();
        String image=images.get(service);JSONObject file=files.get(service);String mode=service.equals("chatgpt")?MODES[modePicker.getSelectedItemPosition()]:"chat";
        if(busy||(text.isEmpty()&&image==null&&file==null)||pos<0||pos>=models.size())return;
        final String key=service,selected=models.get(pos),sid=sessions.computeIfAbsent(service,k->UUID.randomUUID().toString());final JSONArray history=chats.getOrDefault(key,new JSONArray());
        busy=true;for(View v:new View[]{modePicker,historyButton,attach,draft,clear,refresh,send,provider,model})v.setEnabled(false);notice.setText("等待回覆…");
        pool.execute(()->{
            String failure="";JSONArray updated=null;
            try{
                JSONArray messages=new JSONArray();for(int i=0;i<history.length();i++)messages.put(history.get(i));
                messages.put(new JSONObject().put("role","user").put("content",text).put("image",image).put("file",file).put("mode",mode));
                JSONObject data=api("/api/chat",new JSONObject().put("sessionId",sid).put("provider",key).put("model",selected).put("messages",messages));
                updated=messages.put(data.getJSONObject("message"));
            }catch(Exception e){failure=e.getMessage();}
            final JSONArray done=updated;final String error=failure;
            runOnUiThread(()->{if(isDestroyed())return;
                if(done!=null){chats.put(key,done);images.remove(key);files.remove(key);draft.setText("");render();}
                busy=false;for(View v:new View[]{modePicker,historyButton,attach,draft,clear,provider,model})v.setEnabled(true);notice.setText(error);load(true);
            });
        });
    }
    @Override public void onDestroy(){version++;pool.shutdownNow();super.onDestroy();}
}
