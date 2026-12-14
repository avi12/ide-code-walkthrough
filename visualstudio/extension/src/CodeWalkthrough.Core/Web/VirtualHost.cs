using System;
using CodeWalkthrough.Core.Protocol;

namespace CodeWalkthrough.Core.Web;

/// <summary>The virtual host the VSIX's pages folder is served from, and each page's shell URL on it.</summary>
public static class VirtualHost {
  public const string HOST_NAME = "code-walkthrough.local";
  private const string PAGE_EXTENSION = ".html";

  public static Uri Origin { get; } = new UriBuilder(Uri.UriSchemeHttps, HOST_NAME).Uri;

  public static Uri PageUrl(PageName page) => new(Origin, PageNames.ToWire(page) + PAGE_EXTENSION);

  public static bool Contains(string url) {
    var isAbsolute = Uri.TryCreate(url, UriKind.Absolute, out var uri);
    return isAbsolute
        && uri!.Scheme == Uri.UriSchemeHttps
        && string.Equals(uri.Host, HOST_NAME, StringComparison.OrdinalIgnoreCase);
  }
}
