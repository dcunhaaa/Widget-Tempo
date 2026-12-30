package io.github.dcunhaaa.tempo;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.widget.RemoteViews;

public class Widget extends AppWidgetProvider {
  @Override public void onUpdate(Context c, AppWidgetManager g, int[] ids) {
    for (int i : ids) desenhar(c, g, i); // já, com o que está guardado; a rede vem a seguir
    buscar(c);
  }
  @Override public void onReceive(Context c, Intent i) {
    if (!ATUALIZAR.equals(i.getAction())) { super.onReceive(c, i); return; }
    if (ids(c).length > 0) { desenharTodos(c); buscar(c); }
  }

  static final String ATUALIZAR = "io.github.dcunhaaa.tempo.ATUALIZAR";
  private static final long MIN = 60_000L;

  /** Pede a previsão aqui mesmo, sem esperar pelo JobScheduler, que alguns telemóveis travam. */
  private void buscar(Context c) {
    Atualizar.agendar(c); alarme(c, 5 * MIN); // rede de segurança, caso o processo seja interrompido
    if (System.currentTimeMillis() - Previsao.prefs(c).getLong("obtida", 0) < 20 * MIN) { alarme(c, 30 * MIN); return; }
    PendingResult r = goAsync();
    new Thread(() -> { try { refrescar(c); } finally { if (r != null) r.finish(); } }).start();
  }
  /** Fora da thread principal: pede, redesenha e marca a próxima vez (mais cedo, se falhou). */
  static boolean refrescar(Context c) {
    boolean ok = Previsao.pedir(c); desenharTodos(c); if (ids(c).length > 0) { alarme(c, ok ? 30 * MIN : 5 * MIN); if (!ok) Atualizar.quandoHouverRede(c); } return ok;
  }
  /** Alarme que não acorda o telemóvel: se passar da hora com ele a dormir, dispara assim que o ecrã se liga. */
  static void alarme(Context c, long daquiA) { c.getSystemService(AlarmManager.class).setAndAllowWhileIdle(AlarmManager.RTC, System.currentTimeMillis() + daquiA, pendente(c)); }
  private static PendingIntent pendente(Context c) { return PendingIntent.getBroadcast(c, 1, new Intent(c, Widget.class).setAction(ATUALIZAR), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE); }
  @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager g, int id, Bundle o) { desenhar(c, g, id); }
  @Override public void onDisabled(Context c) { Atualizar.cancelar(c); c.getSystemService(AlarmManager.class).cancel(pendente(c)); }

  static int[] ids(Context c) { return AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c, Widget.class)); }
  static void desenharTodos(Context c) { for (int i : ids(c)) desenhar(c, AppWidgetManager.getInstance(c), i); }

  static void desenhar(Context c, AppWidgetManager g, int id) {
    float dp = c.getResources().getDisplayMetrics().density; Bundle o = g.getAppWidgetOptions(id);
    int w = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0), h = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0); if (w < 40) w = 320; if (h < 40) h = 150;
    RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
    try {
      v.setImageViewBitmap(R.id.imagem, Desenho.pintar(c, Math.min(1200, Math.round(w * dp)), Math.min(1200, Math.round(h * dp)), System.currentTimeMillis()));
      Previsao p = Previsao.agora(c, System.currentTimeMillis()); v.setContentDescription(R.id.imagem, "Covilhã, " + (p.temperatura == null ? "" : p.temperatura + " graus, ") + p.descricao());
    } catch (Exception e) { android.util.Log.e("Tempo", "desenho", e); }
    v.setOnClickPendingIntent(android.R.id.background, PendingIntent.getActivity(c, 0, new Intent(c, Abrir.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
    g.updateAppWidget(id, v);
  }
}
