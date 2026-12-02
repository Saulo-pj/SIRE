package pe.sire.nfclab

import android.app.Activity
import android.app.AlertDialog
import android.content.ComponentName
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.nfc.NfcAdapter
import android.nfc.cardemulation.CardEmulation
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.widget.*
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.util.Locale
import java.util.UUID
import java.util.concurrent.Executors

/** University LAN wallet. HCE credential remains separate from account balance. */
class WalletActivity : Activity() {
    private val navy=Color.rgb(16,45,67)
    private val teal=Color.rgb(8,145,126)
    private val muted=Color.rgb(109,136,155)
    private val ui=Handler(Looper.getMainLooper())
    private val worker=Executors.newSingleThreadExecutor()
    private val prefs by lazy { getSharedPreferences("sire_wallet_demo",MODE_PRIVATE) }
    private var origin=""
    private var passengerId="saulo-demo"
    private var screen="Inicio"
    private var hidden=false
    private var busy=false
    private var resumed=false
    private var state=JSONObject()
    private var people=JSONArray()
    private var history=JSONArray()
    private var error=""
    private var filter="Todos"
    private var synced="pendiente"
    private var scrollView:ScrollView?=null
    private var lastScreen=""
    private val session by lazy {WalletSession(this)}
    private var configKnown=false
    private var demoAccess=false
    private var registering=false
    private var firstPin:String?=null
    private var accountDetails=JSONObject()
    private var connectionUi:TextView?=null
    private var errorUi:TextView?=null
    private var errorBox:LinearLayout?=null
    private val actionButtons=mutableListOf<Pair<Button,Boolean>>()
    private fun updateConnectionUi(){
        actionButtons.forEach{(button,enabled)->button.isEnabled=enabled&&!busy;button.alpha=if(button.isEnabled)1f else .5f}
        connectionUi?.apply{text=if(busy)"Consultando servidor…" else "";visibility=if(busy)android.view.View.VISIBLE else android.view.View.GONE}
        errorUi?.text="Sin confirmación: $error"
        errorBox?.visibility=if(error.isBlank())android.view.View.GONE else android.view.View.VISIBLE
    }
    private val adapter by lazy { NfcAdapter.getDefaultAdapter(this) }
    private val poll=object:Runnable { override fun run(){if(resumed){if(screen !in listOf("Perfil","Recargar")&&(!configKnown||demoAccess||session.accessToken!=null))load();ui.postDelayed(this,4000)}} }
    private fun dp(n:Int)=(n*resources.displayMetrics.density).toInt()
    private fun bg(color:Int)=GradientDrawable().apply {setColor(color);cornerRadius=dp(18).toFloat()}
    private fun box(parent:LinearLayout,color:Int=Color.WHITE):LinearLayout {
        val c=LinearLayout(this).apply {orientation=1;setPadding(dp(20),dp(20),dp(20),dp(20));background=bg(color)}
        parent.addView(c,LinearLayout.LayoutParams(-1,-2).apply {topMargin=dp(12);bottomMargin=dp(6)});return c
    }
    private fun text(parent:LinearLayout,value:String,size:Float=14f,color:Int=navy,bold:Boolean=false):TextView {
        val t=TextView(this).apply {text=value;textSize=size;setTextColor(color);setPadding(0,dp(4),0,dp(5));if(bold)setTypeface(null,Typeface.BOLD)}
        parent.addView(t);return t
    }
    private fun button(parent:LinearLayout,label:String,enabled:Boolean=true,action:()->Unit){
        val b=Button(this).apply {text=label;isAllCaps=false;textSize=14f;setTextColor(Color.WHITE);background=bg(navy);isEnabled=enabled&&!busy;alpha=if(isEnabled)1f else .5f;setOnClickListener{action()}}
        actionButtons.add(b to enabled)
        parent.addView(b,LinearLayout.LayoutParams(-1,dp(54)).apply{topMargin=dp(10)})
    }
    private fun field(parent:LinearLayout,label:String,value:String):EditText {
        text(parent,label,12f,muted)
        val f=EditText(this).apply {setSingleLine();setText(value);textSize=15f;setTextColor(navy);background=bg(Color.rgb(239,245,249));setPadding(dp(10),dp(10),dp(10),dp(10))}
        parent.addView(f,LinearLayout.LayoutParams(-1,dp(52)));return f
    }
    private fun money(n:Int)="S/ %.2f".format(Locale.US,n/100.0)
    private fun account():JSONObject {for(i in 0 until people.length()){val p=people.getJSONObject(i);if(p.optString("id")==passengerId)return p};return JSONObject()}
    private fun navigate(value:String){screen=value;render();if(value !in listOf("Perfil","Recargar"))load()}
    private class ApiError(message:String,val code:String):Exception(message)
    private fun request(base:String,path:String,payload:JSONObject?=null,method:String="POST"):String {
        val c=URL(base+path).openConnection() as HttpURLConnection
        c.connectTimeout=4000;c.readTimeout=5000;c.instanceFollowRedirects=false
        val requestToken=session.accessToken
        requestToken?.let{c.setRequestProperty("Authorization","Bearer $it")}
        try{
            if(payload!=null){c.requestMethod=method;c.doOutput=true;c.setRequestProperty("Content-Type","application/json");c.outputStream.use{it.write(payload.toString().toByteArray(Charsets.UTF_8))}}
            val status=c.responseCode
            val result=(if(status in 200..299)c.inputStream else c.errorStream)?.bufferedReader()?.use{it.readText()}?:"{}"
            if(status !in 200..299){if(status==401&&!path.startsWith("/api/auth/")&&requestToken!=null&&session.accessToken==requestToken)session.lock();val e=runCatching{JSONObject(result)}.getOrDefault(JSONObject());throw ApiError(e.optString("error","HTTP $status"),e.optString("code"))}
            return result
        }finally{c.disconnect()}
    }
    private fun load(){
        if(busy)return
        busy=true;updateConnectionUi();val base=origin;val id=passengerId
        worker.execute {try{
            val config=JSONObject(request(base,"/api/client-config"))
            val demo=config.optBoolean("demoAccess",false)
            val token=session.accessToken
            if(!demo&&token==null){ui.post{busy=false;updateConnectionUi();if(!isDestroyed&&origin==base){configKnown=true;demoAccess=false;error="";render()}};return@execute}
            val dashboard=if(demo)null else JSONObject(request(base,"/api/me/dashboard"))
            val a=dashboard?.getJSONObject("state")?:JSONObject(request(base,"/api/local-state"))
            val account=dashboard?.getJSONObject("account")
            val b=if(account!=null)JSONArray().put(account) else JSONArray(request(base,"/api/local-passengers"))
            val c=dashboard?.getJSONArray("history")?:JSONArray(request(base,"/api/local-history?passengerId=$id"))
            ui.post{busy=false;updateConnectionUi();if(!isDestroyed&&base==origin&&id==passengerId&&(demo||token==session.accessToken)){configKnown=true;demoAccess=demo;state=a;people=b;history=c;if(account!=null){accountDetails=account;passengerId=account.getString("id")};error="";synced=java.text.SimpleDateFormat("HH:mm:ss",Locale.ROOT).format(java.util.Date());if(screen !in listOf("Perfil","Recargar"))render() else updateConnectionUi()}}
        }catch(e:Exception){ui.post{busy=false;updateConnectionUi();if(!isDestroyed&&base==origin){error=e.message?:"Sin conexión";if(screen !in listOf("Perfil","Recargar"))render() else updateConnectionUi()}}}}
    }
    private fun operate(path:String,payload:JSONObject,key:String){
        if(busy)return
        busy=true;error="";val base=origin;render()
        worker.execute {try{val result=JSONObject(request(base,path,payload));prefs.edit().remove(key).apply()
            ui.post{busy=false;updateConnectionUi();if(!isDestroyed){AlertDialog.Builder(this).setTitle(if(path.contains("recharges"))"Recarga registrada" else "Pago aprobado").setMessage("${money(result.optInt("amountCents"))}\nSaldo: ${money(result.optInt("balanceCents"))}\nOperación ${result.optString("id")}\nPOS local · sin dinero real").setPositiveButton("Listo",null).show();screen="Inicio";load()}}
        }catch(e:Exception){if(e is ApiError&&e.code in listOf("FARE_CHANGED","INSUFFICIENT_BALANCE","PASSENGER_NOT_FOUND","INVALID_REQUEST"))prefs.edit().remove(key).apply()
            ui.post{busy=false;updateConnectionUi();if(!isDestroyed){error=e.message?:"Operación pendiente; reintenta el mismo pago";render()}}}}
    }
    private fun pay(){
        val key="pay:$origin:$passengerId";val previous=prefs.getString(key,null);val fare=state.optJSONObject("selected")
        if(previous==null&&fare==null)return
        val payload=if(previous!=null)JSONObject(previous) else JSONObject().put("requestId",UUID.randomUUID().toString()).put("passengerId",passengerId).put("selectionId",fare!!.getString("id"))
        AlertDialog.Builder(this).setTitle("Autorizar pago de laboratorio").setMessage("Cuenta ${account().optString("name")}. Beneficio calculado por el servidor. Este pago utiliza HTTP, no NFC.").setNegativeButton("Cancelar",null).setPositiveButton("Autorizar"){_,_->prefs.edit().putString(key,payload.toString()).apply();operate(if(demoAccess)"/api/local-pay" else "/api/me/pay",payload,key)}.show()
    }
    private fun recharge(cents:Int){
        val key="recharge:$origin:$passengerId";val previous=prefs.getString(key,null)
        val payload=if(previous!=null)JSONObject(previous) else JSONObject().put("requestId",UUID.randomUUID().toString()).put("passengerId",passengerId).put("amountCents",cents)
        AlertDialog.Builder(this).setTitle("Recarga simulada").setMessage("Agregar ${money(payload.getInt("amountCents"))}. Sin dinero real.").setNegativeButton("Cancelar",null).setPositiveButton("Confirmar"){_,_->prefs.edit().putString(key,payload.toString()).apply();operate(if(demoAccess)"/api/mock/yape/recharges" else "/api/me/recharges",payload,key)}.show()
    }
    private fun card(parent:LinearLayout){val c=box(parent,navy);text(c,"sire.                         ◉",36f,Color.WHITE,true);text(c,"TARJETA DIGITAL · LABORATORIO",10f,Color.rgb(94,214,194),true);text(c,passengerId,14f,Color.LTGRAY);text(c,account().optString("name","Conectando…"),24f,Color.WHITE,true);text(c,if(account().optString("profile")=="universitario")"PASE UNIVERSITARIO" else "PASE REGULAR",11f,Color.rgb(105,221,200),true)}
    private fun movements(parent:LinearLayout,limit:Int=500){var shown=0;for(i in 0 until history.length()){val x=history.getJSONObject(i);val kind=x.optString("kind");if(filter=="Recargas"&&kind!="recharge"||filter=="Pagos"&&kind!="payment")continue;if(shown++>=limit)break;val c=box(parent);text(c,if(kind=="recharge")"＋ Recarga de laboratorio" else "↗ Pasaje SIRE",15f,navy,true);text(c,(if(kind=="recharge")"+ " else "− ")+money(x.optInt("amountCents")),23f,if(kind=="recharge")teal else navy,true);text(c,x.optString("occurredAt","Sin fecha registrada"),11f,muted);c.setOnClickListener{AlertDialog.Builder(this).setTitle("Comprobante local").setMessage("${x.optString("id")}\nSaldo posterior: ${money(x.optInt("balanceCents"))}\nSin conciliación central").setPositiveButton("Listo",null).show()}};if(shown==0)text(parent,"Todavía no hay movimientos para este filtro.",13f,muted)}
    private fun runAction(job:()->JSONObject,done:(JSONObject)->Unit){
        if(busy)return
        busy=true;error="";render()
        worker.execute{try{val value=job();ui.post{busy=false;updateConnectionUi();if(!isDestroyed){done(value);render()}}}catch(e:Exception){ui.post{busy=false;updateConnectionUi();if(!isDestroyed){error=e.message?:"Error de conexión";render()}}}}
    }
    private fun renderLogin(){
        actionButtons.clear()
        val root=LinearLayout(this).apply{orientation=1;setPadding(dp(24),dp(48),dp(24),dp(24));setBackgroundColor(Color.rgb(239,244,248))}
        val scroll=ScrollView(this);scroll.addView(root)
        text(root,"sire.",46f,navy,true);text(root,"UNA CIUDAD. MUCHAS RUTAS. UN SOLO SIRE.",10f,teal,true)
        val saved=session.remembered(origin)
        val enrollment=session.enrollmentToken
        text(root,if(enrollment!=null){if(firstPin==null)"Crea tu PIN" else "Confirma tu PIN"}else if(saved!=null)"Hola, ${saved.getJSONObject("user").optString("name")}" else if(registering)"Crea tu cuenta" else "Bienvenido a SIRE",29f,navy,true)
        text(root,"Acceso autenticado · saldo de laboratorio",12f,muted)
        if(error.isNotBlank())text(box(root,Color.rgb(255,236,230)),error,13f,Color.rgb(157,65,48))
        if(saved!=null||enrollment!=null){
            val pin=field(root,"PIN personal de seis dígitos","");pin.inputType=18;pin.filters=arrayOf(android.text.InputFilter.LengthFilter(6))
            button(root,if(enrollment!=null)"Continuar" else "Desbloquear"){
                val value=pin.text.toString()
                if(!Regex("\\d{6}").matches(value)){error="Escribe exactamente seis dígitos.";renderLogin()}
                else if(enrollment!=null&&firstPin==null){firstPin=value;renderLogin()}
                else if(enrollment!=null&&firstPin!=value){firstPin=null;error="Los PIN no coinciden.";renderLogin()}
                else {val payload=if(enrollment!=null)JSONObject().put("enrollmentToken",enrollment).put("pin",value) else JSONObject().put("deviceToken",saved!!.getString("deviceToken")).put("pin",value).put("client","mobile")
                    val path=if(enrollment!=null)"/api/auth/setup-pin" else "/api/auth/unlock"
                    runAction({JSONObject(request(origin,path,payload))}){result->session.accept(origin,result);firstPin=null;passengerId=session.user.optString("passengerId","saulo-demo");load()}
                }
            }
            button(root,"Usar otra cuenta / olvidé mi PIN"){session.forget(origin);firstPin=null;error="";renderLogin()}
        }else{
            val name=if(registering)field(root,"Nombre y apellidos","") else null
            val email=field(root,"Correo electrónico","");email.inputType=33
            val password=field(root,"Contraseña","");password.inputType=129
            val phone=if(registering)field(root,"Teléfono","") else null
            val document=if(registering)field(root,"Documento de laboratorio","") else null
            val profile=if(registering)Spinner(this).also{it.adapter=ArrayAdapter(this,android.R.layout.simple_spinner_dropdown_item,listOf("regular","universitario","escolar","conadis"));root.addView(it)} else null
            button(root,if(registering)"Registrar y continuar" else "Iniciar sesión"){
                val credentials=JSONObject().put("email",email.text.toString()).put("password",password.text.toString()).put("client","mobile")
                val registration=if(registering)JSONObject().put("name",name!!.text.toString()).put("email",email.text.toString()).put("password",password.text.toString()).put("phone",phone!!.text.toString()).put("document",document!!.text.toString()).put("requestedProfile",profile!!.selectedItem.toString()) else null
                runAction({if(registration!=null)request(origin,"/api/auth/register",registration);JSONObject(request(origin,"/api/auth/login",credentials))}){value->session.enrollmentToken=value.getString("enrollmentToken");session.user=value.getJSONObject("user");firstPin=null;registering=false}
            }
            button(root,if(registering)"Ya tengo cuenta" else "Crear una cuenta"){registering=!registering;error="";renderLogin()}
        }
        text(root,"No guardamos tu contraseña ni tu PIN. El dispositivo se recuerda cifrado con Android Keystore.",11f,muted)
        button(root,"Configurar conexión POS"){navigate("Perfil")}
        setContentView(scroll)
    }
    private fun renderCard(body:LinearLayout){
        text(body,"Mi tarjeta SIRE",29f,navy,true);card(body)
        val c=box(body);text(c,"Cuenta ${accountDetails.optString("accountId",passengerId)}",14f,navy,true)
        text(c,"NFC: ${if(adapter?.isEnabled==true)"activado" else "desactivado/no disponible"}",13f,teal)
        text(c,"Credencial de laboratorio: ${LabCredential.get(this)}",12f,muted)
        text(c,"Vincula este Android a tu cuenta para probar su firma NFC en el POS. Vincular no descuenta saldo.",12f,muted)
        button(c,"Diagnóstico NFC / HCE"){startActivity(Intent(this,DiagnosticsActivity::class.java))}
        if(demoAccess||session.accessToken==null){text(c,"Para vincular medios, conecta al servidor en modo autenticado e inicia sesión.",13f,muted);return}
        button(c,"Vincular credencial de este Android"){
            val payload=JSONObject().put("credentialId",LabCredential.get(this))
            runAction({
                val account=JSONObject(request(origin,"/api/me/virtual-credentials",payload))
                request(origin,"/api/me/hce-key",JSONObject().put("credentialId",LabCredential.get(this)).put("publicKey",HceKey.publicKey()))
                account
            }){accountDetails=it;Toast.makeText(this,"Credencial y clave NFC vinculadas a tu cuenta",Toast.LENGTH_LONG).show();load()}
        }
        val physical=box(body);text(physical,"Vincular tarjeta física",20f,navy,true)
        text(physical,"Solicita al conductor un código de vinculación tras leer la tarjeta de laboratorio en el POS. Vence en dos minutos.",12f,muted)
        val code=field(physical,"Código de 12 caracteres","")
        button(physical,"Confirmar vinculación"){
            val payload=JSONObject().put("code",code.text.toString().trim())
            runAction({JSONObject(request(origin,"/api/me/cards/claim",payload))}){accountDetails=it;load()}
        }
        for((type,key) in listOf("physical" to "physicalCards","virtual" to "virtualCredentials")){
            val entries=accountDetails.optJSONArray(key)?:JSONArray()
            for(i in 0 until entries.length()){
                val entry=entries.getJSONObject(i);val id=entry.optString(if(type=="physical")"uid" else "id");val status=entry.optString("status")
                val item=box(body);text(item,if(type=="physical")"Tarjeta $id" else "Android $id",14f,navy,true);text(item,if(status=="active")"Activa" else "Bloqueada",12f,teal)
                button(item,if(status=="active")"Bloquear medio" else "Desbloquear medio"){
                    val payload=JSONObject().put("type",type).put("identifier",id).put("status",if(status=="active")"blocked" else "active")
                    runAction({JSONObject(request(origin,"/api/me/credentials",payload,"PATCH"))}){accountDetails=it;load()}
                }
            }
        }
    }
    private fun renderProfile(body:LinearLayout){
        text(body,"Tu SIRE, a tu manera.",27f,navy,true)
        val c=box(body)
        if(demoAccess){
            text(c,"Perfiles de demostración",20f,navy,true);text(c,"Acceso demo habilitado expresamente en el servidor. Cada perfil tiene una cuenta distinta.",12f,muted)
            for(i in 0 until people.length()){val p=people.getJSONObject(i);button(c,"${p.optString("name")} · ${p.optString("profile")}"){passengerId=p.getString("id");prefs.edit().putString("passenger",passengerId).apply();history=JSONArray();navigate("Inicio")}}
        }else{
            text(c,session.user.optString("name",session.remembered(origin)?.optJSONObject("user")?.optString("name")?:"Mi cuenta"),21f,navy,true)
            text(c,session.user.optString("email"),13f,muted)
            if(session.accessToken!=null){button(c,"Bloquear sesión"){session.lock();screen="Inicio";render()}}
            button(c,if(session.accessToken==null)"Iniciar sesión / desbloquear" else "Cambiar cuenta"){
                if(session.accessToken==null){navigate("Inicio")}else{
                    val device=session.remembered(origin)?.optString("deviceToken")
                    runAction({if(device!=null)request(origin,"/api/auth/logout",JSONObject().put("deviceToken",device));JSONObject()}){session.forget(origin);people=JSONArray();history=JSONArray();accountDetails=JSONObject();screen="Inicio"}
                }
            }
        }
        val settings=box(body);text(settings,"Conexión POS",20f,navy,true);text(settings,"Servidor de laboratorio en la misma Wi-Fi. Usa HTTPS si expones datos fuera de esa red.",12f,muted)
        val f=field(settings,"http://IP_DE_TU_PC:3001",origin)
        button(settings,"Guardar y conectar"){
            try{val u=URI(f.text.toString().trim());val p=(u.host?:"").split('.').mapNotNull{it.toIntOrNull()}
                require(u.scheme in listOf("http","https")&&u.rawUserInfo==null&&p.size==4&&p.all{it in 0..255}&&(p[0]==10||(p[0]==172&&p[1] in 16..31)||(p[0]==192&&p[1]==168))){"Usa una IP privada LAN"}
                require(u.port==-1||u.port in 1..65535)
                session.lock();configKnown=false;demoAccess=false;origin="${u.scheme}://${u.host}${if(u.port>=0) ":${u.port}" else ""}"
                prefs.edit().putString("origin",origin).apply();state=JSONObject();people=JSONArray();history=JSONArray();accountDetails=JSONObject();navigate("Inicio")
            }catch(e:Exception){Toast.makeText(this,e.message,Toast.LENGTH_LONG).show()}
        }
        button(settings,"Laboratorio NFC / HCE"){startActivity(Intent(this,DiagnosticsActivity::class.java))}
    }
    private fun render(){
        if(configKnown&&!demoAccess&&session.accessToken==null&&screen!="Perfil"){renderLogin();return}
        actionButtons.clear()
        val oldY=if(lastScreen==screen)scrollView?.scrollY?:0 else 0
        val root=LinearLayout(this).apply{orientation=1;setBackgroundColor(Color.rgb(239,244,248));setPadding(dp(18),dp(18),dp(18),dp(10))}
        root.setOnApplyWindowInsetsListener { v,insets ->
            v.setPadding(dp(18),dp(18)+insets.systemWindowInsetTop,dp(18),dp(10)+insets.systemWindowInsetBottom)
            insets
        }
        val header=LinearLayout(this).apply{orientation=0;gravity=Gravity.CENTER_VERTICAL};root.addView(header)
        val menu=TextView(this).apply{text="☰";textSize=27f;setTextColor(navy);setPadding(dp(5),dp(6),dp(20),dp(6));setOnClickListener{val values=arrayOf("Inicio","Recargar","Tarjeta","Rutas","Historial","Perfil");AlertDialog.Builder(this@WalletActivity).setTitle("Mi SIRE").setItems(values){_,n->navigate(values[n])}.show()}};header.addView(menu)
        val logo=TextView(this).apply{text="sire.";textSize=37f;setTypeface(null,Typeface.BOLD);setTextColor(navy)};header.addView(logo,LinearLayout.LayoutParams(0,-2,1f))
        val avatar=TextView(this).apply{text=account().optString("name","S").take(1);textSize=23f;setTextColor(teal);setPadding(dp(16),dp(8),dp(16),dp(8));background=bg(Color.rgb(218,244,236));setOnClickListener{navigate("Perfil")}};header.addView(avatar)
        val scroll=ScrollView(this);root.addView(scroll,LinearLayout.LayoutParams(-1,0,1f))
        val body=LinearLayout(this).apply{orientation=1;setPadding(0,dp(18),0,dp(20))};scroll.addView(body)
        text(body,"MOVILIDAD PARA TODOS · DEMO UNIVERSITARIA",10f,muted,true)
        errorBox=box(body,Color.rgb(255,236,230));errorUi=text(errorBox!!,"",13f,Color.rgb(157,65,48))
        connectionUi=text(body,"",11f,teal);updateConnectionUi()
        if(screen=="Inicio")button(body,"Abrir mi tarjeta y vincular NFC"){navigate("Tarjeta")}
        when(screen){
            "Inicio"->{text(body,"Hola, ${account().optString("name","viajero")} 👋",29f,navy,true);text(body,"Tu próximo destino empieza con SIRE.",14f,muted);card(body);val b=box(body);text(b,"SALDO DISPONIBLE · PRUEBA",10f,muted,true);text(b,if(hidden)"••••" else if(account().has("balanceCents"))money(account().getInt("balanceCents")) else "—",39f,navy,true).setOnClickListener{hidden=!hidden;render()};text(b,"Toca el saldo para ocultar/mostrar · Consultado $synced",10f,muted);button(body,"＋ Recargar mi SIRE"){navigate("Recargar")};val c=box(body);text(c,"Tu próximo viaje",21f,navy,true);text(c,"PAGO HTTP SIMULADO · NO ES NFC",10f,teal,true);val fare=state.optJSONObject("selected");val base=fare?.optInt("amountCents")?:0;val total=state.optJSONObject("quote")?.optInt("amountCents")?:if(account().optString("profile")=="universitario")(base+1)/2 else base;text(c,if(fare==null)"Esperando tarifa del conductor" else money(total),24f,navy,true);if(fare!=null)text(c,"Base ${money(base)} · Beneficio ${if(total<base)"50%" else "0%"}",12f,muted);val pending=prefs.contains("pay:$origin:$passengerId");button(c,if(pending)"Consultar mismo pago" else "Autorizar pago de prueba",fare!=null||pending){pay()};text(body,"Últimos movimientos",20f,navy,true);movements(body,3)}
            "Tarjeta"->renderCard(body)
            "Recargar"->{text(body,"Un nuevo destino.",29f,navy,true);text(body,"Recargas de laboratorio. Sin dinero real.",14f,muted);val c=box(body);for(n in listOf(500,1000,2000))button(c,"＋ ${money(n)}",account().has("id")){recharge(n)};val f=field(c,"Otro monto en soles","");f.inputType=8194;button(c,"Confirmar otro monto",account().has("id")){val raw=f.text.toString().replace(',','.');if(!Regex("\\d{1,3}(\\.\\d{1,2})?").matches(raw))Toast.makeText(this,"Monto inválido",Toast.LENGTH_SHORT).show() else{val parts=raw.split('.');val n=parts[0].toInt()*100+parts.getOrElse(1){""}.padEnd(2,'0').toInt();if(n in 100..50000)recharge(n) else Toast.makeText(this,"Entre S/ 1 y S/ 500",Toast.LENGTH_SHORT).show()}}}
            "Rutas"->{text(body,"Explora tu ciudad.",29f,navy,true);val c=box(body);val t=state.optJSONObject("tracking")?:JSONObject();text(c,"El Tigrillo · Ruta 1287",22f,navy,true);text(c,if(state.optBoolean("demoMode"))"RECORRIDO DEMOSTRATIVO" else "FUENTE API EL TIGRILLO",10f,teal,true);val j=state.optJSONObject("journey");text(c,if(j?.optString("direction")=="B")"Jicamarca → Profam" else "Profam → Jicamarca",15f);text(c,"Unidad ${j?.optString("plate")?:t.optString("busId","pendiente")}",13f,muted);val timeline=t.optJSONArray("timeline")?:JSONArray();for(i in 0..3){val stop=timeline.optJSONObject(i);val item=box(c,if(i==1)Color.rgb(221,247,239) else Color.rgb(241,246,249));text(item,listOf("Anterior","Actual","Siguiente","Después")[i],10f,teal,true);text(item,stop?.optString("name")?:"Sin datos",15f,navy,true)};if(!t.isNull("error"))text(c,t.optString("error"),12f,muted)}
            "Historial"->{text(body,"Tus movimientos",29f,navy,true);text(body,"Cuenta $passengerId · POS local",12f,muted);button(body,"Filtro: $filter"){val values=arrayOf("Todos","Pagos","Recargas");AlertDialog.Builder(this).setItems(values){_,n->filter=values[n];render()}.show()};movements(body)}
            "Perfil"->renderProfile(body)
        }
        text(body,"Prototipo universitario · saldo simulado · sin conciliación central",10f,muted)
        val nav=LinearLayout(this).apply{orientation=0;gravity=Gravity.CENTER};root.addView(nav)
        for((icon,label) in listOf("⌂" to "Inicio","↗" to "Rutas","▣" to "Tarjeta","≡" to "Historial","○" to "Perfil")){val item=TextView(this).apply{text="$icon\n$label";gravity=Gravity.CENTER;textSize=12f;setTextColor(if(screen==label)teal else muted);setPadding(0,dp(12),0,dp(8));setOnClickListener{navigate(label)}};nav.addView(item,LinearLayout.LayoutParams(0,-2,1f))}
        setContentView(root)
        scrollView=scroll;lastScreen=screen
        scroll.post{scroll.scrollTo(0,oldY)}
    }
    override fun onCreate(savedInstanceState:Bundle?){super.onCreate(savedInstanceState);origin=prefs.getString("origin","http://192.168.1.20:3001")!!;passengerId=prefs.getString("passenger","saulo-demo")!!;screen=savedInstanceState?.getString("screen")?.takeIf{it in listOf("Inicio","Recargar","Tarjeta","Rutas","Historial","Perfil")}?:"Inicio";render()}
    override fun onSaveInstanceState(outState:Bundle){outState.putString("screen",screen);super.onSaveInstanceState(outState)}
    override fun onResume(){super.onResume();resumed=true;if(configKnown&&!demoAccess&&session.accessToken==null)render();adapter?.let{CardEmulation.getInstance(it).setPreferredService(this,ComponentName(this,SireApduService::class.java))};ui.post(poll)}
    override fun onPause(){resumed=false;ui.removeCallbacks(poll);adapter?.let{CardEmulation.getInstance(it).unsetPreferredService(this)};super.onPause()}
    override fun onStop(){if(!demoAccess){session.lock();firstPin=null};super.onStop()}
    override fun onDestroy(){ui.removeCallbacks(poll);worker.shutdown();super.onDestroy()}
}
