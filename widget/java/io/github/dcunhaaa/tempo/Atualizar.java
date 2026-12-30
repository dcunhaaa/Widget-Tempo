package io.github.dcunhaaa.tempo;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;

/** Vai buscar a previsão quando há rede: a cada 30 minutos e, se um pedido falhar, logo que a rede volte. */
public class Atualizar extends JobService {
  private static final int JA = 1, PERIODICO = 2;

  static void agendar(Context c) {
    JobScheduler s = c.getSystemService(JobScheduler.class); ComponentName n = new ComponentName(c, Atualizar.class);
    if (s.getPendingJob(PERIODICO) == null) s.schedule(new JobInfo.Builder(PERIODICO, n).setPeriodic(30 * 60_000L).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).build());
  }
  static void quandoHouverRede(Context c) {
    JobScheduler s = c.getSystemService(JobScheduler.class);
    if (s.getPendingJob(JA) == null) s.schedule(new JobInfo.Builder(JA, new ComponentName(c, Atualizar.class)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).build());
  }
  static void cancelar(Context c) { c.getSystemService(JobScheduler.class).cancelAll(); }

  @Override public boolean onStartJob(JobParameters p) {
    new Thread(() -> { boolean ok = Widget.refrescar(this); jobFinished(p, !ok && p.getJobId() == JA); }).start(); return true;
  }
  @Override public boolean onStopJob(JobParameters p) { return p.getJobId() == JA; }
}
