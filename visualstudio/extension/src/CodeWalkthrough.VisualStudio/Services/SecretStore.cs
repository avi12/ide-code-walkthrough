using System.IO;
using System.Security.Cryptography;
using System.Text;
using CodeWalkthrough.Core.Storage;

namespace CodeWalkthrough.VisualStudio.Services;

/// <summary><c>secrets/*</c>: each secret DPAPI-encrypted for the current user in its own file.</summary>
internal sealed class SecretStore
{
    private static readonly Encoding Utf8 = new UTF8Encoding(false);

    public string? Get(string name)
    {
        var path = PathOf(name);
        if (!File.Exists(path))
        {
            return null;
        }

        var plain = ProtectedData.Unprotect(File.ReadAllBytes(path), null, DataProtectionScope.CurrentUser);
        return Utf8.GetString(plain);
    }

    public void Store(string name, string value)
    {
        Directory.CreateDirectory(StorageLocations.SecretsFolder);
        var encrypted = ProtectedData.Protect(Utf8.GetBytes(value), null, DataProtectionScope.CurrentUser);
        File.WriteAllBytes(PathOf(name), encrypted);
    }

    public void Delete(string name) => File.Delete(PathOf(name));

    private static string PathOf(string name) => Path.Combine(StorageLocations.SecretsFolder, SecretFileName.For(name));
}
