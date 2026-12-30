using System.Globalization;
using System.Linq;
using System.Security.Cryptography;
using System.Text;

namespace CodeWalkthrough.Core.Storage;

/// <summary>A secret's file name is the SHA-256 of its name, so names never reach the file system as written.</summary>
public static class SecretFileName {
  private const string EXTENSION = ".bin";
  private const string BYTE_FORMAT = "x2";

  public static string For(string secretName) {
    using var hash = SHA256.Create();
    var digest = hash.ComputeHash(Encoding.UTF8.GetBytes(secretName));
    return string.Concat(digest.Select(value => value.ToString(BYTE_FORMAT, CultureInfo.InvariantCulture))) + EXTENSION;
  }
}
