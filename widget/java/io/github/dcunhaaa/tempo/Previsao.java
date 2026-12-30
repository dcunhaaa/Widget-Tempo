package io.github.dcunhaaa.tempo;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Locale;

/** Previsão da Open-Meteo: pede, guarda a última e lê a hora atual. */
final class Previsao {
  static final ZoneId FUSO = ZoneId.of("Europe/Lisbon");
  static String endereco = "https://api.open-meteo.com/v1/forecast?latitude=40.2806&longitude=-7.5044&hourly=temperature_2m,weather_code,cloud_cover&daily=sunrise,sunset&timezone=Europe%2FLisbon&forecast_days=3";

  Integer temperatura; int codigo = 1, nuvens = 30; double hora, nascer = 7, por = 19; long obtida;

  static SharedPreferences prefs(Context c) { return c.getSharedPreferences("tempo", Context.MODE_PRIVATE); }

  /** Só para usar fora da thread principal. */
  static synchronized boolean pedir(Context c) {
    long idade = System.currentTimeMillis() - prefs(c).getLong("obtida", 0); if (idade >= 0 && idade < 60_000L) return true; // acabou de ser pedida por outra via
    HttpURLConnection l = null;
    try {
      l = (HttpURLConnection) new URL(endereco).openConnection(); l.setConnectTimeout(4000); l.setReadTimeout(4000);
      if (l.getResponseCode() != 200) return false;
      ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[8192]; int n;
      try (InputStream i = l.getInputStream()) { while ((n = i.read(b)) > 0) o.write(b, 0, n); }
      String s = new String(o.toByteArray(), StandardCharsets.UTF_8);
      if (new JSONObject(s).getJSONObject("hourly").getJSONArray("time").length() == 0) return false;
      prefs(c).edit().putString("json", s).putLong("obtida", System.currentTimeMillis()).commit(); return true;
    } catch (Exception e) { return false; } finally { if (l != null) l.disconnect(); }
  }

  static Previsao agora(Context c, long instante) {
    Previsao p = new Previsao(); ZonedDateTime z = Instant.ofEpochMilli(instante).atZone(FUSO); p.hora = z.getHour() + z.getMinute() / 60.0; p.obtida = prefs(c).getLong("obtida", 0);
    try {
      JSONObject j = new JSONObject(prefs(c).getString("json", "{}")), h = j.getJSONObject("hourly"), d = j.getJSONObject("daily");
      int k = indice(h.getJSONArray("time"), z.format(DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:'00'", Locale.ROOT)));
      if (k >= 0 && !h.getJSONArray("temperature_2m").isNull(k)) {
        p.temperatura = (int) Math.round(h.getJSONArray("temperature_2m").getDouble(k)); p.codigo = h.getJSONArray("weather_code").optInt(k, 1); p.nuvens = h.getJSONArray("cloud_cover").optInt(k, 30);
      }
      int q = indice(d.getJSONArray("time"), z.format(DateTimeFormatter.ISO_LOCAL_DATE)); if (q >= 0) { p.nascer = horas(d.getJSONArray("sunrise").getString(q)); p.por = horas(d.getJSONArray("sunset").getString(q)); }
    } catch (Exception e) { /* ainda não há previsão guardada: fica sem temperatura */ }
    return p;
  }

  private static int indice(JSONArray a, String s) { for (int i = 0; i < a.length(); i++) if (s.equals(a.optString(i))) return i; return -1; }
  private static double horas(String iso) { return Integer.parseInt(iso.substring(11, 13)) + Integer.parseInt(iso.substring(14, 16)) / 60.0; }

  boolean noite() { return hora < nascer || hora >= por; }

  /** Os cenários foram pintados com sol das 7h às 19h: converte a hora real para essa escala. */
  int horaCena() {
    double dia = por - nascer, h;
    if (!noite()) h = 7 + (hora - nascer) / dia * 12; else { double u = (hora - por + 24) % 24; h = 19 + u / (24 - dia) * 12; }
    return (int) Math.floor(h + .5) % 24;
  }

  String cena() {
    int c = codigo;
    if (c == 45 || c == 48) return "nevoeiro";
    if (c >= 71 && c <= 77 || c == 85 || c == 86) return "neve";
    if (c == 65 || c == 67 || c == 82 || c >= 95) return "temporal";
    if (c >= 51) return "chuva";
    return nuvens < 20 ? "limpo" : nuvens < 75 ? "nuvens" : "coberto";
  }

  String descricao() {
    if (temperatura == null) return "Sem previsão";
    switch (codigo) {
      case 0: return noite() ? "Noite limpa" : "Céu limpo"; case 1: return "Pouco nublado"; case 2: return "Parcialmente nublado"; case 3: return "Muito nublado";
      case 45: return "Nevoeiro"; case 48: return "Nevoeiro gelado"; case 51: return "Chuvisco fraco"; case 53: return "Chuvisco"; case 55: return "Chuvisco intenso"; case 56: case 57: return "Chuvisco gelado";
      case 61: return "Chuva fraca"; case 63: return "Chuva"; case 65: return "Chuva forte"; case 66: case 67: return "Chuva gelada"; case 71: return "Neve fraca"; case 73: return "Neve"; case 75: return "Neve forte"; case 77: return "Grãos de neve";
      case 80: return "Aguaceiros fracos"; case 81: return "Aguaceiros"; case 82: return "Aguaceiros fortes"; case 85: case 86: return "Aguaceiros de neve"; case 95: return "Trovoada"; case 96: case 99: return "Trovoada com granizo";
      default: return "";
    }
  }
}
