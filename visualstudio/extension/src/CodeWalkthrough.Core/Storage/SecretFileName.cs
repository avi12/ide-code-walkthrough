using System.Globalization;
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
    var builder = new StringBuilder(digest.Length * 2);
    foreach (var value in digest) {
      builder.Append(value.ToString(BYTE_FORMAT, CultureInfo.InvariantCulture));
    }

    return builder.Append(EXTENSION).ToString();
  }
}
