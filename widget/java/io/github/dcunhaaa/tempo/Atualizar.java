package io.github.dcunhaaa.tempo;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;

/** Vai buscar a previsão quando há rede: logo que é preciso e depois a cada 30 minutos. */
public class Atualizar extends JobService {
  private static final int JA = 1, PERIODICO = 2;

  static void agendar(Context c, boolean soSeAntiga) {
    JobScheduler s = c.getSystemService(JobScheduler.class); ComponentName n = new ComponentName(c, Atualizar.class);
    if (s.getPendingJob(PERIODICO) == null) s.schedule(new JobInfo.Builder(PERIODICO, n).setPeriodic(30 * 60_000L).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).build());
    if (!soSeAntiga || System.currentTimeMillis() - Previsao.prefs(c).getLong("obtida", 0) > 20 * 60_000L) s.schedule(new JobInfo.Builder(JA, n).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).build());
  }
  static void cancelar(Context c) { c.getSystemService(JobScheduler.class).cancelAll(); }

  @Override public boolean onStartJob(JobParameters p) {
    new Thread(() -> { boolean ok = Previsao.pedir(this); Widget.desenharTodos(this); jobFinished(p, !ok && p.getJobId() == JA); }).start(); return true;
  }
  @Override public boolean onStopJob(JobParameters p) { return p.getJobId() == JA; }
}
