using System;
using CodeWalkthrough.Core.Protocol;

namespace CodeWalkthrough.Core.Web;

/// <summary>The virtual host the VSIX's pages folder is served from, and each page's shell URL on it.</summary>
public static class VirtualHost {
  public const string HOST_NAME = "code-walkthrough.local";

  public static Uri PageUrl(PageName page) => new($"https://{HOST_NAME}/{PageNames.ToWire(page)}.html");

  public static bool Contains(string url) {
    var isAbsolute = Uri.TryCreate(url, UriKind.Absolute, out var uri);
    return isAbsolute
        && uri!.Scheme == Uri.UriSchemeHttps
        && string.Equals(uri.Host, HOST_NAME, StringComparison.OrdinalIgnoreCase);
  }
}
