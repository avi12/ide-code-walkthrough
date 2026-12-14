using System.Globalization;
using System.IO;

namespace CodeWalkthrough.Core.Storage;

/// <summary>
/// Where things sit inside the installed extension folder. The csproj places them there through its
/// <c>PAGES_FOLDER_NAME</c>, <c>HOST_FOLDER_NAME</c> and <c>HOST_EXECUTABLE_NAME</c> properties, which must match these.
/// </summary>
public static class InstallLayout {
  public const string PAGES_FOLDER_NAME = "pages";
  public const string HOST_FOLDER_NAME = "host";
  public const string HOST_EXECUTABLE_NAME = "CodeWalkthroughHost.exe";
  private const string WEB_VIEW_LOADER_FOLDER_FORMAT = "runtimes\\win-{0}\\native";
  private const string X64_ARCHITECTURE = "x64";
  private const string ARM64_ARCHITECTURE = "arm64";

  public static string PagesFolder(string installFolder) => Path.Combine(installFolder, PAGES_FOLDER_NAME);

  public static string HostExecutable(string installFolder) =>
      Path.Combine(installFolder, HOST_FOLDER_NAME, HOST_EXECUTABLE_NAME);

  /// <summary>The WebView2 NuGet package's folder for the native loader of the running architecture (Visual Studio is x64 or arm64).</summary>
  public static string WebViewLoaderFolder(string installFolder, bool isArm64) =>
      Path.Combine(
          installFolder,
          string.Format(CultureInfo.InvariantCulture, WEB_VIEW_LOADER_FOLDER_FORMAT, isArm64 ? ARM64_ARCHITECTURE : X64_ARCHITECTURE));
}
