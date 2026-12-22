package com.mcewen.kettlebellstudio;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Native HTTPS client. Credentials stay out of the WebView, GitHub and backup files. */
final class AiClient {
    interface Callback { void complete(String id, boolean ok, String payload); }
    private static final String ALIAS = "kettlebell-studio-ai-v1";
    private final File file;
    private final Callback callback;
    private volatile String activeId = null;
    private volatile HttpURLConnection activeConnection;
    AiClient(Context context, Callback callback) {
        file = new File(context.getNoBackupFilesDir(), "ai-connection.json");
        this.callback = callback;
    }
    private static String defaultModel(String provider) { return "openai".equals(provider) ? "gpt-6-luna" : "gemini-flash-latest"; }
    private static JSONObject object(String key,Object value) throws Exception { return new JSONObject().put(key,value); }
    private static String read(InputStream in, int limit) throws Exception {
        try (InputStream stream = in; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192]; int n;
            while((n=stream.read(buf))!=-1){out.write(buf,0,n);if(out.size()>limit)throw new Exception("Response was too large.");}
            return new String(out.toByteArray(),StandardCharsets.UTF_8);
        }
    }
    private synchronized JSONObject load(){
        try {if(file.isFile())return new JSONObject(read(new FileInputStream(file),64_000));}
        catch(Exception ignored){}
        return new JSONObject();
    }
    synchronized String config(){
        JSONObject a=load();String p=a.optString("provider","gemini");
        try{return new JSONObject().put("provider",p).put("model",a.optString("model",defaultModel(p))).put("hasKey",a.has("ciphertext")&&a.has("iv")).toString();}
        catch(Exception ex){return "{}";}
    }
    private static SecretKey key() throws Exception{
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");store.load(null);
        java.security.Key existing=store.getKey(ALIAS,null);
        if(existing instanceof SecretKey)return (SecretKey)existing;
        KeyGenerator generator=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256).build());
        return generator.generateKey();
    }
    private static String decrypt(JSONObject a)throws Exception{
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(a.getString("iv"),Base64.NO_WRAP)));
        return new String(c.doFinal(Base64.decode(a.getString("ciphertext"),Base64.NO_WRAP)),StandardCharsets.UTF_8);
    }
    synchronized String save(String provider,String model,String apiKey){
        try{
            if(!"openai".equals(provider)&&!"gemini".equals(provider))throw new IllegalArgumentException("Choose Gemini or OpenAI.");
            model=model==null?"":model.trim();if(model.isEmpty())model=defaultModel(provider);
            if(!model.matches("[A-Za-z0-9_.-]{1,100}"))throw new IllegalArgumentException("Enter a valid model ID.");
            apiKey=apiKey==null?"":apiKey.trim();
            JSONObject old=load(),data=new JSONObject().put("provider",provider).put("model",model);
            if(apiKey.isEmpty()){
                if(!provider.equals(old.optString("provider"))||!old.has("ciphertext"))throw new IllegalArgumentException("Enter the API key for this provider.");
                data.put("iv",old.getString("iv")).put("ciphertext",old.getString("ciphertext"));
            }else{
                if(apiKey.length()<15||apiKey.length()>500||!apiKey.matches("[A-Za-z0-9._/-]+"))throw new IllegalArgumentException("Check that your API key was copied correctly.");
                Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key());
                data.put("iv",Base64.encodeToString(c.getIV(),Base64.NO_WRAP));
                data.put("ciphertext",Base64.encodeToString(c.doFinal(apiKey.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP));
            }
            File tmp=new File(file.getParentFile(),"ai-connection.tmp");
            try(FileOutputStream out=new FileOutputStream(tmp)){out.write(data.toString().getBytes(StandardCharsets.UTF_8));out.getFD().sync();}
            if(!tmp.renameTo(file)){tmp.delete();throw new Exception("Could not save the connection.");}
            return "{\"ok\":true}";
        }catch(IllegalArgumentException ex){return "{\"ok\":false,\"error\":"+JSONObject.quote(ex.getMessage())+"}";}
        catch(Exception ex){return "{\"ok\":false,\"error\":\"Could not securely save the API key on this device.\"}";}
    }
    synchronized void clear(){
        cancel(activeId);file.delete();
        try{KeyStore s=KeyStore.getInstance("AndroidKeyStore");s.load(null);if(s.containsAlias(ALIAS))s.deleteEntry(ALIAS);}catch(Exception ignored){}
    }
    synchronized void cancel(String id){
        if(id!=null&&id.equals(activeId)){
            activeId=null;HttpURLConnection connection=activeConnection;activeConnection=null;
            if(connection!=null)connection.disconnect();
        }
    }
    synchronized void cancelAll(){ cancel(activeId); }
    synchronized void request(String id,String prompt){
        if(id==null||!id.matches("[A-Za-z0-9_-]{1,80}")||prompt==null||prompt.length()>130_000){
            callback.complete(id==null?"":id,false,"Invalid or oversized AI request.");return;
        }
        if(activeId!=null){callback.complete(id,false,"An AI request is already running.");return;}
        JSONObject config=load();
        if(!config.has("ciphertext")){callback.complete(id,false,"Connect an AI provider first.");return;}
        activeId=id;new Thread(()->run(id,prompt,config),"KettlebellAI").start();
    }
    private void finish(String id,boolean ok,String message){
        synchronized(this){if(!id.equals(activeId))return;activeId=null;activeConnection=null;}
        callback.complete(id,ok,message);
    }
    private static String statusError(int code){
        if(code==401||code==403)return "AI provider rejected the key or access. Check the API key, permissions and billing in the provider's account.";
        if(code==404)return "The selected model was not found. Change the model ID in AI connection settings.";
        if(code==429)return "AI usage limit reached. Check the provider quota or try the offline planner.";
        if(code==400||code==422)return "AI provider rejected the request. Check the model ID and try fewer sessions.";
        if(code>=500)return "AI provider is temporarily unavailable. Try again later.";
        return "AI provider returned HTTP "+code+".";
    }
    private void run(String id,String prompt,JSONObject config){
        HttpURLConnection connection=null;
        try{
            String provider=config.getString("provider");
            String model=config.getString("model");
            if(!model.matches("[A-Za-z0-9_.-]{1,100}"))throw new Exception("Invalid model ID.");
            String apiKey=decrypt(config);
            boolean openai="openai".equals(provider);JSONObject body;URL endpoint;
            if(openai){
                endpoint=new URL("https://api.openai.com/v1/responses");
                body=new JSONObject().put("model",model).put("input",prompt)
                        .put("max_output_tokens",10000).put("store",false)
                        .put("text",object("format",object("type","json_object")));
                if("gpt-6-luna".equals(model))body.put("reasoning",object("effort","none"));
            }else if("gemini".equals(provider)){
                endpoint=new URL("https://generativelanguage.googleapis.com/v1beta/models/"+model+":generateContent");
                body=new JSONObject().put("contents",new JSONArray().put(object("parts",new JSONArray().put(object("text",prompt)))))
                        .put("generationConfig",new JSONObject().put("responseMimeType","application/json").put("maxOutputTokens",10000));
            }else throw new Exception("Unknown AI provider.");
            connection=(HttpURLConnection)endpoint.openConnection();
            connection.setInstanceFollowRedirects(false);connection.setConnectTimeout(20000);connection.setReadTimeout(120000);
            connection.setRequestMethod("POST");connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type","application/json");
            connection.setRequestProperty(openai?"Authorization":"x-goog-api-key",openai?"Bearer "+apiKey:apiKey);
            synchronized(this){if(!id.equals(activeId)){connection.disconnect();return;}activeConnection=connection;}
            byte[] bytes=body.toString().getBytes(StandardCharsets.UTF_8);connection.setFixedLengthStreamingMode(bytes.length);
            try(OutputStream out=connection.getOutputStream()){out.write(bytes);}
            int code=connection.getResponseCode();
            if(code<200||code>=300){finish(id,false,statusError(code));return;}
            JSONObject result=new JSONObject(read(connection.getInputStream(),2_000_000));
            StringBuilder json=new StringBuilder();
            if(openai){
                if("incomplete".equals(result.optString("status"))){finish(id,false,"The AI reply was incomplete. Try fewer sessions.");return;}
                JSONArray output=result.optJSONArray("output");
                if(output!=null)for(int i=0;i<output.length();i++){
                    JSONObject item=output.optJSONObject(i);if(item==null)continue;
                    JSONArray content=item.optJSONArray("content");if(content==null)continue;
                    for(int j=0;j<content.length();j++){JSONObject part=content.optJSONObject(j);if(part!=null&&"output_text".equals(part.optString("type")))json.append(part.optString("text"));}
                }
                if(json.length()==0)json.append(result.optString("output_text",""));
            }else{
                JSONArray candidates=result.optJSONArray("candidates");
                if(candidates!=null&&candidates.length()>0){
                    JSONObject candidate=candidates.getJSONObject(0);
                    if("MAX_TOKENS".equals(candidate.optString("finishReason"))){finish(id,false,"The AI reply was too long. Try fewer sessions.");return;}
                    JSONObject content=candidate.optJSONObject("content");
                    JSONArray parts=content==null?null:content.optJSONArray("parts");
                    if(parts!=null)for(int i=0;i<parts.length();i++){JSONObject p=parts.optJSONObject(i);if(p!=null&&!p.optBoolean("thought",false))json.append(p.optString("text",""));}
                }
            }
            if(json.length()==0){finish(id,false,"AI returned no programme. Try rewording the instructions.");return;}
            finish(id,true,json.toString());
        }catch(java.net.SocketTimeoutException e){finish(id,false,"The AI request timed out. Try fewer sessions or generate offline.");}
        catch(java.io.IOException e){finish(id,false,"Could not reach the AI provider. Check your internet connection and try again.");}
        catch(Exception e){finish(id,false,"The AI request or response could not be processed. Check connection settings, then retry.");}
        finally{if(connection!=null)connection.disconnect();}
    }
}
