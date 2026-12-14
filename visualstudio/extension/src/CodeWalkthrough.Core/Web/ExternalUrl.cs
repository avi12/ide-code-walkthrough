using System;

namespace CodeWalkthrough.Core.Web;

/// <summary>Only absolute <c>http</c> and <c>https</c> URLs are handed to the default browser.</summary>
public static class ExternalUrl {
  public static bool IsOpenable(string? url) {
    if (url is null || !Uri.TryCreate(url, UriKind.Absolute, out var uri)) {
      return false;
    }

    return uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps;
  }
}
