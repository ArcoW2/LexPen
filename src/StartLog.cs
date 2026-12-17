using System.Diagnostics;

namespace LexPen;

/// <summary>
/// The times of a start and of a handover, one line each in stalls.log (docs/plans/60-PLAN-startup-time.md 3.7), so a
/// slow start can be compared with a normal one without a test build. A start: from the process's own start to the
/// first window showing its files (the page's layoutShown), with the time of each step marked on the way. A handover
/// (a later launch handing its files to this LexPen): from that process's start to the files shown.
/// </summary>
static class StartLog
{
    static readonly DateTime processStart = Process.GetCurrentProcess().StartTime.ToUniversalTime();
    static readonly List<(string Step, double At)> marks = [];
    static bool written;

    static double Since(DateTime start) => (DateTime.UtcNow - start).TotalMilliseconds;

    /// <summary>A step of the start ended now (only until the first window shows).</summary>
    public static void Mark(string step)
    {
        if (!written) marks.Add((step, Since(processStart)));
    }

    /// <summary>The first window shows its files: the start's line, once per process.</summary>
    public static void Shown(string what)
    {
        if (written) return;
        Mark("shown");
        written = true;
        var steps = new List<string>();
        double before = 0;
        foreach (var (step, at) in marks)
        {
            steps.Add($"{step} {at - before:0}");
            before = at;
        }
        StallLog.Line("start", $"{before:0} ms  {what}: {string.Join("; ", steps)}");
    }

    /// <summary>A handover's files shown: the launch that asked started at <paramref name="started"/> (UTC).</summary>
    public static void HandedOver(DateTime started, string what) =>
        StallLog.Line("handover", $"{Since(started):0} ms  {what}");
}
