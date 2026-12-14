using System.IO;

namespace CodeWalkthrough.VisualStudio.Infrastructure;

/// <summary>The folder Visual Studio installed the extension into, where the pages and the host sit.</summary>
internal static class InstallFolder
{
    public static string Path { get; } =
        System.IO.Path.GetDirectoryName(typeof(InstallFolder).Assembly.Location) ?? Directory.GetCurrentDirectory();
}
