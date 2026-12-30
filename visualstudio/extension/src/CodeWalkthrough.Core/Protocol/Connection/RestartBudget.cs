using System;

namespace CodeWalkthrough.Core.Protocol;

/// <summary>
/// How often a host that died is started again: at most <see cref="MAXIMUM_RESTARTS"/> times within
/// <see cref="Window"/>; a host that ran longer than the window starts a fresh count.
/// </summary>
public sealed class RestartBudget {
  public const int MAXIMUM_RESTARTS = 3;
  public static readonly TimeSpan Window = TimeSpan.FromMinutes(1);

  private int restartsInWindow;
  private DateTime windowStart = DateTime.MinValue;

  public bool TryRestart(DateTime now) {
    var isWindowOver = now - windowStart > Window;
    if (isWindowOver) {
      windowStart = now;
      restartsInWindow = 0;
    }

    if (restartsInWindow >= MAXIMUM_RESTARTS) {
      return false;
    }

    restartsInWindow++;
    return true;
  }
}
