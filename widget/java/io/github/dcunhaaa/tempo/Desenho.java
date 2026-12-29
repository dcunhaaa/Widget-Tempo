package io.github.dcunhaaa.tempo;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Typeface;
import org.json.JSONArray;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.format.DateTimeFormatter;

/** Desenha o widget inteiro num bitmap: cenário com píxeis inteiros, cor escolhida e texto. */
final class Desenho {
  private static final long ANTIGA = 3 * 3600_000L;

  static JSONArray cores(Context c) throws Exception {
    try (InputStream i = c.getAssets().open("cores.json")) { ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[4096]; int n; while ((n = i.read(b)) > 0) o.write(b, 0, n); return new JSONArray(new String(o.toByteArray(), StandardCharsets.UTF_8)); }
  }
  static int[] tons(Context c, int cor) throws Exception {
    JSONArray t = cores(c).getJSONObject(cor).getJSONArray("tons"); int[] r = new int[t.length()]; for (int i = 0; i < r.length; i++) r[i] = 0xFF000000 | t.getInt(i); return r;
  }

  static Bitmap pintar(Context c, int w, int h, long agora) throws Exception {
    Previsao p = Previsao.agora(c, agora); int[] tons = tons(c, Previsao.prefs(c).getInt("cor", 0));
    float dp = c.getResources().getDisplayMetrics().density;
    Bitmap cena; try (InputStream i = c.getAssets().open("c/" + p.cena() + "_" + p.horaCena() + ".png")) { cena = BitmapFactory.decodeStream(i); }
    int W = cena.getWidth(), H = cena.getHeight(); int[] px = new int[W * H]; cena.getPixels(px, 0, W, 0, 0, W, H);
    for (int i = 0; i < px.length; i++) px[i] = tons[Math.min(tons.length - 1, ((px[i] & 255) + 10) / 20)];
    cena = Bitmap.createBitmap(px, W, H, Bitmap.Config.ARGB_8888);
    // escala inteira: mostra pelo menos ~150 linhas (do céu por cima da igreja ao rio) e enche sempre o widget
    int e = Math.max(1, Math.min(h / 150, w / 130)); e = Math.max(e, Math.max((w + W - 1) / W, (h + H - 1) / H));
    int cw = Math.min(W, (w + e - 1) / e), ch = Math.min(H, (h + e - 1) / e), x0 = Math.max(0, Math.min(W - cw, 156 - cw / 2)), base = Math.min(H, Math.max(ch, 198 + Math.max(0, ch - 130) / 3)), y0 = base - ch;
    Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888); Canvas k = new Canvas(b); Path borda = new Path(); borda.addRoundRect(new RectF(0, 0, w, h), 20 * dp, 20 * dp, Path.Direction.CW); k.clipPath(borda);
    Paint liso = new Paint(); liso.setFilterBitmap(false); liso.setAntiAlias(false); k.drawBitmap(cena, new Rect(x0, y0, x0 + cw, y0 + ch), new Rect(0, 0, cw * e, ch * e), liso);

    Paint t = new Paint(); t.setTypeface(Typeface.createFromAsset(c.getAssets(), "jersey.ttf")); t.setAntiAlias(true);
    int claro = tons[tons.length - 1], escuro = tons[0]; float m = 14 * dp, linha = Math.max(1.5f * dp, e * .75f);
    String temp = (p.temperatura == null ? "--" : String.valueOf(p.temperatura).replace('-', '\u2212')) + "°", desc = p.descricao();
    if (p.temperatura != null && agora - p.obtida > ANTIGA) desc += " · obtida às " + Instant.ofEpochMilli(p.obtida).atZone(Previsao.FUSO).format(DateTimeFormatter.ofPattern("HH:mm"));
    float altT = Math.max(38 * dp, Math.min(84 * dp, h * .5f)), altD = Math.max(17 * dp, Math.min(25 * dp, h * .15f));
    t.setTextSize(altT); Rect r = new Rect(); t.getTextBounds("8", 0, 1, r); float larg = t.measureText(temp), y = m - r.top;
    boolean aoLado = h < 100 * dp || w - 2 * m - larg - 12 * dp > 150 * dp; // largo: descrição à direita; estreito: por baixo
    if (h < 90 * dp) y = (h - r.top) / 2f;
    texto(k, t, temp, m - r.left, y, claro, escuro, linha * 1.4f);
    t.setTextSize(altD); float x = aoLado ? m + larg + 12 * dp : m, livre = w - x - (w < 150 * dp ? 6 * dp : m);
    for (String s : desc.split(" ")) while (altD > 9 * dp && t.measureText(s) > livre) t.setTextSize(altD *= .95f); // a palavra mais comprida tem de caber
    float passo = altD * .95f; Rect d = new Rect(); t.getTextBounds("P", 0, 1, d); float yy = aoLado ? y + r.top - d.top : y + 8 * dp - d.top;
    String resto = desc; for (int n = 0; n < 3 && !resto.isEmpty() && yy < h - 4 * dp; n++) {
      String l = resto; while (t.measureText(l) > livre && l.lastIndexOf(' ') > 0) l = l.substring(0, l.lastIndexOf(' '));
      resto = resto.substring(l.length()).trim(); texto(k, t, l, x, yy, claro, escuro, linha); yy += passo;
    }
    return b;
  }

  private static void texto(Canvas k, Paint t, String s, float x, float y, int claro, int escuro, float g) {
    t.setStyle(Paint.Style.STROKE); t.setStrokeWidth(2 * g); t.setStrokeJoin(Paint.Join.MITER); t.setColor(escuro); k.drawText(s, x, y, t); k.drawText(s, x, y + g * .8f, t); t.setStyle(Paint.Style.FILL); t.setColor(claro); k.drawText(s, x, y, t);
  }
}
