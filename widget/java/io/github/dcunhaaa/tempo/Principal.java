package io.github.dcunhaaa.tempo;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Intent;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import org.json.JSONArray;

/** Ecrã da app: pré-visualização, pôr o widget no ecrã principal, escolher a cor. */
public class Principal extends Activity {
  private ImageView vista; private TextView nota; private int[] tons; private Typeface letra;

  @Override protected void onCreate(Bundle b) { super.onCreate(b); }
  @Override protected void onResume() { super.onResume(); montar(); renovar(); } // ao voltar das definições, os botões já resolvidos desaparecem

  private int dp(float v) { return Math.round(v * getResources().getDisplayMetrics().density); }
  private void renovar() { new Thread(() -> { Widget.refrescar(this); runOnUiThread(this::pintar); }).start(); }
  private void pintar() { try { vista.setImageBitmap(Desenho.pintar(this, dp(320), dp(150), System.currentTimeMillis())); } catch (Exception e) { android.util.Log.e("Tempo", "vista", e); } }

  private void montar() {
    try { tons = Desenho.tons(this, Previsao.prefs(this).getInt("cor", 0)); letra = Typeface.createFromAsset(getAssets(), "jersey.ttf"); } catch (Exception e) { throw new RuntimeException(e); }
    LinearLayout l = new LinearLayout(this); l.setOrientation(LinearLayout.VERTICAL); l.setPadding(dp(20), dp(32), dp(20), dp(24)); l.setGravity(Gravity.CENTER_HORIZONTAL);
    vista = new ImageView(this); vista.setAdjustViewBounds(true); vista.setContentDescription("Pré-visualização do widget"); l.addView(vista, new LinearLayout.LayoutParams(dp(320), dp(150)));
    l.addView(botao("Pôr no ecrã principal", v -> fixar()), medida(24)); l.addView(botao("Abrir a app do tempo", v -> Abrir.abrir(this)), medida(10));
    boolean poupa = !getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName()), xiaomi = Build.MANUFACTURER.toLowerCase(java.util.Locale.ROOT).matches("xiaomi|redmi|poco");
    if (poupa || xiaomi) l.addView(texto("Para o widget se atualizar sozinho", 22), medida(24));
    if (poupa) l.addView(botao("Permitir em segundo plano", v -> ir(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName())))), medida(8));
    if (xiaomi) l.addView(botao("Ativar o início automático", v -> ir(new Intent().setClassName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"))), medida(10));
    l.addView(texto("Cor do widget", 22), medida(24));
    LinearLayout f = new LinearLayout(this);
    try { JSONArray cs = Desenho.cores(this); int atual = Previsao.prefs(this).getInt("cor", 0);
      for (int i = 0; i < cs.length(); i++) { int n = i; View q = new View(this); android.graphics.drawable.GradientDrawable g = new android.graphics.drawable.GradientDrawable(); g.setColor(0xFF000000 | cs.getJSONObject(i).getJSONArray("tons").getInt(7)); if (i == atual) g.setStroke(dp(4), tons[12]); q.setBackground(g); q.setContentDescription(cs.getJSONObject(i).getString("nome") + (i == atual ? ", escolhida" : ""));
        q.setOnClickListener(v -> { Previsao.prefs(this).edit().putInt("cor", n).apply(); montar(); Widget.desenharTodos(this); }); LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(0, dp(46), 1); p.setMargins(dp(3), 0, dp(3), 0); f.addView(q, p); }
    } catch (Exception e) { android.util.Log.e("Tempo", "cores", e); }
    l.addView(f, medida(8)); nota = texto("Também pode manter o dedo no ecrã principal, escolher Widgets e procurar «Widget do Tempo». Dados: Open-Meteo.", 18); l.addView(nota, medida(24));
    ScrollView s = new ScrollView(this); s.setBackgroundColor(tons[1]); s.setFillViewport(true); s.addView(l); setContentView(s); getWindow().setStatusBarColor(tons[0]); getWindow().setNavigationBarColor(tons[0]); pintar();
  }
  private LinearLayout.LayoutParams medida(int topo) { LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, -2); p.topMargin = dp(topo); return p; }
  private TextView texto(String s, int t) { TextView v = new TextView(this); v.setText(s); v.setTextSize(t); v.setTypeface(letra); v.setTextColor(tons[10]); return v; }
  private Button botao(String s, View.OnClickListener o) { Button v = new Button(this); v.setText(s); v.setAllCaps(false); v.setTextSize(22); v.setTypeface(letra); v.setTextColor(tons[12]); v.setBackgroundColor(tons[3]); v.setMinHeight(dp(52)); v.setOnClickListener(o); return v; }

  /** Abre um ecrã das definições; se não existir neste telemóvel, abre as informações da app. */
  private void ir(Intent i) { try { startActivity(i); } catch (Exception e) { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))); } }

  private void fixar() {
    AppWidgetManager g = getSystemService(AppWidgetManager.class);
    if (!g.isRequestPinAppWidgetSupported() || !g.requestPinAppWidget(new ComponentName(this, Widget.class), null, null)) nota.setText("Este ecrã principal não aceita o pedido. Mantenha o dedo no ecrã principal, escolha Widgets e procure «Widget do Tempo».");
  }
}
