package io.github.dcunhaaa.tempo;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Bundle;

/** Toque no widget: abre a PWA instalada; se não estiver instalada, abre-a no navegador. Aproveita para atualizar o widget. */
public class Abrir extends Activity {
  static final Uri APP = Uri.parse("https://dcunhaaa.github.io/Widget-Tempo/");

  @Override protected void onCreate(Bundle b) { super.onCreate(b); Context c = getApplicationContext(); new Thread(() -> Widget.refrescar(c)).start(); abrir(this); finish(); }

  static Intent intencao(Context c) {
    Intent i = new Intent(Intent.ACTION_VIEW, APP).addCategory(Intent.CATEGORY_BROWSABLE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    for (ResolveInfo r : c.getPackageManager().queryIntentActivities(i, PackageManager.MATCH_ALL)) if (r.activityInfo.packageName.contains(".webapk")) { i.setClassName(r.activityInfo.packageName, r.activityInfo.name); break; }
    return i;
  }
  static void abrir(Context c) {
    try { c.startActivity(intencao(c)); } catch (Exception e) {
      try { c.startActivity(new Intent(Intent.ACTION_VIEW, APP).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception f) { android.util.Log.e("Tempo", "abrir", f); }
    }
  }
}
