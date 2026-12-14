using System;
using System.IO;

namespace CodeWalkthrough.Core.Selection;

/// <summary>The protocol spells paths absolute with forward slashes; Windows APIs take backslashes.</summary>
public static class PathFormat {
  private const char FORWARD_SLASH = '/';
  private const char BACKSLASH = '\\';

  public static string ToProtocol(string path) => path.Replace(BACKSLASH, FORWARD_SLASH);

  public static string ToWindows(string path) => path.Replace(FORWARD_SLASH, BACKSLASH);

  public static bool AreSame(string? first, string? second) {
    if (first is null || second is null) {
      return false;
    }

    return string.Equals(Normalize(first), Normalize(second), StringComparison.OrdinalIgnoreCase);
  }

  private static string Normalize(string path) => Path.GetFullPath(ToWindows(path)).TrimEnd(BACKSLASH);
}
